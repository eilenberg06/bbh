import { Resvg } from '@resvg/resvg-js';
import { converter, differenceEuclidean, formatHex, parse } from 'culori';
import type { Alternative, Finding } from '#lib/audit.ts';
import { hex } from '#lib/brand-json.ts';
import { TOKENS, type Draft, type Palette } from '#lib/brand.ts';
import { drawableSvg } from '../../intake/pixels/svg.ts';
import type { AuditContext, Rule } from '../index.ts';

/**
 * The logo, looked at as a file: is there a vector at all, does it carry live text, does it still
 * read at 32 px, how many colours it has, whether it can be seen on the dark and the light
 * background, whether a fresh brand's logo is in its own palette, and whether there is a square
 * mark for an icon. It reads the chosen logo's SVG (`logoSvg`) and what the sources say about
 * logos; it never calls a model.
 *
 * Only "there is no usable vector logo for a brand that says it has one" blocks. Everything else
 * is `should` or `nice`: a fresh brand whose only logo is one F13 drawing (detailed, many colours,
 * not square) must still be able to pass the gates.
 */

/** A logo is looked at as if it sat in a square this big, as a favicon or app icon shows it. */
const ICON_PX = 32;
/** A shape smaller than this at icon size is a speck or gone. */
const TINY_PX = 1.5;
/** A stroke thinner than this at icon size disappears. */
const THIN_PX = 0.5;
/** More shapes or path segments than this and the drawing turns to mush when small. */
const MAX_SHAPES = 30;
const MAX_SEGMENTS = 400;
/** WCAG's contrast for graphics: below 3 to 1 a shape is hard to tell from what is behind it. */
const GRAPHIC_CONTRAST = 3;
/** Below this share of its area standing out from the background, a logo cannot be read on it. */
const READABLE_SHARE = 0.5;
/** Longer side over shorter side; up to this a mark sits in a square icon without shrinking much. */
const SQUARE_RATIO = 1.4;
/** Colours closer than this (OKLab) count as one. */
const SAME_COLOUR = 0.04;
/** A colour this close (OKLab) to one of the palette's is in the palette. */
const IN_PALETTE = 0.1;
/** Below this chroma a colour is a neutral (black, white, a grey), and fits any palette. */
const NEUTRAL_CHROMA = 0.04;
/** shadcn's neutral dark and light backgrounds, for a brand without a palette yet. */
const DEFAULT_DARK = 'oklch(0.145 0 0)';
const DEFAULT_LIGHT = '#ffffff';

const oklch = converter('oklch');
const rgb = converter('rgb');
const distance = differenceEuclidean('oklab');

type Box = { x0: number; y0: number; x1: number; y1: number };

/** One element that paints something, with what it inherited from its groups. */
type Shape = {
	tag: string;
	fill?: string;
	stroke?: string;
	strokeWidth: number;
	/** In user units, without transforms. Unknown under a transform, for `use`, `text` and `image`. */
	box?: Box;
	/** Path segments (or 1 for a basic shape). */
	segments: number;
};

export type SvgReport = {
	/** False if the SVG does not open at all. */
	opens: boolean;
	width: number;
	height: number;
	/** The drawn content in user units, as resvg sees it. */
	content?: { width: number; height: number };
	shapes: Shape[];
	/** Raster pictures inside the SVG (`<image>`). */
	images: number;
	/** Live text, with its colour (hex) and the families it asks for. */
	texts: { words: string; fill: string; family?: string }[];
	/** Distinct colours named in the file, by how many shapes use them (most first), as hex. */
	colours: string[];
	gradients: number;
	/** Pixels of a render, straight (not premultiplied) RGBA. */
	pixels?: { data: Uint8Array; width: number; height: number };
};

// ---------------------------------------------------------------------------------------------
// Reading the SVG

const HIDDEN = new Set([
	'defs',
	'clippath',
	'mask',
	'symbol',
	'pattern',
	'marker',
	'lineargradient',
	'radialgradient',
	'title',
	'desc',
	'metadata',
	'style'
]);
const SHAPES = new Set(['path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon', 'use', 'image', 'text']);

function attributes(source: string): Record<string, string> {
	const found: Record<string, string> = {};
	for (const [, name, , double, single] of source.matchAll(/([\w:-]+)\s*=\s*("([^"]*)"|'([^']*)')/g))
		found[name.toLowerCase()] = double ?? single ?? '';
	// `style` wins over presentation attributes, as in a browser.
	for (const rule of (found.style ?? '').split(';')) {
		const [name, ...value] = rule.split(':');
		if (name?.trim() && value.length) found[name.trim().toLowerCase()] = value.join(':').trim();
	}
	return found;
}

const number = (value: string | undefined, otherwise = 0) => {
	const n = Number.parseFloat(value ?? '');
	return Number.isFinite(n) ? n : otherwise;
};

const box = (xs: number[], ys: number[]): Box | undefined =>
	xs.length ? { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) } : undefined;

/**
 * The bounds of a path's points and control points (a little larger than the curve itself, which
 * errs towards calling a feature big enough), and its number of segments. `undefined` if `d` does
 * not parse.
 */
