import type { BrandMeta } from '#lib/brands.ts';
import { addMember, brandById, isMemberOf } from '#lib/server/brands/registry.ts';
import { invitesUsedBy, noteJoined, type Invite } from './invites.ts';

/**
 * What an invite that carries a brand does once it is used: the account becomes one of the
 * brand's people. An invite's `brand` is the brand's id (its folder), which never changes, so an
 * invite still leads to the right brand after its slug changed. A brand that no longer exists is
 * skipped; the account itself stays.
 */

/** How long after an invite was used a missing membership is still made up for (`catchUpInvites`). */
const CATCH_UP_MS = 24 * 60 * 60 * 1000;

/**
 * Adds the account to the invite's brand and notes on the invite that it did. Returns the brand,
 * or undefined when the invite carries none (or it is gone).
 */
export async function joinInvitedBrand(invite: Pick<Invite, 'id' | 'brand' | 'createdBy'>, accountId: string): Promise<BrandMeta | undefined> {
	if (!invite.brand) return undefined;
	const brand = await brandById(invite.brand).catch(() => undefined);
	if (!brand) return undefined;
	await addMember(brand.id, accountId, invite.createdBy);
	await noteJoined(invite.id);
	return brand;
}

/**
 * Makes up for a sign-up that stopped between using a brand's invite and adding the membership
 * (the two are separate writes). Only an invite that never made its account a member counts, and
 * only for a day after it was used: someone removed from a brand, or who left it, stays out.
 * Returns the brands it had to add the account to.
 */
export async function catchUpInvites(accountId: string, now = Date.now()): Promise<BrandMeta[]> {
	const joined: BrandMeta[] = [];
	for (const invite of await invitesUsedBy(accountId)) {
		if (!invite.brand || invite.joinedAt || !invite.usedAt || now - invite.usedAt > CATCH_UP_MS) continue;
		if (await isMemberOf(invite.brand, accountId)) {
			await noteJoined(invite.id);
			continue;
		}
		const brand = await joinInvitedBrand(invite, accountId);
		if (brand) joined.push(brand);
	}
	return joined;
}
