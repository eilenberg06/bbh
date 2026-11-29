import { currentBrand } from '#lib/server/brands/context.ts';
import { studioState } from '#lib/server/studio/state.ts';
import type { PageServerLoad } from './$types';

/**
 * The way in reads the same state as the studio, so it can offer a brand in progress and use the
 * same `Studio` object to collect. Light unless the address says `?mode=dark`. `name` is the name
 * the brand already goes by, so the idea form does not ask for it a second time: the draft's, or
 * the one typed at `/new` (`meta.json`) while the draft has none.
 */
export const load: PageServerLoad = async ({ url }) => {
	const state = await studioState();
	return {
		state,
		name: state.draft?.name?.trim() || currentBrand().brand.name?.trim() || '',
		mode: url.searchParams.get('mode') === 'dark' ? ('dark' as const) : ('light' as const)
	};
};
