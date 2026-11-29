import { Resvg } from '@resvg/resvg-js';
import { parse, wcagLuminance } from 'culori';
import { GROUNDS, wholeCanvas, type Ground, type Measure } from '#lib/components/kit/logos/geometry.ts';

/**
 * Measures the logo for the kit's Logos page by rendering it (resvg, no browser): its canvas, the
 * part of it that is drawn on, and how much of the drawing's outline stands out on each ground. The page
 * uses these to draw clear space around the drawing itself and to say when a ground swallows it.
 */

/** Width of the small render the colours are counted on; enough for a fair share, quick to make. */
const SAMPLE = 240;
/** A pixel against its ground below this contrast does not count as seen: 3 to 1, WCAG's minimum for graphics. */
const VISIBLE = 3;
/** Comfortable: as much contrast as body text needs. */
const STRONG = 4.5;
/**
 * An edge at this contrast still holds the logo's shape: a badge's own frame (Ritter Sport's gold
 * on white, about 2.9 to 1) keeps the badge together, while a dark logo on a mid blue (telli's
 * #252525 on #004FE1, 2.3 to 1) does not.
 */
const EDGE = 2.5;
/**
 * On the brand's own light page ground a logo's colour may be lighter: it counts as reading there
 * when its area differs from the ground by this much (the rule the exports and the audit share). A
 * vivid orange on cream (Fizzle's #FF821F on #FCFAF7, 2.4 to 1) is the brand's own logo on its own
 * page, plainly seen; a white logo on cream (Linear, about 1.05 to 1) is not. Dark and brand-colour
 * grounds keep 3 to 1.
 */
const PAGE = 1.8;
/** Pixels more transparent than this are edges and shadows; they do not count. */
const SOLID = 200;
/** Pixels this transparent are the ground showing through. */
const CLEAR = 64;
/** How near (in sample pixels) a solid pixel must be to the ground to be part of the outline. */
const REACH = 2;

const channel = (value: number) => {
	const c = value / 255;
	return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};

/** The relative luminance (WCAG) of a CSS colour, or undefined if it cannot be read. */
export function luminance(css: string): number | undefined {
	const colour = parse(css);
	return colour ? wcagLuminance(colour) : undefined;
}

const contrast = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

/**
 * The logo's measurements against the three grounds (CSS colours). Undefined for an SVG that
 * cannot be rendered; the page then shows the whole canvas and makes no claims about contrast.
 */
export function measure(svg: string, grounds: Record<Ground, string>): Measure | undefined {
	let width: number, height: number, inner: { x: number; y: number; width: number; height: number } | undefined;
	let pixels: Uint8Array | Buffer, across: number;
	try {
		const full = new Resvg(svg, { fitTo: { mode: 'original' } });
		width = full.width;
		height = full.height;
		inner = full.innerBBox() ?? undefined;
		const sample = new Resvg(svg, { fitTo: { mode: 'width', value: SAMPLE } }).render();
		pixels = sample.pixels;
		across = sample.width;
	} catch {
		return undefined;
	}
	if (!(width > 0 && height > 0)) return undefined;

	// The drawn part, kept inside the canvas (a stroke can reach past the edge).
	let box = wholeCanvas(width, height);
	if (inner && inner.width > 0 && inner.height > 0) {
		const x = Math.max(0, inner.x);
		const y = Math.max(0, inner.y);
		const right = Math.min(width, inner.x + inner.width);
		const bottom = Math.min(height, inner.y + inner.height);
		if (right > x && bottom > y) box = { x, y, width: right - x, height: bottom - y };
	}

	// Only the drawing's outline meets the ground: a light shape inside a dark one is seen against
	// the dark one, whatever the ground. So the pixels counted are the solid ones next to a clear
	// one (or to the canvas edge), which also gives thin lettering its fair weight.
	const down = pixels.length / 4 / across;
	const clear = (x: number, y: number) => x < 0 || y < 0 || x >= across || y >= down || pixels[(y * across + x) * 4 + 3] < CLEAR;
	const outline = (x: number, y: number) => {
		for (let dy = -REACH; dy <= REACH; dy++) for (let dx = -REACH; dx <= REACH; dx++) if (clear(x + dx, y + dy)) return true;
		return false;
	};
	const levels = GROUNDS.map((ground) => luminance(grounds[ground]));
	const seen = [0, 0, 0];
	const strong = [0, 0, 0];
	const edged = [0, 0, 0];
	const covered = [0, 0, 0];
	const page = [0, 0, 0];
	let solid = 0;
	let counted = 0;
	for (let y = 0; y < down; y++)
		for (let x = 0; x < across; x++) {
			const i = (y * across + x) * 4;
			if (pixels[i + 3] < SOLID) continue;
			const own = 0.2126 * channel(pixels[i]) + 0.7152 * channel(pixels[i + 1]) + 0.0722 * channel(pixels[i + 2]);
			solid++;
			levels.forEach((level, g) => {
				const ratio = level === undefined ? Infinity : contrast(own, level);
				if (ratio >= VISIBLE) covered[g]++;
				if (ratio >= PAGE) page[g]++;
			});
			if (!outline(x, y)) continue;
			counted++;
			levels.forEach((level, g) => {
				const ratio = level === undefined ? Infinity : contrast(own, level);
				if (ratio >= VISIBLE) seen[g]++;
				if (ratio >= STRONG) strong[g]++;
				if (ratio >= EDGE) edged[g]++;
			});
		}
	// How much of the logo reads on a ground: the most of three views, because a logo reads when its
	// outline stands out at 3 to 1, or when the main mass of it does (Halde's drill has a pale grey
	// bit at its edge but is plainly there), or when its own frame holds the shape (a badge).
	const share = (counts: number[], of: number, g: number) => (of ? counts[g] / of : 1);
	// On the light page ground, also the area at the page's lower bar (`PAGE`).
	const reads = Object.fromEntries(
		GROUNDS.map((ground, g) => [
			ground,
			Math.max(share(seen, counted, g), share(covered, solid, g), share(edged, counted, g), ground === 'light' ? share(page, solid, g) : 0)
		])
	) as Record<Ground, number>;
	const comfortable = Object.fromEntries(GROUNDS.map((ground, g) => [ground, counted ? strong[g] / counted : 1])) as Record<Ground, number>;
	const area = Object.fromEntries(GROUNDS.map((ground, g) => [ground, solid ? covered[g] / solid : 1])) as Record<Ground, number>;
	return { width, height, box, reads, strong: comfortable, area };
}
