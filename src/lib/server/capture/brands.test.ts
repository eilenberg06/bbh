// A capture belongs to one brand: its signed file links and its live events are not served under another.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { TEST_BRAND, enterBrand, inBrand } from '#lib/server/brands/test-support.ts';

vi.mock('$app/env/private', () => ({ MCP_KEY: 'test-key' }));

const { signedFileUrl, verifyFileUrl } = await import('./files.ts');
const { createRun, emit, readEvents } = await import('./runs.ts');

const here = mkdtempSync(path.join(tmpdir(), 'bbh-capture-a-'));
const there = mkdtempSync(path.join(tmpdir(), 'bbh-capture-b-'));
const other = { ...TEST_BRAND, id: 'other', slug: 'other' };
enterBrand(here);

afterAll(() => {
	rmSync(here, { recursive: true, force: true });
	rmSync(there, { recursive: true, force: true });
});

const parts = (url: string) => {
	const address = new URL(url);
	return { exp: address.searchParams.get('exp'), sig: address.searchParams.get('sig'), path: address.pathname };
};

describe('capture file links', () => {
	it("sit under the brand's address and open only for that brand", () => {
		const url = signedFileUrl('http://localhost:5173', 'site-1', 'design-system/README.md');
		const { exp, sig, path: pathname } = parts(url);
		expect(pathname).toBe('/b/test/capture/files/site-1/design-system/README.md');
		expect(verifyFileUrl('site-1', 'design-system/README.md', exp, sig)).toBe(true);
		expect(inBrand(there, () => verifyFileUrl('site-1', 'design-system/README.md', exp, sig), { brand: other })).toBe(false);
		expect(verifyFileUrl('site-1', 'design-system/tokens.json', exp, sig)).toBe(false);
	});
});

describe('live capture events', () => {
	it('are served to the brand that runs the capture, not to another', () => {
		const id = createRun({ url: 'https://example.com' });
		emit(id, { type: 'step', t: 1, id: 'open', label: 'Opening', status: 'active' });
		expect(readEvents(id).events).toHaveLength(1);
		expect(readEvents(id).live).toBeDefined();
		const elsewhere = inBrand(there, () => readEvents(id), { brand: other });
		expect(elsewhere.events).toEqual([]);
		expect(elsewhere.live).toBeUndefined();
	});

	it('gives two runs of the same site at the same moment two ids', () => {
		vi.useFakeTimers({ now: 1_800_000_000_000 });
		try {
			const a = createRun({ url: 'https://same.example' });
			const b = inBrand(there, () => createRun({ url: 'https://same.example' }), { brand: other });
			expect(a).not.toBe(b);
		} finally {
			vi.useRealTimers();
		}
	});
});
