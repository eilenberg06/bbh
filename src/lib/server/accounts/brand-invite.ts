import type { BrandMeta } from '#lib/brands.ts';
import { addMember, brandById, isMemberOf } from '#lib/server/brands/registry.ts';
import { invitesUsedBy, type Invite } from './invites.ts';

/**
 * What an invite that carries a brand does once it is used: the account becomes one of the
 * brand's people. An invite's `brand` is the brand's id (its folder), which never changes, so an
 * invite still leads to the right brand after its slug changed. A brand that no longer exists is
 * skipped; the account itself stays.
 */

/** Adds the account to the invite's brand. Returns the brand, or undefined when the invite carries none (or it is gone). */
export async function joinInvitedBrand(invite: Pick<Invite, 'brand' | 'createdBy'>, accountId: string): Promise<BrandMeta | undefined> {
	if (!invite.brand) return undefined;
	const brand = await brandById(invite.brand).catch(() => undefined);
	if (!brand) return undefined;
	await addMember(brand.id, accountId, invite.createdBy);
	return brand;
}

/**
 * Makes sure every brand invite this account used has made it a member: membership is added when
 * the invite is used, and this repairs a sign-up that stopped in between. Returns the brands it
 * had to add the account to.
 */
export async function catchUpInvites(accountId: string): Promise<BrandMeta[]> {
	const joined: BrandMeta[] = [];
	for (const invite of await invitesUsedBy(accountId)) {
		if (!invite.brand || (await isMemberOf(invite.brand, accountId))) continue;
		const brand = await joinInvitedBrand(invite, accountId);
		if (brand) joined.push(brand);
	}
	return joined;
}
