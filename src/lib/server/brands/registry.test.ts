// The registry of brands: the scan of the folders, slugs and former slugs, members, MCP keys,
// and the move of a data folder that holds one brand at its root.
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

const data = vi.hoisted(() => ({ dir: '' }));
vi.mock('$app/env/private', () => ({
	get DATA_DIR() {
		return data.dir;
	}
}));

const registry = await import('./registry.ts');
const made: string[] = [];

/** A fresh, empty data folder for each test, and a registry that has not read it yet. */
beforeEach(() => {
	data.dir = mkdtempSync(path.join(tmpdir(), 'bbh-registry-'));
	made.push(data.dir);
	registry.resetRegistry();
});
afterAll(() => made.forEach((dir) => rmSync(dir, { recursive: true, force: true })));

const metaOf = (id: string) => JSON.parse(readFileSync(path.join(data.dir, 'brands', id, 'meta.json'), 'utf8'));

describe('the scan', () => {
	it('adopts folders without meta.json, with the folder name as slug, and writes their meta', async () => {
		mkdirSync(path.join(data.dir, 'brands', 'demo'), { recursive: true });
		mkdirSync(path.join(data.dir, 'brands', 'other'), { recursive: true });
		const brands = await registry.listBrands();
		expect(brands.map((brand) => brand.slug).sort()).toEqual(['demo', 'other']);
		const meta = metaOf('demo');
		expect(meta).toMatchObject({ id: 'demo', slug: 'demo', name: 'demo', formerSlugs: [], createdBy: 'folder', members: [] });
		expect(meta.mcp.edit).toHaveLength(32);
		expect(meta.mcp.build).not.toBe(meta.mcp.edit);
	});

	it('reads what meta.json says, and gives a clashing slug a number', async () => {
		const at = (id: string, meta: object) => {
			mkdirSync(path.join(data.dir, 'brands', id), { recursive: true });
			writeFileSync(path.join(data.dir, 'brands', id, 'meta.json'), JSON.stringify(meta));
		};
		at('first', { id: 'first', slug: 'shared', formerSlugs: ['old'], createdBy: 'acc-1', createdAt: '2026-01-01', members: [{ accountId: 'acc-1', addedAt: '2026-01-01' }], mcp: { edit: 'e'.repeat(32), build: 'b'.repeat(32) } });
		at('second', { id: 'second', slug: 'shared', formerSlugs: [], createdBy: 'acc-2', createdAt: '2026-02-01', members: [], mcp: { edit: 'f'.repeat(32), build: 'c'.repeat(32) } });
		expect((await registry.brandBySlug('shared'))?.brand.id).toBe('first');
		expect((await registry.brandBySlug('shared-2'))?.brand.id).toBe('second');
		expect(metaOf('second').slug).toBe('shared-2');
		expect(await registry.brandBySlug('old')).toMatchObject({ brand: { id: 'first' }, current: false });
		expect(await registry.isMemberOf('first', 'acc-1')).toBe(true);
		expect((await registry.brandOfMcpKey('e'.repeat(32)))?.brand.id).toBe('first');
	});

	it('names a folder without meta.json after its draft, else after the folder', async () => {
		mkdirSync(path.join(data.dir, 'brands', 'seeded'), { recursive: true });
		writeFileSync(path.join(data.dir, 'brands', 'seeded', 'draft.json'), JSON.stringify({ name: 'Lumen & Rye' }));
		expect((await registry.brandById('seeded'))?.name).toBe('Lumen & Rye');
		expect(metaOf('seeded').name).toBe('Lumen & Rye');
	});

	it('keeps a damaged meta.json aside and marks the brand, instead of writing over it quietly', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		mkdirSync(path.join(data.dir, 'brands', 'broken'), { recursive: true });
		writeFileSync(path.join(data.dir, 'brands', 'broken', 'meta.json'), '{"members": [');
		const brand = await registry.brandById('broken');
		expect(brand?.damaged).toMatch(/^meta\.json\.damaged-/);
		expect(readFileSync(path.join(data.dir, 'brands', 'broken', brand!.damaged!), 'utf8')).toBe('{"members": [');
		expect(metaOf('broken').damaged).toBe(brand?.damaged);
		// Once its people are invited again the mark goes.
		await registry.addMember('broken', 'acc-1');
		expect((await registry.brandById('broken'))?.damaged).toBeUndefined();
	});

	it('is empty for an empty data folder', async () => {
		expect(await registry.listBrands()).toEqual([]);
		expect(await registry.brandBySlug('demo')).toBeUndefined();
	});
});

