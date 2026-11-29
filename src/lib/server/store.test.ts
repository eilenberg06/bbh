// The brand store: a damaged file is reported by its path, never parsed into nonsense or overwritten.
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { inBrand } from './brands/test-support.ts';
import { DamagedFile, readJson, writeJson } from './store.ts';

describe('store', () => {
	it('reads back what it wrote, and undefined for a missing file', async () => {
		const dir = await mkdtemp(path.join(tmpdir(), 'bbh-store-'));
		await inBrand(dir, async () => {
			await writeJson('draft.json', { name: 'Halde' });
			expect(await readJson('draft.json')).toEqual({ name: 'Halde' });
			expect(await readJson('board.json')).toBeUndefined();
		});
	});

	it('names the damaged file and leaves it as it is', async () => {
		const dir = await mkdtemp(path.join(tmpdir(), 'bbh-store-'));
		await writeFile(path.join(dir, 'draft.json'), '{"name": "Hal');
		await inBrand(dir, async () => {
			const failure = await readJson('draft.json').catch((e: unknown) => e);
			expect(failure).toBeInstanceOf(DamagedFile);
			expect((failure as DamagedFile).file).toBe(path.join(dir, 'draft.json'));
			expect((failure as Error).message).toContain(path.join(dir, 'draft.json'));
		});
		expect(await readFile(path.join(dir, 'draft.json'), 'utf8')).toBe('{"name": "Hal');
	});
});
