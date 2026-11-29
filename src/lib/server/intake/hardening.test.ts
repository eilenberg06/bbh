// What hostile or odd material must not do to the readers: text in other encodings, a picture too
// large to decode, an SVG that names files on the server, an upload named like a reader's own
// file, an address inside a private network, numbers taken for colours.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createCanvas } from '@napi-rs/canvas';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { enterBrand } from '#lib/server/brands/test-support.ts';

const data = vi.hoisted(() => ({ dir: '' }));
vi.mock('$app/env/private', async (original) => {
	data.dir = mkdtempSync(path.join(tmpdir(), 'bbh-intake-hardening-'));
	return { ...(await original<Record<string, unknown>>()), MCP_KEY: 'test-key', DATA_DIR: data.dir };
});

const { decodeText } = await import('./text-file.ts');
const { fileSource, batchLimit } = await import('./upload-links.ts');
const { storedName } = await import('./sources.ts');
const { isPrivateIp, isPublicAddress, checkOpenable } = await import('./address.ts');
const { checkedFile } = await import('./website/extract.ts');
const { openPicture, renderSvg, statedSize, MAX_PIXELS } = await import('./pixels/decode.ts');
const { drawableSvg } = await import('./pixels/svg.ts');
const { isColour } = await import('./extractors/text.ts');

enterBrand(data.dir);
afterAll(() => rmSync(data.dir, { recursive: true, force: true }));

const GERMAN = 'Die Bäckerei „Kornblume“ – Größe, Maß, Straße.';

describe('text files in other encodings', () => {
	it('reads UTF-8, with and without a mark', () => {
		expect(decodeText(new TextEncoder().encode(GERMAN)).text).toBe(GERMAN);
		expect(decodeText(new Uint8Array([0xef, 0xbb, 0xbf, ...new TextEncoder().encode(GERMAN)])).text).toBe(GERMAN);
	});
	it('reads UTF-16 with a byte-order mark, little and big endian, and without one', () => {
		const le = Buffer.from(`﻿${GERMAN}`, 'utf16le');
		expect(decodeText(le).text).toBe(GERMAN);
		const be = Buffer.from(le);
		be.swap16();
		expect(decodeText(be).text).toBe(GERMAN);
		expect(decodeText(Buffer.from('Plain words in UTF-16 without a mark.', 'utf16le')).text).toBe('Plain words in UTF-16 without a mark.');
	});
	it('reads Windows-1252 and Latin-1 instead of turning the umlauts into question marks', () => {
		const latin = Buffer.from('Bäckerei Größe', 'latin1');
		expect(decodeText(latin)).toEqual({ text: 'Bäckerei Größe', encoding: 'windows-1252' });
		// Curly quotes and the dash are where Windows-1252 differs from Latin-1.
		expect(decodeText(new Uint8Array([0x84, 0x48, 0x93, 0x20, 0x96])).text).toBe('„H“ –');
	});
	it('refuses binary data named like a text, with a sentence that says what to do', () => {
		const binary = new Uint8Array(3000).map((_, i) => (i * 7919) % 256);
		expect(() => decodeText(binary, 'notes.txt')).toThrow(/notes\.txt is not a text file/);
	});
	it('makes an uploaded UTF-16 text a text source instead of refusing it', () => {
		const source = fileSource({ name: 'about.txt', type: 'text/plain', bytes: Buffer.from(`﻿${GERMAN}`, 'utf16le') });
		expect(source).toEqual({ kind: 'text', text: GERMAN, name: 'about.txt' });
	});
});

describe('numbers in a text are not colours', () => {
	const at = (text: string, hex: string) => isColour(hex, text, text.indexOf(hex));
	it('keeps six-digit values and three-digit ones with a letter', () => {
		expect(at('Our green is #0b3d2e.', '#0b3d2e')).toBe(true);
		expect(at('Text in #fa0 here', '#fa0')).toBe(true);
	});
	it('takes a three-digit number for a colour only with a colour word nearby', () => {
		expect(at('Bestellnr. #100 bitte angeben', '#100')).toBe(false);
		expect(at('Hintergrundfarbe #000 für Text', '#000')).toBe(true);
	});
});

