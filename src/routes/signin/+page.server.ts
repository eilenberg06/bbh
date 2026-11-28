import { redirect } from '@sveltejs/kit';
import { isAdminEmail } from '#lib/server/accounts/config.ts';
import { confirmCode, resendCode, signIn } from '#lib/server/accounts/flow.ts';
import { finish, inMode, nextOf, signInPath, whoOf } from '#lib/server/accounts/pages.ts';
import { clearSessionCookie, endSession } from '#lib/server/accounts/sessions.ts';
import type { Actions, PageServerLoad } from './$types';

/**
 * Sign-in in two steps for our team, one for everyone else. Step one is email and password. For an
 * admin, step two is the code Vonage sent to the phone in the configuration; the session waits as
 * `code` until then and opens nothing. Refusals come back next to their field.
 */

export const load: PageServerLoad = ({ locals, url }) => {
	const next = nextOf(url);
	if (locals.user) redirect(303, inMode(url, next));
	const pending = locals.session?.state === 'code' ? locals.session : null;
	return {
		next,
		step: pending ? ('code' as const) : ('password' as const),
		pending: pending?.code
			? {
					email: pending.email,
					sentTo: pending.code.sentTo,
					sent: pending.code.requestId !== '',
					signup: !!pending.code.signupHash
				}
			: null
	};
};

const text = (form: FormData, name: string) => {
	const value = form.get(name);
	return typeof value === 'string' ? value : '';
};

export const actions: Actions = {
	password: async (event) => {
		const form = await event.request.formData();
		const email = text(form, 'email').slice(0, 300);
		const outcome = await signIn(email, text(form, 'password').slice(0, 1000), nextOf(event.url), whoOf(event));
		return finish(event, outcome, email);
	},

	code: async (event) => {
		const session = event.locals.session;
		if (session?.state !== 'code') redirect(303, signInPath(event.url, nextOf(event.url)));
		const form = await event.request.formData();
		return finish(event, await confirmCode(session, text(form, 'code').slice(0, 40), whoOf(event)));
	},

	resend: async (event) => {
		const session = event.locals.session;
		if (session?.state !== 'code' || !isAdminEmail(session.email)) redirect(303, signInPath(event.url, nextOf(event.url)));
		const refused = await resendCode(session, whoOf(event));
		if (refused) return finish(event, refused);
		return { resent: true };
	},

	/** "Use another account": the waiting session ends, and step one starts again. */
	cancel: async (event) => {
		if (event.locals.session?.state === 'code') await endSession(event.locals.session.id);
		clearSessionCookie(event.cookies, event.url);
		redirect(303, signInPath(event.url, nextOf(event.url)));
	}
};
