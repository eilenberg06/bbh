/**
 * Every version of a logo a brand needs, made from the chosen logo's SVG without a model: one
 * colour in black and in white, a version for the light ground and one for the dark ground (each
 * measured against its ground, whichever the original is made for), favicons, app icons, a social
 * avatar and a link preview image, and all of it as one zip. A logo that is a picture (a raster
 * wrapped in SVG) gets what can be made from a picture; the versions that would need its shapes
 * recoloured are left out with a reason (`unavailable`). The logo may be anything a
 * brand brings: an F13 drawing with dozens of fills, a small mark with live text, colours given as
 * attributes, as `style`, in a `<style>` block or inherited from a group. The SVG is only ever
 * rewritten as text (colours swapped, a viewBox changed) and rendered with resvg; nothing in it is
 * run.
 */

import { readdirSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Resvg, type ResvgRenderOptions } from '@resvg/resvg-js';
import { converter, formatHex, formatHex8, parse, toGamut, wcagContrast, type Color } from 'culori';
import { strToU8, zipSync } from 'fflate';
import type { FontFace, Palette } from '#lib/brand.ts';
import { hex } from '#lib/brand-json.ts';
import { onGround } from './logo.ts';

/** The files this module makes. The names are a contract: the kit's Logos page links to them under `/brand/export/`. */
export const VARIANT_FILES = [
	'logos.zip',
	'logo-mono-black.svg',
	'logo-mono-white.svg',
	'logo-on-dark.svg',
	'logo-on-light.svg',
	'logo-on-primary.svg',
	'favicon.svg',
	'favicon.ico',
	'favicon-32.png',
	'apple-touch-icon.png',
	'icon-192.png',
	'icon-512.png',
	'avatar.png',
	'og-image.png'
] as const;
export type VariantFile = (typeof VARIANT_FILES)[number];

export const isVariantFile = (name: string): name is VariantFile => (VARIANT_FILES as readonly string[]).includes(name);

/** What each file is, for lists and the README in the zip. */
export const VARIANT_INFO: Record<VariantFile, { title: string; what: string }> = {
	'logos.zip': { title: 'Logo pack', what: 'Every version of the logo below in one zip, with a README that says what each is for.' },
	'logo-mono-black.svg': { title: 'Logo, black', what: 'The logo in black only, for print, stamps and light backgrounds where colour is not possible.' },
	'logo-mono-white.svg': { title: 'Logo, white', what: 'The logo in white only, for photos and dark or coloured backgrounds.' },
	'logo-on-dark.svg': {
		title: 'Logo on dark',
		what: "The logo for the brand's dark background: its colours that read there kept, the ones that would vanish set in the brand's light colour; measured to stand out at 4.5 to 1 or more."
	},
	'logo-on-light.svg': {
		title: 'Logo on light',
		what: "The logo for the brand's light background: its colours that read there kept, the ones that would vanish set in the brand's text colour; measured to stand out at 3 to 1 or more."
	},
	'logo-on-primary.svg': {
		title: 'Logo on the brand colour',
		what: "The logo for a ground of the brand colour: as it is where it reads there, else in one colour, the brand colour's own text colour; measured to stand out at 3 to 1 or more."
	},
	'favicon.svg': { title: 'Favicon (SVG)', what: 'The square mark for browser tabs; where it would vanish on a dark tab, it carries a dark version the browser switches to.' },
	'favicon.ico': { title: 'Favicon (ICO)', what: 'The square mark at 16, 32 and 48 pixels, for browsers and tools that want an .ico.' },
	'favicon-32.png': { title: 'Favicon (PNG)', what: 'The square mark at 32 pixels.' },
	'apple-touch-icon.png': { title: 'Apple touch icon', what: 'The home-screen icon for iPhone and iPad, 180 pixels, on the brand background.' },
	'icon-192.png': { title: 'App icon 192', what: 'The icon for a web app manifest, 192 pixels, on the brand background.' },
	'icon-512.png': { title: 'App icon 512', what: 'The icon for a web app manifest and install screens, 512 pixels, on the brand background.' },
	'avatar.png': { title: 'Social avatar', what: 'The profile picture for social accounts, 800 pixels square on the brand colour.' },
	'og-image.png': { title: 'Link preview', what: 'The picture shown when a link is shared (Open Graph), 1200 by 630: logo, name and tagline.' }
};

/** What the variants are made from. */
export type LogoInput = {
	svg: string;
	/** The brand's name, for the link preview and a monogram. */
	name: string;
	/** A short line under the name on the link preview; left out if there is none. */
	tagline?: string;
	colors: Palette;
	heading: FontFace;
	body: FontFace;
	/** TTF or OTF files of the brand's own faces, so the link preview can set the name in them. */
	fontFiles?: FontFile[];
};

/**
 * One file of the pack. `unavailable` says, in words a person can act on, why a version cannot be
 * made for this logo (its body is then empty and it is not in the zip).
 */
export type Built = { body: Uint8Array | string; type: string; unavailable?: string };

// ---------- reading the SVG ----------

type Attr = [name: string, value: string];
type Box = { x: number; y: number; width: number; height: number };

/** A logo taken apart: the root element's attributes, what is inside it, and the area it draws in. */
export type Art = { attrs: Attr[]; inner: string; box: Box };

