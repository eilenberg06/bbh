/**
 * What the pixels of a picture say about colour: its few dominant colours with how much of the
 * picture each covers, whether it is light or dark, how much of it is see-through, and the plain
 * background it may sit on. Pure functions over RGBA pixels, so pictures from any reader (an
 * upload, a PDF page, a video frame) are measured the same way.
 */

/** RGBA pixels, four bytes per pixel, row after row, not premultiplied. */
export type Pixels = { width: number; height: number; data: Uint8Array | Uint8ClampedArray };

/** A colour that covers `share` (0 to 1) of the measured area. */
export type Dominant = { hex: string; share: number };

/** OKLab, where equal distances look about equally different. */
export type Lab = { l: number; a: number; b: number };

const linear = (channel: number) => {
	const c = channel / 255;
	return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};

export function oklab(r: number, g: number, b: number): Lab {
	const [lr, lg, lb] = [linear(r), linear(g), linear(b)];
	const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
	const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
	const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
	return {
		l: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
		a: 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
		b: 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
	};
}

export const labDistance = (x: Lab, y: Lab) => Math.hypot(x.l - y.l, x.a - y.a, x.b - y.b);

/** WCAG relative luminance, 0 (black) to 1 (white). */
export const luminance = (r: number, g: number, b: number) => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);

const toHex = (r: number, g: number, b: number) =>
	`#${[r, g, b].map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('')}`;

export function fromHex(hex: string): [number, number, number] {
	const h = hex.replace('#', '');
	const full = h.length === 3 ? [...h].map((c) => c + c).join('') : h;
	return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16)) as [number, number, number];
}

/** A pixel counts as part of the picture when it is at least this opaque; softer edges are left out of colour. */
const SOLID = 200;

/** Pixels whose colours are closer than this in OKLab are one colour (antialiasing, JPEG noise, a soft gradient). */
const SAME = 0.06;

type Bin = { weight: number; r: number; g: number; b: number; lab: Lab };

/**
 * Pixels in buckets of 32 levels per channel, each with the mean of its real pixels. `include`
 * picks which pixels count (by index); by default every solid one.
 */
function bins(pixels: Pixels, include?: (index: number) => boolean): Bin[] {
	const map = new Map<number, { weight: number; r: number; g: number; b: number }>();
	const { data } = pixels;
	for (let i = 0, p = 0; i < data.length; i += 4, p++) {
		if (data[i + 3] < SOLID) continue;
		if (include && !include(p)) continue;
		const key = ((data[i] >> 3) << 10) | ((data[i + 1] >> 3) << 5) | (data[i + 2] >> 3);
		const bin = map.get(key);
		if (bin) {
			bin.weight++;
			bin.r += data[i];
			bin.g += data[i + 1];
			bin.b += data[i + 2];
		} else map.set(key, { weight: 1, r: data[i], g: data[i + 1], b: data[i + 2] });
	}
	return [...map.values()].map((bin) => {
		const [r, g, b] = [bin.r / bin.weight, bin.g / bin.weight, bin.b / bin.weight];
		return { weight: bin.weight, r, g, b, lab: oklab(r, g, b) };
	});
}

/**
 * The dominant colours, most covering first. Buckets are taken from the biggest down; each joins
 * the first colour it is close to, or starts a new one. A colour is shown as its biggest bucket's
 * mean, so a flat logo colour comes out exactly as drawn rather than blended with its edges.
 * Shares are of all solid pixels counted, so colours left out (under `minShare`) are missing
 * from the sum.
 */
export function dominantColors(
	pixels: Pixels,
	{
		max = 6,
		minShare = 0.01,
		include,
		same = SAME
	}: { max?: number; minShare?: number; include?: (index: number) => boolean; same?: number } = {}
): Dominant[] {
	const all = bins(pixels, include).sort((x, y) => y.weight - x.weight);
	const total = all.reduce((sum, bin) => sum + bin.weight, 0);
	if (!total) return [];
	const groups: { lead: Bin; weight: number }[] = [];
	for (const bin of all) {
		const group = groups.find((entry) => labDistance(entry.lead.lab, bin.lab) < same);
		if (group) group.weight += bin.weight;
		else groups.push({ lead: bin, weight: bin.weight });
	}
	return groups
		.sort((x, y) => y.weight - x.weight)
		.map((group) => ({ hex: toHex(group.lead.r, group.lead.g, group.lead.b), share: round(group.weight / total) }))
		.filter((color) => color.share >= minShare)
		.slice(0, max);
}