export function pathBounds(d: string): { box?: Box; segments: number } | undefined {
	const tokens = d.match(/[a-zA-Z]|[-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?/g) ?? [];
	const xs: number[] = [];
	const ys: number[] = [];
	let i = 0;
	let command = '';
	let [x, y, startX, startY, segments] = [0, 0, 0, 0, 0];
	const isCommand = (token: string | undefined) => token !== undefined && /^[a-zA-Z]$/.test(token);
	const take = () => (i < tokens.length && !isCommand(tokens[i]) ? Number(tokens[i++]) : Number.NaN);
	// Arc flags may be written together with what follows ("a2 2 0 011 1").
	const flag = () => {
		const token = tokens[i];
		if (token === undefined || isCommand(token) || !/^[01]/.test(token)) return Number.NaN;
		if (token.length === 1) i++;
		else tokens[i] = token.slice(1);
		return Number(token[0]);
	};
	const point = (px: number, py: number) => (xs.push(px), ys.push(py));
	while (i < tokens.length) {
		if (isCommand(tokens[i])) command = tokens[i++];
		else if (!command) return undefined;
		const relative = command !== command.toUpperCase();
		const [dx, dy] = relative ? [x, y] : [0, 0];
		const upper = command.toUpperCase();
		if (upper === 'Z') {
			[x, y] = [startX, startY];
			segments++;
			if (i < tokens.length && !isCommand(tokens[i])) return undefined;
			continue;
		}
		const values: number[] = [];
		const count = { M: 2, L: 2, T: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, A: 7 }[upper];
		if (count === undefined) return undefined;
		for (let k = 0; k < count; k++) values.push(upper === 'A' && (k === 3 || k === 4) ? flag() : take());
		if (values.some(Number.isNaN)) return undefined;
		if (upper === 'H') x = dx + values[0];
		else if (upper === 'V') y = dy + values[0];
		else {
			// Every pair but the arc's radii and flags is a point (end point last).
			const pairs = upper === 'A' ? [[values[5], values[6]]] : Array.from({ length: count / 2 }, (_, k) => [values[2 * k], values[2 * k + 1]]);
			for (const [px, py] of pairs.slice(0, -1)) point(dx + px, dy + py);
			const [ex, ey] = pairs.at(-1)!;
			[x, y] = [dx + ex, dy + ey];
		}
		point(x, y);
		if (upper === 'M') {
			[startX, startY] = [x, y];
			// Pairs after a moveto are linetos.
			command = relative ? 'l' : 'L';
		} else segments++;
	}
	return { box: box(xs, ys), segments };
}

function shapeBox(tag: string, a: Record<string, string>): { box?: Box; segments: number } | undefined {
	switch (tag) {
		case 'path':
			return pathBounds(a.d ?? '');
		case 'rect': {
			const [x, y] = [number(a.x), number(a.y)];
			return { box: { x0: x, y0: y, x1: x + number(a.width), y1: y + number(a.height) }, segments: 1 };
		}
		case 'circle':
		case 'ellipse': {
			const [cx, cy] = [number(a.cx), number(a.cy)];
			const [rx, ry] = tag === 'circle' ? [number(a.r), number(a.r)] : [number(a.rx), number(a.ry)];
			return { box: { x0: cx - rx, y0: cy - ry, x1: cx + rx, y1: cy + ry }, segments: 1 };
		}
		case 'line':
			return { box: box([number(a.x1), number(a.x2)], [number(a.y1), number(a.y2)]), segments: 1 };
		case 'polyline':
		case 'polygon': {
			const values = (a.points ?? '').match(/[-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?/g)?.map(Number) ?? [];
			const xs = values.filter((_, k) => k % 2 === 0);
			const ys = values.filter((_, k) => k % 2 === 1);
			return { box: box(xs.slice(0, ys.length), ys), segments: Math.max(1, ys.length - 1) };
		}
		default:
			return { segments: 1 };
	}
}

/** A colour named in the file, as hex; `undefined` for none, a gradient reference, or nonsense. */
function colourOf(value: string | undefined): string | undefined {
	if (!value) return undefined;
	const v = value.trim().toLowerCase();
	if (v === 'none' || v === 'transparent' || v.startsWith('url(')) return undefined;
	// currentColor is black in an <img>, which is how the logo is shown.
	const parsed = parse(v === 'currentcolor' ? '#000000' : v);
	return parsed ? formatHex(parsed) : undefined;
}

const tally = (colours: string[]) => {
	const counts = new Map<string, number>();
	for (const colour of colours) counts.set(colour, (counts.get(colour) ?? 0) + 1);
	return counts;
};

/**
 * Colours a hair apart are one colour: an F13 drawing shades every part slightly differently.
 * `counts` weighs each colour (shapes, or pixels); the result is most weight first.
 */
function distinctColours(counts: Map<string, number>): string[] {
	const clusters: { colour: string; count: number }[] = [];
	for (const [colour, count] of [...counts].sort((a, b) => b[1] - a[1])) {
		const near = clusters.find((cluster) => distance(cluster.colour, colour) < SAME_COLOUR);
		if (near) near.count += count;
		else clusters.push({ colour, count });
	}
	return clusters.sort((a, b) => b.count - a.count).map((cluster) => cluster.colour);
}

/** Every render of the audit is this many pixels on its longer side. */
const RENDER_PX = 256;

/**
 * Render options that fit the longer side to RENDER_PX. Fitting the width alone turns a logo with
 * `viewBox="0 0 1 300"` into a picture 256 by 76,800 pixels, gigabytes for one look at it.
 */
function fitted(svg: string) {
	const probe = new Resvg(svg, { font: { loadSystemFonts: false } });
	const mode = probe.width >= probe.height ? ('width' as const) : ('height' as const);
	return { fitTo: { mode, value: RENDER_PX } };
}

function render(svg: string): { pixels?: SvgReport['pixels']; content?: SvgReport['content']; width: number; height: number } | undefined {
	try {
		const safe = drawableSvg(svg);
		const image = new Resvg(safe, fitted(safe));
		const bbox = image.getBBox();
		const rendered = image.render();
		return {
			width: image.width,
			height: image.height,
			content: bbox && bbox.width > 0 && bbox.height > 0 ? { width: bbox.width, height: bbox.height } : undefined,
			pixels: { data: rendered.pixels, width: rendered.width, height: rendered.height }
		};
	} catch {
		return undefined;
	}
}

let last: { svg: string; report: SvgReport } | undefined;

/** Everything the rules want to know about an SVG. Worked out once per SVG, as all rules ask. */
export function inspect(svg: string): SvgReport {
	if (last?.svg === svg) return last.report;
	const source = svg.replace(/<!--[\s\S]*?-->/g, '').replace(/<!\[CDATA\[[\s\S]*?\]\]>/g, '');
	const shapes: Shape[] = [];
	const named: string[] = [];
	let images = 0;
	const textStyles: { fill: string; family?: string }[] = [];
	type Inherited = { fill?: string; stroke?: string; strokeWidth?: string; family?: string; transformed: boolean; hidden: boolean };
	const stack: Inherited[] = [{ transformed: false, hidden: false }];
	for (const [, closing, rawTag, rest, selfClosing] of source.matchAll(/<(\/?)([a-zA-Z][\w:-]*)([^>]*?)(\/?)>/g)) {
		const tag = rawTag.toLowerCase().replace(/^svg:/, '');
		if (closing) {
			if (stack.length > 1) stack.pop();
			continue;
		}
		const a = attributes(rest);
		const parent = stack.at(-1)!;
		const here: Inherited = {
			fill: a.fill ?? parent.fill,
			stroke: a.stroke ?? parent.stroke,
			strokeWidth: a['stroke-width'] ?? parent.strokeWidth,
			family: a['font-family'] ?? parent.family,
			transformed: parent.transformed || 'transform' in a,
			hidden: parent.hidden || HIDDEN.has(tag) || a.display === 'none'
		};
		if (tag === 'stop' && a['stop-color']) named.push(a['stop-color']);
		// Kept in the order of the <text> elements, to go with their words below.
		if (tag === 'text') textStyles.push({ fill: here.fill ?? '#000000', family: here.family });
		if (!here.hidden && SHAPES.has(tag)) {
			if (tag === 'image') images++;
			else {
				const measured = shapeBox(tag, a);
				// An unset fill is black, but a fill paints nothing on a line or on a path that is one.
				const flat = !!measured?.box && (measured.box.x1 === measured.box.x0 || measured.box.y1 === measured.box.y0);
				const fill = tag === 'line' || flat ? undefined : (here.fill ?? '#000000');
				const stroke = here.stroke;
				const strokeWidth = number(here.strokeWidth, 1);
				const paints = (fill && fill !== 'none') || (stroke && stroke !== 'none' && strokeWidth > 0);
				if (measured && paints) {
					shapes.push({
						tag,
						fill: fill === 'none' ? undefined : fill,
						stroke: stroke === 'none' ? undefined : stroke,
						strokeWidth,
						box: here.transformed || tag === 'use' || tag === 'text' ? undefined : measured.box,
						segments: measured.segments
					});
					if (fill && fill !== 'none') named.push(fill);
					if (stroke && stroke !== 'none') named.push(stroke);
				}
			}
		}
		if (!selfClosing) stack.push(here);
	}
	const texts = [...source.matchAll(/<text\b[^>]*>([\s\S]*?)<\/text>/gi)].map(([, inner], k) => ({
		fill: colourOf(textStyles[k]?.fill) ?? '#000000',
		family: textStyles[k]?.family,
		words: inner
			.replace(/<[^>]*>/g, '')
			.replace(/&amp;/g, '&')
			.replace(/&lt;/g, '<')
			.replace(/&gt;/g, '>')
			.replace(/&quot;/g, '"')
			.replace(/&#39;|&apos;/g, "'")
			.replace(/\s+/g, ' ')
			.trim()
	}));
	const drawn = render(svg);
	const report: SvgReport = {
		opens: !!drawn,
		width: drawn?.width ?? 0,
		height: drawn?.height ?? 0,
		content: drawn?.content,
		shapes,
		images,
		texts,
		colours: distinctColours(tally(named.map(colourOf).filter((c): c is string => !!c))),
		gradients: (source.match(/<(?:linear|radial)Gradient\b/gi) ?? []).length,
		pixels: drawn?.pixels
	};
	last = { svg, report };
	return report;
}

// ---------------------------------------------------------------------------------------------
// Measuring the render

const channel = (c: number) => {
	const s = c / 255;
	return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
};
const luminance = (r: number, g: number, b: number) => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
const contrast = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

/** WCAG contrast of two CSS colours. */
function contrastOf(a: string, b: string): number {
	const [x, y] = [rgb(hex(a)), rgb(hex(b))];
	if (!x || !y) return 21;
	return contrast(luminance(x.r * 255, x.g * 255, x.b * 255), luminance(y.r * 255, y.g * 255, y.b * 255));
}

/** The solid pixels of the render (edges left out: their colour is half background). */
function* solid({ data }: NonNullable<SvgReport['pixels']>) {
	for (let k = 0; k < data.length; k += 4) if (data[k + 3] >= 250) yield [data[k], data[k + 1], data[k + 2]] as const;
}

/** 0 to 1: how much of the logo's area stands out from this background by at least 3 to 1. */
export function readableShare(report: SvgReport, background: string, least = GRAPHIC_CONTRAST): number | undefined {
	if (!report.pixels) return undefined;
	const bg = rgb(hex(background));
	if (!bg) return undefined;
	const behind = luminance(bg.r * 255, bg.g * 255, bg.b * 255);
	let [all, standing] = [0, 0];
	for (const [r, g, b] of solid(report.pixels)) {
		all++;
		if (contrast(luminance(r, g, b), behind) >= least) standing++;
	}
	return all ? standing / all : undefined;
}

/** The SVG with its k-th `<text>` element taken out. */
const withoutText = (svg: string, k: number) => {
	let n = -1;
	return svg.replace(/<text\b[\s\S]*?<\/text>/gi, (element) => (++n === k ? '' : element));
};

function renderBare(svg: string): Uint8Array | undefined {
	try {
		const safe = drawableSvg(svg);
		return new Resvg(safe, fitted(safe)).render().pixels;
	} catch {
		return undefined;
	}
}

/**
 * Whether the words of the k-th text stand out from what is really behind them, on this page
 * colour: a white name on a green badge reads on a white page, though white on white would not.
 * The text's pixels are where the render with it differs from the render without it (both on
 * nothing, so a text the colour of the page still shows up); what is behind is the render without
 * it, laid on the page colour. `undefined` when the text draws nothing (its font is missing on this
 * machine): the caller then compares with the page colour alone.
 */
export function wordsStandOut(svg: string, k: number, fill: string, background: string, least = GRAPHIC_CONTRAST, enough = READABLE_SHARE): boolean | undefined {
	const full = renderBare(svg);
	const bare = renderBare(withoutText(svg, k));
	const ink = rgb(hex(fill));
	const page = rgb(hex(background));
	if (!full || !bare || full.length !== bare.length || !ink || !page) return undefined;
	const own = luminance(ink.r * 255, ink.g * 255, ink.b * 255);
	const under = [page.r * 255, page.g * 255, page.b * 255];
	let [covered, standing] = [0, 0];
	for (let i = 0; i < full.length; i += 4) {
		const changed = [0, 1, 2, 3].reduce((sum, c) => sum + Math.abs(full[i + c] - bare[i + c]), 0);
		// Only where the text is solid: its edges are half what is behind.
		if (changed < 60 || full[i + 3] < 250) continue;
		covered++;
		const alpha = bare[i + 3] / 255;
		const [r, g, b] = [0, 1, 2].map((c) => bare[i + c] * alpha + under[c] * (1 - alpha));
		if (contrast(own, luminance(r, g, b)) >= least) standing++;
	}
	return covered ? standing / covered >= enough : undefined;
}

/** 0 to 1: how much of the logo's solid area is (near) this colour. */
function inBrandColour(report: SvgReport, colour: string): number | undefined {
	if (!report.pixels) return undefined;
	const target = hex(colour);
	const seen = new Map<number, boolean>();
	let [all, near] = [0, 0];
	for (const [r, g, b] of solid(report.pixels)) {
		all++;
		const key = (r << 16) | (g << 8) | b;
		let close = seen.get(key);
		if (close === undefined) seen.set(key, (close = distance(target, `#${key.toString(16).padStart(6, '0')}`) < IN_PALETTE));
		if (close) near++;
	}
	return all ? near / all : undefined;
}

/** The palette's colours, both modes, without the error red (which is not a brand colour). */
const paletteColours = (palette: Palette) => [
	...new Set(
		TOKENS.filter((token) => token !== 'destructive').flatMap((token) => [hex(palette.light[token]), hex(palette.dark[token])])
	)
];

/**
 * How much of the logo's coloured area (neutrals left out) is in none of the palette's colours,
 * and which colours those are, most area first.
 */
export function offPalette(report: SvgReport, palette: Palette): { share: number; colours: string[] } | undefined {
	if (!report.pixels) return undefined;
	const own = paletteColours(palette);
	const verdict = new Map<number, string | false | null>();
	const area = new Map<string, number>();
	let [coloured, off] = [0, 0];
	for (const [r, g, b] of solid(report.pixels)) {
		const key = (r << 16) | (g << 8) | b;
		let seen = verdict.get(key);
		if (seen === undefined) {
			const colour = `#${key.toString(16).padStart(6, '0')}`;
			const chroma = oklch(colour)?.c ?? 0;
			// null: a neutral. false: in the palette. A string: the colour that is not.
			seen = chroma < NEUTRAL_CHROMA ? null : own.some((c) => distance(c, colour) < IN_PALETTE) ? false : colour;
			verdict.set(key, seen);
		}
		if (seen === null) continue;
		coloured++;
		if (seen) {
			off++;
			area.set(seen, (area.get(seen) ?? 0) + 1);
		}
	}
	if (!coloured) return { share: 0, colours: [] };
	// Where two shapes meet, a pixel mixes their colours; such slivers are not colours of the logo.
	for (const [colour, n] of area) if (n < 0.02 * coloured) area.delete(colour);
	return { share: off / coloured, colours: distinctColours(area) };
}

// ---------------------------------------------------------------------------------------------
// What the material says about logos

/** `liveText`: the words the file sets as live text, as its reader found them (`SeenLogo.liveText`). */
type Found = { where: string; vector: boolean; kind?: string; onDark?: boolean; liveText?: string[] };

const isSvgName = (name: string | undefined) => !!name && /\.svgz?(?:$|\?)/i.test(name);

/** Every logo the sources and the capture know of, vector or raster. */
export function materialLogos({ sources, extracts, captured }: AuditContext): Found[] {
	const found: Found[] = [];
	const covered = new Set<string>();
	for (const { source, extract } of extracts)
		for (const logo of extract.logos ?? []) {
			covered.add(source.id);
			found.push({
				where: `${source.name}: ${logo.file}`,
				vector: logo.format === 'svg',
				kind: logo.kind,
				onDark: logo.onDark,
				...(logo.liveText?.length ? { liveText: logo.liveText } : {})
			});
		}
	for (const source of sources) {
		if (covered.has(source.id) || !source.file) continue;
		if (source.kind === 'logo')
			found.push({ where: source.name, vector: source.file.type === 'image/svg+xml' || isSvgName(source.file.name) });
		else if (source.kind === 'image' && /logo/i.test(source.file.name)) found.push({ where: source.name, vector: false });
	}
	for (const entry of captured?.logos ?? [])
		found.push({
			where: `${captured!.meta.url}: ${entry.evidence?.[0]?.where ?? entry.value.src}`,
			vector: !!entry.value.svg || isSvgName(entry.value.file) || isSvgName(entry.value.src),
			kind: entry.value.kind,
			onDark: entry.value.onDark
		});
	if (captured?.assets.favicon)
		found.push({ where: `${captured.meta.url}: favicon`, vector: isSvgName(captured.assets.favicon), kind: 'favicon' });
	return found;
}

// ---------------------------------------------------------------------------------------------
// Ways out

const initial = (name: string) => [...name.trim()].find((c) => /\p{L}|\p{N}/u.test(c))?.toUpperCase() ?? name.trim()[0] ?? 'A';

const swatchesOf = (draft: Draft) =>
	draft.chosen.colors ? [hex(draft.chosen.colors.light.primary), hex(draft.chosen.colors.light.accent), hex(draft.chosen.colors.light.foreground)] : undefined;

/** A new flat mark, square, in the brand's palette: the ready-made way out of most logo findings. */
function monogram(draft: Draft, label: string, why: string): Alternative {
	return {
		label,
		title: `A stylised ${initial(draft.name)} monogram`,
		note: `${why} Draws a flat, square mark${draft.chosen.colors ? " in the brand's colours" : ''}; it can then be made the final logo.`,
		swatches: swatchesOf(draft),
		action: {
			tool: 'draw_logo',
			input: { name: draft.name, subject: `the letter ${initial(draft.name)} as a bold geometric monogram, filling a square`, stylised: true }
		}
	};
}

/**
 * The logo's own subject drawn again as a flat mark. Ready to run when the board knows what the
 * logo shows (`logoSubject`); for an adopted logo it is advice, since only the person can say.
 */
const sameSubject = (draft: Draft, subject: string | undefined, label: string, why: string): Alternative => ({
	label,
	title: 'A stylised version of the same subject',
	note: subject
		? `${why} Draws "${subject}" again from a few flat shapes${draft.chosen.colors ? " in the brand's colours" : ''}; it can then be made the final logo.`
		: `${why} Say in a few words what the logo shows, and it is drawn again from a few simple shapes.`,
	...(subject ? { action: { tool: 'draw_logo', input: { name: draft.name, subject, stylised: true } } } : {})
});

const finding = (f: Omit<Finding, 'area'>): Finding => ({ area: 'logo', ...f });

/** On the brand's own light page ground, a logo reads when this share of its area stands apart by SOFT_CONTRAST. */
const SOFT_CONTRAST = 1.8;
const SOFT_SHARE = 0.85;

/** A logo that reads on the brand's own light page, softly: a remark that offers the black version, never a fault. */
function softOnLight(background: string): Finding {
	return finding({
		id: 'logo-contrast:light',
		rule: 'logo-contrast',
		kind: 'unclear',
		severity: 'nice',
		title: 'The logo is soft on the light background',
		detail: `Nearly all of the logo stands apart from the light background (${hex(background)}) by ${SOFT_CONTRAST} to 1 or more, but not by the ${GRAPHIC_CONTRAST} to 1 that graphics are asked for. On the brand's own page that is the brand as it looks; small, or on a busy picture, the black version holds better.`,
		evidence: [`the light background ${hex(background)}`],
		fix: "Nothing needs to change. If the person wants the logo firmer on light ground, the logo pack's one-colour black version is there; otherwise accept this finding.",
		todo: 'Nothing needs to change; use the black version where the logo has to be firmer.',
		alternatives: [
			{ label: 'A', title: 'Keep it as it is', note: "The logo in its own colours is how the brand looks on its own page." },
			{ label: 'B', title: 'The black version, where it must be firmer', note: 'For small sizes and busy pictures, the logo pack has a version in black.', swatches: ['#000000', hex(background)] }
		]
	});
}

const plural = (n: number, word: string, many = `${word}s`) => `${n} ${n === 1 ? word : many}`;

const fmt = (n: number) => (n >= 10 ? Math.round(n).toString() : n.toFixed(1));

// ---------------------------------------------------------------------------------------------

export const rules: Rule[] = [
	{
		id: 'logo-vector',
		area: 'logo',
		check(context) {
			const { draft, logoSvg } = context;
			if (draft.chosen.logo !== undefined) {
				if (!logoSvg)
					return [
						finding({
							id: 'logo-vector:gone',
							rule: 'logo-vector',
							kind: 'missing',
							severity: 'blocker',
							title: `The chosen logo ${draft.chosen.logo} is not on the board any more`,
							detail: 'The brand names a final logo, but its drawing cannot be found, so the kit and the exports have no logo to show.',
							fix: 'Choose one of the logos that are drawn with choose_logo, or draw a new one with draw_logo.',
							todo: 'Make one of the drawn logos the final one, or have a new one drawn.',
						})
					];
				const report = inspect(logoSvg);
				if (!report.opens)
					return [
						finding({
							id: 'logo-vector:broken',
							rule: 'logo-vector',
							kind: 'wrong',
							severity: 'blocker',
							title: 'The logo file does not open',
							detail: 'The SVG of the chosen logo cannot be drawn: it is broken or not an SVG.',
							fix: 'Upload a working SVG of the logo with add_source and call adopt_brand with redo ["logo"], or draw a new one with draw_logo and choose_logo.',
							todo: draft.path === 'existing' ? 'Upload a working SVG of the logo, or have a new mark drawn.' : 'Have the logo drawn again, or pick another drawn logo as the final one.',
							alternatives: [monogram(draft, 'A', 'Replaces the broken file with a mark that is sure to open.')]
						})
					];
				// An adopted picture logo is wrapped in an SVG marked data-raster="true" on its root (adopt/adopters/logo.ts).
				const adoptedPicture = /^\s*<svg\b[^>]*\sdata-raster="true"/i.test(logoSvg);
				if (adoptedPicture || (report.images && !report.shapes.length && !report.texts.length && draft.path === 'existing'))
					// A brand that exists may only have its logo as a picture (a café's rabbit drawn in 2011).
					// It is the logo all the same: the vector is wanted, but the Logo gate does not wait for it.
					return [
						finding({
							id: 'logo-vector:embedded-raster',
							rule: 'logo-vector',
							kind: 'missing',
							severity: 'should',
							title: 'A vector original of the logo is wanted',
							detail: `The logo is a picture (${plural(report.images, 'raster image')} inside the SVG): it serves on screens at the sizes it was made for, but blurs when it is enlarged and no colour of it can be changed, so the one-colour and dark versions of the logo pack are only approximations.`,
							fix: 'Ask the person whether a vector original exists (the designer or agency usually has it as SVG, PDF or EPS). If so, add it with add_source and call adopt_brand with redo ["logo"]; if not, accept this finding.',
							todo: 'Upload the vector original if there is one (the designer usually has it as SVG, PDF or EPS); otherwise keep the picture.',
							alternatives: [
								{ label: 'A', title: 'Use the picture as it is', note: 'There is no vector original, and the picture is good enough for now: accept this finding.' },
								{
									label: 'B',
									title: 'Upload the vector original',
									note: 'Gives the person an address to drop the SVG, PDF or EPS; then the logo is read again with it.',
									action: { tool: 'get_upload_link', input: { kind: 'logo' } }
								}
							]
						})
					];
				if (report.images && !report.shapes.length && !report.texts.length)
					return [
						finding({
							id: 'logo-vector:embedded-raster',
							rule: 'logo-vector',
							kind: 'wrong',
							severity: 'blocker',
							title: 'The logo is a picture wrapped in an SVG',
							detail: `The SVG holds ${plural(report.images, 'embedded raster picture')} and no vector shapes, so it blurs when it is scaled and no colour of it can be changed.`,
							fix: 'Ask the person for the vector original (from whoever designed it), add it with add_source and call adopt_brand with redo ["logo"].',
							todo: 'Upload the logo as a vector (SVG), or have a new mark drawn.',
							alternatives: [monogram(draft, 'A', 'Until the original turns up, a vector mark of its own.')]
						})
					];
				return [];
			}
			const found = materialLogos(context);
			if (!found.length) return []; // No logo yet is the plain open step (step-open:logo).
			const vectors = found.filter((logo) => logo.vector);
			// Said now, before one is chosen: the logo-text rule only sees the chosen file.
			const live = vectors.filter((logo) => logo.liveText?.length);
			const liveNote = live.length
				? ` ${live.map((logo) => `${logo.where} sets "${(logo.liveText ?? []).join(' ').slice(0, 60)}" as live text`).join('; ')}: wherever that font is missing it is drawn in another one, so a version with the text as outlines is the better one to adopt.`
				: '';
			if (vectors.length)
				return [
					finding({
						id: 'logo-vector:not-adopted',
						rule: 'logo-vector',
						kind: 'unclear',
						severity: 'should',
						title: 'The material has a vector logo, but none is chosen',
						detail: `${plural(vectors.length, 'vector logo')} found: ${vectors.map((logo) => logo.where).join('; ')}.${liveNote}`,
						evidence: vectors.map((logo) => logo.where),
						fix: "Call adopt_brand: it puts the brand's own logo on the board and chooses it. If the person prefers another logo, choose_logo.",
						todo: 'Make the logo from your files the final logo.',
						alternatives: [
							{ label: 'A', title: 'Adopt the logo from the material', note: 'Reads the logo out of the sources and makes it the final one.', action: { tool: 'adopt_brand', input: {} } }
						]
					})
				];
			if (draft.path === 'existing')
				return [
					finding({
						id: 'logo-vector:raster-only',
						rule: 'logo-vector',
						kind: 'missing',
						severity: 'should',
						title: 'The logo is only a picture: a vector original is wanted',
						detail: `Found ${plural(found.length, 'logo')}, all raster: ${found.map((logo) => logo.where).join('; ')}. A picture serves as the logo on screens at the sizes it was made for; a vector original would let it scale and change colour, for icons, print and the dark version.`,
						evidence: found.map((logo) => logo.where),
						fix: 'Adopt the picture as the logo for now (adopt_brand with redo ["logo"]), and ask the person whether a vector original exists; if it does, add it with add_source and adopt again.',
						todo: 'Use the picture as the logo for now, and upload the vector original if there is one.',
						alternatives: [
							{
								label: 'A',
								title: 'Use the picture as it is',
								note: "Makes the brand's own picture the logo, as it is; the vector can follow later.",
								action: { tool: 'adopt_brand', input: { redo: ['logo'] } }
							},
							{
								label: 'B',
								title: 'Upload the vector original',
								note: 'Gives the person an address to drop the SVG, PDF or EPS; then the logo is read again with it.',
								action: { tool: 'get_upload_link', input: { kind: 'logo' } }
							}
						]
					})
				];
			return [
				finding({
					id: 'logo-vector:raster-only',
					rule: 'logo-vector',
					kind: 'wrong',
					severity: 'blocker',
					title: 'The logo exists only as a picture, not as a vector',
					detail: `Found ${plural(found.length, 'logo')}, all raster: ${found.map((logo) => logo.where).join('; ')}. A raster logo blurs when scaled and cannot be recoloured, so the kit, the icons and the exports cannot be made from it.`,
					evidence: found.map((logo) => logo.where),
					fix: 'Ask the person for the logo as SVG (or PDF or EPS from whoever designed it), add it with add_source and call adopt_brand. If there is none, draw a new logo with draw_logo and choose_logo.',
					todo: 'Upload the logo as SVG (or PDF or EPS), or have a new logo drawn.',
					alternatives: [
						{ label: 'A', title: 'Get the vector original', note: 'Usually the designer or the agency that made the logo has it as SVG, PDF or EPS; upload it.' },
						monogram(draft, 'B', 'Draws a new vector mark of its own instead of tracing the picture.')
					]
				})
			];
		}
	},
	{
		id: 'logo-text',
		area: 'logo',
		check({ draft, logoSvg }) {
			if (!logoSvg) return [];
			const { texts } = inspect(logoSvg);
			if (!texts.length) return [];
			const families = [...new Set(texts.map((text) => text.family?.trim()).filter((f): f is string => !!f))];
			const first = (family: string) => family.split(',')[0].replace(/["']/g, '').trim().toLowerCase();
			const brandFaces = draft.chosen.fonts ? [draft.chosen.fonts.heading.family, draft.chosen.fonts.body.family].map((f) => f.toLowerCase()) : [];
			const own = families.filter((family) => brandFaces.includes(first(family)));
			return [
				finding({
					id: 'logo-text',
					rule: 'logo-text',
					kind: 'wrong',
					severity: 'should',
					title: 'The logo sets its words as live text',
					detail:
						`The SVG writes ${texts.map((text) => `"${text.words}"`).join(', ')} as text` +
						(families.length ? ` in ${families.join('; ')}` : ' without naming a font') +
						'. A logo is shown as a picture (in the kit, in exports, in other apps), and there no web font is loaded: the words appear in whatever font the machine has, so the logo looks different everywhere.' +
						(own.length ? ` Even ${own.map(first).join(' and ')}, the brand's own face, is not loaded inside a picture.` : ''),
					fix: 'Ask the person for a version with the text converted to outlines (paths) — any design tool does that in one step — add it with add_source and call adopt_brand with redo ["logo"].',
					todo: draft.path === 'existing' ? 'Upload a version of the logo with its text turned into outlines (any design tool does it in one step).' : 'Have the logo drawn again with its name as shapes, not as text.',
					alternatives: [
						{
							label: 'A',
							title: 'Convert the text to outlines',
							note: 'In Figma, Illustrator or Inkscape: select the text, "Outline stroke" or "Object to path", export as SVG, and upload it. The logo then looks the same everywhere.'
						}
					]
				})
			];
		}
	},
	{
		id: 'logo-detail',
		area: 'logo',
		check({ draft, logoSvg, logoSubject }) {
			if (!logoSvg) return [];
			const report = inspect(logoSvg);
			if (!report.opens || !report.shapes.length) return [];
			const segments = report.shapes.reduce((sum, shape) => sum + shape.segments, 0);
			const longest = report.content ? Math.max(report.content.width, report.content.height) : Math.max(report.width, report.height);
			const scale = longest > 0 ? ICON_PX / longest : 0;
			const sized = report.shapes.filter((shape) => shape.box);
			const tiny = sized.filter((shape) => Math.max(shape.box!.x1 - shape.box!.x0, shape.box!.y1 - shape.box!.y0) * scale < TINY_PX);
			const thin = report.shapes.filter((shape) => shape.stroke && shape.strokeWidth * scale < THIN_PX);
			const many = report.shapes.length > MAX_SHAPES || segments > MAX_SEGMENTS;
			const specks = tiny.length >= 3 && tiny.length >= 0.2 * sized.length;
			const hairlines = thin.length >= 3 && thin.length >= 0.2 * report.shapes.length;
			if (!many && !specks && !hairlines) return [];
			const seen = [
				`${plural(report.shapes.length, 'shape')} with ${plural(segments, 'path segment')}`,
				tiny.length ? `${tiny.length} of them smaller than ${TINY_PX} px when the logo is ${ICON_PX} px across` : '',
				thin.length ? `${plural(thin.length, 'stroke')} thinner than ${THIN_PX} px at that size` : ''
			].filter(Boolean);
			return [
				finding({
					id: 'logo-detail',
					rule: 'logo-detail',
					kind: 'wrong',
					severity: 'should',
					title: `The logo is too detailed to read at ${ICON_PX} px`,
					detail: `It has ${seen.join(', ')}. As a favicon, an app icon or in a small header the detail turns into a smudge; a mark that works small has a few large shapes (a stylised mark here has at most 10).`,
					fix: 'Keep the logo for large sizes and draw a simple mark for small ones with draw_logo (stylised true), or replace the logo with it via choose_logo.',
					todo: 'Keep the logo for large sizes and have a simple mark drawn for small ones, or make that mark the logo.',
					alternatives: [
						sameSubject(draft, logoSubject, 'A', 'Keeps the idea and loses the detail.'),
						monogram(draft, 'B', 'A mark built to read at 16 and 32 px.')
					]
				})
			];
		}
	},
	{
		id: 'logo-colors',
		area: 'logo',
		check({ draft, logoSvg, logoSubject }) {
			if (!logoSvg) return [];
			const { colours, gradients, opens } = inspect(logoSvg);
			if (!opens || colours.length <= 3) return [];
			return [
				finding({
					id: 'logo-colors',
					rule: 'logo-colors',
					kind: 'wrong',
					severity: colours.length > 4 ? 'should' : 'nice',
					title: `The logo uses ${colours.length} colours`,
					detail:
						`Told apart by eye, the file uses ${colours.length} colours (${colours.slice(0, 8).join(', ')}${colours.length > 8 ? ', …' : ''})` +
						(gradients ? ` and ${plural(gradients, 'gradient')}` : '') +
						'. A logo holds up in print, embroidery, one-colour stamps and next to other logos with two or three flat colours.',
					fix: 'Reduce the logo to two or three flat colours from the palette, or draw a flat mark with draw_logo (stylised true) and choose_logo.',
					todo: draft.path === 'existing' ? 'Ask for a version of the logo in two or three flat colours, or keep it as it is.' : 'Have the logo drawn again in two or three flat colours from the palette.',
					alternatives: [
						sameSubject(draft, logoSubject, 'A', 'The same subject in at most three flat colours.'),
						monogram(draft, 'B', 'A mark in the palette only.')
					]
				})
			];
		}
	},
	{
		id: 'logo-contrast',
		area: 'logo',
		check(context) {
			const { draft, logoSvg } = context;
			if (!logoSvg) return [];
			const report = inspect(logoSvg);
			const found = materialLogos(context);
			const primary = draft.chosen.colors?.light.primary;
			type Ground = { mode: 'dark' | 'light' | 'brand'; ground: string; background: string; version?: unknown; mono: 'white' | 'black'; severity: 'should' | 'nice' };
			const modes: Ground[] = [
				{ mode: 'dark', ground: 'the dark background', background: draft.chosen.colors?.dark.background ?? DEFAULT_DARK, version: found.find((logo) => logo.onDark), mono: 'white', severity: 'should' },
				{ mode: 'light', ground: 'the light background', background: draft.chosen.colors?.light.background ?? DEFAULT_LIGHT, version: found.find((logo) => logo.onDark === false), mono: 'black', severity: 'should' },
				// The kit shows the logo on a tile of the brand colour too; a remark, since a one-colour version always reads there.
				// A mark drawn in the brand colour itself is meant to be knocked out on it, so it is not asked about.
				...(primary && draft.path === 'existing' && (inBrandColour(report, primary) ?? 1) < 0.3
					? [{ mode: 'brand' as const, ground: 'the brand colour', background: primary, mono: contrastOf('#ffffff', primary) >= contrastOf('#000000', primary) ? ('white' as const) : ('black' as const), severity: 'nice' as const }]
					: [])
			];
			return modes.flatMap(({ mode, ground, background, version, mono, severity }) => {
				// A logo drawn for this background exists in the material: the kit can use that one.
				if (version) return [];
				const share = readableShare(report, background);
				// The name is a small part of the area, but losing it loses the logo.
				const lost = report.texts.filter(
					(text, k) => text.words && !(wordsStandOut(logoSvg, k, text.fill, background) ?? contrastOf(text.fill, background) >= GRAPHIC_CONTRAST)
				);
				if ((share === undefined || share >= READABLE_SHARE) && !lost.length) return [];
				// On the brand's own light page a vivid logo is the brand (orange #FF821F on #FCFAF7 is 2.4 to 1):
				// it reads when nearly all of it stands apart by 1.8 to 1, and then the black version is only an option.
				if (mode === 'light') {
					const soft = readableShare(report, background, SOFT_CONTRAST);
					const softWords = report.texts.every(
						(text, k) => !text.words || (wordsStandOut(logoSvg, k, text.fill, background, SOFT_CONTRAST, SOFT_SHARE) ?? contrastOf(text.fill, background) >= SOFT_CONTRAST)
					);
					if (soft !== undefined && soft >= SOFT_SHARE && softWords) return [softOnLight(background)];
				}
				const seen = [
					share !== undefined && share < READABLE_SHARE
						? `Only ${Math.round(share * 100)}% of its area stands out from ${ground} (${hex(background)}) by ${GRAPHIC_CONTRAST} to 1 or more.`
						: '',
					...lost.map((text) => `Its words "${text.words}" (${text.fill}) reach ${contrastOf(text.fill, background).toFixed(1)} to 1 against ${ground} (${hex(background)}).`)
				].filter(Boolean);
				const onBrand = mode === 'brand';
				return [
					finding({
						id: `logo-contrast:${mode}`,
						rule: 'logo-contrast',
						kind: 'wrong',
						severity,
						title: lost.length ? `The logo's words cannot be read on ${ground}` : `The logo cannot be read on ${ground}`,
						detail: `${seen.join(' ')}${onBrand ? ' The kit sets the logo on a tile of the brand colour, and so do applications such as a social post.' : ` There is no version of it drawn for ${mode} backgrounds${draft.path === 'existing' ? ' in the material' : ''}.`}${mode === 'dark' ? " In the kit's dark mode and on dark photographs that part of the logo disappears." : ''}`,
						evidence: [`${ground} ${hex(background)}`],
						fix: onBrand
							? `On the brand colour use the logo pack's one-colour ${mono} version, or ask the person for a version made for it and add it with add_source.`
							: `Ask the person for a version drawn for ${mode} backgrounds and add it with add_source; otherwise the logo pack's one-colour ${mono} version is the one to use on ${mode} ground.`,
						todo: onBrand
							? `On the brand colour, use the ${mono} version of the logo.`
							: draft.path === 'existing'
								? `Upload the brand's version for ${mode} backgrounds, or use the ${mono} version there.`
								: `Use the ${mono} version on ${mode} backgrounds, or have the logo drawn again so it holds on ${ground}.`,
						alternatives: [
							{
								label: 'A',
								title: `A one-colour ${mono} version`,
								note: `Every shape in ${mono}: plain, and always readable on ${ground}. The logo pack exports it.`,
								swatches: [mono === 'white' ? '#ffffff' : '#000000', hex(background)]
							},
							{
								label: 'B',
								title: onBrand ? "The brand's own version for its colour" : `The brand's own ${mode} version`,
								note: 'If the designer made one, upload it; it is then adopted with the logo.'
							}
						]
					})
				];
			});
		}
	},
	{
		id: 'logo-palette',
		area: 'logo',
		check({ draft, logoSvg, logoSubject }) {
			// An existing brand's logo is what it is; the palette was read from it, not the other way round.
			if (!logoSvg || draft.path === 'existing' || !draft.chosen.colors) return [];
			const off = offPalette(inspect(logoSvg), draft.chosen.colors);
			if (!off || off.share < 0.15 || !off.colours.length) return [];
			return [
				finding({
					id: 'logo-palette',
					rule: 'logo-palette',
					kind: 'wrong',
					severity: off.share >= 0.5 ? 'should' : 'nice',
					title: "The logo is not in the brand's colours",
					detail: `${Math.round(off.share * 100)}% of the logo's coloured area is in colours the palette does not have (${off.colours.slice(0, 5).join(', ')}). An F13 drawing gets its colours only from the words of its subject, so it often misses the palette; a stylised mark is drawn in it.`,
					fix: "Draw the mark again in the palette with draw_logo (stylised true) and choose_logo, or keep it and accept this finding if the colours are meant.",
					todo: 'Have the mark drawn again in the brand\'s colours, or keep these colours if they are meant.',
					alternatives: [
						{ ...sameSubject(draft, logoSubject, 'A', "The same subject in the brand's own colours."), swatches: swatchesOf(draft) },
						monogram(draft, 'B', 'A mark in the palette from the start.')
					]
				})
			];
		}
	},
	{
		id: 'logo-icon',
		area: 'logo',
		check(context) {
			const { draft, logoSvg } = context;
			if (!logoSvg) return [];
			const report = inspect(logoSvg);
			const size = report.content ?? { width: report.width, height: report.height };
			if (!report.opens || !size.width || !size.height) return [];
			const ratio = Math.max(size.width, size.height) / Math.min(size.width, size.height);
			if (ratio <= SQUARE_RATIO) return [];
			// A square mark or a favicon in the material is the icon; the kit can use it.
			if (materialLogos(context).some((logo) => logo.kind === 'mark' || logo.kind === 'favicon')) return [];
			const shape = size.width > size.height ? 'wide' : 'tall';
			return [
				finding({
					id: 'logo-icon',
					rule: 'logo-icon',
					kind: 'missing',
					severity: 'should',
					title: 'There is no square mark for an icon',
					detail: `The logo is ${fmt(ratio)} times as ${shape === 'wide' ? 'wide as it is tall' : 'tall as it is wide'}. Squeezed into a favicon, an app icon or a profile picture it shrinks to a ${shape === 'wide' ? 'thin strip' : 'thin column'}${report.texts.length ? ' and its words cannot be read' : ''}.`,
					fix: 'Ask the person whether the brand has a square mark (a symbol, a monogram) and add it with add_source; otherwise draw one with draw_logo (stylised true).',
					todo: draft.path === 'existing' ? 'Upload the brand\'s square mark (a symbol or monogram), or have one drawn.' : 'Have a square mark drawn for icons.',
					alternatives: [
						monogram(draft, 'A', 'A square mark to stand for the logo where there is no room for it.'),
						{ label: 'B', title: "The logo's symbol on its own", note: 'If the logo has a symbol beside the name, the designer can export the symbol alone; upload it.' }
					]
				})
			];
		}
	}
];
