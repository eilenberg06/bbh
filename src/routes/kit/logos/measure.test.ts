// Tests for measuring a logo: its drawn part and how well it reads on each ground.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { measure } from './measure.ts';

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
		const lumen = measure(readFileSync('fixtures/existing/sources/logo-66d98519/lumen-and-rye-logo.svg', 'utf8'), GROUNDS)!;
		expect(lumen.box.x).toBeCloseTo(6, 0);
		// The cream leaf sits inside the red circle, not on the ground, so it does not count against white.
		expect(lumen.reads.light).toBe(1);
		// The dark lettering is most of the outline, and it disappears on a dark ground.
		expect(lumen.reads.dark).toBeLessThan(0.6);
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
