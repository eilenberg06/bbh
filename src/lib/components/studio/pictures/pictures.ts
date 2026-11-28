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
