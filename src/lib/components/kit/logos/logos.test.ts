// Tests for the Logos page's arithmetic and for which versions of the logo it offers.
import { describe, expect, it } from 'vitest';
import type { ExportEntry } from '#lib/exports.ts';
import { clearSpace, crop, minimum } from './geometry.ts';
import { candidatesFor, headTags, place, versionsOf } from './versions.ts';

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
	it('lists the known versions in order, one that cannot be had with its reason', () => {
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
		expect(versions.map((v) => v.file)).toEqual(['logo.svg', 'logo.png', 'favicon.ico', 'og-image.png']);
		expect(versions[3].wide).toBe(true);
		// One the pack could not make is listed with its reason, without a preview to break.
		expect(versions[2]).toMatchObject({ unavailable: 'not made yet', preview: false });
		expect(versions.filter((v) => !v.unavailable).every((v) => v.preview)).toBe(true);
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

describe('place', () => {
	const reads = (light: number, dark: number, brand: number) => ({ light, dark, brand });
	const ENOUGH = 0.85;

	it('keeps the logo itself where it reads', () => {
		const all = { 'logo.svg': reads(1, 1, 1), 'logo-on-dark.svg': reads(0, 1, 0) };
		expect(place('light', candidatesFor('light', true), all, ENOUGH).file).toBe('logo.svg');
		expect(place('brand', candidatesFor('brand', true), all, ENOUGH).file).toBe('logo.svg');
		// On dark the version made for it comes first, when it reads comfortably.
		expect(place('dark', candidatesFor('dark', true), all, ENOUGH, all).file).toBe('logo-on-dark.svg');
	});

	it('puts a dark logo on the brand colour in the one-colour version that reads there (telli)', () => {
		const all = { 'logo.svg': reads(1, 0, 0.1), 'logo-mono-white.svg': reads(0, 1, 1), 'logo-mono-black.svg': reads(1, 0, 0.1) };
		expect(place('brand', candidatesFor('brand', true), all, ENOUGH).file).toBe('logo-mono-white.svg');
	});

	it('passes over a dark version that does not read and takes the white one (Klarna, telli)', () => {
		const all = { 'logo.svg': reads(1, 0, 1), 'logo-on-dark.svg': reads(0.2, 0.4, 0.3), 'logo-mono-white.svg': reads(0, 1, 1) };
		expect(place('dark', candidatesFor('dark', true), all, ENOUGH).file).toBe('logo-mono-white.svg');
	});

	it('sets a white logo on the light ground in black (Linear)', () => {
		const all = { 'logo.svg': reads(0, 1, 1), 'logo-mono-black.svg': reads(1, 0, 0.5) };
		expect(place('light', candidatesFor('light', true), all, ENOUGH)).toMatchObject({ file: 'logo-mono-black.svg', on: 'light', lost: false });
	});

	it('prefers a version that reads comfortably over one that only just passes (Klarna on dark)', () => {
		const all = { 'logo.svg': reads(1, 0, 1), 'logo-on-dark.svg': reads(0, 0.9, 0), 'logo-mono-white.svg': reads(0, 1, 0.5) };
		const comfortable = { 'logo.svg': reads(1, 0, 1), 'logo-on-dark.svg': reads(0, 0.1, 0), 'logo-mono-white.svg': reads(0, 1, 0.2) };
		expect(place('dark', candidatesFor('dark', true), all, ENOUGH, comfortable).file).toBe('logo-mono-white.svg');
		// Without anything comfortable, the first that reads at all stands.
		expect(place('dark', candidatesFor('dark', true), all, ENOUGH, {}).file).toBe('logo-on-dark.svg');
	});

	it('keeps the brand’s own logo where it reads, even if a one-colour version reads more comfortably (Halde on light)', () => {
		const all = { 'logo.svg': reads(0.93, 0.7, 0.03), 'logo-mono-black.svg': reads(1, 0, 0) };
		const comfortable = { 'logo.svg': reads(0.6, 0.5, 0), 'logo-mono-black.svg': reads(1, 0, 0) };
		expect(place('light', candidatesFor('light', true), all, ENOUGH, comfortable).file).toBe('logo.svg');
	});

	it('takes the pack’s version made for the brand colour first, and the one made for light after the logo', () => {
		const all = { 'logo.svg': reads(0.2, 0, 0.1), 'logo-on-light.svg': reads(1, 0, 0), 'logo-on-primary.svg': reads(0, 0, 1), 'logo-mono-white.svg': reads(0, 1, 1) };
		expect(place('brand', candidatesFor('brand', true), all, ENOUGH, all).file).toBe('logo-on-primary.svg');
		expect(place('light', candidatesFor('light', true), all, ENOUGH, all).file).toBe('logo-on-light.svg');
	});

	it('keeps the Fizzle-like logo in colour on light, as its measurement now counts', () => {
		const all = { 'logo.svg': reads(1, 1, 0.4), 'logo-on-light.svg': reads(1, 0, 0), 'logo-mono-black.svg': reads(1, 0, 0) };
		expect(place('light', candidatesFor('light', true), all, ENOUGH, all).file).toBe('logo.svg');
	});

	it('says so when nothing reads, and moves the logo to the ground where it does', () => {
		const all = { 'logo.svg': reads(0, 1, 0.3) };
		expect(place('light', candidatesFor('light', true), all, ENOUGH)).toEqual({ ground: 'light', file: 'logo.svg', reads: 1, on: 'dark', lost: true });
	});

	it('never chooses a version that could not be measured (not in the pack)', () => {
		const all = { 'logo.svg': reads(1, 0, 1), 'logo-on-dark.svg': undefined };
		expect(place('dark', candidatesFor('dark', false), all, ENOUGH).lost).toBe(true);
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
