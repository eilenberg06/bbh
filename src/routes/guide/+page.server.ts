import { currentBrand } from '#lib/server/brands/context.ts';
import { studioState } from '#lib/server/studio/state.ts';
import type { PageServerLoad } from './$types';

/**
 * The guided route reads the same state as the studio, and works on it through the studio's own
 * endpoints. `name` is the name the brand already goes by (the draft's, else the one typed at
 * `/new`), so the idea screen does not ask for it a second time.
 */
export const load: PageServerLoad = async () => {
	const state = await studioState();
	return { state, name: state.draft?.name?.trim() || currentBrand().brand.name?.trim() || '' };
};
