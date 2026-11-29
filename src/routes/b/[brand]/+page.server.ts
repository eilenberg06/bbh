import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { error, redirect } from '@sveltejs/kit';
import { SLUG } from '#lib/brands.ts';
import { catchUpInvites } from '#lib/server/accounts/brand-invite.ts';
import { signInAddress } from '#lib/server/accounts/guard.ts';
import { inMode } from '#lib/server/accounts/pages.ts';
import { brandBySlug, brandDir, isMemberOf } from '#lib/server/brands/registry.ts';
import type { PageServerLoad } from './$types';

/**
 * A brand's own address, `/b/<slug>`, the one people pass around. Its people and our team go on
 * to the studio (or its start page while it is empty), everyone else to the brand kit once the
 * brand is signed off. Otherwise as for any page of a brand: someone signed out is asked to sign
 * in, someone signed in learns nothing (404).
 * A former slug leads on to the brand's address now, for those who may open it. Nothing is shown here itself.
 */

/** Whether the brand was started (it has a draft) and whether it is signed off. */
async function stateOf(id: string): Promise<{ started: boolean; published: boolean }> {
	try {
		const draft = JSON.parse(await readFile(path.join(brandDir(id), 'draft.json'), 'utf8')) as { published?: unknown };
		return { started: true, published: Boolean(draft.published) };
	} catch {
		return { started: false, published: false };
	}
}

export const load: PageServerLoad = async ({ params, locals, url }) => {
	const slug = params.brand;
	const named = SLUG.test(slug) ? await brandBySlug(slug) : undefined;
	const user = locals.user;
	if (!named) {
		if (!user) redirect(303, signInAddress(url.pathname));
		error(404, 'Not found');
	}
	const { brand } = named;
	const home = `/b/${brand.slug}`;
	let member = user ? user.admin || (await isMemberOf(brand.id, user.id)) : false;
	// Membership is added when an invite is used; this catches up a sign-up that stopped in between.
	if (user && !member) member = (await catchUpInvites(user.id)).some((joined) => joined.id === brand.id);
	const state = await stateOf(brand.id);
	// A former slug leads on only for someone who may open the brand; to anyone else it is a slug like any unknown one.
	if (!named.current) {
		if (member || state.published) redirect(308, `${home}${url.search}`);
		if (!user) redirect(303, signInAddress(url.pathname));
		error(404, 'Not found');
	}
	// A brand nobody has started yet opens at its start page, where the two ways in are; a started one in the guide, the default way to work on it (the studio is one link away).
	if (member) redirect(303, inMode(url, `${home}${state.started ? '/guide' : '/start'}`));
	if (state.published) redirect(303, inMode(url, `${home}/kit`));
	if (!user) redirect(303, signInAddress(home));
	error(404, 'Not found');
};
