// The brand context: who sees it, what loses it, and what is kept per brand.
import { EventEmitter } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it, vi } from 'vitest';
import type { BrandMeta } from '#lib/brands.ts';

const data = vi.hoisted(() => ({ dir: '' }));
vi.mock('$app/env/private', () => {
	data.dir = mkdtempSync(path.join(tmpdir(), 'bbh-context-'));
	return { DATA_DIR: data.dir };
});

const { currentBrand, isMember, keepBrand, maybeBrand, perBrand, runInBrand } = await import('./context.ts');
const { testContext } = await import('./test-support.ts');
const store = await import('../store.ts');
const rootStore = await import('../root-store.ts');
const { dataPath } = await import('../files.ts');
const { brandPath, brandUrl } = await import('../links.ts');
const { announceChange, onAnyChange, onDraftChange } = await import('../draft.ts');

afterAll(() => rmSync(data.dir, { recursive: true, force: true }));

const meta = (id: string): BrandMeta => ({ id, slug: `${id}-slug`, name: id, formerSlugs: [], createdBy: 'x', createdAt: '2026-01-01' });
const brandA = () => testContext(path.join(data.dir, 'brands', 'a'), { brand: meta('a') });
const brandB = () => testContext(path.join(data.dir, 'brands', 'b'), { brand: meta('b'), access: 'member' });

describe('outside a brand', () => {
	it('the store, the files and the links throw instead of falling back to the data folder', async () => {
		expect(maybeBrand()).toBeUndefined();
		expect(() => currentBrand()).toThrow(/outside a brand/);
		await expect(store.read('draft.json')).rejects.toThrow(/outside a brand/);
		await expect(store.write('draft.json', '{}')).rejects.toThrow(/outside a brand/);
		expect(() => dataPath('sources')).toThrow(/outside a brand/);
		expect(() => brandUrl('http://x', '/kit')).toThrow(/outside a brand/);
		expect(isMember()).toBe(false);
	});

	it('the root store works on the data folder itself', async () => {
		await rootStore.write('accounts.json', '{"accounts":[]}');
		expect(await rootStore.read('accounts.json')).toBe('{"accounts":[]}');
	});
});

describe('inside a brand', () => {
	it("works on the brand's own folder, and two brands never see each other's files", async () => {
		await runInBrand(brandA(), () => store.writeJson('draft.json', { name: 'A' }));
		await runInBrand(brandB(), () => store.writeJson('draft.json', { name: 'B' }));
		expect(await runInBrand(brandA(), () => store.readJson('draft.json'))).toEqual({ name: 'A' });
		expect(await runInBrand(brandB(), () => store.readJson('draft.json'))).toEqual({ name: 'B' });
		expect(await rootStore.read('draft.json')).toBeUndefined();
		expect(runInBrand(brandB(), () => dataPath('sources', 's1'))).toBe(path.join(data.dir, 'brands', 'b', 'sources', 's1'));
	});

	it('puts the prefix into addresses', () => {
		expect(runInBrand(brandA(), () => brandPath('/kit'))).toBe('/b/a-slug/kit');
		expect(runInBrand(brandA(), () => brandUrl('https://studio.example', '/brand/export/theme.css'))).toBe(
			'https://studio.example/b/a-slug/brand/export/theme.css'
		);
	});

	it('survives awaits and timers', async () => {
		const seen = await runInBrand(brandA(), async () => {
			await new Promise((resolve) => setTimeout(resolve, 1));
			return new Promise<string>((resolve) => setTimeout(() => resolve(currentBrand().brand.id), 1));
		});
		expect(seen).toBe('a');
	});

	it("is lost in an emitter's listener unless the listener is wrapped with keepBrand", () => {
		const emitter = new EventEmitter();
		const seen: (string | undefined)[] = [];
		runInBrand(brandA(), () => emitter.on('x', () => seen.push(maybeBrand()?.brand.id)));
		runInBrand(brandB(), () => emitter.on('x', keepBrand(() => seen.push(maybeBrand()?.brand.id))));
		emitter.emit('x');
		expect(seen).toEqual([undefined, 'b']);
		const plain = () => 1;
		expect(keepBrand(plain)).toBe(plain);
	});

	it('says who may change the brand', () => {
		expect(runInBrand(brandA(), isMember)).toBe(true);
		expect(runInBrand(brandB(), isMember)).toBe(true);
		expect(runInBrand(testContext(undefined, { access: 'public' }), isMember)).toBe(false);
		expect(runInBrand(testContext(undefined, { access: 'mcp-edit' }), isMember)).toBe(false);
	});
});

describe('perBrand', () => {
	it('keeps one value per brand, made on first use', () => {
		let made = 0;
		const running = perBrand((brand) => ({ brand: brand.id, n: ++made }));
		expect(runInBrand(brandA(), running)).toEqual({ brand: 'a', n: 1 });
		expect(runInBrand(brandB(), running)).toEqual({ brand: 'b', n: 2 });
		expect(runInBrand(brandA(), running)).toBe(runInBrand(brandA(), running));
		expect(() => running()).toThrow(/outside a brand/);
	});
});

describe('change events', () => {
	it("reach the listeners of the brand that changed, and the ones that hear every brand", () => {
		const heard: string[] = [];
		const stopA = runInBrand(brandA(), () => onDraftChange(() => heard.push('A heard')));
		const stopB = runInBrand(brandB(), () => onDraftChange(() => heard.push('B heard')));
		const stopAny = onDraftChange(() => heard.push('any heard'));
		const stopIds = onAnyChange((id) => heard.push(`id ${id}`));
		runInBrand(brandA(), announceChange);
		expect(heard).toEqual(['A heard', 'any heard', 'id a']);
		heard.length = 0;
		runInBrand(brandB(), announceChange);
		expect(heard).toEqual(['B heard', 'any heard', 'id b']);
		for (const stop of [stopA, stopB, stopAny, stopIds]) stop();
		heard.length = 0;
		runInBrand(brandA(), announceChange);
		expect(heard).toEqual([]);
		expect(() => announceChange()).toThrow(/outside a brand/);
	});
});
