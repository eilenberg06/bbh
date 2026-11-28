import type { Handle } from '@sveltejs/kit/hooks';
import { readSession } from '#lib/server/accounts/guard.ts';

/**
 * Runs before every request: reads the session cookie into `event.locals.user` and
 * `event.locals.session`. It guards nothing by itself; a page or endpoint that needs someone signed
 * in calls `requireUser(event)` or `requireAdmin(event)` from `#lib/server/accounts/index.ts`.
 * SvelteKit's own origin check on form posts stays on: it is what stops a form on another site
 * from posting here with someone's cookie.
 */
export const handle: Handle = async ({ event, resolve }) => {
	try {
		const { user, session } = await readSession(event.cookies, event.url);
		event.locals.user = user;
		event.locals.session = session;
	} catch (e) {
		// A broken sessions file must not take every page down with it, the voice page included.
		console.error('[accounts] could not read the session:', e);
		event.locals.user = null;
		event.locals.session = null;
	}
	return resolve(event);
};
