import { redirect } from '@sveltejs/kit';
import { signUp } from '#lib/server/accounts/flow.ts';
import { INVITE_REFUSED, readInvite } from '#lib/server/accounts/invites.ts';
import { finish, inMode, nextOf, whoOf } from '#lib/server/accounts/pages.ts';
import type { Actions, PageServerLoad } from './$types';

/**
 * A new account, by invite only: `/signup?invite=<token>`. Without a valid invite the page says
 * that accounts are by invitation and how to get one. The one way in without an invite is an email
 * on our team's list (`ADMIN_EMAILS`), which goes on to the code step of /signin; its account is
 * only made once the code is confirmed.
 */

export const load: PageServerLoad = async ({ locals, url }) => {
	const next = nextOf(url);
	if (locals.user) redirect(303, inMode(url, next));
	const token = url.searchParams.get('invite');
	if (!token) return { next, invite: { valid: false as const, reason: INVITE_REFUSED.missing, given: false } };
	const invite = await readInvite(token);
	if (!invite.ok) return { next, invite: { valid: false as const, reason: INVITE_REFUSED[invite.reason], given: true } };
	return {
		next,
		invite: {
			valid: true as const,
			email: invite.invite.email ?? null,
			until: new Date(invite.invite.expiresAt).toISOString().slice(0, 10)
		}
	};
};

const text = (form: FormData, name: string) => {
	const value = form.get(name);
	return typeof value === 'string' ? value : '';
};

export const actions: Actions = {
	create: async (event) => {
		const form = await event.request.formData();
		const email = text(form, 'email').slice(0, 300);
		const password = text(form, 'password').slice(0, 1000);
		if (password !== text(form, 'repeat').slice(0, 1000))
			return finish(event, { kind: 'refused', status: 400, field: 'repeat', message: 'The two passwords are not the same.' }, email);
		const invite = event.url.searchParams.get('invite');
		return finish(event, await signUp(email, password, nextOf(event.url), whoOf(event), invite), email);
	}
};
