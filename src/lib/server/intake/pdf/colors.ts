import { converter, formatHex } from 'culori';
import type { SeenColor } from '#lib/intake.ts';
import type { Line } from './text.ts';

/**
 * The colours of a PDF. Two kinds of evidence: what is painted (shapes, text and pictures, each
 * weighted by the area it covers) and what is printed (a guideline writes "Crust rust #B4472B"
 * beside or inside a swatch). Painted colours that are nearly the same are one colour; a printed
 * colour is taken exactly as printed, with the name printed next to it. Pure, so it can be tested
 * without a PDF.
 */

/** Something painted in one colour, with the area it covers (in square points) and where. */
export type Paint = { hex: string; area: number; kind: 'shapes' | 'text' | 'pictures'; page: number };

/** A colour a page prints as a code, with the name printed beside it if there is one. */
export type Printed = { hex: string; name?: string; page: number };

const toLab = converter('oklab');

/** OKLab distance below which two colours count as one (about what an eye cannot tell apart side by side). */
const SAME = 0.035;
/** How far a painted colour may be from a printed code and still be that colour (print and screen conversions drift). */
const PRINTED_MATCH = 0.06;

export const distance = (a: string, b: string) => {
	const x = toLab(a);
	const y = toLab(b);
	if (!x || !y) return Infinity;
	return Math.hypot(x.l - y.l, x.a - y.a, x.b - y.b);
};

const hex2 = (value: number) => Math.max(0, Math.min(255, Math.round(value))).toString(16).padStart(2, '0');
export const rgbHex = (r: number, g: number, b: number) => `#${hex2(r)}${hex2(g)}${hex2(b)}`;

