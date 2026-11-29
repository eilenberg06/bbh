import { redirect } from '@sveltejs/kit';
import { inMode } from '#lib/server/accounts/pages.ts';
import { clearSessionCookie, endSession } from '#lib/server/accounts/sessions.ts';
import type { Actions } from './$types';

/**
 * Signing out is a POST (a link or an image on another site must not be able to sign anyone out);
 * opening the address shows a button that does it. The session ends on the server, not only in the
 * browser, so a copied cookie stops working too.
 */
export const actions: Actions = {
	default: async ({ locals, cookies, url }) => {
		if (locals.session) await endSession(locals.session.id);
		clearSessionCookie(cookies, url);
		redirect(303, inMode(url, '/signin'));
	}
};
