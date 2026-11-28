import { fail, redirect } from '@sveltejs/kit';
import { normalizeEmail } from '#lib/server/accounts/config.ts';
import { joinInvitedBrand } from '#lib/server/accounts/brand-invite.ts';
import { requireUser, signInAddress, type User } from '#lib/server/accounts/guard.ts';
import { INVITE_REFUSED, readInvite, useInvite, type Invite } from '#lib/server/accounts/invites.ts';
import { inMode } from '#lib/server/accounts/pages.ts';
import { brandById, isMemberOf } from '#lib/server/brands/registry.ts';
import { brandName } from '#lib/components/front/summary.server.ts';
import { modeOf } from '../account/forms.ts';
import type { Actions, PageServerLoad } from './$types';

/**
 * Joining a brand by invite: `/join?invite=<token>`, the link a brand's people send a colleague.
 * Someone with an account joins here with one click; someone without one is sent on to create it
 * with the same invite, and lands in the brand afterwards. An invite that is used, run out,
 * withdrawn, wrong or for another email says so plainly.
 */

type View =
	| { kind: 'refused'; message: string }
	| { kind: 'choose'; brand: string; signup: string; signin: string }
	| { kind: 'ready'; brand: string; email: string | null }
	| { kind: 'member'; brand: string; home: string };

const tokenOf = (url: URL) => (url.searchParams.get('invite') ?? '').slice(0, 200);

/** What the page offers for this invite and this visitor. */
async function look(token: string, user: User | null): Promise<{ view: View; invite?: Invite }> {
	if (!token) return { view: { kind: 'refused', message: INVITE_REFUSED.missing } };
	const checked = await readInvite(token);
	if (!checked.ok) return { view: { kind: 'refused', message: INVITE_REFUSED[checked.reason] } };
	const invite = checked.invite;
	if (!invite.brand) {
		if (!user) return { view: { kind: 'choose', brand: '', signup: `/signup?invite=${encodeURIComponent(token)}`, signin: '' } };
		return { view: { kind: 'refused', message: 'This invite is for making a new account, and you already have one. It stays unused for whoever it was meant for.' } };
	}
	const brand = await brandById(invite.brand);
	if (!brand) return { view: { kind: 'refused', message: 'The brand of this invite no longer exists.' } };
	const name = await brandName(brand);
	if (!user)
		return {
			invite,
			view: {
				kind: 'choose',
				brand: name,
				signup: `/signup?invite=${encodeURIComponent(token)}`,
				signin: signInAddress(`/join?invite=${encodeURIComponent(token)}`)
			}
		};
	if (await isMemberOf(brand.id, user.id)) return { invite, view: { kind: 'member', brand: name, home: `/b/${brand.slug}` } };
	if (invite.email && invite.email !== normalizeEmail(user.email))
		return {
			invite,
			view: { kind: 'refused', message: 'This invite is for a different email address. Sign in with that one, or ask for an invite to yours.' }
		};
	return { invite, view: { kind: 'ready', brand: name, email: invite.email ?? null } };
}

export const load: PageServerLoad = async ({ locals, url }) => {
	const user = locals.user;
	const { view } = await look(tokenOf(url), user);
	return { view, mode: modeOf(url), user: user ? { email: user.email, admin: user.admin } : null };
};

export const actions: Actions = {
	join: async (event) => {
		const user = requireUser(event);
		const token = tokenOf(event.url);
		const { view } = await look(token, user);
		if (view.kind === 'member') redirect(303, inMode(event.url, view.home));
		if (view.kind !== 'ready') return fail(400, { message: view.kind === 'refused' ? view.message : INVITE_REFUSED.unknown });
		// Used first, so that of two people with one link only one gets in.
		const used = await useInvite(token, user.id);
		if (!used.ok) return fail(409, { message: INVITE_REFUSED[used.reason] });
		const brand = await joinInvitedBrand(used.invite, user.id);
		if (!brand) return fail(410, { message: 'The brand of this invite no longer exists.' });
		redirect(303, inMode(event.url, `/b/${brand.slug}`));
	}
};
