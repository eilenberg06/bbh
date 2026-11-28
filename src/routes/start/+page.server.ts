import { studioState } from '#lib/server/studio/state.ts';
import type { PageServerLoad } from './$types';

/**
 * The way in reads the same state as the studio, so it can offer a brand in progress and use the
 * same `Studio` object to collect. Light unless the address says `?mode=dark`.
 */
export const load: PageServerLoad = async ({ url }) => ({
	state: await studioState(),
	mode: url.searchParams.get('mode') === 'dark' ? ('dark' as const) : ('light' as const)
});
