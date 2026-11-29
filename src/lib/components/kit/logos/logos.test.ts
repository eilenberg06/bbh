// Tests for the Logos page's arithmetic and for which versions of the logo it offers.
import { describe, expect, it } from 'vitest';
import type { ExportEntry } from '#lib/exports.ts';
import { clearSpace, crop, minimum } from './geometry.ts';
import { forGround, headTags, versionsOf } from './versions.ts';

const entry = (file: string, unavailable?: string, group: ExportEntry['group'] = 'logo'): ExportEntry => ({
	file,
	title: file,
	what: `The file ${file}.`,
	group,
	href: `/brand/export/${file}`,
	...(unavailable ? { unavailable } : {})
});

describe('crop', () => {
	it('fills the element with the drawn part of the canvas', () => {
		// A 200 x 100 canvas with the drawing at x 50..150, y 25..75.
		const fit = crop({ width: 200, height: 100, box: { x: 50, y: 25, width: 100, height: 50 } });
		expect(fit.ratio).toBe('100 / 50');
		expect(fit.size).toBe('200% 200%');
		expect(fit.position).toBe('50% 50%');
	});

	it('keeps a drawing that fills its canvas as it is', () => {
		const fit = crop({ width: 64, height: 64, box: { x: 0, y: 0, width: 64, height: 64 } });
		expect(fit.size).toBe('100% 100%');
		expect(fit.position).toBe('0% 0%');
	});

	it('places a drawing in the corner correctly', () => {
		const fit = crop({ width: 100, height: 100, box: { x: 60, y: 0, width: 40, height: 40 } });
		expect(fit.position).toBe('100% 0%');
	});
});

describe('clear space and smallest size', () => {
	it('takes a quarter of the shorter side', () => {
		expect(clearSpace({ x: 0, y: 0, width: 180, height: 36 }).x).toBe(9);
		expect(clearSpace({ x: 0, y: 0, width: 40, height: 80 }).ofHeight).toBe(0.125);
	});

	it('lets a compact mark go smaller than a wordmark', () => {
		expect(minimum({ x: 0, y: 0, width: 820, height: 640 }).screen).toBe(24);
		expect(minimum({ x: 0, y: 0, width: 100, height: 50 }).kind).toBe('wide');
		expect(minimum({ x: 0, y: 0, width: 179, height: 36 }).screen).toBe(96);
	});
});

describe('versionsOf', () => {
	it('shows only what can be had, in the known order', () => {
		const exports = [
			entry('brand.json', undefined, 'data'),
			entry('logo.png'),
			entry('logo.svg'),
			entry('logo-animated.svg', 'no animation of logo 1 is approved yet'),
			entry('og-image.png'),
			entry('favicon.ico', 'not made yet'),
			entry('logos.zip')
		];
		const versions = versionsOf(exports);
		expect(versions.map((v) => v.file)).toEqual(['logo.svg', 'logo.png', 'og-image.png']);
		expect(versions[2].wide).toBe(true);
		expect(versions.every((v) => v.preview)).toBe(true);
	});

	it('keeps a logo export it does not know, and leaves other groups out', () => {
		const versions = versionsOf([entry('logo-stacked.svg'), entry('tokens.json', undefined, 'tokens'), entry('logo-notes.txt')]);
		expect(versions.map((v) => v.file)).toEqual(['logo-stacked.svg', 'logo-notes.txt']);
		expect(versions[0].use).toBe('The file logo-stacked.svg.');
		expect(versions[1].preview).toBe(false);
	});

	it('is empty before there is a logo', () => {
		expect(versionsOf([entry('logo.svg', 'no logo is chosen yet'), entry('logo.png', 'no logo is chosen yet')])).toEqual([]);
	});
});

describe('forGround', () => {
	const pack = [entry('logo-on-dark.svg'), entry('logo-mono-white.svg'), entry('logo-mono-black.svg')];

	it('uses the version made for the dark ground when there is one', () => {
		expect(forGround(pack, 'dark', true, true)?.file).toBe('logo-on-dark.svg');
		expect(forGround([entry('logo-mono-white.svg')], 'dark', true, false)?.file).toBe('logo-mono-white.svg');
	});

	it('keeps the logo itself where it reads, or where nothing better exists', () => {
		expect(forGround(pack, 'light', true, true)).toBeUndefined();
		expect(forGround([entry('logo-on-dark.svg')], 'light', true, false)).toBeUndefined();
		expect(forGround(pack, 'brand', true, true)).toBeUndefined();
		expect(forGround([], 'dark', true, false)).toBeUndefined();
	});

	it('sets a logo that gets lost on the light ground in black there', () => {
		expect(forGround(pack, 'light', true, false)?.file).toBe('logo-mono-black.svg');
	});

	it('picks the one-colour version that matches the text on the brand colour', () => {
		expect(forGround(pack, 'brand', true, false)?.file).toBe('logo-mono-white.svg');
		expect(forGround(pack, 'brand', false, false)?.file).toBe('logo-mono-black.svg');
	});
});

describe('headTags', () => {
	it('lists the tags for the icons that exist', () => {
		const absolute = (href: string) => `https://kit.test/b/halde${href}`;
		const tags = headTags([entry('favicon.svg'), entry('favicon.ico'), entry('apple-touch-icon.png'), entry('og-image.png')], absolute);
		expect(tags).toContain('<link rel="icon" href="/favicon.svg" type="image/svg+xml">');
		expect(tags).toContain('<link rel="apple-touch-icon" href="/apple-touch-icon.png">');
		expect(tags).toContain('content="https://kit.test/b/halde/brand/export/og-image.png"');
		expect(tags).not.toContain('favicon-32.png');
	});

	it('is empty without icons', () => {
		expect(headTags([entry('logo.svg'), entry('favicon.svg', 'not made yet')], (href) => href)).toBe('');
	});
});
