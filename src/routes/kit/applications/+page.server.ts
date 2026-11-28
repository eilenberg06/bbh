import { svgShape } from '#lib/components/kit/applications/applications.ts';
import { file } from '#lib/server/board.ts';
import type { PageServerLoad } from './$types';

/**
 * What the Applications page needs beyond the kit's layout data: the shape of the chosen logo
 * (how wide it is, and whether it carries lettering, so the name is not set twice beside it).
 * The logo itself and its versions come from the layout.
 */
export const load: PageServerLoad = async ({ parent }) => {
	const { draft } = await parent();
	const n = draft?.chosen.logo;
	const svg = n === undefined ? undefined : await file(`logo-${n}.svg`).catch(() => undefined);
	return { shape: svg ? svgShape(svg) : null };
};