describe('pictures too large to open', () => {
	it('reads the size from the header of PNG, JPEG, GIF and WebP without decoding', async () => {
		const canvas = createCanvas(37, 21);
		canvas.getContext('2d').fillRect(0, 0, 37, 21);
		expect(statedSize(await canvas.encode('png'), 'png')).toEqual({ width: 37, height: 21 });
		expect(statedSize(await canvas.encode('jpeg'), 'jpeg')).toEqual({ width: 37, height: 21 });
		expect(statedSize(await canvas.encode('webp', 80), 'webp')).toEqual({ width: 37, height: 21 });
		const gif = new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 37, 0, 21, 0, 0, 0, 0]);
		expect(statedSize(gif, 'gif')).toEqual({ width: 37, height: 21 });
	});
	it('refuses a PNG that says it is 30,000 × 30,000 before decoding it', async () => {
		const canvas = createCanvas(2, 2);
		const png = Buffer.from(await canvas.encode('png'));
		png.writeUInt32BE(30_000, 16);
		png.writeUInt32BE(30_000, 20);
		expect(30_000 * 30_000).toBeGreaterThan(MAX_PIXELS);
		await expect(openPicture(png, 'poster.png')).rejects.toThrow(/poster\.png is 30,000 × 30,000 pixels, too many to open here/);
	});
});