/** "#B4472B", "#b47", "HEX B4472B" -> "#b4472b". */
function normalHex(code: string): string {
	const digits = code.replace(/^(#|hex:?\s*)/i, '').toLowerCase();
	return `#${digits.length === 3 ? [...digits].map((c) => c + c).join('') : digits}`;
}

const HEX_CODE = /(?:#|\bhex:?\s*)([0-9a-f]{6}|[0-9a-f]{3})\b/gi;
const RGB_CODE = /\brgb:?\s*\(?\s*(\d{1,3})\s*[,/ ]\s*(\d{1,3})\s*[,/ ]\s*(\d{1,3})\s*\)?/gi;
/** Other ways of writing a colour that sit on the same line as a hex code, never a name. */
const CODE_WORDS = /\b(hex|rgb|cmyk|pantone|pms|ral|hks|c\s?\d+\s?m\s?\d+)\b.*$/i;

/** A short label that could be a colour's name: a few words, letters, not a sentence. */
function asName(text: string): string | undefined {
	const name = text
		.replace(HEX_CODE, '')
		.replace(RGB_CODE, '')
		.replace(CODE_WORDS, '')
		.replace(/[\s:|/–—-]+$/, '')
		.replace(/^[\s:|/–—-]+/, '')
		// "Our rust red is #B4472B": the verb before the code is not part of the name.
		.replace(/\s+(is|are|was|=)$/i, '')
		.trim();
	if (!name || name.length > 40 || name.split(/\s+/).length > 5 || !/[a-z]{2}/i.test(name) || /[.!?]$/.test(name)) return undefined;
	return name;
}

/**
 * The colours the pages print as codes (hex, or RGB numbers), each with its name: the words
 * before the code on the same line, or else a short line just above it in about the same place
 * and size (a swatch label).
 */
export function printedColors(lines: Line[]): Printed[] {
	const found = new Map<string, Printed>();
	lines.forEach((line, index) => {
		const codes = [
			...[...line.text.matchAll(HEX_CODE)].map((match) => ({ hex: normalHex(match[1]), at: match.index ?? 0 })),
			...[...line.text.matchAll(RGB_CODE)]
				.filter((match) => [match[1], match[2], match[3]].every((value) => Number(value) <= 255))
				.map((match) => ({ hex: rgbHex(Number(match[1]), Number(match[2]), Number(match[3])), at: match.index ?? 0 }))
		];
		for (const code of codes) {
			let name = asName(line.text.slice(0, code.at));
			if (!name) {
				const above = lines
					.slice(Math.max(0, index - 6), index)
					.reverse()
					.find(
						(other) =>
							other.page === line.page &&
							line.y - other.y > 0 &&
							line.y - other.y <= line.size * 3 &&
							Math.abs(other.x - line.x) <= line.size * 2 &&
							other.size <= line.size * 1.5
					);
				if (above) name = asName(above.text);
			}
			const seen = found.get(code.hex);
			if (!seen || (!seen.name && name)) found.set(code.hex, { hex: code.hex, page: line.page, ...(name ? { name } : {}) });
		}
	});
	return [...found.values()];
}

type Cluster = { hex: string; weight: number; members: Map<string, number>; kinds: Set<Paint['kind']>; pages: Set<number>; printed?: Printed };

const pageList = (pages: Set<number>) => {
	const sorted = [...pages].sort((a, b) => a - b);
	if (sorted.length === 1) return `page ${sorted[0]}`;
	if (sorted.length > 3 && sorted[sorted.length - 1] - sorted[0] === sorted.length - 1) return `pages ${sorted[0]}–${sorted[sorted.length - 1]}`;
	return `pages ${sorted.slice(0, 6).join(', ')}${sorted.length > 6 ? ' and more' : ''}`;
};

const kindList = (kinds: Set<Paint['kind']>) => {
	const list = (['shapes', 'text', 'pictures'] as const).filter((kind) => kinds.has(kind));
	return list.length > 1 ? `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}` : list[0];
};

/** The least share of the painted area a colour needs to be listed, unless it is printed. */
const MIN_SHARE = 0.004;
/** The most painted colours listed (printed ones come on top). */
const MAX_COLORS = 12;
/** Colours seen only in pictures need a larger share to count, and only a few are listed: a photo is not a palette. */
const MIN_PICTURE_SHARE = 0.01;
const MAX_PICTURE_COLORS = 6;
/** Pictures' colours closer than this (OKLab) are one colour. */
const PICTURE_SAME = 0.09;

/**
 * Painted and printed colours as one list. Painted colours within `SAME` of each other are one
 * cluster, shown as its most used exact colour; `share` is its part of all painted area. A printed
 * code close to a cluster names it and gives the exact hex; printed codes that nothing on the
 * pages is painted in are listed with share 0. Printed colours come first, in the order printed.
 */
export function colorList(paints: Paint[], printed: Printed[]): SeenColor[] {
	const byHex = new Map<string, Paint[]>();
	for (const paint of paints) if (paint.area > 0) byHex.set(paint.hex, [...(byHex.get(paint.hex) ?? []), paint]);
	const exact = [...byHex].map(([hex, list]) => ({ hex, weight: list.reduce((sum, paint) => sum + paint.area, 0), list })).sort((a, b) => b.weight - a.weight);
	const total = exact.reduce((sum, entry) => sum + entry.weight, 0);
	const clusters: Cluster[] = [];
	for (const entry of exact) {
		const near = clusters.find((cluster) => distance(cluster.hex, entry.hex) < SAME);
		const cluster = near ?? { hex: entry.hex, weight: 0, members: new Map(), kinds: new Set(), pages: new Set() };
		if (!near) clusters.push(cluster);
		cluster.weight += entry.weight;
		cluster.members.set(entry.hex, entry.weight);
		for (const paint of entry.list) {
			cluster.kinds.add(paint.kind);
			cluster.pages.add(paint.page);
		}
	}
	// Pictures (photos, gradients) spread over many nearby colours: there a wider step is still one colour.
	for (let i = clusters.length - 1; i > 0; i--) {
		const cluster = clusters[i];
		if (cluster.kinds.size !== 1 || !cluster.kinds.has('pictures')) continue;
		const into = clusters.slice(0, i).find((other) => distance(other.hex, cluster.hex) < PICTURE_SAME);
		if (!into) continue;
		into.weight += cluster.weight;
		for (const [hex, weight] of cluster.members) into.members.set(hex, (into.members.get(hex) ?? 0) + weight);
		for (const kind of cluster.kinds) into.kinds.add(kind);
		for (const page of cluster.pages) into.pages.add(page);
		clusters.splice(i, 1);
	}
	const result: SeenColor[] = [];
	const used = new Set<Cluster>();
	for (const code of printed) {
		const match = clusters
			.filter((cluster) => !used.has(cluster))
			.map((cluster) => ({ cluster, gap: Math.min(...[...cluster.members.keys()].map((hex) => distance(hex, code.hex))) }))
			.filter((entry) => entry.gap < PRINTED_MATCH)
			.sort((a, b) => a.gap - b.gap)[0]?.cluster;
		if (match) used.add(match);
		const named = code.name ? `printed as "${code.name}" on page ${code.page}` : `printed as a code on page ${code.page}`;
		result.push({
			hex: code.hex,
			share: match && total ? round(match.weight / total) : 0,
			where: match ? `${named}; used in ${kindList(match.kinds)} on ${pageList(match.pages)}` : `${named}; not used on the pages`,
			...(code.name ? { name: code.name } : {})
		});
	}
	let fromPictures = 0;
	const painted = clusters
		.filter((cluster) => {
			if (used.has(cluster) || !total) return false;
			if (cluster.kinds.size === 1 && cluster.kinds.has('pictures')) return cluster.weight / total >= MIN_PICTURE_SHARE && ++fromPictures <= MAX_PICTURE_COLORS;
			return cluster.weight / total >= MIN_SHARE;
		})
		.slice(0, MAX_COLORS)
		.map((cluster) => ({ hex: formatHex(cluster.hex) ?? cluster.hex, share: round(cluster.weight / total), where: `${kindList(cluster.kinds)} on ${pageList(cluster.pages)}` }));
	return [...result, ...painted];
}

const round = (share: number) => Math.round(share * 1000) / 1000;

/** The colour buckets of a picture's pixels: 5 bits per channel, transparent pixels left out. */
export function pixelColors(rgba: Uint8ClampedArray | Uint8Array, step = 1): Map<string, number> {
	const buckets = new Map<string, number>();
	for (let i = 0; i < rgba.length; i += 4 * step) {
		if (rgba[i + 3] < 128) continue;
		const hex = rgbHex((rgba[i] >> 3) * 8 + 4, (rgba[i + 1] >> 3) * 8 + 4, (rgba[i + 2] >> 3) * 8 + 4);
		buckets.set(hex, (buckets.get(hex) ?? 0) + 1);
	}
	return buckets;
}
