// Tests for finding the main colours of a few pictures and for picking a lively poster frame.
import { describe, expect, it } from 'vitest';
import { liveliness, palette, type Pixels } from './colors.ts';

/** A picture made of colour blocks: `[hex, pixel count]`, with optional alpha. */
function picture(blocks: [string, number, number?][]): Pixels {
	const data: number[] = [];
	for (const [hex, count, alpha = 255] of blocks)
		for (let i = 0; i < count; i++) data.push(parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16), alpha);
	return { data, width: data.length / 4, height: 1 };
}

describe('palette', () => {
	it('finds the colours with their shares, largest first', () => {
		const colors = palette([{ pixels: picture([['#f6efe4', 700], ['#b4472b', 250], ['#1f2a24', 50]]) }], 'frames');
		expect(colors.map((color) => color.hex)).toEqual(['#f6efe4', '#b4472b', '#1f2a24']);
		expect(colors[0].share).toBeCloseTo(0.7, 2);
		expect(colors[1]).toMatchObject({ where: 'frames' });
	});

	it('merges shades that look the same and keeps a colour that is really there', () => {
		const colors = palette([{ pixels: picture([['#b4472b', 500], ['#b6492d', 500]]) }], 'x');
		expect(colors).toHaveLength(1);
		expect(colors[0].share).toBe(1);
		expect(['#b4472b', '#b5482c', '#b6492d']).toContain(colors[0].hex);
	});

	it('leaves out transparent pixels and specks, and weighs pictures, not pixel counts', () => {
		const big = picture([['#ffffff', 9000], ['#000000', 1000, 0]]);
		const small = picture([['#2255cc', 90], ['#ff0000', 1]]);
		const colors = palette([{ pixels: big }, { pixels: small }], 'x');
		expect(colors.map((color) => color.hex)).toEqual(['#ffffff', '#2255cc']);
		expect(colors[0].share).toBeCloseTo(0.5, 1);
	});

	it('is empty for nothing to see', () => {
		expect(palette([], 'x')).toEqual([]);
		expect(palette([{ pixels: picture([['#000000', 10, 0]]) }], 'x')).toEqual([]);
	});
});

describe('liveliness', () => {
	it('prefers a frame with something in it over a black or flat one', () => {
		const black = picture([['#000000', 100]]);
		const flat = picture([['#808080', 100]]);
		const busy = picture([['#f6efe4', 50], ['#1f2a24', 50]]);
		const fadeIn = picture([['#000000', 95], ['#ffffff', 5]]);
		expect(liveliness(black)).toBe(0);
		expect(liveliness(flat)).toBeCloseTo(0, 5);
		expect(liveliness(busy)).toBeGreaterThan(liveliness(fadeIn));
	});
});
