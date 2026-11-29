import { vendorName } from '../../llm/index.ts';
import type { Adopter, Evidence, Reading } from '../index.ts';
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

/** Below this on its longer side a picture is an icon or a thumbnail, not the brand's photography. */
const PICTURE = 300;

/**
 * The imagery an existing brand has, from what can be measured without a model: how many pictures
 * its material holds, their shapes and what their alt texts say. Decided at low confidence, so the
 * brand's own pictures show on its pages at once; the person confirms or rewrites it.
 */
export function measuredImagery(evidence: Evidence, name: string, why: string): Reading<'imagery'> | undefined {
	const pictures = evidence.extracts.flatMap(({ source, extract }) =>
		source.kind === 'logo' || source.kind === 'font' ? [] : (extract.images ?? []).filter((image) => Math.max(image.width, image.height) >= PICTURE).map((image) => ({ image, source }))
	);
	if (!pictures.length) return undefined;
	const wide = pictures.filter(({ image }) => image.width > image.height * 1.15).length;
	const tall = pictures.filter(({ image }) => image.height > image.width * 1.15).length;
	const shape =
		wide >= pictures.length * 0.6 ? 'mostly wide (landscape) pictures' : tall >= pictures.length * 0.6 ? 'mostly upright (portrait) pictures' : 'pictures of mixed shapes';
	const alts = [...new Set(pictures.flatMap(({ image }) => (image.alt?.trim() ? [image.alt.trim()] : [])))];
	const where = [...new Set(pictures.map(({ source }) => source.name))];
	const count = `${pictures.length} picture${pictures.length === 1 ? '' : 's'}`;
	const attributes = [
		`The brand's own photography`,
		shape.charAt(0).toUpperCase() + shape.slice(1),
		`${count} in ${where.slice(0, 2).join(' and ')}`,
		...(alts.length ? [`Shows: ${alts.slice(0, 3).join('; ')}`] : [])
	];
	return {
		area: 'imagery',
		value: {
			summary: `${name}'s own pictures, as its material shows them: ${count}, ${shape}${alts.length ? `, among them ${alts.slice(0, 2).join(' and ').toLowerCase()}` : ''}. Measured without reading them, so the style is not described yet.`,
			attributes
		},
		title: `${name}'s own photography`,
		reason: `${why} Measured instead: ${count} of a usable size in ${where.join(', ')}, ${shape}. This keeps the brand's own pictures in use; confirm it or describe the style in words.`,
		origin: { from: 'captured', sources: [...new Set(pictures.map(({ source }) => source.id))], confidence: 0.4, note: `${count}, ${shape}, measured without a model` },
		settle: true
	};
}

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
				model ? `${vendorName()}'s reading of the voice did not hold up against the material.` : (why ?? '')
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
			// The model's reading first; when it found nothing (basis none, or nothing that held up),
			// the capture's own reading of the screenshots, then the pictures as measured.
			const read = model ? imageryReading(model.imagery, corpus, name) : undefined;
			if (read) return read;
			const reason = model ? "The model's reading of the material said nothing about its pictures." : (why ?? '');
			const captured = capturedImageryReading(corpus, name, reason);
			if (captured) return captured;
			const measured = measuredImagery(evidence, name, reason);
			if (measured) return measured;
			if (model) return undefined;
			if (corpus.pictures.described.length) throw cannot(why, instead(why, 'propose_imagery'));
			return undefined;
		}
	}
];
