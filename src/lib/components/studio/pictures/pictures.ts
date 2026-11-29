import type { Draft } from '#lib/brand.ts';

/**
 * The small decisions of the studio's "Pictures in this style": which brand is offered generated
 * pictures, the shapes there are, and reading the reply of `generate_pictures`. Kept apart from
 * the markup so they can be tested.
 */

/** The shapes `generate_pictures` takes (`FORMATS` in `server/pictures/gemini.ts`). */
export const FORMATS = ['3:2', '1:1', '4:5', '16:9', '9:16'] as const;
export type Format = (typeof FORMATS)[number];

export const FORMAT_NAMES: Record<Format, string> = {
	'3:2': 'Landscape 3:2',
	'1:1': 'Square 1:1',
	'4:5': 'Portrait 4:5',
	'16:9': 'Wide 16:9',
	'9:16': 'Phone 9:16'
};

/**
 * Whether the brand is offered generated pictures: one from an idea, with its imagery decided.
 * Mirrors `whyNot` in `server/pictures/index.ts`, which also refuses without a model key and says
 * why when the tool is called.
 */
export const mayGenerate = (draft: Draft) => draft.path !== 'existing' && Boolean(draft.chosen.imagery?.summary.trim());

/** The subjects typed in, one per line, without empty lines. */
export const subjectsOf = (text: string) =>
	text
		.split('\n')
		.map((line) => line.trim().replace(/^[-*•]\s*/, ''))
		.filter(Boolean);

/** The pictures `generate_pictures` could not make, as one sentence each, or null if all were made. */
export function notMade(reply: string): string | null {
	const lines = reply
		.split('\n')
		.filter((line) => /^\d+\. Not made /.test(line))
		.map((line) => line.replace(/^\d+\. Not made \((.*?)\): /, '$1 was not made: '));
	return lines.length ? lines.join(' ') : null;
}

/** The id of the picture `redo_picture` made ("Made: image-1a2b3c4d, ..."), or `undefined`. */
export const madeAgain = (reply: string) => reply.match(/^Made: ([\w-]+),/m)?.[1];

/**
 * The pictures in the order to show them: one made again stands where the one it replaced stood,
 * not at the end, where the person would have to look for it. `places` maps its id to that index.
 */
export function inPlace<T extends { sourceId: string }>(items: T[], places: Record<string, number>): T[] {
	const moved = items.filter((item) => places[item.sourceId] !== undefined).sort((a, b) => places[a.sourceId] - places[b.sourceId]);
	const out = items.filter((item) => places[item.sourceId] === undefined);
	for (const item of moved) out.splice(Math.min(places[item.sourceId], out.length), 0, item);
	return out;
}

/**
 * What the panel promises about generated pictures, true to `SAFE_LINE` in `server/pictures`: the
 * people in them are invented (a style may well ask for people), never a real, recognisable one.
 */
export const PROMISE = 'One photograph each, no collage. People in them are invented, never a real, recognisable person, and there is no text or logo.';
