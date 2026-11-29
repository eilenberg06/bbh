import { fail, redirect } from '@sveltejs/kit';
import { accountById, listAccounts } from '#lib/server/accounts/accounts.ts';
import { adminList, isAdminEmail, looksLikeEmail, normalizeEmail, vonageSettings } from '#lib/server/accounts/config.ts';
import { requireAdmin } from '#lib/server/accounts/guard.ts';
import { createInvite, inviteLink, listInvites, revokeInvite, stateOf } from '#lib/server/accounts/invites.ts';
import { ago, inMode } from '#lib/server/accounts/pages.ts';
import { clearSessionCookie, endSessionsOf, sessionsOf } from '#lib/server/accounts/sessions.ts';
import { listBrands } from '#lib/server/brands/registry.ts';
import { memberEmails, summarizeAll } from '#lib/components/front/summary.server.ts';
import type { Actions, PageServerLoad } from './$types';

/**
 * For our team only: invites (accounts are by invite only), every account, when each last signed
 * in, and ending an account's sessions. Also whether the team's own sign-in works (the admin list
 * and the code service), and every brand with its people, its state and when it last changed.
 */

export const load: PageServerLoad = async (event) => {
	const me = requireAdmin(event);
	const [accounts, invites, brands] = await Promise.all([listAccounts(), listInvites(), listBrands()]);
	const emailOf = new Map(accounts.map((account) => [account.id, account.email]));
	const rows = await Promise.all(
		accounts.map(async (account) => ({
			id: account.id,
			email: account.email,
			team: isAdminEmail(account.email),
			me: account.id === me.id,
			created: ago(account.createdAt),
			lastSignIn: ago(account.lastSignInAt),
			lastSignInAt: account.lastSignInAt ?? '',
			sessions: (await sessionsOf(account.id)).length
		}))
	);
	rows.sort((a, b) => b.lastSignInAt.localeCompare(a.lastSignInAt) || a.email.localeCompare(b.email));
	const now = Date.now();
	const list = adminList();
	const vonage = vonageSettings();
	const known = new Set(accounts.map((account) => account.email));
	const summaries = await summarizeAll(brands, { origin: event.url.origin, fetch: event.fetch, access: 'admin' });
	const brandRows = await Promise.all(
		summaries.map(async (brand) => ({
			id: brand.id,
			slug: brand.slug,
			name: brand.name,
			state: brand.signedOff ? ('signed off' as const) : brand.started ? ('draft' as const) : ('not started' as const),
			progress: brand.started ? `${brand.passed} of ${brand.total} steps` : '',
			changed: ago(brand.changedAt, now),
			members: (await memberEmails(brand.id)).map((member) => member.email),
			damaged: brands.find((meta) => meta.id === brand.id)?.damaged ?? null
		}))
	);
	const slugOf = new Map(brands.map((brand) => [brand.id, brand.slug]));
	return {
		brands: brandRows,
		accounts: rows,
		invites: invites.slice(0, 100).map((invite) => {
			const state = stateOf(invite, now);
			return {
				id: invite.id,
				state,
				email: invite.email ?? null,
				brand: invite.brand ? (slugOf.get(invite.brand) ?? 'a brand that is gone') : null,
				by: emailOf.get(invite.createdBy) ?? 'an account that is gone',
				created: ago(invite.createdAt, now),
				detail:
					state === 'used'
						? `Used ${ago(invite.usedAt, now)} by ${emailOf.get(invite.usedBy ?? '') ?? 'an account that is gone'}`
						: state === 'revoked'
							? `Withdrawn ${ago(invite.revokedAt, now)}`
							: state === 'expired'
								? `Ran out on ${new Date(invite.expiresAt).toISOString().slice(0, 10)}`
								: `Open until ${new Date(invite.expiresAt).toISOString().slice(0, 10)}`
			};
		}),
		setup: {
			codes: vonage.ready ? { ready: true as const, channel: vonage.channel } : { ready: false as const, why: vonage.why },
			problems: list.problems,
			team: [...list.admins.values()].map((admin) => ({
				email: admin.email,
				phone: admin.phone ? `ending in ${admin.phone.slice(-2)}` : 'no phone number',
				hasAccount: known.has(admin.email)
			}))
		}
	};
};

export const actions: Actions = {
	/** A new invite. Its link is in this answer only: the token is not kept anywhere it could be read again. */
	invite: async (event) => {
		const me = requireAdmin(event);
		const email = String((await event.request.formData()).get('email') ?? '').slice(0, 300).trim();
		if (email && !looksLikeEmail(normalizeEmail(email)))
			return fail(400, { action: 'invite' as const, field: 'email', message: 'Enter an email address, or leave it empty for an invite anyone can use.', email });
		const { token, invite } = await createInvite({ createdBy: me.id, email: email || undefined });
		return { action: 'invite' as const, link: inviteLink(event.url.origin, token), for: invite.email ?? null };
	},

	revoke: async (event) => {
		requireAdmin(event);
		const id = String((await event.request.formData()).get('invite') ?? '').slice(0, 100);
		if (!(await revokeInvite(id))) return fail(404, { action: 'revoke' as const, message: 'That invite was already used or withdrawn.' });
		return { action: 'revoke' as const, done: 'The invite is withdrawn; its link no longer works.' };
	},

	/** Ends every session of one account, so it has to sign in again everywhere. */
	end: async (event) => {
		const me = requireAdmin(event);
		const form = await event.request.formData();
		const id = String(form.get('account') ?? '').slice(0, 100);
		const account = await accountById(id);
		if (!account) return fail(404, { action: 'end' as const, message: 'That account does not exist any more.' });
		const ended = await endSessionsOf(account.id);
		if (account.id === me.id) {
			clearSessionCookie(event.cookies, event.url);
			redirect(303, inMode(event.url, '/signin'));
		}
		return { action: 'end' as const, done: `${ended} session${ended === 1 ? '' : 's'} of ${account.email} ended.` };
	}
};
