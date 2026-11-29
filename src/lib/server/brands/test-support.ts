import { AsyncLocalStorage } from 'node:async_hooks';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { BrandMeta } from '#lib/brands.ts';
import { runInBrand, type BrandContext } from './context.ts';

/**
 * For unit tests only: the store, the files and the links work inside a brand, and a test that
 * calls them directly needs one. `inBrand(dir, fn)` runs `fn` in a brand whose folder is `dir`;
 * `enterBrand(dir)`, called once at the top of a test file (after its imports), puts all of the
 * file into it, `describe` bodies and tests included. The brand's slug is `test`, so its
 * addresses start with `/b/test`.
 */

export const TEST_BRAND: BrandMeta = { id: 'test', slug: 'test', name: 'Test', formerSlugs: [], createdBy: 'test', createdAt: '2026-01-01T00:00:00.000Z' };

/** A folder for tests that never touch the store and only need the brand's addresses. */
const UNUSED = path.join(tmpdir(), 'bbh-test-brand-unused');

export function testContext(dir = UNUSED, more: Partial<BrandContext> = {}): BrandContext {
	return { brand: TEST_BRAND, dir, access: 'admin', user: null, origin: 'http://brand.test', fetch: globalThis.fetch, ...more };
}

/** Runs `fn` inside the test brand, whose folder is `dir`. */
export const inBrand = <T>(dir: string, fn: () => T, more: Partial<BrandContext> = {}): T => runInBrand(testContext(dir, more), fn);

/**
 * Enters the test brand for the rest of what runs from here, awaits included (Node's
 * `enterWith`): at the top of a test file, every test of the file runs inside the brand.
 */
export function enterBrand(dir = UNUSED, more: Partial<BrandContext> = {}): void {
	const storage = (globalThis as { __bbhBrand?: AsyncLocalStorage<BrandContext> }).__bbhBrand;
	if (!storage) throw new Error('Import #lib/server/brands/context.ts before entering a brand.');
	storage.enterWith(testContext(dir, more));
}
