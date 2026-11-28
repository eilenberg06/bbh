import { studioState } from '#lib/server/studio/state.ts';
import { VIEWS, type View } from '#lib/studio.ts';
import type { PageServerLoad } from './$types';

/** The state to start with, and the panel the address asks for (`/studio?view=colors`). */
export const load: PageServerLoad = async ({ url }) => {
	const asked = url.searchParams.get('view');
	return {
		state: await studioState(),
		view: (VIEWS as readonly string[]).includes(asked ?? '') ? (asked as View) : null
	};
};
