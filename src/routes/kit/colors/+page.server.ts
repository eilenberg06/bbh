import { colourSheet } from '#lib/components/kit/colors/sheet.ts';
import type { PageServerLoad } from './$types';

/** The colour sheet is worked out here, so the page carries values and no colour maths. */
export const load: PageServerLoad = async ({ parent }) => {
	const { draft, sources } = await parent();
	return { sheet: draft ? (colourSheet(draft, sources) ?? null) : null };
};