describe('an SVG drawn on the server reads no files', () => {
	it('drops every reference that is not inside the file or an embedded picture', () => {
		const svg = drawableSvg(
			'<svg xmlns="http://www.w3.org/2000/svg"><image href="/data/brands/other/sources/x/logo.png"/><image xlink:href=\'../../x.png\'/><use href="#a"/><image href="data:image/png;base64,AA=="/><rect style="fill:url(/etc/x)"/><rect fill="url(#g)"/></svg>'
		);
		expect(svg).not.toMatch(/\/data\/brands|\.\.\/|\/etc\//);
		expect(svg).toContain('href="#a"');
		expect(svg).toContain('data:image/png');
		expect(svg).toContain('url(#g)');
	});
	it('does not draw a picture from the disk into an uploaded SVG', async () => {
		const canvas = createCanvas(50, 50);
		const context = canvas.getContext('2d');
		context.fillStyle = '#ffffff';
		context.fillRect(0, 0, 50, 50);
		const file = path.join(data.dir, 'secret.png');
		writeFileSync(file, await canvas.encode('png'));
		const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="50" height="50"><rect width="50" height="50" fill="#000"/><image href="${file}" width="50" height="50"/></svg>`;
		const pixels = renderSvg(svg, 50);
		expect(Math.max(...pixels.data.filter((_, i) => i % 4 === 0))).toBe(0);
		const picture = await openPicture(new TextEncoder().encode(svg), 'hero.svg', 50);
		expect(Math.max(...picture.pixels.data.filter((_, i) => i % 4 === 0))).toBe(0);
	});
});

describe('upload names', () => {
	it("never stores an upload under a name a reader writes, so its reading cannot overwrite it", () => {
		expect(storedName('preview.webp')).toBe('upload-preview.webp');
		expect(storedName('logo.svg')).toBe('upload-logo.svg');
		expect(storedName('Poster.JPG')).toBe('upload-Poster.JPG');
		expect(storedName('avatar.png')).toBe('upload-avatar.png');
		expect(storedName('read')).toBe('upload-read');
		expect(storedName('brand-guide.pdf')).toBe('brand-guide.pdf');
	});
	it('keeps path characters and very long names inside the folder', () => {
		expect(storedName('../../etc/passwd.png')).toBe('passwd.png');
		expect(storedName('..\\..\\x.svg')).not.toMatch(/[\\/]|^\./);
		expect(storedName('Guide v2..final.pdf')).toBe('Guide-v2.final.pdf');
		const long = storedName(`${'a'.repeat(300)}.pdf`);
		expect(long.length).toBeLessThanOrEqual(120);
		expect(long.endsWith('.pdf')).toBe(true);
	});
});

describe('the size of one request', () => {
	it('reads BODY_SIZE_LIMIT as the Node adapter does', () => {
		expect(batchLimit('200M', true)).toBe(Math.floor(200 * 1024 * 1024 * 0.98));
		expect(batchLimit('512K', true)).toBe(Math.floor(512 * 1024 * 0.98));
		expect(batchLimit('1048576', true)).toBe(Math.floor(1048576 * 0.98));
		expect(batchLimit('Infinity', true)).toBeNull();
	});
	it("takes the adapter's 512 KB when a built server is not told, and no limit in development", () => {
		expect(batchLimit(undefined, true)).toBe(Math.floor(512 * 1024 * 0.98));
		expect(batchLimit(undefined, false)).toBeNull();
	});
});

describe('addresses inside a private network', () => {
	it('knows private, loopback, link-local and mapped addresses', () => {
		for (const ip of ['127.0.0.1', '10.1.2.3', '172.20.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '::1', 'fd00::1', 'fe80::1', '::ffff:127.0.0.1'])
			expect(isPrivateIp(ip), ip).toBe(true);
		for (const ip of ['8.8.8.8', '172.32.0.1', '2a00:1450::1', '93.184.216.34']) expect(isPrivateIp(ip), ip).toBe(false);
	});
	it('opens only public http and https addresses', async () => {
		for (const url of ['http://127.0.0.1:3000/health', 'http://localhost:5173/', 'http://[::1]/', 'http://169.254.169.254/latest/meta-data/', 'file:///etc/passwd', 'ftp://example.com/', 'http://printer.local/', 'http://10.0.0.5/'])
			expect(await isPublicAddress(url), url).toBe(false);
		expect(await isPublicAddress('https://93.184.216.34/')).toBe(true);
		expect(await isPublicAddress('data:image/png;base64,AA==')).toBe(true);
		await expect(checkOpenable('http://127.0.0.1:4000/og.html')).rejects.toThrow(/127\.0\.0\.1:4000 is not a public web address/);
	});

});

describe('files a capture saved', () => {
	it('keeps a file only if its bytes are the picture or font it claims to be', async () => {
		const canvas = createCanvas(4, 4);
		const png = Buffer.from(await canvas.encode('png'));
		expect(checkedFile(png, 'picture', 'favicon.png')).toBe(png);
		expect(checkedFile(Buffer.from('root:x:0:0:root:/root:/bin/bash'), 'picture', 'favicon.ico')).toBeUndefined();
		expect(checkedFile(Buffer.from('{"mcp":{"edit":"key"}}'), 'picture', 'logo-1.jpg')).toBeUndefined();
		expect(checkedFile(Buffer.from([0, 0, 1, 0, 1, 0, 16, 16]), 'picture', 'favicon.ico')).toBeDefined();
		expect(checkedFile(Buffer.from('wOF2rest'), 'font', 'a.woff2')).toBeDefined();
		expect(checkedFile(Buffer.from('hello'), 'font', 'a.woff2')).toBeUndefined();
	});
	it('stores an SVG only cleaned, and only under an .svg name', () => {
		const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><script>alert(1)</script><rect width="5" height="5" fill="#123456"/></svg>');
		const kept = checkedFile(svg, 'picture', 'logo-1.svg');
		expect(kept?.toString()).not.toMatch(/script/);
		expect(checkedFile(svg, 'picture', 'logo-1.png')).toBeUndefined();
		expect(checkedFile(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><image href="file:///etc/passwd"/></svg>'), 'picture', 'favicon.svg')).toBeUndefined();
	});
});
