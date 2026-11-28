import { ANTHROPIC_API_KEY } from '$app/env/private';
import { MODEL, client, describeError, fallback, logUsage } from '../../claude.ts';
import type { Evidence } from '../index.ts';
import { buildCorpus, type Corpus } from './corpus.ts';
import { SCHEMA, SYSTEM, instructions, type ModelReading } from './prompt.ts';

/**
 * The one Claude call that reads strategy, values, voice and imagery from the material. The four
 * adopters run at the same time over the same evidence; they share the call, so the material is
 * read once and the four readings agree with each other.
 */

export type WordsRead = {
	corpus: Corpus;
	/** Claude's answer, unchecked. Absent without a key, without words, or when the call failed. */
	model?: ModelReading;
	/** Why there is no answer, in a sentence for the person. */
	why?: string;
};

export const NO_KEY = 'This server has no Anthropic key (ANTHROPIC_API_KEY), so Claude could not read the material.';

const shared = new WeakMap<Evidence, Promise<WordsRead>>();

/** Reads the words of the evidence, once per evidence. Never rejects: a failure is in `why`. */
export function readWords(evidence: Evidence): Promise<WordsRead> {
	let running = shared.get(evidence);
	if (!running) {
		running = read(evidence);
		shared.set(evidence, running);
	}
	return running;
}

async function read(evidence: Evidence): Promise<WordsRead> {
	const corpus = buildCorpus(evidence);
	if (!corpus.hasWords && !corpus.pictures.described.length && !corpus.imagery)
		return { corpus, why: 'The material has no words to read.' };
	if (!ANTHROPIC_API_KEY) return { corpus, why: NO_KEY };
	try {
		return { corpus, model: await ask(evidence.draft.name, corpus) };
	} catch (e) {
		return { corpus, why: `Claude could not read the material (${describeError(e)}).` };
	}
}

async function ask(name: string, corpus: Corpus): Promise<ModelReading> {
	const stream = client().beta.messages.stream({
		model: MODEL,
		max_tokens: 16000,
		...fallback,
		system: SYSTEM,
		// Medium: the answer is checked line by line afterwards, but it has to read carefully first.
		output_config: { effort: 'medium', format: { type: 'json_schema', schema: SCHEMA } },
		messages: [{ role: 'user', content: [{ type: 'text', text: instructions(name, corpus.document, corpus.truncated) }] }]
	});
	const message = await stream.finalMessage();
	logUsage('adopt words', message);
	if (message.stop_reason === 'refusal') throw new Error('Claude declined to read this material');
	if (message.stop_reason === 'max_tokens') throw new Error("Claude's answer was cut off");
	const text = message.content.map((block) => (block.type === 'text' ? block.text : '')).join('');
	try {
		return JSON.parse(text) as ModelReading;
	} catch {
		throw new Error('Claude did not answer in the expected form');
	}
}
