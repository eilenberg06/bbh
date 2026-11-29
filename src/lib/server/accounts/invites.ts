import { createHash, randomBytes } from 'node:crypto';
import { normalizeEmail } from './config.ts';
import { JsonFile } from './json-file.ts';

/**
 * Invitations: accounts are by invite only. An invite is a link `/signup?invite=<token>`; the token
 * is random, stored only as its hash, lasts 14 days, can be used once and can be withdrawn. It may
 * be bound to one email address, and it may carry a `brand` value that is only stored and handed
 * back here: the brands package acts on it after the sign-up.
 *
 * Our team makes invites in /admin; a brand's members will make them for colleagues through
 * `createInvite`. The one way in without an invite is an email on `ADMIN_EMAILS` (see `flow.ts`).
 */

export const INVITE_DAYS = 14;
const DAY_MS = 24 * 60 * 60 * 1000;
const INVITE_MS = INVITE_DAYS * DAY_MS;

export type Invite = {
	id: string;
	tokenHash: string;
	/** The account that made it. */
	createdBy: string;
	createdAt: number;
	expiresAt: number;
	/** Only this email may use it, when set (lower case). */
	email?: string;
	/** Stored and handed back as it is; the brands package says what it means. */
	brand?: string;
	usedAt?: number;
	usedBy?: string;
	/**
	 * When the brand of a used invite made its account a member. Noted so the catch-up for a
	 * sign-up that stopped halfway (`brand-invite.ts`) acts only once: someone removed from the
	 * brand, or who left it, must not be added back by the invite they once came with.
	 */
	joinedAt?: number;
	/** Set when the invite made a new account (not when someone with an account joined with it), for the daily limit. */
	newAccount?: true;
	revokedAt?: number;
};

export type InviteState = 'open' | 'used' | 'expired' | 'revoked';
/** `minted`: the invite's maker has brought in as many new accounts today as one account may. */
export type InviteRefusal = 'unknown' | Exclude<InviteState, 'open'> | 'minted';
export type InviteCheck = { ok: true; invite: Invite } | { ok: false; reason: InviteRefusal };

type Invites = { invites: Invite[] };
export const invitesFile = new JsonFile<Invites>('invites.json', () => ({ invites: [] }));

const hashToken = (token: string) => createHash('sha256').update(token).digest('base64url');

export function stateOf(invite: Invite, now = Date.now()): InviteState {
	if (invite.revokedAt) return 'revoked';
	if (invite.usedAt) return 'used';
	if (invite.expiresAt <= now) return 'expired';
	return 'open';
}

/** The address of an invite, for the person who made it to send on. */
export const inviteLink = (origin: string, token: string) => `${origin}/signup?invite=${encodeURIComponent(token)}`;

/**
 * Makes an invite. The token is returned this once and exists nowhere else afterwards: show the
 * link to the person who made it, and do not store it.
 */
/** `createInvite` with an `openLimit` the brand has reached: it holds that many open invites already. */
export class InviteLimitReached extends Error {
	constructor(readonly limit: number) {
		super(`This brand has ${limit} open invites already.`);
	}
}

/**
 * `openLimit`: how many open invites the brand may hold, counted in the same step that adds this
 * one, so invites asked for at once cannot pass it together (throws `InviteLimitReached`).
 */
export async function createInvite(input: {
	createdBy: string;
	email?: string;
	brand?: string;
	openLimit?: number;
}): Promise<{ token: string; invite: Invite }> {
	const token = randomBytes(24).toString('base64url');
	const now = Date.now();
	const invite: Invite = {
		id: randomBytes(9).toString('base64url'),
		tokenHash: hashToken(token),
		createdBy: input.createdBy,
		createdAt: now,
		expiresAt: now + INVITE_MS,
		...(input.email?.trim() ? { email: normalizeEmail(input.email) } : {}),
		...(input.brand !== undefined ? { brand: input.brand } : {})
	};
	await invitesFile.update((all) => {
		if (input.openLimit !== undefined) {
			const open = all.invites.filter((one) => one.brand === input.brand && stateOf(one, now) === 'open').length;
			if (open >= input.openLimit) throw new InviteLimitReached(input.openLimit);
		}
		all.invites.push(invite);
	});
	return { token, invite };
}

