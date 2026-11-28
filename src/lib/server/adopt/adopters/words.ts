import type { Adopter } from '../index.ts';
import { Skipped } from '../skipped.ts';
import {
	capturedImageryReading,
	imageryReading,
	plainVoiceReading,
	strategyReading,
	valuesReading,
	voiceReading
} from '../words/check.ts';
import { NO_KEY, readWords } from '../words/read.ts';

/**
 * Strategy, values, voice and imagery, read from the words of the brand's material by Claude
 * (`words/read.ts`) and checked against it (`words/check.ts`). Without Claude, strategy and values
 * are not read at all (they cannot be counted), the voice is a simple count of the copy's habits,
 * and the imagery is what the capture of the website already read, if anything.
 */

/** What to do instead, depending on why Claude did not read the material. */
const instead = (why: string | undefined, tools: string) =>
	`${why} ${why === NO_KEY ? 'Add the key and run adopt_brand again with redo' : 'Run adopt_brand again with redo later'}, or fill it in with the person (${tools}).`;

/** Without a model the area is skipped, not failed; a model that was there and did not answer is a failure. */
const cannot = (why: string | undefined, message: string) => (why === NO_KEY ? new Skipped(message) : new Error(message));

export const adopters: Adopter[] = [
	{
		area: 'strategy',
		async read(evidence) {
			const { corpus, model, why } = await readWords(evidence);
			if (!corpus.hasWords) return undefined;
			if (!model) throw cannot(why, instead(why, 'set_strategy'));
			return strategyReading(model.strategy, corpus);
		}
	},
	{
		area: 'values',
		async read(evidence) {
			const { corpus, model, why } = await readWords(evidence);
			if (!corpus.hasWords) return undefined;
			if (!model) throw cannot(why, instead(why, 'propose_values, set_values'));
			return valuesReading(model.values, corpus);
		}
	},
	{
		area: 'voice',
		async read(evidence) {
			const { corpus, model, why } = await readWords(evidence);
			if (!corpus.hasWords) return undefined;
			const name = evidence.draft.name;
			if (model) {
				// Claude found no voice in the material: that is an answer, not a reason to count instead.
				if (model.voice?.basis === 'none') return undefined;
				const reading = voiceReading(model.voice, corpus, name);
				if (reading) return reading;
			}
			// Without Claude, or when its reading did not hold: the brand's copy, counted.
			const plain = plainVoiceReading(
				corpus,
				name,
				model ? "Claude's reading of the voice did not hold up against the material." : (why ?? '')
			);
			if ('missing' in plain) {
				if (model) return undefined;
				throw cannot(why, `${why} ${plain.missing}`);
			}
			return plain;
		}
	},
	{
		area: 'imagery',
		async read(evidence) {
			const { corpus, model, why } = await readWords(evidence);
			const name = evidence.draft.name;
			if (model) return imageryReading(model.imagery, corpus, name);
			const captured = capturedImageryReading(corpus, name, why ?? '');
			if (captured) return captured;
			if (corpus.pictures.described.length) throw cannot(why, instead(why, 'propose_imagery'));
			return undefined;
		}
	}
];
