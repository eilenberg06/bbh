import { error, fail, redirect } from '@sveltejs/kit';
import { QUOTA, looksLikeEmail, normalizeEmail } from '#lib/server/accounts/config.ts';
import { requireUser } from '#lib/server/accounts/guard.ts';
import { INVITE_DAYS, InviteLimitReached, createInvite, listInvites, revokeInvite, stateOf } from '#lib/server/accounts/invites.ts';
import { accountById } from '#lib/server/accounts/accounts.ts';
import { ago, inMode } from '#lib/server/accounts/pages.ts';
import { currentBrand, isMember } from '#lib/server/brands/context.ts';
import { changeSlug, mcpKeys, membersOf, removeMember, renewMcpKey, slugProblem, type McpKind } from '#lib/server/brands/registry.ts';
import { loadDraft } from '#lib/server/draft.ts';
import { brandAddress, mcpAddresses } from '#lib/components/front/addresses.ts';
import { slugFormProblem, tidySlug } from '#lib/components/front/slug.ts';
import { brandInviteLink, memberEmails } from '#lib/components/front/summary.server.ts';
import { modeOf } from '../account/forms.ts';
import type { Actions, PageServerLoad, RequestEvent } from './$types';

/**
 * A brand's team page, `/b/<slug>/team`, for its people and our team: who belongs to it, inviting
 * a colleague, the two MCP addresses (copy and renew), the brand's address (the slug) and whether
 * it is signed off and public. Every change is a form action that works without script.
 */

/** The hook lets only the brand's people and our team in; this makes sure for every action too. */
function insider(event: RequestEvent) {
	const user = requireUser(event);
	if (!isMember()) error(404, 'Not found');
	return { user, brand: currentBrand().brand };
}

const KINDS = ['edit', 'build'] as const;
const isKind = (value: unknown): value is McpKind => KINDS.includes(value as McpKind);

const text = (form: FormData, name: string, max = 300) => {
	const value = form.get(name);
	return typeof value === 'string' ? value.slice(0, max) : '';
};

export const load: PageServerLoad = async (event) => {
	const { user, brand } = insider(event);
	const now = Date.now();
	const [members, invites, keys, draft] = await Promise.all([memberEmails(brand.id), listInvites(), mcpKeys(brand.id), loadDraft()]);
	const open = invites.filter((invite) => invite.brand === brand.id && stateOf(invite, now) === 'open');
	return {
		user: { email: user.email, admin: user.admin },
		mode: modeOf(event.url),
		brand: {
			slug: brand.slug,
			name: draft?.name || brand.name || brand.slug,
			address: brandAddress(event.url.origin, brand.slug),
			formerSlugs: brand.formerSlugs,
			started: Boolean(draft),
			signedOff: draft?.published ? ago(draft.published.at, now) : null
		},
		members: members.map((member) => ({
			accountId: member.accountId,
			email: member.email,
			you: member.accountId === user.id,
			since: ago(member.addedAt, now),
			by: member.addedBy
		})),
		invites: await Promise.all(
			open.map(async (invite) => ({
				id: invite.id,
				email: invite.email ?? null,
				by: (await accountById(invite.createdBy))?.email ?? 'an account that is gone',
				made: ago(invite.createdAt, now),
				until: new Date(invite.expiresAt).toISOString().slice(0, 10)
			}))
		),
		mcp: mcpAddresses(event.url.origin, brand.slug, keys)
	};
};

export const actions: Actions = {
	/** Takes someone out of the brand. Never the last one: a brand without people could only be reached by our team. */
	remove: async (event) => {
		const { user, brand } = insider(event);
		const accountId = text(await event.request.formData(), 'account', 100);
		const members = await membersOf(brand.id);
		if (!members.some((member) => member.accountId === accountId))
			return fail(404, { action: 'remove' as const, message: 'That person no longer belongs to this brand.' });
		if (members.length <= 1)
			return fail(409, {
				action: 'remove' as const,
				message: 'The last person cannot be removed: a brand without people could only be opened by our team. Invite someone else first.'
			});
		await removeMember(brand.id, accountId);
		if (accountId === user.id && !user.admin) redirect(303, inMode(event.url, '/'));
		const email = (await accountById(accountId))?.email ?? 'That person';
		return { action: 'remove' as const, done: `${email} no longer belongs to this brand.` };
	},

	/** A new invite into this brand. Its link is in this answer only: the token is kept nowhere it could be read again. */
	invite: async (event) => {
		const { user, brand } = insider(event);
		const email = text(await event.request.formData(), 'email').trim();
		if (email && !looksLikeEmail(normalizeEmail(email)))
			return fail(400, {
				action: 'invite' as const,
				field: 'email' as const,
				message: 'Enter an email address, or leave it empty for a link anyone can use once.',
				email
			});
		let made: Awaited<ReturnType<typeof createInvite>>;
		try {
			// The brand's open invites are counted in the same step that adds this one. Our team has no limit.
			made = await createInvite({
				createdBy: user.id,
				email: email || undefined,
				brand: brand.id,
				...(user.admin ? {} : { openLimit: QUOTA.openInvitesPerBrand })
			});
		} catch (e) {
			if (!(e instanceof InviteLimitReached)) throw e;
			return fail(429, {
				action: 'invite' as const,
				field: 'email' as const,
				message: `This brand has ${e.limit} open invites, as many as it may. Withdraw some that are not needed before making another.`,
				email
			});
		}
		const { token, invite } = made;
		return { action: 'invite' as const, link: brandInviteLink(event.url.origin, token), for: invite.email ?? null, days: INVITE_DAYS };
	},

	revoke: async (event) => {
		const { brand } = insider(event);
		const id = text(await event.request.formData(), 'invite', 100);
		const invite = (await listInvites()).find((one) => one.id === id && one.brand === brand.id);
		if (!invite || !(await revokeInvite(invite.id)))
			return fail(404, { action: 'revoke' as const, message: 'That invite was already used or withdrawn.' });
		return { action: 'revoke' as const, done: 'The invite is withdrawn; its link no longer works.' };
	},

	/** A new MCP key. Asked twice: the first post only asks to confirm, because the old address stops at once. */
	renew: async (event) => {
		const { brand } = insider(event);
		const form = await event.request.formData();
		const kind = text(form, 'kind', 10);
		if (!isKind(kind)) return fail(400, { action: 'renew' as const, message: 'Choose which address to renew.' });
		if (text(form, 'confirm', 10) !== 'yes') return { action: 'renew' as const, confirm: kind };
		await renewMcpKey(brand.id, kind);
		return { action: 'renew' as const, renewed: kind };
	},

	/** A new address for the brand. The old one keeps working: it leads on to the new one. */
	slug: async (event) => {
		const { brand } = insider(event);
		const slug = tidySlug(text(await event.request.formData(), 'slug', 200));
		if (slug === brand.slug) return { action: 'slug' as const, done: 'That is the address already.' };
		const problem = slugFormProblem(slug) ?? (await slugProblem(brand.id, slug));
		if (problem) return fail(400, { action: 'slug' as const, field: 'slug' as const, message: problem, slug });
		const changed = await changeSlug(brand.id, slug);
		redirect(303, inMode(event.url, `/b/${changed.slug}/team?moved=1`));
	}
};
