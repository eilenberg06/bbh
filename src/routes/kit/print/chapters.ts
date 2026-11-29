/**
 * The chapters of the printed kit, in order. The page sets each title as the chapter's only
 * `<h1>`; the PDF renderer (`exports/kit/pdf.ts`) finds the chapters by those titles in the PDF's
 * outline, and hands the page they start on back to the page as `?pages=`, for the contents.
 */

export const CHAPTERS = [
	{ id: 'story', title: 'Story', what: 'Why the brand exists, for whom, next to whom, and its values.' },
	{ id: 'logo', title: 'Logo', what: 'The logo on its grounds, every version, clear space, smallest size, misuse.' },
	{ id: 'colours', title: 'Colours', what: 'Every colour with its values, the roles in light and dark, contrast.' },
	{ id: 'typography', title: 'Typography', what: 'The typefaces, the scale, and the rules they are set by.' },
	{ id: 'voice', title: 'Voice', what: 'How the brand speaks, as rules with examples to write by.' },
	{ id: 'imagery', title: 'Imagery', what: 'What the pictures look like, and how to ask for new ones.' },
	{ id: 'motion', title: 'Motion', what: 'The one speed and curve everything moves at.' },
	{ id: 'files', title: 'Files', what: 'The files that come with these guidelines, and where to get them.' }
] as const;

export type ChapterId = (typeof CHAPTERS)[number]['id'];

/**
 * The page each chapter starts on, from `?pages=3,5,9,...` (one number per chapter, in order), or
 * nothing per chapter where the address gives none. Anything that is not a small whole number is
 * left out rather than printed.
 */
export function pagesFrom(param: string | null, count: number): (number | null)[] {
	const given = (param ?? '').split(',');
	return Array.from({ length: count }, (_, i) => {
		const n = Number(given[i]);
		return Number.isInteger(n) && n > 0 && n < 10000 ? n : null;
	});
}

/** The contents' `?pages=` value for the pages found, in chapter order. */
export const pagesParam = (pages: (number | null)[]) => pages.map((n) => n ?? '').join(',');

/**
 * The scale the renderer prints at (`?scale=0.8`), so the cover can still fill the sheet: between
 * a half and one, and one (a browser's own print) when the address gives none.
 */
export function scaleFrom(param: string | null): number {
	const n = Number(param);
	return param && Number.isFinite(n) && n >= 0.5 && n <= 1 ? n : 1;
}
