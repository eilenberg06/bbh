// Tests for measuring a logo: its drawn part and how well it reads on each ground.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { measure } from './measure.ts';
import { LOGO_FILE } from '#lib/existing-fixture.ts';

const GROUNDS = { light: '#ffffff', dark: '#111111', brand: '#b4472b' };

describe('measure', () => {
	it('finds the drawn part inside an empty margin', () => {
		const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100"><rect x="50" y="25" width="100" height="50" fill="#000"/></svg>';
		const result = measure(svg, GROUNDS)!;
		expect(result.width).toBe(200);
		expect(result.height).toBe(100);
		expect(result.box.x).toBeCloseTo(50, 0);
		expect(result.box.width).toBeCloseTo(100, 0);
		expect(result.box.height).toBeCloseTo(50, 0);
	});

	it('says a black logo is lost on the dark ground and reads on the light one', () => {
		const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="32" r="30" fill="#000"/></svg>';
		const { reads } = measure(svg, GROUNDS)!;
		expect(reads.light).toBe(1);
		expect(reads.dark).toBe(0);
	});

	it('reads the real fixture logos', () => {
		const halde = measure(readFileSync('fixtures/fresh/logo-1.svg', 'utf8'), GROUNDS)!;
		expect(halde.width).toBe(1024);
		expect(halde.box.width).toBeLessThan(1024);
		const lumen = measure(readFileSync(LOGO_FILE, 'utf8'), GROUNDS)!;
		expect(lumen.box.x).toBeCloseTo(6, 0);
		// The cream leaf sits inside the red circle, not on the ground, so it does not count against white.
		expect(lumen.reads.light).toBe(1);
		// The dark lettering disappears on a dark ground; only the red circle's edge holds: it does not read.
		expect(lumen.reads.dark).toBeLessThan(0.85);
	});

	it('counts a logo as reading where its mass does, or where its own frame holds it', () => {
		const grounds = { light: '#fcfaf7', dark: '#0d0906', brand: '#004fe1' };
		// A dark drill with a pale grey tip: part of the outline is lost, the mass is not.
		const drill = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 40"><rect x="0" y="16" width="30" height="8" fill="#d8d8d8"/><rect x="30" y="0" width="70" height="40" fill="#1f6f54"/></svg>';
		expect(measure(drill, grounds)!.reads.light).toBeGreaterThanOrEqual(0.85);
		// A badge: a gold frame (2.9 to 1 on white) around white with blue lettering.
		const badge = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="#b58c35"/><rect x="6" y="6" width="88" height="88" fill="#fff"/><rect x="20" y="40" width="60" height="20" fill="#164194"/></svg>';
		expect(measure(badge, { ...grounds, light: '#ffffff' })!.reads.light).toBeGreaterThanOrEqual(0.85);
		// A near-black logo on a mid blue (2.3 to 1) does not read: the white version takes over.
		const dark = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 40"><rect width="100" height="40" fill="#252525"/></svg>';
		expect(measure(dark, grounds)!.reads.brand).toBeLessThan(0.85);
	});

	it('keeps a vivid logo on its own light page ground, not a white one (Fizzle, Linear)', () => {
		const grounds = { light: '#fcfaf7', dark: '#0d0906', brand: '#0f766e' };
		// Fizzle-like: orange and teal on cream; the orange is 2.4 to 1 there.
		const fizzle = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="45" fill="#ff821f"/><circle cx="50" cy="50" r="12" fill="#2fb5a8"/></svg>';
		const vivid = measure(fizzle, grounds)!;
		expect(vivid.reads.light).toBeGreaterThanOrEqual(0.85);
		// The lower bar is for the light page ground only: on the brand colour 3 to 1 still holds.
		expect(vivid.reads.brand).toBeLessThan(0.85);
		// Linear-like: white on cream does not count.
		const white = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 40"><rect width="100" height="40" fill="#ffffff"/></svg>';
		expect(measure(white, grounds)!.reads.light).toBeLessThan(0.85);
	});

	it('gives up quietly on what is not SVG', () => {
		expect(measure('not a logo', GROUNDS)).toBeUndefined();
		expect(measure('<svg xmlns="http://www.w3.org/2000/svg" width="0" height="0"></svg>', GROUNDS)).toBeUndefined();
	});

	it('treats an empty drawing as readable everywhere', () => {
		const result = measure('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"></svg>', GROUNDS)!;
		expect(result.box).toEqual({ x: 0, y: 0, width: 10, height: 10 });
		expect(result.reads.dark).toBe(1);
	});
});