const round = (share: number) => Math.round(share * 1000) / 1000;

/** How far `point` is from the straight line between `from` and `to`, in OKLab. */
function offLine(point: Lab, from: Lab, to: Lab): number {
	const along = [to.l - from.l, to.a - from.a, to.b - from.b];
	const rel = [point.l - from.l, point.a - from.a, point.b - from.b];
	const length = along.reduce((sum, v) => sum + v * v, 0);
	const t = length ? Math.min(1, Math.max(0, rel.reduce((sum, v, i) => sum + v * along[i], 0) / length)) : 0;
	return Math.hypot(...rel.map((v, i) => v - t * along[i]));
}

/**
 * Leaves out the colours that are only edges: where two colours of a flat picture meet (or a
 * colour meets the ground it was exported on), smoothing and JPEG make in-between shades. A
 * smaller colour lying on the line between two bigger ones (or one bigger one and `ground`) is
 * such a blend; its share goes to the nearer of the two. Colours in `keep` (the ones a file
 * declares) are never blends.
 */
export function withoutBlends(colors: Dominant[], { ground, keep = [] }: { ground?: string; keep?: string[] } = {}): Dominant[] {
	const kept: (Dominant & { lab: Lab })[] = [];
	const anchors = ground ? [oklab(...fromHex(ground))] : [];
	for (const color of colors) {
		const lab = oklab(...fromHex(color.hex));
		const ends = keep.includes(color.hex) ? [] : [...kept.map((entry) => entry.lab), ...anchors];
		let blend = false;
		for (let i = 0; i < ends.length && !blend; i++)
			for (let j = i + 1; j < ends.length && !blend; j++) if (offLine(lab, ends[i], ends[j]) < 0.03) blend = true;
		if (!blend) {
			kept.push({ ...color, lab });
			continue;
		}
		const nearest = kept.reduce((best, entry) => (labDistance(entry.lab, lab) < labDistance(best.lab, lab) ? entry : best), kept[0]);
		nearest.share = round(nearest.share + color.share);
	}
	return kept.map(({ hex, share }) => ({ hex, share }));
}

/** How light the picture is on average, by OKLab lightness of its solid pixels. */
export function tone(pixels: Pixels, include?: (index: number) => boolean): { lightness: number; tone: 'light' | 'dark' | 'medium' } {
	const all = bins(pixels, include);
	const total = all.reduce((sum, bin) => sum + bin.weight, 0);
	const lightness = total ? all.reduce((sum, bin) => sum + bin.lab.l * bin.weight, 0) / total : 0;
	return { lightness: Math.round(lightness * 100) / 100, tone: lightness >= 0.68 ? 'light' : lightness <= 0.45 ? 'dark' : 'medium' };
}

/**
 * The share of solid pixels that would nearly vanish on a white page (contrast to white under
 * 1.5 to 1). Most of a logo vanishing on white means it is drawn for dark backgrounds.
 */
export function shareLightOnWhite(pixels: Pixels, include?: (index: number) => boolean): number {
	const all = bins(pixels, include);
	const total = all.reduce((sum, bin) => sum + bin.weight, 0);
	if (!total) return 0;
	return round(all.filter((bin) => 1.05 / (luminance(bin.r, bin.g, bin.b) + 0.05) < 1.5).reduce((sum, bin) => sum + bin.weight, 0) / total);
}

/** Share of all pixels that are at least partly see-through, and whether the edge of the picture is. */
export function transparency(pixels: Pixels): { share: number; clearEdges: boolean } {
	const { data, width, height } = pixels;
	let clear = 0;
	for (let i = 3; i < data.length; i += 4) if (data[i] < 250) clear++;
	let edge = 0;
	let edgeClear = 0;
	forEdge(width, height, (p) => {
		edge++;
		if (data[p * 4 + 3] < 128) edgeClear++;
	});
	return { share: round(clear / Math.max(1, width * height)), clearEdges: edge > 0 && edgeClear / edge > 0.6 };
}

function forEdge(width: number, height: number, visit: (index: number) => void) {
	for (let x = 0; x < width; x++) {
		visit(x);
		if (height > 1) visit((height - 1) * width + x);
	}
	for (let y = 1; y < height - 1; y++) {
		visit(y * width);
		if (width > 1) visit(y * width + width - 1);
	}
}

