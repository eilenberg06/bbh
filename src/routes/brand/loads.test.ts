// The brand page (and `brand.html`, made from it) shows the draft as the asker may see it: a planted
// competitor reaches members, never the public of a signed-off brand.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it, vi } from 'vitest';
import type { Draft } from '#lib/brand.ts';
import { inBrand } from '#lib/server/brands/test-support.ts';

const data = vi.hoisted(() => ({ dir: '' }));
vi.mock('$app/env/private', () => {
	data.dir = mkdtempSync(path.join(tmpdir(), 'bbh-brand-page-'));
	return { DATA_DIR: data.dir };
});

const { brandData, optionsData } = await import('./loads.server.ts');

afterAll(() => rmSync(data.dir, { recursive: true, force: true }));

const MARKER = 'MARKER-rival Hilti Fleet';

describe('the brand page', () => {
	const draft = JSON.parse(readFileSync('fixtures/fresh/draft.json', 'utf8')) as Draft;
	draft.strategy.competitors = [{ name: MARKER, colors: 'red', note: 'loud' }];
	draft.published = { at: '2026-11-01T00:00:00.000Z' };
	writeFileSync(path.join(data.dir, 'draft.json'), JSON.stringify(draft));
	const url = new URL('https://brand.example/brand');

	it('keeps the competitors for the brand\'s people and leaves them out for the public', async () => {
		const member = await inBrand(data.dir, () => brandData(url), { access: 'member' });
		expect(JSON.stringify(member.draft)).toContain(MARKER);
		const visitor = await inBrand(data.dir, () => brandData(url), { access: 'public' });
		expect(JSON.stringify(visitor.draft)).not.toContain(MARKER);
		const options = await inBrand(data.dir, () => optionsData(new URL('https://brand.example/brand/options/colors'), 'colors'), { access: 'public' });
		expect(JSON.stringify(options.draft)).not.toContain(MARKER);
	});
});
