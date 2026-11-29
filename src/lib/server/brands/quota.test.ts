// The quotas through the form actions themselves, with every request sent at once: `/new` makes
// at most the brands one account may start, the team page holds at most the open invites a brand
// may have. Before the counts moved into the serialised writes, both let every request through.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it, vi } from 'vitest';

const data = vi.hoisted(() => ({ dir: '' }));
vi.mock('$app/env/private', () => {
	data.dir = mkdtempSync(path.join(tmpdir(), 'bbh-quota-'));
	return { DATA_DIR: data.dir };
});

const registry = await import('./registry.ts');
const { runInBrand } = await import('./context.ts');
const { listInvites, stateOf } = await import('#lib/server/accounts/invites.ts');
const { QUOTA } = await import('#lib/server/accounts/config.ts');
const newPage = await import('../../../routes/new/+page.server.ts');
const teamPage = await import('../../../routes/team/+page.server.ts');
afterAll(() => rmSync(data.dir, { recursive: true, force: true }));

const customer = { id: 'customer-1', email: 'customer@example.com', admin: false };

function post(address: string, fields: Record<string, string>) {
	const url = new URL(`http://brands.test${address}`);
	return { url, locals: { user: customer, session: null }, request: new Request(url, { method: 'POST', body: new URLSearchParams(fields) }) };
}

/** What an action ended in: a redirect, a refusal with its status, or an answer. */
async function outcome(run: () => unknown): Promise<string> {
	try {
		const result = (await run()) as { status?: number } | undefined;
		return result && typeof result === 'object' && 'status' in result ? `refused ${result.status}` : 'done';
	} catch (e) {
		const status = (e as { status?: number }).status;
		if (status === 303) return 'made';
		throw e;
	}
}

describe('the quotas, with every request sent at once', () => {
	it('/new makes no more brands than one account may start', async () => {
		const create = newPage.actions.create as unknown as (event: unknown) => unknown;
		const results = await Promise.all(
			Array.from({ length: 25 }, (_, i) => outcome(() => create(post('/new?/create', { name: `Race ${i}`, slug: '' }))))
		);
		expect(results.filter((one) => one === 'made')).toHaveLength(QUOTA.brandsPerAccount);
		expect(results.filter((one) => one === 'refused 429')).toHaveLength(25 - QUOTA.brandsPerAccount);
		expect((await registry.brandsOf(customer.id)).length).toBe(QUOTA.brandsPerAccount);
	});

	it('the team page holds no more open invites than a brand may have', async () => {
		const brand = (await registry.brandsOf(customer.id))[0];
		const invite = teamPage.actions.invite as unknown as (event: unknown) => unknown;
		const context = { brand, dir: registry.brandDir(brand.id), access: 'member' as const, user: customer, origin: 'http://brands.test', fetch };
		const results = await runInBrand(context, () =>
			Promise.all(Array.from({ length: 30 }, () => outcome(() => invite(post(`/b/${brand.slug}/team?/invite`, { email: '' })))))
		);
		expect(results.filter((one) => one === 'done')).toHaveLength(QUOTA.openInvitesPerBrand);
		expect(results.filter((one) => one === 'refused 429')).toHaveLength(30 - QUOTA.openInvitesPerBrand);
		const open = (await listInvites()).filter((one) => one.brand === brand.id && stateOf(one) === 'open');
		expect(open).toHaveLength(QUOTA.openInvitesPerBrand);
	});
});