/**
 * The plain colour a picture sits on, if its edge is almost all one solid colour (a logo exported
 * on white, a graphic on a coloured card). Undefined for a cut-out or a photo.
 */
export function background(pixels: Pixels): Dominant | undefined {
	const { width, height, data } = pixels;
	const edge = new Set<number>();
	forEdge(width, height, (p) => edge.add(p));
	const [top] = dominantColors(pixels, { max: 1, minShare: 0, include: (p) => edge.has(p) });
	if (!top || top.share < 0.85) return undefined;
	// Edge pixels that are see-through do not count as the background: most of the edge must be solid.
	let solid = 0;
	for (const p of edge) if (data[p * 4 + 3] >= SOLID) solid++;
	return solid / edge.size > 0.85 ? top : undefined;
}

/**
 * Which pixels are the artwork: solid ones that are not the background colour. Returned as one
 * byte per pixel (1 for artwork), for the layout and for colours that leave the background out.
 */
export function artworkMask(pixels: Pixels, behind?: Dominant): Uint8Array {
	const { data, width, height } = pixels;
	const mask = new Uint8Array(width * height);
	const ground = behind ? oklab(...fromHex(behind.hex)) : undefined;
	for (let p = 0; p < mask.length; p++) {
		const i = p * 4;
		if (data[i + 3] < 128) continue;
		if (ground && labDistance(oklab(data[i], data[i + 1], data[i + 2]), ground) < 0.1) continue;
		mask[p] = 1;
	}
	return mask;
}

/** A plain word for a colour ("rust red" is beyond it: "red"), for summaries a person reads. */
export function colorWord(hex: string): string {
	const { l, a, b } = oklab(...fromHex(hex));
	const chroma = Math.hypot(a, b);
	const hue = ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360;
	const warm = hue >= 30 && hue < 110;
	// Warm colours with little chroma read as cream when light and brown when dark, not as grey.
	if (warm && chroma >= 0.01 && chroma < 0.09 && (l > 0.8 || l < 0.55)) return l > 0.8 ? 'cream' : l < 0.3 ? 'dark brown' : 'brown';
	if (chroma < 0.03) return l > 0.93 ? 'white' : l < 0.25 ? 'black' : l > 0.7 ? 'light grey' : l < 0.45 ? 'dark grey' : 'grey';
	if (warm && chroma < 0.09) return 'beige';
	if (hue >= 35 && hue < 80 && l < 0.55 && chroma < 0.12) return 'brown';
	const word =
		hue < 20 || hue >= 345 ? 'pink' : hue < 45 ? 'red' : hue < 80 ? 'orange' : hue < 120 ? 'yellow' : hue < 165 ? 'green' : hue < 210 ? 'teal' : hue < 270 ? 'blue' : hue < 310 ? 'purple' : 'pink';
	return l > 0.85 && chroma < 0.12 ? `pale ${word}` : l < 0.35 ? `dark ${word}` : word;
}

/** "cream #f3ead9 (41 %), red #b4472b (22 %)": colours for a summary. */
export const describeColors = (colors: Dominant[], count = 3) =>
	colors
		.slice(0, count)
		.map((color) => `${colorWord(color.hex)} ${color.hex}${color.share ? ` (${Math.round(color.share * 100)} %)` : ''}`)
		.join(', ');

/**
 * Replaces each measured colour by a declared one when they are the same to the eye, so a logo
 * whose SVG says `#B4472B` reports exactly that rather than what the renderer blended.
 */
export function snapTo(measured: Dominant[], declared: string[]): Dominant[] {
	const labs = declared.map((hex) => ({ hex: hex.toLowerCase(), lab: oklab(...fromHex(hex)) }));
	const result: Dominant[] = [];
	for (const color of measured) {
		const lab = oklab(...fromHex(color.hex));
		const near = labs.map((entry) => ({ ...entry, d: labDistance(entry.lab, lab) })).sort((x, y) => x.d - y.d)[0];
		const hex = near && near.d < 0.04 ? near.hex : color.hex;
		const same = result.find((entry) => entry.hex === hex);
		if (same) same.share = round(same.share + color.share);
		else result.push({ hex, share: color.share });
	}
	return result;
}
