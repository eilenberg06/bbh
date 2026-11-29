// Upload links: signing, expiry, spending once, giving a link back, and which kind a dropped file becomes.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { TEST_BRAND, enterBrand, inBrand } from '#lib/server/brands/test-support.ts';

const data = vi.hoisted(() => ({ dir: '' }));
vi.mock('$app/env/private', () => {
	data.dir = mkdtempSync(path.join(tmpdir(), 'bbh-upload-links-'));
	return { MCP_KEY: 'test-key', DATA_DIR: data.dir };
});

const { checkUploadLink, claimUploadLink, fileSource, newUploadLink, settleUploadLink, typeOfName } = await import('./upload-links.ts');

enterBrand(data.dir);

afterAll(() => rmSync(data.dir, { recursive: true, force: true }));

const bytes = (text: string) => new TextEncoder().encode(text);
const source = (id: string) => ({ id, kind: 'pdf' as const, name: id, addedAt: '', status: 'queued' as const });

describe('upload links', () => {
	it("makes an address under the brand's /upload with a token that checks out", async () => {
		const link = newUploadLink('http://localhost:5173', 'logo');
		expect(link.url).toBe(`http://localhost:5173/b/test/upload/${link.token}`);
		expect(newUploadLink('').url).toMatch(/^\/b\/test\/upload\//);
		const state = await checkUploadLink(link.token);
		expect(state.state).toBe('open');
		expect(state.state !== 'invalid' && state.kind).toBe('logo');
		expect(link.exp - Date.now() / 1000).toBeGreaterThan(3500);
	});

	it('is refused under another brand', async () => {
		const { token } = newUploadLink('');
		const other = { ...TEST_BRAND, id: 'other', slug: 'other' };
		expect((await inBrand(data.dir, () => checkUploadLink(token), { brand: other })).state).toBe('invalid');
		expect((await inBrand(data.dir, () => claimUploadLink(token), { brand: other })).state).toBe('invalid');
		expect((await checkUploadLink(token)).state).toBe('open');
	});

	it('refuses a changed token', async () => {
		const { token } = newUploadLink('');
		const [nonce, exp, kind, sig] = token.split('.');
		for (const bad of [
			`${nonce}.${Number(exp) + 3600}.${kind}.${sig}`,
			`${nonce}.${exp}.logo.${sig}`,
			`${nonce}x.${exp}.${kind}.${sig}`,
			`${nonce}.${exp}.${kind}.${sig.slice(0, -2)}`,
			`${token}.extra`,
			'',
			'nonsense'
		])
			expect((await checkUploadLink(bad)).state).toBe('invalid');
	});

	it('says when a link has expired', async () => {
		vi.useFakeTimers({ now: Date.now() - 2 * 60 * 60 * 1000 });
		const { token } = newUploadLink('');
		vi.useRealTimers();
		expect((await checkUploadLink(token)).state).toBe('expired');
		expect((await claimUploadLink(token)).state).toBe('expired');
	});

	it('is spent by the first batch, and only one of two batches at once gets it', async () => {
		const { token } = newUploadLink('');
		const [first, second] = await Promise.all([claimUploadLink(token), claimUploadLink(token)]);
		expect([first.state, second.state].sort()).toEqual(['open', 'used']);
		const claimed = first.state === 'open' ? first : second;
		if (claimed.state !== 'open') throw new Error('unreachable');
		await settleUploadLink(claimed, [source('pdf-1'), source('pdf-2')]);
		const after = await checkUploadLink(token);
		expect(after.state).toBe('used');
		expect(after.state === 'used' && after.spent.sources).toEqual(['pdf-1', 'pdf-2']);
	});

	it('is given back when none of the files could be added', async () => {
		const { token } = newUploadLink('');
		const claimed = await claimUploadLink(token);
		if (claimed.state !== 'open') throw new Error('not open');
		await settleUploadLink(claimed, []);
		expect((await checkUploadLink(token)).state).toBe('open');
	});
});

describe('fileSource', () => {
	it('takes a file as the kind its type says', () => {
		expect(fileSource({ name: 'guide.pdf', type: 'application/pdf', bytes: bytes('%PDF') }).kind).toBe('pdf');
		expect(fileSource({ name: 'mark.svg', type: '', bytes: bytes('<svg/>') }).kind).toBe('logo');
		expect(fileSource({ name: 'Brand.woff2', type: '', bytes: bytes('wOF2') }).kind).toBe('font');
		expect(fileSource({ name: 'film.webm', type: 'video/webm', bytes: bytes('x') }).kind).toBe('video');
	});

	it('lets a picture be a logo and an SVG a picture, nothing else', () => {
		expect(fileSource({ name: 'logo.png', type: 'image/png', bytes: bytes('x') }, 'logo').kind).toBe('logo');
		expect(fileSource({ name: 'hero.svg', type: 'image/svg+xml', bytes: bytes('x') }, 'image').kind).toBe('image');
		expect(() => fileSource({ name: 'guide.pdf', type: 'application/pdf', bytes: bytes('x') }, 'font')).toThrow(/looks like a pdf/);
		expect(() => fileSource({ name: 'x.png', type: 'image/png', bytes: bytes('x') }, 'website')).toThrow();
		expect(() => fileSource({ name: 'x.png', type: 'image/png', bytes: bytes('x') }, 'nonsense' as never)).toThrow(/Unknown kind/);
	});

	it('keeps a text file as text, and refuses what it cannot read', () => {
		expect(fileSource({ name: 'about.md', type: 'text/markdown', bytes: bytes('# About us') })).toEqual({
			kind: 'text',
			text: '# About us',
			name: 'about.md'
		});
		expect(() => fileSource({ name: 'notes.txt', type: 'text/plain', bytes: new Uint8Array([0x41, 0, 0x42]) })).toThrow(/not a text file/);
		expect(() => fileSource({ name: 'deck.key', type: 'application/x-iwork-keynote-sffkey', bytes: bytes('x') })).toThrow(/cannot be read/);
	});

	it('guesses a media type from the name', () => {
		expect(typeOfName('Brand.WOFF2')).toBe('font/woff2');
		expect(typeOfName('README')).toBe('application/octet-stream');
	});
});