describe('brands, slugs and members', () => {
	it('makes a brand from a name, with its maker as member, and numbers a second one', async () => {
		const one = await registry.createBrand({ name: 'Lumen & Rye', createdBy: 'acc-1' });
		const two = await registry.createBrand({ name: 'Lumen and Rye!', createdBy: 'acc-2' });
		const three = await registry.createBrand({ name: 'lumen-rye', createdBy: 'acc-2' });
		expect([one.slug, two.slug, three.slug]).toEqual(['lumen-rye', 'lumen-and-rye', 'lumen-rye-2']);
		expect(one.id).toBe('lumen-rye');
		expect(existsSync(path.join(data.dir, 'brands', 'lumen-rye-2', 'meta.json'))).toBe(true);
		expect(await registry.membersOf(one.id)).toMatchObject([{ accountId: 'acc-1' }]);
		expect((await registry.brandsOf('acc-2')).map((brand) => brand.id)).toEqual(['lumen-and-rye', 'lumen-rye-2']);
	});

	it('holds the limit of brands per account when they are asked for all at once', async () => {
		const tries = await Promise.allSettled(
			Array.from({ length: 25 }, (_, i) => registry.createBrand({ name: `Race ${i}`, createdBy: 'racer', limit: 10 }))
		);
		expect(tries.filter((one) => one.status === 'fulfilled')).toHaveLength(10);
		expect(tries.filter((one) => one.status === 'rejected').every((one) => (one as PromiseRejectedResult).reason instanceof registry.BrandLimitReached)).toBe(true);
		expect((await registry.listBrands()).filter((brand) => brand.createdBy === 'racer')).toHaveLength(10);
		// Without a limit (our team) nothing is refused.
		await registry.createBrand({ name: 'Team spare', createdBy: 'racer' });
		expect((await registry.listBrands()).filter((brand) => brand.createdBy === 'racer')).toHaveLength(11);
	});

	it('keeps the name typed at creation, with the slug asked for', async () => {
		const made = await registry.createBrand({ name: '  Café Nordlicht  ', slug: 'nordlicht', createdBy: 'acc-1' });
		expect(made).toMatchObject({ id: 'nordlicht', slug: 'nordlicht', name: 'Café Nordlicht' });
		expect(metaOf('nordlicht').name).toBe('Café Nordlicht');
		expect((await registry.createBrand({ name: 'Nordlicht', slug: 'nordlicht', createdBy: 'acc-2' })).slug).toBe('nordlicht-2');
		registry.resetRegistry();
		expect((await registry.brandById('nordlicht'))?.name).toBe('Café Nordlicht');
	});

	it('changes a slug, keeps the old one for this brand only, and never hands it out again', async () => {
		const brand = await registry.createBrand({ name: 'Halde', createdBy: 'acc-1' });
		await registry.changeSlug(brand.id, 'halde-studio');
		expect(await registry.brandBySlug('halde-studio')).toMatchObject({ brand: { id: 'halde', slug: 'halde-studio' }, current: true });
		expect(await registry.brandBySlug('halde')).toMatchObject({ brand: { id: 'halde' }, current: false });
		expect((await registry.brandById('halde'))?.formerSlugs).toEqual(['halde']);
		expect(await registry.slugProblem('another', 'halde')).toMatch(/has or had/);
		await expect(registry.changeSlug(brand.id, 'Not A Slug')).rejects.toThrow(/lower-case/);
		const next = await registry.createBrand({ name: 'Halde', createdBy: 'acc-2' });
		expect(next.slug).toBe('halde-2');
		// Going back to a former slug of its own is fine.
		await registry.changeSlug(brand.id, 'halde');
		expect((await registry.brandById('halde'))?.formerSlugs).toEqual(['halde-studio']);
		// It survives a fresh scan: meta.json is the truth.
		registry.resetRegistry();
		expect(await registry.brandBySlug('halde-studio')).toMatchObject({ brand: { id: 'halde' }, current: false });
	});

	it('adds and removes members', async () => {
		const brand = await registry.createBrand({ name: 'Halde', createdBy: 'acc-1' });
		await registry.addMember(brand.id, 'acc-2', 'acc-1');
		await registry.addMember(brand.id, 'acc-2', 'acc-1');
		expect((await registry.membersOf(brand.id)).map((member) => member.accountId)).toEqual(['acc-1', 'acc-2']);
		expect(await registry.isMemberOf(brand.id, 'acc-2')).toBe(true);
		await registry.removeMember(brand.id, 'acc-1');
		expect(await registry.isMemberOf(brand.id, 'acc-1')).toBe(false);
		expect(await registry.brandsOf('acc-1')).toEqual([]);
		registry.resetRegistry();
		expect((await registry.membersOf(brand.id)).map((member) => member.accountId)).toEqual(['acc-2']);
	});
});

