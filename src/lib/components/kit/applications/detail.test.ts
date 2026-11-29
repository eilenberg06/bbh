// The test that tells a picture from a glow, a wash or a line diagram.
import { describe, expect, it } from 'vitest';
import { detailOf, isPicture } from './detail.ts';

const W = 128;
const H = 72;
const image = (value: (x: number, y: number) => number) => Uint8Array.from({ length: W * H }, (_, i) => value(i % W, Math.floor(i / W)));
const big = { width: 1600, height: 900 };

describe('isPicture', () => {
	it('takes a photograph-like image with tones and edges', () => {
		// Blocks of light and dark, like objects on a ground.
		const photo = image((x, y) => ((Math.floor(x / 6) + Math.floor(y / 6)) % 3 === 0 ? 40 : 200 - x));
		expect(isPicture(big, detailOf(photo, W, H))).toBe(true);
	});

	it('refuses a blurred glow, however much its tone varies', () => {
		const glow = image((x, y) => Math.round(20 + 200 * Math.exp(-((x - W / 2) ** 2 / 1800 + (y - H / 2) ** 2 / 400))));
		const detail = detailOf(glow, W, H);
		expect(detail.spread).toBeGreaterThan(15);
		expect(isPicture(big, detail)).toBe(false);
	});

	it('refuses thin lines on an empty ground', () => {
		// Faint one-pixel lines, as a diagram drawn for a dark page comes out at this size.
		const diagram = image((x, y) => (x % 32 === 0 || y === 36 ? 60 : 10));
		expect(isPicture(big, detailOf(diagram, W, H))).toBe(false);
	});

	it('refuses a small image whatever is in it', () => {
		const photo = image((x, y) => ((x + y) % 7 < 3 ? 30 : 220));
		expect(isPicture({ width: 400, height: 300 }, detailOf(photo, W, H))).toBe(false);
		expect(isPicture({ width: 1600, height: 200 }, detailOf(photo, W, H))).toBe(false);
	});

	it('says nothing is there for an empty image', () => {
		expect(detailOf([], 0, 0)).toEqual({ spread: 0, edges: 0 });
	});
});