const ATTR = /([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;

const attrsOf = (text: string): Attr[] => [...text.matchAll(ATTR)].map((m) => [m[1], m[2] ?? m[3] ?? '']);

const get = (attrs: Attr[], name: string) => attrs.find(([key]) => key === name)?.[1];

const escapeAttr = (value: string) => value.replace(/&(?!(?:#\d+|#x[0-9a-f]+|\w+);)/gi, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

export const escapeText = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const attrText = (attrs: Attr[]) => attrs.map(([key, value]) => ` ${key}="${escapeAttr(value)}"`).join('');

/** Attributes of the root that place or name it; everything else (fill, style, class ...) is inherited by the drawing. */
const STRUCTURAL = /^(xmlns(:.*)?|version|baseProfile|viewBox|width|height|x|y|preserveAspectRatio|id|role|aria-.*|data-.*|enable-background|xml:space)$/;

const num = (value: string | undefined) => {
	if (value === undefined || /%/.test(value)) return undefined;
	const n = parseFloat(value);
	return Number.isFinite(n) && n > 0 ? n : undefined;
};

/** Where drawing elements start; used to find a backdrop rectangle. */
const DRAWING = /<(rect|path|circle|ellipse|polygon|polyline|line|text|use|image|g)\b/gi;
const CONTAINERS = ['defs', 'clipPath', 'mask', 'pattern', 'symbol', 'marker', 'linearGradient', 'radialGradient'];

/**
 * Removes a rectangle that only fills the whole picture behind the logo (common in exported SVGs):
 * it would turn into a solid square in every variant.
 */
function withoutBackdrop(inner: string, box: Box): string {
	for (const m of inner.matchAll(DRAWING)) {
		if (m[1].toLowerCase() === 'g') continue;
		const before = inner.slice(0, m.index);
		const open = CONTAINERS.some(
			(tag) => (before.match(new RegExp(`<${tag}\\b`, 'g'))?.length ?? 0) > (before.match(new RegExp(`</${tag}>|<${tag}\\b[^>]*/>`, 'g'))?.length ?? 0)
		);
		if (open) continue;
		if (m[1].toLowerCase() !== 'rect') return inner;
		const end = inner.indexOf('>', m.index!);
		const tag = inner.slice(m.index!, end + 1);
		const attrs = attrsOf(tag.slice(5));
		const near = (value: string | undefined, whole: number, origin: number) =>
			value === undefined ? origin === 0 : value === '100%' || Math.abs(parseFloat(value) - whole) <= whole * 0.01;
		const covers =
			near(get(attrs, 'x'), box.x, box.x) &&
			near(get(attrs, 'y'), box.y, box.y) &&
			near(get(attrs, 'width'), box.width, NaN) &&
			near(get(attrs, 'height'), box.height, NaN) &&
			!get(attrs, 'transform');
		const fill = get(attrs, 'fill') ?? get(attrs, 'style')?.match(/fill\s*:\s*([^;]+)/)?.[1];
		if (!covers || fill?.trim() === 'none') return inner;
		let rest = inner.slice(end + 1);
		// A <rect ...></rect> pair: drop the closing tag with it.
		if (!tag.endsWith('/>')) rest = rest.replace(/^\s*<\/rect>/, '');
		// A panel just inside it makes it a frame (a badge's border), part of the logo, not a backdrop.
		const next = rest.match(/<rect\b[^>]*>/i)?.[0];
		const panel = next && attrsOf(next.slice(5));
		if (panel && (num(get(panel, 'width')) ?? 0) >= box.width * 0.8 && (num(get(panel, 'height')) ?? 0) >= box.height * 0.8) return inner;
		const without = inner.slice(0, m.index) + rest;
		return /<(rect|path|circle|ellipse|polygon|polyline|line|text|use|image)\b/i.test(rest) ? without : inner;
	}
	return inner;
}

/** Takes an SVG apart. Throws if it is not one, or has no size anywhere. */
export function parseArt(svg: string): Art {
	const start = svg.search(/<svg\b/);
	const end = svg.lastIndexOf('</svg>');
	if (start < 0 || end < start) throw new Error('The logo is not an SVG.');
	const close = svg.indexOf('>', start);
	const attrs = attrsOf(svg.slice(start + 4, close));
	let inner = svg
		.slice(close + 1, end)
		.replace(/<!--[\s\S]*?-->/g, '')
		.replace(/<metadata\b[\s\S]*?<\/metadata>/g, '')
		.replace(/<(sodipodi|inkscape):[\w-]+\b[^>]*\/>/g, '')
		.replace(/<(sodipodi|inkscape):([\w-]+)\b[^>]*>[\s\S]*?<\/\1:\2>/g, '');
	if (!get(attrs, 'xmlns')) attrs.unshift(['xmlns', 'http://www.w3.org/2000/svg']);
	if (/xlink:/.test(inner) && !get(attrs, 'xmlns:xlink')) attrs.push(['xmlns:xlink', 'http://www.w3.org/1999/xlink']);

	let box: Box | undefined;
	const viewBox = get(attrs, 'viewBox')
		?.trim()
		.split(/[\s,]+/)
		.map(Number);
	if (viewBox?.length === 4 && viewBox.every(Number.isFinite) && viewBox[2] > 0 && viewBox[3] > 0)
		box = { x: viewBox[0], y: viewBox[1], width: viewBox[2], height: viewBox[3] };
	else {
		const width = num(get(attrs, 'width'));
		const height = num(get(attrs, 'height'));
		if (width && height) box = { x: 0, y: 0, width, height };
	}
	if (!box) {
		const measured = measure({ attrs, inner, box: { x: 0, y: 0, width: 1000, height: 1000 } });
		if (!measured) throw new Error('The logo has no size and draws nothing.');
		box = measured;
	}
	inner = withoutBackdrop(inner, box);
	return { attrs: setBox(attrs, box), inner, box };
}

/** The root attributes with a new viewBox; width and height follow it. */
function setBox(attrs: Attr[], box: Box): Attr[] {
	const kept = attrs.filter(([key]) => !['viewBox', 'width', 'height', 'x', 'y'].includes(key));
	const round = (n: number) => String(Math.round(n * 1000) / 1000);
	return [
		...kept,
		['viewBox', [box.x, box.y, box.width, box.height].map(round).join(' ')],
		['width', round(box.width)],
		['height', round(box.height)]
	];
}

export const serialize = (art: Art) => `<svg${attrText(art.attrs)}>${art.inner}</svg>`;

// ---------- rendering ----------

/** Font files of the machine, by file name, found once; resvg needs a real family for `serif` and friends. */
let systemFamilies: { sans?: string; serif?: string; mono?: string } | undefined;

const WANTED = {
	sans: [
		['Inter-Regular', 'Inter'],
		['LiberationSans-Regular', 'Liberation Sans'],
		['DejaVuSans.ttf', 'DejaVu Sans'],
		['NotoSans-Regular', 'Noto Sans'],
		['FreeSans.', 'FreeSans']
	],
	serif: [
		['LiberationSerif-Regular', 'Liberation Serif'],
		['DejaVuSerif.ttf', 'DejaVu Serif'],
		['NotoSerif-Regular', 'Noto Serif'],
		['FreeSerif.', 'FreeSerif']
	],
	mono: [
		['LiberationMono-Regular', 'Liberation Mono'],
		['DejaVuSansMono.ttf', 'DejaVu Sans Mono'],
		['NotoSansMono-Regular', 'Noto Sans Mono'],
		['FreeMono.', 'FreeMono']
	]
} as const;

function families() {
	if (systemFamilies) return systemFamilies;
	const names: string[] = [];
	const walk = (dir: string, depth: number) => {
		if (depth > 4) return;
		try {
			for (const entry of readdirSync(dir, { withFileTypes: true })) {
				if (entry.isDirectory()) walk(path.join(dir, entry.name), depth + 1);
				else names.push(entry.name);
			}
		} catch {
			// a font folder that is not there
		}
	};
	for (const dir of ['/usr/share/fonts', '/usr/local/share/fonts', path.join(os.homedir(), '.fonts'), path.join(os.homedir(), '.local/share/fonts')])
		walk(dir, 0);
	const pick = (list: readonly (readonly [string, string])[]) => list.find(([file]) => names.some((name) => name.startsWith(file)))?.[1];
	systemFamilies = { sans: pick(WANTED.sans), serif: pick(WANTED.serif), mono: pick(WANTED.mono) };
	return systemFamilies;
}

/** The family resvg will actually use for a face: the face itself if its file was given, otherwise a system face of the same kind. */
export function standIn(face: FontFace): string | undefined {
	const kind = /monospace/.test(face.fallback) ? 'mono' : /(^|[\s,])serif/.test(face.fallback) ? 'serif' : 'sans';
	return families()[kind];
}

const GENERIC: Record<string, 'sans' | 'serif' | 'mono'> = {
	'sans-serif': 'sans',
	'ui-sans-serif': 'sans',
	'system-ui': 'sans',
	serif: 'serif',
	'ui-serif': 'serif',
	monospace: 'mono',
	'ui-monospace': 'mono'
};

/**
 * Rewrites every font list to the faces that are really there: the brand's own font files, and for
 * the rest the machine's face of the same kind. resvg neither falls through a list past a family
 * it lacks nor resolves `serif` to the family it is told to, so a wordmark set in
 * "Georgia, 'Times New Roman', serif" would come out in a sans without this.
 */
export function concreteFonts(svg: string, own: string[] = []): string {
	const found = families();
	const have = new Set([...own, found.sans, found.serif, found.mono].filter(Boolean).map((name) => name!.toLowerCase()));
	const resolve = (list: string) => {
		const entries = list.split(',').map((entry) => entry.trim().replace(/^["']|["']$/g, ''));
		const kept = entries.flatMap((entry) => {
			const kind = GENERIC[entry.toLowerCase()];
			if (kind) return found[kind] ? [found[kind]!] : [];
			return have.has(entry.toLowerCase()) ? [entry] : [];
		});
		// A list of faces that are all missing and no generic: the kind cannot be known, the default face sets it.
		return kept.length ? kept.map((name) => `'${name}'`).join(', ') : list;
	};
	return svg
		.replace(/(\sfont-family\s*=\s*)"([^"]*)"/g, (_, lead, list: string) => `${lead}"${resolve(list)}"`)
		.replace(/(\sfont-family\s*=\s*)'([^']*)'/g, (_, lead, list: string) => `${lead}'${resolve(list).replace(/'/g, '"')}'`)
		.replace(/(font-family\s*:\s*)([^;}"]+)/g, (_, lead, list: string) => `${lead}${resolve(list)}`);
}

/** A font file of one of the brand's faces (TTF or OTF; resvg reads no WOFF). */
export type FontFile = { family: string; path: string };

/** A reference resvg may follow: one inside the drawing, or a picture carried in the file itself. */
const OWN_REFERENCE = /^\s*(#|data:image\/(png|jpe?g|gif|webp);)/i;

/**
 * The SVG with nothing resvg could load from outside it. resvg reads an `<image href>` that is a
 * path from the server's disk, so a logo naming `/data/brands/<other>/...` would draw another
 * brand's file into a picture of this one. Every reference but `#id` and an embedded picture
 * (`data:image/...`, how a raster logo is wrapped) is taken out, and so are entity declarations,
 * which could name a file too. Applied to everything this module renders.
 */
export function drawableOnly(svg: string): string {
	return svg
		.replace(/<!DOCTYPE[^[>]*(\[[\s\S]*?\])?\s*>/gi, '')
		.replace(/<!ENTITY[\s\S]*?>/gi, '')
		.replace(/\s(?:xlink:)?href\s*=\s*(["'])([\s\S]*?)\1/gi, (whole, _quote, value: string) => (OWN_REFERENCE.test(value) ? whole : ''))
		.replace(/\s(?:xlink:)?href\s*=\s*([^\s"'>]+)/gi, (whole, value: string) => (OWN_REFERENCE.test(value) ? whole : ''));
}

/** resvg with the machine's fonts, the brand's font files, and every font list resolved. */
function resvg(svg: string, options: Omit<ResvgRenderOptions, 'font'> = {}, files: FontFile[] = []): Resvg {
	const { sans, serif, mono } = families();
	return new Resvg(concreteFonts(drawableOnly(svg), files.map((file) => file.family)), {
		...options,
		font: {
			loadSystemFonts: true,
			fontFiles: files.map((file) => file.path),
			...(sans ? { defaultFontFamily: sans, sansSerifFamily: sans } : {}),
			...(serif ? { serifFamily: serif } : {}),
			...(mono ? { monospaceFamily: mono } : {})
		}
	});
}

/**
 * Renders an SVG to PNG with its longer side `size` pixels (the other follows), transparent unless
 * the SVG paints a background. The longer side, not the width: a logo one unit wide and three
 * hundred tall fitted by its width would be a picture of 1024 by 307,200 pixels, gigabytes for
 * one request.
 */
export function renderPng(svg: string, size: number, files?: FontFile[]): Uint8Array {
	// The proportions from the root's own size or view box; parsing the drawing a second time only
	// when it names neither.
	const root = attrsOf(svg.match(/<svg\b[^>]*>/)?.[0]?.slice(4) ?? '');
	const box = get(root, 'viewBox')?.trim().split(/[\s,]+/).map(Number);
	const width = num(get(root, 'width')) ?? (box?.length === 4 ? box[2] : undefined);
	const height = num(get(root, 'height')) ?? (box?.length === 4 ? box[3] : undefined);
	const natural = width && height && width > 0 && height > 0 ? { width, height } : resvg(svg, {}, files);
	const tall = natural.height > natural.width;
	return resvg(svg, { fitTo: tall ? { mode: 'height', value: size } : { mode: 'width', value: size } }, files).render().asPng();
}

/** The area the drawing actually covers, in the logo's own units, strokes included. */
function measure(art: Art): Box | undefined {
	const box = resvg(serialize({ ...art, attrs: setBox(art.attrs, art.box) })).getBBox();
	return box && box.width > 0 && box.height > 0 ? { x: box.x, y: box.y, width: box.width, height: box.height } : undefined;
}

// ---------- colours ----------

const toOklch = converter('oklch');
const lightness = (color: Color) => toOklch(color)?.l ?? 0;
const toHex = (color: Color) => ((color.alpha ?? 1) < 1 ? formatHex8(color) : formatHex(color));
const inGamut = toGamut('rgb', 'oklch');

/** The properties that carry paint. `color` too, since `currentColor` reads it. */
const PAINT = 'fill|stroke|stop-color|flood-color|lighting-color|color';
const KEEP = /^(none|transparent|inherit|initial|unset|currentcolor|context-fill|context-stroke)$/i;

/** A paint value as a colour, or `undefined` for none, a gradient reference and the like. */
function colorOf(value: string): Color | undefined {
	const plain = value.replace(/!important/i, '').trim();
	if (!plain || KEEP.test(plain) || /^url\(/i.test(plain)) return undefined;
	return parse(plain);
}

/** Swaps every colour in CSS declarations. */
function mapCss(css: string, map: (color: Color) => Color): string {
	return css.replace(new RegExp(`(^|[;{\\s])(${PAINT})(\\s*:\\s*)([^;}"']+)`, 'gi'), (whole, lead, prop, colon, value: string) => {
		const color = colorOf(value);
		if (!color) return whole;
		const important = /!important/i.test(value) ? ' !important' : '';
		const trail = value.match(/\s*$/)?.[0] ?? '';
		return `${lead}${prop}${colon}${toHex(map(color))}${important}${trail}`;
	});
}

/** Swaps every colour in a run of attributes, `style` included. */
function mapAttrText(text: string, map: (color: Color) => Color): string {
	return text
		.replace(new RegExp(`(\\s)(${PAINT})(\\s*=\\s*)(["'])(.*?)\\4`, 'gi'), (whole, space, prop, eq, quote, value: string) => {
			const color = colorOf(value);
			return color ? `${space}${prop}${eq}${quote}${toHex(map(color))}${quote}` : whole;
		})
		.replace(/(\sstyle\s*=\s*)(["'])(.*?)\2/gi, (_, lead, quote, css: string) => `${lead}${quote}${mapCss(css, map)}${quote}`);
}

/**
 * Swaps every colour in a piece of SVG: paint attributes, `style` attributes and `<style>` blocks.
 * What is not a colour (none, gradients by reference, `currentColor`) stays; the stops of a
 * gradient are colours and are swapped with the rest.
 */
export function mapPaints(markup: string, map: (color: Color) => Color): string {
	const styled = markup.replace(/(<style\b[^>]*>)([\s\S]*?)(<\/style>)/gi, (_, open, css: string, close) => `${open}${mapCss(css, map)}${close}`);
	// Tags only: text between tags (a wordmark's letters) is never touched. <style> content has no tags of its own.
	return styled.replace(/<([a-zA-Z][\w:.-]*)(\s[^>]*?)?(\/?)>/g, (whole, tag: string, attrs: string | undefined, slash) =>
		attrs ? `<${tag}${mapAttrText(attrs, map)}${slash}>` : whole
	);
}

/** Every colour the logo paints with, the black that a shape without a fill gets included. */
export function paintsOf(art: Art): Color[] {
	const found: Color[] = [];
	mapPaints(`<g${attrText(art.attrs.filter(([key]) => !STRUCTURAL.test(key)))}>${art.inner}</g>`, (color) => {
		found.push(color);
		return color;
	});
	if (paintsDefault(art)) found.push(parse('#000000')!);
	return found;
}

/**
 * Whether some shape is painted in the default black: it has no fill of its own, no class a style
 * could give one, and no group or root around it sets one. Groups are not followed exactly; a
 * group with a fill is taken to cover the shapes without one.
 */
function paintsDefault(art: Art): boolean {
	if (hasRootPaint(art, 'fill') || /<g\b[^>]*\s(fill\s*=|style\s*=\s*["'][^"']*fill\s*:)/i.test(art.inner)) return false;
	const shapes = art.inner.replace(/<(defs|clipPath|mask|pattern|symbol)\b[\s\S]*?<\/\1>/g, '').match(/<(path|rect|circle|ellipse|polygon|text|use)\b[^>]*>/gi) ?? [];
	return shapes.some((tag) => !/\s(fill|class)\s*=/i.test(tag) && !/\sstyle\s*=\s*["'][^"']*fill\s*:/i.test(tag));
}

const hasRootPaint = (art: Art, prop: string) =>
	get(art.attrs, prop) !== undefined || new RegExp(`(^|;)\\s*${prop}\\s*:`).test(get(art.attrs, 'style') ?? '');

/** The same logo with every colour swapped, including the default black of a shape without a fill. */
function recolour(art: Art, map: (color: Color) => Color): Art {
	const attrs = art.attrs.map(([key, value]): Attr => {
		if (STRUCTURAL.test(key)) return [key, value];
		if (key === 'style') return [key, mapCss(value, map)];
		const color = new RegExp(`^(${PAINT})$`, 'i').test(key) ? colorOf(value) : undefined;
		return [key, color ? toHex(map(color)) : value];
	});
	if (!hasRootPaint(art, 'fill')) attrs.push(['fill', toHex(map(parse('#000000')!))]);
	if (/currentcolor/i.test(art.inner) && !hasRootPaint(art, 'color')) attrs.push(['color', toHex(map(parse('#000000')!))]);
	return { ...art, attrs, inner: mapPaints(art.inner, map) };
}

/** Light enough to be a cut-out in a single-colour version: white or cream shapes inside a darker mark. */
const KNOCKOUT = 0.9;

/**
 * The logo in one colour. Light shapes that sit inside a darker logo (a cream leaf in a red circle)
 * become holes, as in a stamp, instead of merging with what is around them: the drawing becomes a
 * mask and one rectangle of the colour shows through it.
 */
export function mono(art: Art, colour: string): Art {
	const knock = paintsOf(art).some((color) => lightness(color) < KNOCKOUT);
	const shown = parse('#ffffff')!;
	const hidden = parse('#000000')!;
	const toMask = (color: Color): Color => ({ ...(knock && lightness(color) >= KNOCKOUT ? hidden : shown), alpha: color.alpha });
	const masked = recolour(art, toMask);
	const presentation = masked.attrs.filter(([key]) => !STRUCTURAL.test(key));
	const structure = art.attrs.filter(([key]) => STRUCTURAL.test(key));
	const used = new Set([...art.inner.matchAll(/\sid\s*=\s*["']([^"']+)/g)].map((m) => m[1]));
	let id = 'logo-mono';
	for (let i = 2; used.has(id); i++) id = `logo-mono-${i}`;
	const { x, y, width, height } = art.box;
	const area = `x="${x}" y="${y}" width="${width}" height="${height}"`;
	return {
		attrs: structure,
		box: art.box,
		inner:
			`<defs><mask id="${id}" maskUnits="userSpaceOnUse" ${area}><g${attrText(presentation)}>${masked.inner}</g></mask></defs>` +
			`<rect ${area} fill="${colour}" mask="url(#${id})"/>`
	};
}

/** The least contrast a part of the logo needs against its background (WCAG's figure for graphics). */
const READABLE = 3;

/** A colour moved in lightness until it stands out against `bg`; hue and chroma stay where they can. */
function lift(color: Color, bg: Color): Color {
	const lch = toOklch(color)!;
	const up = lightness(bg) < 0.6;
	const grey = (lch.c ?? 0) < 0.04;
	// A grey is mirrored, so black becomes nearly white and the steps between greys survive.
	let l = grey ? (up ? 0.97 - lch.l * 0.6 : 0.2 + (1 - lch.l) * 0.4) : lch.l;
	let moved: Color = inGamut({ mode: 'oklch', l, c: lch.c ?? 0, h: lch.h, alpha: lch.alpha });
	for (let i = 0; i < 60 && wcagContrast(moved, bg) < READABLE; i++) {
		l = Math.min(1, Math.max(0, l + (up ? 0.02 : -0.02)));
		moved = inGamut({ mode: 'oklch', l, c: lch.c ?? 0, h: lch.h, alpha: lch.alpha });
	}
	return moved;
}

/** The logo with each colour that would vanish on `bg` moved until it reads; the colours that read stay as they are. */
export function adapt(art: Art, background: string): Art {
	const bg = parse(background)!;
	return recolour(art, (color) => (wcagContrast(color, bg) >= READABLE ? color : lift(color, bg)));
}

const luminance = (r: number, g: number, b: number) => {
	const channel = (c: number) => {
		const s = c / 255;
		return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
	};
	return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
};

/**
 * How well the logo's outline stands out against `background`: of the pixels on the edge of the
 * drawing (opaque, next to transparency), the share with enough contrast. Shapes inside the logo
 * are not on its edge, so a cream cut-out in a red mark does not count against a cream background.
 * 0 if the logo draws nothing.
 */
export function edgeContrast(art: Art, background: string): number {
	return readability(art, background).edge;
}

/**
 * How well the logo stands out against `background`, as two shares of its opaque pixels with 3 to 1
 * or more: of those on its edge (`edge`, see `edgeContrast`) and of all of them (`area`). A mark
 * whose outline reads but whose body is the ground's colour (dark green on black) passes the first
 * and fails the second.
 */
export function readability(art: Art, background: string, needed = READABLE): { edge: number; area: number } {
	const size = 200;
	const wide = art.box.width >= art.box.height;
	const image = resvg(serialize(art), { fitTo: wide ? { mode: 'width', value: size } : { mode: 'height', value: size } }).render();
	const { width, height } = image;
	const px = image.pixels;
	const bg = parse(background)!;
	const bgRgb = converter('rgb')(bg)!;
	const bgLum = luminance(bgRgb.r * 255, bgRgb.g * 255, bgRgb.b * 255);
	const alpha = (x: number, y: number) => (x < 0 || y < 0 || x >= width || y >= height ? 0 : px[(y * width + x) * 4 + 3]);
	let edge = 0;
	let reads = 0;
	let all = 0;
	let readsAll = 0;
	for (let y = 0; y < height; y++)
		for (let x = 0; x < width; x++) {
			const a = alpha(x, y);
			if (a < 128) continue;
			const i = (y * width + x) * 4;
			// resvg's pixels are premultiplied.
			const lum = luminance((px[i] * 255) / a, (px[i + 1] * 255) / a, (px[i + 2] * 255) / a);
			const ratio = (Math.max(lum, bgLum) + 0.05) / (Math.min(lum, bgLum) + 0.05);
			all++;
			if (ratio >= needed) readsAll++;
			if (alpha(x - 1, y) >= 128 && alpha(x + 1, y) >= 128 && alpha(x, y - 1) >= 128 && alpha(x, y + 1) >= 128) continue;
			edge++;
			if (ratio >= needed) reads++;
		}
	return { edge: edge ? reads / edge : 0, area: all ? readsAll / all : 0 };
}

/** From this share of the whole drawing standing out on, a version for a ground counts as reading there. */
const AREA_READS = 0.6;

/**
 * Whether a version reads on a ground: its outline (`READS`) and most of its body (`AREA_READS`)
 * stand out at `needed` to 1. A logo kept as it is must also pass the logo pipeline's own measure
 * (`onGround` in `logo.ts`, which the reviewer of a mark uses): no more than a sliver of it merges
 * into the ground. A one-colour version is not put to that measure: at its 96 pixels the soft
 * edges of a thin wordmark in one colour count as merging (telli in white on its blue lost 12%
 * there while every pixel stands out at 3 to 1 or more).
 */
const readsOn = (art: Art, ground: string, needed = READABLE, asItIs = false) => {
	const { edge, area } = readability(art, ground, needed);
	return edge >= READS && area >= AREA_READS && (!asItIs || onGround(drawableOnly(serialize(art)), ground).lost <= MAY_MERGE);
};

/** The share of a version that may merge into its ground by `onGround`'s measure (the reviewer's figure). */
const MAY_MERGE = 0.08;

/** Closer to the ground than this, a colour of the logo is the ground itself (a panel or a cut-out). */
const GROUND_LIKE = 1.3;

/** The brand's own logo on its own light page ground: this contrast over this share of its area (see `groundVersion`). */
const OWN_LIGHT = 1.8;
const OWN_LIGHT_AREA = 0.85;

/** The contrast the version for the dark ground needs: dark modes are read in dim rooms, and greys there look muted. */
const DARK_READABLE = 4.5;

/** From this share of readable edge on, a version counts as reading on its background. */
const READS = 0.85;

/**
 * The version of the logo to put on a background: as it is if it reads there; else with the
 * colours that vanish moved (`adapt`); else in one colour (`mono`). On a brand colour the moved
 * colours rarely look like the brand, so `adaptFirst: false` goes straight to one colour.
 */
export function artFor(art: Art, background: string, monoColour: string, adaptFirst = true): { art: Art; how: 'as is' | 'adapted' | 'mono' } {
	if (edgeContrast(art, background) >= READS) return { art, how: 'as is' };
	if (adaptFirst) {
		const adapted = adapt(art, background);
		if (edgeContrast(adapted, background) >= READS) return { art: adapted, how: 'adapted' };
	}
	return { art: mono(art, monoColour), how: 'mono' };
}

// ---------- the versions for a ground ----------

/** More distinct colours than this that would vanish, and the logo is a drawing whose shades carry detail. */
const FLAT_COLOURS = 4;

/**
 * Whether the logo is a picture rather than shapes. Adoption marks a wrapped picture with
 * `data-raster="true"` on the root, which is what counts; a logo stored before that mark existed is
 * recognised by drawing nothing but embedded images.
 */
export function isRaster(art: Art): boolean {
	const marked = get(art.attrs, 'data-raster');
	if (marked !== undefined) return marked === 'true';
	const shapes = art.inner.replace(/<(defs|clipPath|mask|pattern|symbol)\b[\s\S]*?<\/\1>/g, '');
	return /<image\b/i.test(shapes) && !/<(path|rect|circle|ellipse|polygon|polyline|line|text)\b/i.test(shapes);
}

/**
 * The logo for one ground, measured there. As it is when it reads; else every colour that does not
 * reach 3 to 1 against the ground is set in `ink` (the brand's own light colour for the dark ground,
 * its text colour for the light one), so a dark wordmark turns the brand's off-white rather than a
 * muted grey. A drawing with many such shades keeps its detail instead: they are moved in lightness
 * (`lift`). If that still does not read, the logo in `ink` alone. Without a version that reads,
 * the reason, and none is offered.
 */
export function groundVersion(
	art: Art,
	ground: string,
	ink: string,
	needed = READABLE,
	kind?: 'light' | 'dark'
): { art?: Art; how?: 'as is' | 'inked' | 'mono'; unavailable?: string } {
	// A logo made for this kind of ground (adoption records it as `data-ground`) is its own version
	// for it: its light panel or white fur belongs to it, nothing to repair.
	if (kind && get(art.attrs, 'data-ground') === kind) return { art, how: 'as is' };
	// The rule every part shares: the brand's own logo reads on its own light page when 85% of its
	// area differs from the ground by 1.8 to 1 or more, so a vivid orange mark on cream stays itself.
	if (kind === 'light' && readability(art, ground, OWN_LIGHT).area >= OWN_LIGHT_AREA) return { art, how: 'as is' };
	if (readsOn(art, ground, needed, true)) return { art, how: 'as is' };
	if (isRaster(art))
		return { unavailable: `the logo is a picture, not shapes, so it cannot be recoloured, and as it is it does not stand out on ${ground}: ask for the vector original (SVG)` };
	const bg = parse(ground)!;
	const inkColour = parse(ink)!;
	const inkReads = wcagContrast(inkColour, bg) >= needed;
	const opaque = (color: Color) => toHex({ ...color, alpha: 1 });
	const paints = paintsOf(art);
	const reading = paints.some((color) => wcagContrast(color, bg) >= needed);
	// A colour that is the ground itself (a panel, a cut-out, a background inside the logo) is never
	// inked while other colours of the logo read: that would turn a badge's white panel black.
	const groundLike = (color: Color) => reading && wcagContrast(color, bg) < GROUND_LIKE;
	const failing = [...new Set(paints.filter((color) => wcagContrast(color, bg) < needed && !groundLike(color)).map(opaque))];
	// Only its panel is the ground's colour and its outline reads: the logo is right as it is.
	if (!failing.length && reading && readability(art, ground, needed).edge >= READS) return { art, how: 'as is' };
	if (inkReads && failing.length && failing.length <= FLAT_COLOURS) {
		// The fewest colours that need the ink, so a light panel inside a badge stays light when only
		// its frame vanishes: every subset, smallest first (at most fifteen small renders).
		const subsets = Array.from({ length: (1 << failing.length) - 1 }, (_, i) => failing.filter((__, j) => (i + 1) & (1 << j))).sort((a, b) => a.length - b.length);
		for (const subset of subsets) {
			const inked = recolour(art, (color) => (subset.includes(opaque(color)) ? { ...inkColour, alpha: color.alpha } : color));
			// The outline is what must hold here: a light panel inside a badge is the design, not a loss.
			if (readability(inked, ground, needed).edge >= READS) return { art: inked, how: 'inked' };
		}
	}
	const adapted = recolour(art, (color) => (wcagContrast(color, bg) >= needed || groundLike(color) ? color : lift(color, bg)));
	if (readsOn(adapted, ground, needed)) return { art: adapted, how: 'inked' };
	const single = mono(art, inkReads ? ink : lightness(bg) < 0.5 ? '#ffffff' : '#000000');
	if (readsOn(single, ground, needed)) return { art: single, how: 'mono' };
	return { unavailable: `no version of the logo stands out at ${needed} to 1 on ${ground}` };
}

/** The two grounds of a palette and the colour a vanishing part takes on each: the brand's own where it reads. */
const grounds = (colors: Palette) => {
	const dark = hex(colors.dark.background);
	const light = hex(colors.light.background);
	const onDark = [hex(colors.light.background), hex(colors.dark.foreground), '#ffffff'].find((c) => wcagContrast(c, dark) >= DARK_READABLE) ?? '#ffffff';
	const onLight = [hex(colors.light.foreground), hex(colors.dark.background), '#000000'].find((c) => wcagContrast(c, light) >= READABLE) ?? '#000000';
	return { dark, light, onDark, onLight };
};

/**
 * The logo for the brand colour as a ground: as it is where it reads, else in one colour, the
 * primary's text colour (recoloured parts in a brand colour rarely look like the brand).
 */
export function primaryVersion(art: Art, colors: Palette): { art?: Art; unavailable?: string } {
	const primary = hex(colors.light.primary);
	if (readsOn(art, primary, READABLE, true)) return { art };
	if (isRaster(art))
		return { unavailable: `the logo is a picture, not shapes, so it cannot be recoloured, and as it is it does not stand out on the brand colour ${primary}: ask for the vector original (SVG)` };
	const single = mono(art, hex(colors.light['primary-foreground']));
	if (readsOn(single, primary)) return { art: single };
	return { unavailable: `no version of the logo stands out at 3 to 1 on the brand colour ${primary}` };
}

/**
 * The logo as it is shown on the brand's light background: itself where it reads there, else its
 * version for the light ground. A white logo (stored for a dark site) would otherwise be white on
 * white in every picture made of it, `logo.png` first.
 */
export function forLightGround(svg: string, colors: Palette): string {
	try {
		const art = parseArt(svg);
		const { light, onLight } = grounds(colors);
		const version = groundVersion(art, light, onLight, READABLE, 'light');
		return version.art && version.how !== 'as is' ? serialize(version.art) : svg;
	} catch {
		return svg;
	}
}

const RASTER_MONO = 'the logo is a picture, not shapes, so it has no one-colour version: ask for the vector original (SVG)';

const gaps = new Map<string, Partial<Record<VariantFile, string>>>();

/**
 * Which versions cannot be made for this logo on this palette, with why. Cheap enough for a list
 * (a few small renders, kept); the files themselves come from `logoVariants`.
 */
export function variantGaps(svg: string, colors: Palette): Partial<Record<VariantFile, string>> {
	const key = JSON.stringify([svg, colors.light.background, colors.light.foreground, colors.light.primary, colors.light['primary-foreground'], colors.dark.background, colors.dark.foreground]);
	const known = gaps.get(key);
	if (known) return known;
	const art = parseArt(svg);
	const { dark, light, onDark, onLight } = grounds(colors);
	const out: Partial<Record<VariantFile, string>> = {};
	if (isRaster(art)) {
		out['logo-mono-black.svg'] = RASTER_MONO;
		out['logo-mono-white.svg'] = RASTER_MONO;
	}
	const forDark = groundVersion(art, dark, onDark, DARK_READABLE, 'dark');
	if (forDark.unavailable) out['logo-on-dark.svg'] = forDark.unavailable;
	const forLight = groundVersion(art, light, onLight, READABLE, 'light');
	if (forLight.unavailable) out['logo-on-light.svg'] = forLight.unavailable;
	const forPrimary = primaryVersion(art, colors);
	if (forPrimary.unavailable) out['logo-on-primary.svg'] = forPrimary.unavailable;
	gaps.set(key, out);
	while (gaps.size > 16) gaps.delete(gaps.keys().next().value!);
	return out;
}

// ---------- the square mark ----------

const TEXT = /<text\b[^>]*\/>|<text\b[\s\S]*?<\/text>/gi;

/** The words a logo sets as live text, entities decoded. */
export function liveText(art: Art): string {
	const decode = (s: string) =>
		s
			.replace(/<[^>]+>/g, '')
			.replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
			.replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
			.replace(/&lt;/g, '<')
			.replace(/&gt;/g, '>')
			.replace(/&quot;/g, '"')
			.replace(/&apos;/g, "'")
			.replace(/&amp;/g, '&');
	return (art.inner.match(TEXT) ?? []).map(decode).join(' ').replace(/\s+/g, ' ').trim();
}

/** The logo with its area cut to what it draws, plus a hair of room for anti-aliasing. */
export function trimmed(art: Art): Art {
	const box = measure(art);
	if (!box) return art;
	const pad = Math.max(box.width, box.height) * 0.01;
	const tight = { x: box.x - pad, y: box.y - pad, width: box.width + 2 * pad, height: box.height + 2 * pad };
	return { ...art, attrs: setBox(art.attrs, tight), box: tight };
}

/** Wider than this (or taller), a logo is a wordmark and cannot be squeezed into a square icon. */
const SQUARE_LIMIT = 2.5;

/**
 * The logo cut to a square around what it draws, for icons. Live text is left out when something
 * else remains (the mark beside a wordmark). `undefined` when nothing square is left: a wordmark,
 * set or drawn; the icons then use a monogram.
 */
export function squareMark(art: Art): Art | undefined {
	const textless = art.inner.replace(TEXT, '');
	let base = art;
	if (textless !== art.inner) {
		const mark = { ...art, inner: textless };
		if (!measure(mark)) return undefined;
		base = mark;
	}
	const box = measure(base);
	if (!box) return undefined;
	if (Math.max(box.width / box.height, box.height / box.width) > SQUARE_LIMIT) return undefined;
	const side = Math.max(box.width, box.height) * 1.08;
	const square = { x: box.x + box.width / 2 - side / 2, y: box.y + box.height / 2 - side / 2, width: side, height: side };
	return { attrs: setBox(base.attrs, square), inner: base.inner, box: square };
}

const fontFamily = (face: FontFace) => `${/[\s\d]/.test(face.family) ? `'${face.family}'` : face.family}, ${face.fallback}`;

const weightOf = (face: FontFace) => (face.weights.includes(600) ? 600 : Math.max(...face.weights));

/** The brand's first letter on a tile of the brand colour, for a logo with no square mark. */
export function monogram(name: string, colors: Palette, heading: FontFace): Art {
	const letter = [...(name.trim().match(/[\p{L}\p{N}]/u)?.[0] ?? name.trim()[0] ?? '?')][0].toUpperCase();
	const box = { x: 0, y: 0, width: 100, height: 100 };
	return {
		attrs: setBox([['xmlns', 'http://www.w3.org/2000/svg']], box),
		box,
		inner:
			`<rect width="100" height="100" rx="22" fill="${hex(colors.light.primary)}"/>` +
			`<text x="50" y="72" text-anchor="middle" font-size="64" font-weight="${weightOf(heading)}" font-family="${escapeAttr(fontFamily(heading))}" fill="${hex(colors.light['primary-foreground'])}">${escapeText(letter)}</text>`
	};
}

// ---------- putting it together ----------

/** The logo as a nested `<svg>` placed in a box of a larger picture, centred, never stretched. */
function placed(art: Art, x: number, y: number, width: number, height: number): string {
	const attrs = art.attrs.filter(([key]) => !['width', 'height', 'x', 'y', 'preserveAspectRatio', 'id'].includes(key));
	return `<svg${attrText(attrs)} x="${x}" y="${y}" width="${width}" height="${height}" preserveAspectRatio="xMidYMid meet">${art.inner}</svg>`;
}

const canvas = (width: number, height: number, background: string | undefined, body: string) =>
	`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">` +
	(background ? `<rect width="${width}" height="${height}" fill="${background}"/>` : '') +
	body +
	'</svg>';

/** A square icon: the mark with padding on a background (or transparent), as PNG. */
function icon(art: Art, size: number, padding: number, background: string | undefined, files?: FontFile[]): Uint8Array {
	const inset = Math.round(size * padding);
	return renderPng(canvas(size, size, background, placed(art, inset, inset, size - 2 * inset, size - 2 * inset)), size, files);
}

/** An .ico file holding PNG images (every browser since 2010 reads those). */
export function ico(images: { size: number; png: Uint8Array }[]): Uint8Array {
	const head = 6 + 16 * images.length;
	const total = head + images.reduce((sum, image) => sum + image.png.byteLength, 0);
	const out = new Uint8Array(total);
	const view = new DataView(out.buffer);
	view.setUint16(0, 0, true);
	view.setUint16(2, 1, true);
	view.setUint16(4, images.length, true);
	let offset = head;
	images.forEach((image, i) => {
		const at = 6 + 16 * i;
		view.setUint8(at, image.size >= 256 ? 0 : image.size);
		view.setUint8(at + 1, image.size >= 256 ? 0 : image.size);
		view.setUint16(at + 4, 1, true);
		view.setUint16(at + 6, 32, true);
		view.setUint32(at + 8, image.png.byteLength, true);
		view.setUint32(at + 12, offset, true);
		out.set(image.png, offset);
		offset += image.png.byteLength;
	});
	return out;
}

/** Gives every id (and class) of a copy of the logo a prefix, so two copies can live in one file. */
export function prefixed(art: Art, prefix: string): Art {
	const ids = new Set([...art.inner.matchAll(/\sid\s*=\s*["']([^"']+)/g)].map((m) => m[1]));
	const rename = (id: string) => (ids.has(id) ? `${prefix}${id}` : id);
	const inner = art.inner
		.replace(/(\sid\s*=\s*["'])([^"']+)/g, (_, lead, id) => `${lead}${rename(id)}`)
		.replace(/url\(\s*(["']?)#([^"')\s]+)\1\s*\)/g, (_, quote, id) => `url(${quote}#${rename(id)}${quote})`)
		.replace(/((?:xlink:)?href\s*=\s*["'])#([^"']+)/g, (_, lead, id) => `${lead}#${rename(id)}`)
		.replace(/(\sclass\s*=\s*["'])([^"']*)/g, (_, lead, names: string) => `${lead}${names.split(/\s+/).filter(Boolean).map((name) => `${prefix}${name}`).join(' ')}`)
		.replace(/(<style\b[^>]*>)([\s\S]*?)(<\/style>)/gi, (_, open, css: string, close) =>
			`${open}${css.replace(/([^{}]+)\{/g, (__, selector: string) => `${selector.replace(/\.([A-Za-z_][\w-]*)/g, `.${prefix}$1`).replace(/#([A-Za-z_][\w-]*)/g, (m, id) => `#${rename(id)}`)}{`)}${close}`
		);
	const attrs = art.attrs.map(([key, value]): Attr => (key === 'class' ? [key, value.split(/\s+/).filter(Boolean).map((name) => `${prefix}${name}`).join(' ')] : [key, value]));
	return { ...art, attrs, inner };
}

/** The favicon as SVG: the light version, and where the light one would vanish on a dark tab, a dark one the browser switches to. */
function faviconSvg(light: Art, dark: Art): string {
	const same = serialize(light) === serialize(dark);
	if (same) return serialize(light);
	// A nested <svg> is placed in the user space of the outer one, so it takes the box's corner too.
	const [x, y, width, height] = [light.box.x, light.box.y, light.box.width, light.box.height].map((n) => Math.round(n * 1000) / 1000);
	const nested = (art: Art, cls: string) => {
		const attrs = art.attrs.filter(([key]) => !['width', 'height', 'x', 'y', 'id', 'class'].includes(key));
		return `<svg${attrText(attrs)} class="${cls}" x="${x}" y="${y}" width="${width}" height="${height}">${art.inner}</svg>`;
	};
	const root = light.attrs.filter(([key]) => ['viewBox', 'width', 'height'].includes(key));
	return (
		`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"${attrText(root)}>` +
		'<style>.logo-dark{display:none}@media (prefers-color-scheme: dark){.logo-light{display:none}.logo-dark{display:inline}}</style>' +
		nested(light, 'logo-light') +
		nested(prefixed(dark, 'dark-'), 'logo-dark') +
		'</svg>'
	);
}

/** A typical dark browser tab, for deciding whether the favicon needs a dark version. */
const DARK_TAB = '#202124';

const widths = new Map<string, number>();

/** How wide a line is when set in the face that will really set it (resvg's), measured at 100 px and scaled. */
function textWidth(text: string, size: number, face: FontFace, weight: number, files?: FontFile[]): number {
	const key = JSON.stringify([text, face.family, face.fallback, weight, files?.map((file) => file.path)]);
	let width = widths.get(key);
	if (width === undefined) {
		const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${200 + text.length * 120}" height="200"><text x="0" y="120" font-size="100" font-weight="${weight}" font-family="${escapeAttr(fontFamily(face))}">${escapeText(text)}</text></svg>`;
		// Without a measurement (no face at all), a generous average letter.
		width = resvg(svg, {}, files).getBBox()?.width ?? text.length * 60;
		widths.set(key, width);
		while (widths.size > 2000) widths.delete(widths.keys().next().value!);
	}
	return (width / 100) * size;
}

/** Breaks text into lines that fit `width`, at most `max` lines, the last one shortened with an ellipsis. */
export function wrap(text: string, width: number, measureLine: (line: string) => number, max: number): string[] {
	const words = text.trim().split(/\s+/).filter(Boolean);
	const lines: string[] = [];
	let line = '';
	for (const word of words) {
		const next = line ? `${line} ${word}` : word;
		if (measureLine(next) <= width || !line) line = next;
		else {
			lines.push(line);
			line = word;
		}
	}
	if (line) lines.push(line);
	if (lines.length <= max) return lines.map((entry) => shorten(entry, width, measureLine));
	const kept = lines.slice(0, max);
	kept[max - 1] = shorten(`${kept[max - 1]} ${lines[max]}`, width, measureLine, true);
	return kept;
}

function shorten(line: string, width: number, measureLine: (line: string) => number, force = false): string {
	if (!force && measureLine(line) <= width) return line;
	let words = line.split(' ');
	while (words.length > 1 && measureLine(`${words.join(' ')}…`) > width) words = words.slice(0, -1);
	let out = words.join(' ');
	while (out.length > 1 && measureLine(`${out}…`) > width) out = out.slice(0, -1);
	return `${out.replace(/[\s,.;:–-]+$/, '')}…`;
}

/** The link preview: logo, name and tagline in the brand's colours, 1200 by 630. */
function ogImage(input: LogoInput, whole: Art, files?: FontFile[]): string {
	// Empty space around the drawing would push it off centre.
	const art = trimmed(whole);
	const W = 1200;
	const H = 630;
	const { light } = input.colors;
	const bg = hex(light.background);
	const fg = hex(light.foreground);
	const muted = hex(light['muted-foreground']);
	const primary = hex(light.primary);
	const band = 14;
	const room = H - band;
	const onBg = artFor(art, bg, fg).art;
	const ratio = art.box.width / art.box.height;
	const text = liveText(art).toLowerCase();
	const named = !!text && text.includes(input.name.trim().toLowerCase());
	const tagFace = input.body;
	const tagSize = 40;
	const tagLine = (line: string) => textWidth(line, tagSize, tagFace, 400, files);
	let body = '';
	if (named || ratio >= 2.2) {
		// The logo already says the name: it is shown large, with the tagline under it.
		const lines = input.tagline ? wrap(input.tagline, 960, tagLine, 2) : [];
		const artW = 960;
		const artH = Math.min(lines.length ? 280 : 380, artW / ratio);
		const block = artH + (lines.length ? 64 + lines.length * tagSize * 1.3 : 0);
		const top = (room - block) / 2;
		body += placed(onBg, (W - artW) / 2, top, artW, artH);
		lines.forEach((line, i) => {
			body += `<text x="${W / 2}" y="${top + artH + 64 + tagSize + i * tagSize * 1.3}" text-anchor="middle" font-size="${tagSize}" font-family="${escapeAttr(fontFamily(tagFace))}" fill="${muted}">${escapeText(line)}</text>`;
		});
	} else {
		const side = 380;
		const left = 90;
		const column = left + side + 70;
		const width = W - column - 80;
		const nameFace = input.heading;
		const weight = weightOf(nameFace);
		const full = input.name.trim();
		const nameWidth = (size: number) => (line: string) => textWidth(line, size, nameFace, weight, files);
		// On one line as large as fits, up to 104 px. A long name goes on two or three lines rather than
		// below 64 px; one too long even for that is shortened at 48 px.
		let nameSize = Math.min(104, Math.floor((width / nameWidth(100)(full)) * 100));
		let names = [full];
		if (nameSize < 64) {
			const tries = [2, 3].flatMap((count) => [80, 72, 64, 56, 48].map((size) => ({ size, count })));
			const fits = tries
				.map(({ size, count }) => ({ size, lines: wrap(full, width, nameWidth(size), count) }))
				.find(({ lines }) => lines.length > 1 && !lines.some((line) => line.endsWith('…')));
			if (fits && fits.size > nameSize) ({ size: nameSize, lines: names } = fits);
		}
		if (nameSize < 48) {
			nameSize = 48;
			names = [shorten(full, width, nameWidth(48))];
		}
		const lead = nameSize * 1.08;
		const lines = input.tagline ? wrap(input.tagline, width, tagLine, Math.max(1, 4 - names.length)) : [];
		const gap = lines.length ? 36 : 0;
		const block = names.length * lead + gap + lines.length * tagSize * 1.3;
		const top = (room - block) / 2;
		body += placed(onBg, left, (room - side) / 2, side, side);
		names.forEach((line, i) => {
			body += `<text x="${column}" y="${top + nameSize * 0.85 + i * lead}" font-size="${nameSize}" font-weight="${weight}" font-family="${escapeAttr(fontFamily(nameFace))}" fill="${fg}">${escapeText(line)}</text>`;
		});
		lines.forEach((line, i) => {
			body += `<text x="${column}" y="${top + names.length * lead + gap + tagSize * 0.75 + i * tagSize * 1.3}" font-size="${tagSize}" font-family="${escapeAttr(fontFamily(tagFace))}" fill="${muted}">${escapeText(line)}</text>`;
		});
	}
	body += `<rect x="0" y="${room}" width="${W}" height="${band}" fill="${primary}"/>`;
	return canvas(W, H, bg, body);
}

/** Everything about how the files were made that a person may want to know, for the README. */
type Notes = {
	square: 'mark' | 'monogram';
	favicon: 'single' | 'switches';
	avatar: string;
	icons: string;
	fonts: string;
	/** The versions left out, with why. */
	missing: Partial<Record<VariantFile, string>>;
	/** The words the logo sets as live text, and the faces it names for them. */
	live?: { words: string; faces: string };
};

const README = (input: LogoInput, notes: Notes) => {
	const { light, dark } = input.colors;
	const lines = [
		`# ${input.name}: logo pack`,
		'',
		'Every version of the logo, made from the chosen logo. Use the SVG files wherever you can; they stay sharp at any size.',
		'',
		...VARIANT_FILES.filter((file) => file !== 'logos.zip' && !notes.missing[file]).map((file) => `- \`${file}\`: ${VARIANT_INFO[file].what}`),
		...(Object.keys(notes.missing).length
			? ['', '## Not in this pack', '', ...Object.entries(notes.missing).map(([file, why]) => `- \`${file}\`: ${why}.`)]
			: []),
		'',
		'## Colours used',
		'',
		`- Brand background: ${hex(light.background)} (app icons, link preview)`,
		`- Brand colour: ${hex(light.primary)} (avatar, the band on the link preview, what \`logo-on-primary.svg\` is measured against)`,
		`- Light background: ${hex(light.background)} (what \`logo-on-light.svg\` is measured against)`,
		`- Dark background: ${hex(dark.background)} (what \`logo-on-dark.svg\` is measured against, at 4.5 to 1)`,
		'',
		'## How the versions were made',
		'',
		notes.square === 'mark'
			? '- The icons use the logo cut to a square around its mark; live text, if the logo has any, is left out at these sizes.'
			: `- The logo has no square mark (it is a wordmark), so the icons show a monogram: the first letter of ${input.name} on the brand colour.`,
		notes.favicon === 'switches'
			? '- `favicon.svg` holds two versions and shows the dark one where the browser is dark; the PNG and ICO files are the light version.'
			: '- `favicon.svg` reads on light and dark browser tabs as it is.',
		`- App icons: ${notes.icons}.`,
		`- Avatar: ${notes.avatar}.`,
		...(notes.missing['logo-mono-black.svg'] ? [] : ['- Single-colour versions: light shapes inside the logo (white or cream) become cut-outs, as on a stamp.']),
		...(notes.live
			? [
					`- The logo sets "${notes.live.words}" as live text in ${notes.live.faces}. An SVG file shown as a picture cannot load fonts, so wherever that face is not installed the words show in a stand-in face (the PNGs here use ${standIn({ family: '', weights: [400], fallback: notes.live.faces }) ?? "the machine's default"}). For a logo that looks the same everywhere, have the original exported with its text converted to outlines.`
				]
			: []),
		`- ${notes.fonts}`,
		''
	];
	return lines.join('\n');
};

const HOW: Record<'as is' | 'adapted' | 'mono', string> = {
	'as is': 'the logo in its own colours',
	adapted: 'the logo with the colours that would vanish on the background lifted',
	mono: 'the logo in one colour, since its own colours do not read on that background'
};

/** Makes every file at once. Slow parts (rendering) are a few hundred milliseconds for a detailed drawing. */
function buildAll(input: LogoInput): Record<VariantFile, Built> {
	const art = parseArt(input.svg);
	const { light, dark } = input.colors;
	const files = input.fontFiles;
	const svgFile = (a: Art | string): Built => ({ body: typeof a === 'string' ? a : serialize(a), type: 'image/svg+xml' });
	// Each version says the ground it is made for, as adoption marks the logo itself (`data-ground`).
	const groundFile = (a: Art, ground: 'light' | 'dark' | undefined) =>
		svgFile({ ...a, attrs: [...a.attrs.filter(([key]) => key !== 'data-ground'), ...(ground ? ([['data-ground', ground]] as Attr[]) : [])] });
	const png = (body: Uint8Array): Built => ({ body, type: 'image/png' });

	const raster = isRaster(art);
	const mark = squareMark(art);
	const square = mark ?? monogram(input.name, input.colors, input.heading);
	// A picture cannot be recoloured: it is used as it is wherever it goes. A monogram is built for
	// its grounds already (a tile of the brand colour with the letter in the colour made for it):
	// on the brand colour the tile melts in and the letter stays; on white the tile keeps its colours.
	const fit = (a: Art, background: string, monoColour: string, adaptFirst = true) =>
		raster || !mark ? { art: a, how: 'as is' as const } : artFor(a, background, monoColour, adaptFirst);

	const tabLight = fit(square, '#ffffff', '#000000');
	const tabDark = edgeContrast(tabLight.art, DARK_TAB) >= READS ? tabLight : fit(square, DARK_TAB, '#ffffff');
	const bg = hex(light.background);
	const onBackground = fit(square, bg, hex(light.foreground));
	const primary = hex(light.primary);
	const onPrimary = fit(square, primary, hex(light['primary-foreground']), false);

	const out = {} as Record<VariantFile, Built>;
	const missing: Partial<Record<VariantFile, string>> = {};
	const leave = (file: VariantFile, why: string) => {
		missing[file] = why;
		out[file] = { body: '', type: 'text/plain', unavailable: why };
	};
	for (const [file, version] of Object.entries(groundVersions(art, input.colors)) as [GroundFile, { svg?: string; unavailable?: string }][]) {
		if (version.svg !== undefined) out[file] = svgFile(version.svg);
		else leave(file, version.unavailable!);
	}
	const forPrimary = primaryVersion(art, input.colors);
	if (forPrimary.art) out['logo-on-primary.svg'] = groundFile(forPrimary.art, undefined);
	else leave('logo-on-primary.svg', forPrimary.unavailable!);
	out['favicon.svg'] = svgFile(faviconSvg(tabLight.art, tabDark.art));
	const small = [16, 32, 48].map((size) => ({ size, png: icon(tabLight.art, size, 0, undefined, files) }));
	out['favicon.ico'] = { body: ico(small), type: 'image/x-icon' };
	out['favicon-32.png'] = png(small[1].png);
	out['apple-touch-icon.png'] = png(icon(onBackground.art, 180, 0.14, bg, files));
	out['icon-192.png'] = png(icon(onBackground.art, 192, 0.16, bg, files));
	out['icon-512.png'] = png(icon(onBackground.art, 512, 0.16, bg, files));
	out['avatar.png'] = png(icon(onPrimary.art, 800, 0.2, primary, files));
	out['og-image.png'] = png(renderPng(ogImage(input, art, files), 1200, files));

	const own = (face: FontFace) => !!input.fontFiles?.some((entry) => entry.family === face.family);
	const faces = [...new Set([input.heading, input.body].filter((face) => !own(face)).map((face) => face.family))];
	const stand = standIn(input.heading);
	const notes: Notes = {
		square: mark ? 'mark' : 'monogram',
		favicon: serialize(tabLight.art) === serialize(tabDark.art) ? 'single' : 'switches',
		icons: HOW[onBackground.how],
		avatar: HOW[onPrimary.how],
		missing,
		...(liveText(art) ? { live: { words: liveText(art), faces: [...new Set([...art.inner.matchAll(/font-family\s*[=:]\s*["']?([^"';>]+)/g)].map((m) => m[1].trim()))].join('; ') || 'the default face' } } : {}),
		fonts: faces.length
			? `The link preview sets the name and tagline in a system typeface${stand ? ` (${stand})` : ''} standing in for ${faces.join(' and ')}, which were not available here as font files (TTF or OTF). Set them again in the real faces if the preview matters.`
			: 'The link preview sets the name and tagline in the brand\'s own faces.'
	};
	const entries: Record<string, Uint8Array> = { 'README.md': strToU8(README(input, notes)) };
	for (const file of VARIANT_FILES) {
		if (file === 'logos.zip' || out[file].unavailable) continue;
		const { body } = out[file];
		entries[file] = typeof body === 'string' ? strToU8(body) : body;
	}
	out['logos.zip'] = { body: zipSync(entries, { level: 6 }), type: 'application/zip' };
	return out;
}

/** The drawn versions of the logo for a ground: one colour in black and in white, and one each for the light and the dark ground. */
export const GROUND_FILES = ['logo-on-light.svg', 'logo-on-dark.svg', 'logo-mono-black.svg', 'logo-mono-white.svg'] as const;
export type GroundFile = (typeof GROUND_FILES)[number];

/**
 * The pack's versions of the logo for grounds, as SVG, each marked with the ground it is made for
 * (`data-ground`, as adoption marks the logo itself), or why it cannot be made. Only measures, no
 * pictures: cheap enough for the studio's frame, which picks among them (`studio/frame-logo.ts`).
 */
export function groundVersions(art: Art, colors: Palette): Record<GroundFile, { svg?: string; unavailable?: string }> {
	const marked = (a: Art, ground: 'light' | 'dark') =>
		serialize({ ...a, attrs: [...a.attrs.filter(([key]) => key !== 'data-ground'), ['data-ground', ground] as Attr] });
	const out = {} as Record<GroundFile, { svg?: string; unavailable?: string }>;
	if (isRaster(art)) {
		out['logo-mono-black.svg'] = { unavailable: RASTER_MONO };
		out['logo-mono-white.svg'] = { unavailable: RASTER_MONO };
	} else {
		out['logo-mono-black.svg'] = { svg: marked(mono(art, '#000000'), 'light') };
		out['logo-mono-white.svg'] = { svg: marked(mono(art, '#ffffff'), 'dark') };
	}
	const ground = grounds(colors);
	for (const [file, against, ink, needed, kind] of [
		['logo-on-dark.svg', ground.dark, ground.onDark, DARK_READABLE, 'dark'],
		['logo-on-light.svg', ground.light, ground.onLight, READABLE, 'light']
	] as const) {
		const version = groundVersion(art, against, ink, needed, kind);
		out[file] = version.art ? { svg: marked(version.art, kind) } : { unavailable: version.unavailable };
	}
	return out;
}

/** The last few logo packs made, so the kit page loading a dozen of the files does not render the logo a dozen times. */
const made = new Map<string, Record<VariantFile, Built>>();

const keyOf = (input: LogoInput) =>
	JSON.stringify([input.svg, input.name, input.tagline, input.colors.light, input.colors.dark, input.heading, input.body, input.fontFiles]);

/** Every variant of the logo. Throws with a plain reason if the logo cannot be read. */
export function logoVariants(input: LogoInput): Record<VariantFile, Built> {
	const key = keyOf(input);
	const known = made.get(key);
	if (known) return known;
	const all = buildAll(input);
	made.set(key, all);
	while (made.size > 4) made.delete(made.keys().next().value!);
	return all;
}