describe('MCP keys', () => {
	it('finds the brand by its key alone, tells the two keys apart, and a renewed key stops the old one', async () => {
		const halde = await registry.createBrand({ name: 'Halde', createdBy: 'acc-1' });
		const other = await registry.createBrand({ name: 'Other', createdBy: 'acc-1' });
		const keys = await registry.mcpKeys(halde.id);
		expect(await registry.brandOfMcpKey(keys.edit)).toMatchObject({ brand: { id: 'halde' }, kind: 'edit' });
		expect(await registry.brandOfMcpKey(keys.build)).toMatchObject({ brand: { id: 'halde' }, kind: 'build' });
		expect((await registry.brandOfMcpKey((await registry.mcpKeys(other.id)).edit))?.brand.id).toBe('other');
		expect(await registry.brandOfMcpKey('nope')).toBeUndefined();
		const renewed = await registry.renewMcpKey(halde.id, 'edit');
		expect(renewed).not.toBe(keys.edit);
		expect(await registry.brandOfMcpKey(keys.edit)).toBeUndefined();
		expect(await registry.brandOfMcpKey(renewed)).toMatchObject({ brand: { id: 'halde' }, kind: 'edit' });
		expect(await registry.brandOfMcpKey(keys.build)).toMatchObject({ kind: 'build' });
		// The key still works after the slug changed.
		await registry.changeSlug(halde.id, 'halde-new');
		expect((await registry.brandOfMcpKey(renewed))?.brand.slug).toBe('halde-new');
		registry.resetRegistry();
		expect((await registry.brandOfMcpKey(renewed))?.brand.id).toBe('halde');
	});
});

describe('migrateRootBrand', () => {
	it('moves a brand that lies at the root into a folder named after it, and leaves the accounts', async () => {
		cpSync('fixtures/fresh', data.dir, { recursive: true });
		writeFileSync(path.join(data.dir, 'accounts.json'), '{"accounts":[]}');
		writeFileSync(path.join(data.dir, 'sessions.json'), '{"sessions":[]}');
		expect(await registry.migrateRootBrand()).toBe('halde');
		expect(readdirSync(data.dir).sort()).toEqual(['accounts.json', 'brands', 'sessions.json']);
		expect(readdirSync(path.join(data.dir, 'brands', 'halde')).sort()).toEqual(['board.json', 'draft.json', 'logo-1.svg', 'meta.json']);
		expect(await registry.brandBySlug('halde')).toMatchObject({ brand: { id: 'halde', createdBy: 'migration' }, current: true });
		expect(await registry.membersOf('halde')).toEqual([]);
		expect(await registry.migrateRootBrand()).toBeUndefined();
	});

	it('names a brand without a draft "brand", and does not overwrite a folder of that name', async () => {
		cpSync('fixtures/existing', data.dir, { recursive: true });
		mkdirSync(path.join(data.dir, 'brands', 'brand'), { recursive: true });
		expect(await registry.migrateRootBrand()).toBe('brand-2');
		expect(readdirSync(path.join(data.dir, 'brands', 'brand-2')).sort()).toEqual(['captures', 'meta.json', 'sources', 'sources.json']);
	});

	it('does nothing for a data folder without a brand at its root', async () => {
		writeFileSync(path.join(data.dir, 'accounts.json'), '{}');
		expect(await registry.migrateRootBrand()).toBeUndefined();
		expect(readdirSync(data.dir)).toEqual(['accounts.json']);
	});
});
