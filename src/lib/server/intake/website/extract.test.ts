// Tests for turning a finished capture into a website source's extract, on the bakery fixture's capture.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Brand } from '#lib/brand-json.ts';
import { buildExtract, imageSize, svgSize } from './extract.ts';
import { SITE_FILE, type SiteFacts } from './site.ts';
import { CAPTURE_DIR } from '#lib/existing-fixture.ts';

const FIXTURE = path.resolve(CAPTURE_DIR);

let root: string;
let captureDir: string;
let sourceDir: string;
let brand: Brand;

beforeEach(() => {
	root = fs.mkdtempSync(path.join(os.tmpdir(), 'website-extract-'));
	captureDir = path.join(root, 'capture');
	sourceDir = path.join(root, 'source');
	fs.cpSync(FIXTURE, captureDir, { recursive: true });
	fs.mkdirSync(sourceDir);
	brand = JSON.parse(fs.readFileSync(path.join(captureDir, 'brand.json'), 'utf8'));
});

afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

describe('buildExtract', () => {
	it('does not copy a file the capture saved as a favicon or logo when its bytes are no picture', () => {
		// A hostile page can make the capture save any file of the server under such a name.
		const planted = (name: string, text: string) => {
			fs.mkdirSync(path.join(captureDir, 'assets'), { recursive: true });
			fs.writeFileSync(path.join(captureDir, 'assets', name), text);
			return `assets/${name}`;
		};
		brand.assets.favicon = planted('859bc9ce6ccf.png', 'root:x:0:0:root:/root:/bin/bash');
		brand.assets.images = brand.assets.images.map((entry) => ({ ...entry, value: { ...entry.value, file: planted('meta.jpg', '{"mcp":{"edit":"secret"}}') } }));
		const extract = buildExtract(brand, { captureDir, sourceDir, maxText: 20_000 });
		expect(extract.logos?.some((logo) => logo.kind === 'favicon')).toBe(false);
		expect(extract.images ?? []).toEqual([]);
		const copied = fs.readdirSync(sourceDir, { recursive: true }).map(String);
		expect(copied.some((name) => /859bc9ce6ccf|meta\.jpg/.test(name))).toBe(false);
		for (const name of copied) {
			const full = path.join(sourceDir, name);
			if (fs.statSync(full).isFile()) expect(fs.readFileSync(full, 'utf8')).not.toMatch(/root:x:0:0|secret/);
		}
		expect(extract.notes.join(' ')).toMatch(/left out, because (it is|they are) not the picture or font file/);
	});

	it('names an old capture again: Lumen & Rye, not its tagline', () => {
		// A capture from before site.json, which named the bakery by its tagline.
		expect(brand.meta.name).toBe('Lumen & Rye');
		fs.rmSync(path.join(captureDir, SITE_FILE));
		brand.meta.name = 'slow bread, baked before sunrise';
		const extract = buildExtract(brand, { captureDir, sourceDir, maxText: 20_000 });
		expect(extract.facts?.name).toBe('Lumen & Rye');
		expect(extract.facts?.tagline).toBe('Slow bread, baked before sunrise.');
	});

	it('carries colours with shares, fonts, logos, copy, radii, shadows and motion', () => {
		const extract = buildExtract(brand, { captureDir, sourceDir, maxText: 20_000 });
		expect(extract.colors?.map((color) => color.hex)).toContain('#b4472b');
		expect(extract.colors?.[0]).toMatchObject({ hex: '#f6efe4' });
		expect(extract.colors?.[0].share).toBeGreaterThan(0.5);
		expect(extract.fonts?.map((font) => [font.family, font.role])).toEqual([
			['DM Sans', 'body'],
			['Fraunces', 'heading']
		]);
		expect(extract.radii).toEqual(expect.arrayContaining([20, 9999]));
		expect(extract.shadows?.[0]).toContain('8px 24px');
		expect(extract.motion).toEqual({ durations: [220], easings: ['cubic-bezier(0.2, 0.7, 0.2, 1)'] });
		expect(extract.copy?.headlines[0]).toBe('Slow bread, baked before sunrise.');
		expect(extract.copy?.buttons).toContain('See the bread');
		expect(extract.text).toContain('Four loaves');
		expect(extract.summary).toMatch(/2 typefaces \(DM Sans, Fraunces\), 1 logo/);
	});

	it('copies every file it names into the source folder', () => {
		const extract = buildExtract(brand, { captureDir, sourceDir, maxText: 20_000 });
		const named = [...(extract.fonts ?? []).map((font) => font.file), ...(extract.logos ?? []).map((logo) => logo.file), ...(extract.images ?? []).map((image) => image.file)];
		expect(named.length).toBeGreaterThanOrEqual(4);
		for (const file of named) expect(fs.existsSync(path.join(sourceDir, file!)), file).toBe(true);
		const logo = extract.logos?.find((entry) => entry.kind !== 'favicon');
		expect(logo).toMatchObject({ file: 'logos/logo-1.svg', format: 'svg', kind: 'wordmark', width: 220, height: 48 });
		expect(fs.readFileSync(path.join(sourceDir, logo!.file), 'utf8')).toContain('xmlns="http://www.w3.org/2000/svg"');
		expect(extract.logos?.some((entry) => entry.kind === 'favicon')).toBe(true);
	});

	it('says what the capture skipped', () => {
		const extract = buildExtract(brand, { captureDir, sourceDir, maxText: 20_000 });
		expect(extract.notes.join(' ')).toMatch(/no model key/);
		expect(extract.notes.join(' ')).toMatch(/No large pictures/);
	});

	it('uses the site facts a new capture writes', () => {
		const site: SiteFacts = {
			name: 'Lumen & Rye',
			nameFrom: 'site name',
			siteName: 'Lumen & Rye',
			description: 'A neighbourhood sourdough bakery in Berlin.',
			tagline: 'Slow bread, baked before sunrise.',
			handles: ['instagram.com/lumenandrye'],
			pages: [
				{ url: 'http://x/index.html', title: 'Lumen & Rye', kind: 'site', text: 'We bake four loaves.' },
				{ url: 'http://x/index.html', title: 'Lumen & Rye', kind: 'guideline', text: 'We bake four loaves.' }
			],
			skipped: ['/shop on the site (Timeout)']
		};
		fs.writeFileSync(path.join(captureDir, SITE_FILE), JSON.stringify(site));
		const extract = buildExtract(brand, { captureDir, sourceDir, maxText: 30 });
		expect(extract.facts).toEqual({ name: 'Lumen & Rye', tagline: site.tagline, description: site.description, handles: site.handles });
		expect(extract.text!.length).toBeLessThanOrEqual(30);
		expect(extract.notes.join(' ')).toMatch(/Not read: \/shop on the site/);
		expect(extract.notes.join(' ')).toMatch(/only the first 30 characters/);
	});

	it('reports a raster-only logo, a missing logo and missing files plainly', () => {
		brand.logos = [];
		brand.assets.favicon = 'assets/gone.png';
		const extract = buildExtract(brand, { captureDir, sourceDir, maxText: 20_000 });
		expect(extract.logos).toBeUndefined();
		expect(extract.notes.join(' ')).toMatch(/No logo was found/);
		expect(extract.notes.join(' ')).toMatch(/could not be found any more: assets\/gone.png/);
	});

	it('never copies from outside the capture folder', () => {
		brand.assets.favicon = '../../../etc/passwd';
		const extract = buildExtract(brand, { captureDir, sourceDir, maxText: 20_000 });
		expect(extract.logos?.some((logo) => logo.kind === 'favicon')).toBe(false);
	});
});

describe('sizes', () => {
	it('reads an SVG size from width and height or the viewBox', () => {
		expect(svgSize('<svg width="220" height="48">')).toEqual({ width: 220, height: 48 });
		expect(svgSize('<svg viewBox="0 0 64 32">')).toEqual({ width: 64, height: 32 });
		expect(svgSize('<svg width="100%">')).toBeUndefined();
	});

	it('reads a PNG size from its header', () => {
		const png = Buffer.alloc(32);
		png.writeUInt32BE(0x89504e47, 0);
		png.writeUInt32BE(180, 16);
		png.writeUInt32BE(90, 20);
		expect(imageSize(png)).toEqual({ width: 180, height: 90 });
		expect(imageSize(Buffer.from('not an image'))).toBeUndefined();
	});
});
