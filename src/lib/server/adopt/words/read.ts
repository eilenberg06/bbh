import { askJson, describeError, llmAvailable, vendorName } from '../../llm/index.ts';
import type { Evidence } from '../index.ts';
import { buildCorpus, type Corpus } from './corpus.ts';
import { languageName, languageOf } from './language.ts';
import { SCHEMA, SYSTEM, instructions, type ModelReading } from './prompt.ts';

/**
 * The one model call that reads strategy, values, voice and imagery from the material. The four
 * adopters run at the same time over the same evidence; they share the call, so the material is
 * read once and the four readings agree with each other.
 */

export type WordsRead = {
	corpus: Corpus;
	/** The model's answer, unchecked. Absent without a model key, without words, or when the call failed. */
	model?: ModelReading;
	/** Why there is no answer, in a sentence for the person. */
	why?: string;
};

export const NO_KEY = 'This server has no model key (GEMINI_API_KEY or ANTHROPIC_API_KEY), so the material could not be read.';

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
	if (!llmAvailable()) return { corpus, why: NO_KEY };
	try {
		const language = languageName(evidence.draft.language ?? languageOf(corpus.verifiable));
		return { corpus, model: await ask(evidence.draft.name, corpus, language) };
	} catch (e) {
		return { corpus, why: `${vendorName()} could not read the material (${describeError(e)}).` };
	}
}

function ask(name: string, corpus: Corpus, language: string): Promise<ModelReading> {
	return askJson<ModelReading>({
		label: 'adopt words',
		system: SYSTEM,
		content: instructions(name, corpus.document, corpus.truncated, language),
		schema: SCHEMA,
		name: 'reading',
		// Medium: the answer is checked line by line afterwards, but it has to read carefully first.
		effort: 'medium',
		maxTokens: 16000
	});
}
