// Invites that carry a brand: signing up with one makes the new account a member and lands it in
// the brand; a sign-up that stopped before joining is caught up; an invite without a brand, or
// into a brand that is gone, adds nothing.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it, vi } from 'vitest';

const env = vi.hoisted(
	() =>
		Object.fromEntries(
			['DATA_DIR', 'ADMIN_EMAILS', 'VONAGE_API_KEY', 'VONAGE_API_SECRET', 'VONAGE_CHANNEL', 'VONAGE_WHATSAPP_FROM', 'VONAGE_BASE_URL'].map(
				(name) => [name, undefined]
			)
		) as Record<string, string | undefined>
);
vi.mock('$app/env/private', () => {
	env.DATA_DIR = mkdtempSync(path.join(tmpdir(), 'bbh-brand-invite-'));
	return env;
});

const flow = await import('./flow.ts');
const invites = await import('./invites.ts');
const { findAccount } = await import('./accounts.ts');
const registry = await import('#lib/server/brands/registry.ts');
const { catchUpInvites, joinInvitedBrand } = await import('./brand-invite.ts');

afterAll(() => rmSync(env.DATA_DIR!, { recursive: true, force: true }));

let address = 0;
const who = () => ({ address: `203.0.113.${address++}`, device: 'Firefox on Linux' });
const PASSWORD = 'a long enough password';

describe('an invite into a brand', () => {
	it('makes the new account a member and sends it to the brand', async () => {
		const brand = await registry.createBrand({ name: 'Lumen Rye', createdBy: 'owner' });
		const { token } = await invites.createInvite({ createdBy: 'owner', brand: brand.id });
		const outcome = await flow.signUp('colleague@example.com', PASSWORD, '/', who(), token);
		expect(outcome).toMatchObject({ kind: 'signed-in', next: '/b/lumen-rye' });
		const account = (await findAccount('colleague@example.com'))!;
		expect(await registry.isMemberOf(brand.id, account.id)).toBe(true);
		expect((await registry.membersOf(brand.id)).find((member) => member.accountId === account.id)?.addedBy).toBe('owner');
	});

	it('still leads to the brand after its slug changed', async () => {
		const brand = await registry.createBrand({ name: 'Halde', createdBy: 'owner' });
		const { token } = await invites.createInvite({ createdBy: 'owner', brand: brand.id });
		await registry.changeSlug(brand.id, 'halde-studio');
		expect(await flow.signUp('late@example.com', PASSWORD, '/', who(), token)).toMatchObject({ next: '/b/halde-studio' });
	});

	it('leaves an invite without a brand as it was: on to `next`, no membership', async () => {
		const { token } = await invites.createInvite({ createdBy: 'team' });
		expect(await flow.signUp('plain@example.com', PASSWORD, '/new', who(), token)).toMatchObject({ kind: 'signed-in', next: '/new' });
		const account = (await findAccount('plain@example.com'))!;
		expect(await registry.brandsOf(account.id)).toEqual([]);
	});

	it('adds nothing for a brand that does not exist', async () => {
		expect(await joinInvitedBrand({ id: 'none', brand: 'gone', createdBy: 'owner' }, 'someone')).toBeUndefined();
		expect(await joinInvitedBrand({ id: 'none', createdBy: 'owner' }, 'someone')).toBeUndefined();
	});

	it('catches up an invite that was used but did not make its account a member', async () => {
		const brand = await registry.createBrand({ name: 'Ostwind', createdBy: 'owner' });
		const { token } = await invites.createInvite({ createdBy: 'owner', brand: brand.id });
		expect((await invites.useInvite(token, 'acct-halfway')).ok).toBe(true);
		expect(await registry.isMemberOf(brand.id, 'acct-halfway')).toBe(false);
		expect((await catchUpInvites('acct-halfway')).map((joined) => joined.id)).toEqual([brand.id]);
		expect(await registry.isMemberOf(brand.id, 'acct-halfway')).toBe(true);
		// Once a member, there is nothing more to catch up.
		expect(await catchUpInvites('acct-halfway')).toEqual([]);
	});

	it('never brings back someone who was removed, or who left, after joining by invite', async () => {
		const brand = await registry.createBrand({ name: 'Nordlicht', createdBy: 'owner' });
		const { token } = await invites.createInvite({ createdBy: 'owner', brand: brand.id });
		await flow.signUp('removed@example.com', PASSWORD, '/', who(), token);
		const account = (await findAccount('removed@example.com'))!;
		expect(await registry.isMemberOf(brand.id, account.id)).toBe(true);
		await registry.removeMember(brand.id, account.id);
		expect(await catchUpInvites(account.id)).toEqual([]);
		expect(await registry.isMemberOf(brand.id, account.id)).toBe(false);
	});

	it('does not catch up an invite used long ago, from before joining was noted on the invite', async () => {
		const brand = await registry.createBrand({ name: 'Altbau', createdBy: 'owner' });
		const { token } = await invites.createInvite({ createdBy: 'owner', brand: brand.id });
		expect((await invites.useInvite(token, 'acct-old')).ok).toBe(true);
		await invites.invitesFile.update((all) => {
			const used = all.invites.find((invite) => invite.usedBy === 'acct-old')!;
			used.usedAt = Date.now() - 2 * 24 * 60 * 60 * 1000;
		});
		expect(await catchUpInvites('acct-old')).toEqual([]);
		expect(await registry.isMemberOf(brand.id, 'acct-old')).toBe(false);
	});
});