function find(all: Invites, token: string | null | undefined): Invite | undefined {
	if (!token || token.length > 100) return undefined;
	const tokenHash = hashToken(token);
	return all.invites.find((invite) => invite.tokenHash === tokenHash);
}

function check(invite: Invite | undefined, now: number): InviteCheck {
	if (!invite) return { ok: false, reason: 'unknown' };
	const state = stateOf(invite, now);
	return state === 'open' ? { ok: true, invite } : { ok: false, reason: state };
}

/** Whether a token is an invite that can still be used, without using it. */
export async function readInvite(token: string | null | undefined): Promise<InviteCheck> {
	return check(find(await invitesFile.read(), token), Date.now());
}

/**
 * Uses an invite for an account, once: of two sign-ups with one link at the same moment, only one
 * gets it. Returns the invite (with its `brand`) on success.
 */
export async function useInvite(token: string, accountId: string, options: { newAccount?: { perDay?: number } } = {}): Promise<InviteCheck> {
	const now = Date.now();
	return invitesFile.update((all): InviteCheck => {
		const found = find(all, token);
		const checked = check(found, now);
		if (!checked.ok) return checked;
		const limit = options.newAccount?.perDay;
		// Counted in the same step that uses the invite: sign-ups sent at once cannot pass the limit together.
		if (limit !== undefined) {
			const today = all.invites.filter(
				(one) => one.createdBy === checked.invite.createdBy && one.newAccount && (one.usedAt ?? 0) > now - DAY_MS
			).length;
			if (today >= limit) return { ok: false, reason: 'minted' };
		}
		Object.assign(checked.invite, { usedAt: now, usedBy: accountId, ...(options.newAccount ? { newAccount: true } : {}) });
		return { ok: true, invite: { ...checked.invite } };
	});
}

/** Gives a used invite back, when the account it was used for could not be made after all. */
export async function releaseInvite(token: string, accountId: string): Promise<void> {
	await invitesFile.update((all) => {
		const found = find(all, token);
		if (found?.usedBy === accountId) {
			delete found.usedAt;
			delete found.usedBy;
			delete found.newAccount;
		}
	});
}

/** Notes that a used invite has made its account a member of its brand (see `joinedAt`). */
export async function noteJoined(id: string): Promise<void> {
	await invitesFile.update((all) => {
		const found = all.invites.find((invite) => invite.id === id);
		if (found?.usedAt && !found.joinedAt) found.joinedAt = Date.now();
	});
}

/** Withdraws an invite that is still open. Returns false if there is none by that id, or it was already used. */
export async function revokeInvite(id: string): Promise<boolean> {
	return invitesFile.update((all) => {
		const found = all.invites.find((invite) => invite.id === id);
		if (!found || found.usedAt || found.revokedAt) return false;
		found.revokedAt = Date.now();
		return true;
	});
}

/** All invites, newest first. */
export async function listInvites(): Promise<Invite[]> {
	// Reversed first, so invites made in the same millisecond still list the newest first.
	return [...(await invitesFile.read()).invites].reverse().sort((a, b) => b.createdAt - a.createdAt);
}

/** The invites an account signed up with (normally one), so the brands package can read their `brand`. */
export async function invitesUsedBy(accountId: string): Promise<Invite[]> {
	return (await invitesFile.read()).invites.filter((invite) => invite.usedBy === accountId);
}

/** What the sign-up page says about an invite that cannot be used. None of it tells whether an email has an account. */
export const INVITE_REFUSED: Record<InviteRefusal | 'missing', string> = {
	missing: 'Accounts here are by invitation. Ask the person who works with you on a brand, or our team, to send you an invite link.',
	unknown: 'This invite link is not valid. Check that you copied all of it, or ask for a new one.',
	expired: `This invite has run out (invites last ${INVITE_DAYS} days). Ask for a new one.`,
	used: 'This invite has already been used. If you used it, sign in instead.',
	revoked: 'This invite was withdrawn. Ask for a new one.',
	minted: 'The person who invited you has brought in as many new accounts today as one account may. Try again tomorrow, or ask our team.'
};
