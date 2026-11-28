import { catchUpInvites } from '#lib/server/accounts/brand-invite.ts';
import { brandsOf, listBrands } from '#lib/server/brands/registry.ts';
import { memberEmails, summarizeAll } from '#lib/components/front/summary.server.ts';
import type { PageServerLoad } from './$types';
import { modeOf } from './account/forms.ts';

/**
 * The front door. Signed out: what this is and the way to sign in (accounts are by invitation).
 * Signed in: the person's brands as cards and the way to start a new one; for our team also every
 * brand with its people.
 */
export const load: PageServerLoad = async (event) => {
	const { locals, url } = event;
	const mode = modeOf(url);
	const user = locals.user;
	if (!user) return { mode, user: null, mine: [], all: null };
	// A sign-up that stopped between using a brand's invite and joining it is completed here.
	await catchUpInvites(user.id);
	const visit = { origin: url.origin, fetch: event.fetch };
	const mine = await summarizeAll(await brandsOf(user.id), { ...visit, access: 'member' });
	const all = user.admin
		? await Promise.all(
				(await summarizeAll(await listBrands(), { ...visit, access: 'admin' })).map(async (brand) => ({
					brand,
					members: (await memberEmails(brand.id)).map((member) => member.email)
				}))
			)
		: null;
	return { mode, user: { email: user.email, admin: user.admin }, mine, all };
};
