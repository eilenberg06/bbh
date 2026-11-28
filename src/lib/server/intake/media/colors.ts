import type { SeenColor } from '#lib/intake.ts';
import { deltaE, toHex, type RGBA } from '../../capture/color.ts';

/**
 * The main colours of a few pictures (the frames of a film, the pictures of a profile), each with
 * its share of the area. Pure: it works on pixels that were decoded elsewhere (`pixels.ts` in
 * Node, a canvas inside the browser for a video).
 *
 * The package that reads image files keeps its own sampler in `intake/pixels/`; the two do the
 * same job and could be joined.
 */

/** Pixels as they come out of a canvas: RGBA, four bytes each. */
export type Pixels = { data: ArrayLike<number>; width: number; height: number };

/** A picture's pixels and how much it counts against the others (1 by default). */
export type Sample = { pixels: Pixels; weight?: number };

/** Colours closer than this (OKLab distance) are one colour: about what an eye barely tells apart. */
const SAME = 0.06;

/** Colours under this share of the area are noise (anti-aliasing, a speck). */
const LEAST = 0.02;

/** The most colours kept. */
const MOST = 6;

type Bucket = { r: number; g: number; b: number; weight: number };

/**
 * The main colours of the samples, largest share first. Transparent pixels are left out. Pixels
 * are first put into small boxes of nearby colour, then boxes that look the same are merged, and
 * each colour is the weighted average of what was merged into it, so it is a colour that is really
 * there rather than the corner of a box.
 */
export function palette(samples: Sample[], where: string, most = MOST): SeenColor[] {
	const boxes = new Map<number, Bucket>();
	let total = 0;
	for (const { pixels, weight = 1 } of samples) {
		const count = pixels.width * pixels.height;
		const { data } = pixels;
		let opaque = 0;
		for (let i = 3; i < data.length && i < count * 4; i += 4) if (data[i] >= 128) opaque++;
		if (!opaque || weight <= 0) continue;
		// Each picture counts by its weight, not by its pixel count, so one large picture does not drown the rest.
		const each = weight / opaque;
		for (let i = 0; i + 3 < data.length && i < count * 4; i += 4) {
			if (data[i + 3] < 128) continue;
			const r = data[i];
			const g = data[i + 1];
			const b = data[i + 2];
			const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
			const box = boxes.get(key) ?? { r: 0, g: 0, b: 0, weight: 0 };
			box.r += r * each;
			box.g += g * each;
			box.b += b * each;
			box.weight += each;
			boxes.set(key, box);
			total += each;
		}
	}
	if (!total) return [];

	const merged: { color: RGBA; sum: Bucket }[] = [];
	for (const box of [...boxes.values()].sort((a, b) => b.weight - a.weight)) {
		const color = { r: box.r / box.weight, g: box.g / box.weight, b: box.b / box.weight, a: 1 };
		const near = merged.find((entry) => deltaE(entry.color, color) < SAME);
		if (near) {
			near.sum.r += box.r;
			near.sum.g += box.g;
			near.sum.b += box.b;
			near.sum.weight += box.weight;
			near.color = { r: near.sum.r / near.sum.weight, g: near.sum.g / near.sum.weight, b: near.sum.b / near.sum.weight, a: 1 };
		} else merged.push({ color, sum: { ...box } });
	}

	return merged
		.map((entry) => ({ hex: toHex(entry.color).toLowerCase(), share: entry.sum.weight / total }))
		.filter((entry) => entry.share >= LEAST)
		.sort((a, b) => b.share - a.share)
		.slice(0, most)
		.map((entry) => ({ hex: entry.hex, share: Math.round(entry.share * 1000) / 1000, where }));
}

/**
 * How much there is to see in a picture: the spread of its brightness, 0 for a flat picture. Used
 * to pick a film's poster frame, so it is not a black fade-in or a white title card.
 */
export function liveliness({ data, width, height }: Pixels): number {
	const count = width * height;
	if (!count) return 0;
	let sum = 0;
	let squares = 0;
	let seen = 0;
	for (let i = 0; i + 3 < data.length && i < count * 4; i += 4) {
		const light = (0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]) / 255;
		sum += light;
		squares += light * light;
		seen++;
	}
	if (!seen) return 0;
	const mean = sum / seen;
	// A mostly black or mostly white frame scores low even with a little detail in it.
	const middle = 1 - Math.abs(mean - 0.5) * 2;
	return Math.sqrt(Math.max(0, squares / seen - mean * mean)) * (0.5 + 0.5 * middle);
}
