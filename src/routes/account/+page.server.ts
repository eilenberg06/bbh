import { fail, redirect } from '@sveltejs/kit';
import { accountById } from '#lib/server/accounts/accounts.ts';
import { isAdminEmail } from '#lib/server/accounts/config.ts';
import { changePassword } from '#lib/server/accounts/flow.ts';
import { requireUser } from '#lib/server/accounts/guard.ts';
import { ago, inMode } from '#lib/server/accounts/pages.ts';
import { clearSessionCookie, endSession, endSessionsOf, sessionById, sessionsOf } from '#lib/server/accounts/sessions.ts';
import { brandsOf } from '#lib/server/brands/registry.ts';
import { brandName } from '#lib/components/front/summary.server.ts';
import type { Actions, PageServerLoad } from './$types';

/**
 * One's own account: the brands one belongs to, change the password, see the sessions that are
 * open and end any of them, or sign out everywhere at once.
 */

export const load: PageServerLoad = async (event) => {
	const user = requireUser(event);
	const [account, sessions, brands] = await Promise.all([accountById(user.id), sessionsOf(user.id), brandsOf(user.id)]);
	return {
		brands: await Promise.all(brands.map(async (brand) => ({ id: brand.id, slug: brand.slug, name: await brandName(brand) }))),
		email: user.email,
		admin: user.admin,
		team: isAdminEmail(user.email),
		since: ago(account?.createdAt),
		passwordChanged: ago(account?.passwordChangedAt),
		sessions: sessions.map((session) => ({
			id: session.id,
			device: session.device,
			current: session.id === event.locals.session?.id,
			lastSeen: ago(session.lastSeenAt),
			started: ago(session.createdAt),
			secondFactor: session.secondFactor === true
		}))
	};
};

const text = (form: FormData, name: string) => {
	const value = form.get(name);
	return typeof value === 'string' ? value.slice(0, 1000) : '';
};

export const actions: Actions = {
	password: async (event) => {
		const user = requireUser(event);
		const form = await event.request.formData();
		const changed = await changePassword(user.id, event.locals.session!.id, text(form, 'current'), text(form, 'password'), text(form, 'repeat'));
		if (!changed.ok) return fail(400, { action: 'password' as const, field: changed.field, message: changed.message });
		return { action: 'password' as const, done: true, ended: changed.ended };
	},

	/** Ends one session of this account (never someone else's: the id must be one of its own). */
	end: async (event) => {
		const user = requireUser(event);
		const id = text(await event.request.formData(), 'session');
		const session = await sessionById(id);
		if (!session || session.accountId !== user.id)
			return fail(404, { action: 'end' as const, field: 'form' as const, message: 'That session has already ended.' });
		await endSession(session.id);
		if (session.id === event.locals.session?.id) {
			clearSessionCookie(event.cookies, event.url);
			redirect(303, inMode(event.url, '/signin'));
		}
		return { action: 'end' as const, done: true, ended: 1 };
	},

	/** Signs out every device, this one included. */
	everywhere: async (event) => {
		const user = requireUser(event);
		await endSessionsOf(user.id);
		clearSessionCookie(event.cookies, event.url);
		redirect(303, inMode(event.url, '/signin'));
	}
};
