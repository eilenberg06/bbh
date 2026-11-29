import { Resvg } from '@resvg/resvg-js';
import { parse, formatHex } from 'culori';

/**
 * An uploaded SVG made safe and read as text: what an editor leaves behind and anything that
 * could run is taken out, what remains must pass the same rules as every SVG this server keeps
 * (`checkedSvg` in `logo.ts`: it parses, no scripts, no event attributes, no outside references),
 * and the colours, the live text and the size it declares are read from it.
 */

/** Larger than any logo needs to be; an SVG this big is a drawing or a picture in disguise. */
export const MAX_SVG_BYTES = 5 * 1024 * 1024;

export type CleanSvg = { svg: string; removed: string[] };

/** For parsing and measuring only: loading the system's fonts takes longer than the rest. */
const QUICK = { font: { loadSystemFonts: false } };

/** The rule `checkedSvg` applies, so a cleaned logo passes it for certain. */
const OUTSIDE = /<script|\son\w+\s*=|(?:href|src)\s*=\s*(?!["']?#)|@import|url\(\s*(?!["']?#)/i;

/**
 * Takes out what an SVG does not need and what must not be in it, and says what went. Throws with
 * a message for the person when what is left is still not a safe, readable SVG.
 */
export function cleanSvg(text: string, name = 'The file'): CleanSvg {
	const removed = new Set<string>();
	const cut = (pattern: RegExp, what: string, by = '') => {
		const before = svg;
		svg = svg.replace(pattern, by);
		if (svg !== before && what) removed.add(what);
	};
	let svg = text.replace(/^﻿/, '');
	if (!/<svg[\s>]/i.test(svg)) throw new Error(`${name} is not an SVG: there is no <svg> element in it.`);

	cut(/<\?xml[\s\S]*?\?>/gi, '');
	cut(/<!DOCTYPE[^[>]*(\[[\s\S]*?\])?\s*>/gi, '');
	cut(/<!--[\s\S]*?-->/g, '');
	cut(/<metadata[\s\S]*?<\/metadata>|<metadata[^>]*\/>/gi, 'editor metadata');
	// Inkscape, Sodipodi, Illustrator and Sketch keep their own elements and attributes; none draw anything.
	cut(/<(sodipodi|inkscape|sketch|i|x|adobe):[\w-]+[^>]*\/>/gi, 'editor metadata');
	cut(/<(sodipodi|inkscape|sketch|i|x|adobe):([\w-]+)[^>]*>[\s\S]*?<\/\1:\2>/gi, 'editor metadata');
	cut(/\s(?:sodipodi|inkscape|sketch|i|x|adobe):[\w-]+\s*=\s*("[^"]*"|'[^']*')/gi, 'editor metadata');
	cut(/\sxmlns:(?:sodipodi|inkscape|sketch|i|x|adobe|graph)\s*=\s*("[^"]*"|'[^']*')/gi, '');
	cut(/<script[\s\S]*?<\/script\s*>|<script[^>]*\/>/gi, 'a script');
	cut(/<foreignObject[\s\S]*?<\/foreignObject\s*>|<foreignObject[^>]*\/>/gi, 'embedded HTML');
	cut(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, 'event attributes');
	cut(/\s(?:xlink:)?href\s*=\s*("\s*javascript:[^"]*"|'\s*javascript:[^']*')/gi, 'a script link');

	const start = svg.search(/<svg[\s>]/i);
	const end = svg.toLowerCase().lastIndexOf('</svg>');
	if (end < start) throw new Error(`${name} is not a complete SVG: the closing </svg> is missing.`);
	svg = svg.slice(start, end + '</svg>'.length).trim();

	const outside = svg.match(/(?:href|src)\s*=\s*["']?\s*([^"'\s>]{0,60})/gi)?.find((attribute) => !/=\s*["']?\s*#/.test(attribute));
	if (outside && /data:image\//i.test(outside))
		throw new Error(
			`${name} only wraps a picture: it embeds a PNG or JPEG inside the SVG, so it is not a vector logo. Export the logo from the design tool as outlines (paths), or upload the picture itself as a raster logo.`
		);
	if (outside || /@import|url\(\s*(?!["']?#)/i.test(svg))
		throw new Error(
			`${name} loads something from outside itself (${(outside ?? svg.match(/@import[^;]*|url\([^)]*\)/i)?.[0] ?? '').slice(0, 80)}). A logo must be one self-contained file: export it again with fonts outlined and pictures left out.`
		);
	if (OUTSIDE.test(svg)) throw new Error(`${name} still contains a script or an outside reference after cleaning, so it cannot be used.`);

	try {
		new Resvg(svg, QUICK);
	} catch (e) {
		const reason = e instanceof Error ? e.message.replace(/\s+/g, ' ').slice(0, 160) : '';
		throw new Error(`${name} is not a valid SVG and cannot be drawn${reason ? ` (${reason})` : ''}. Export it again from the design tool.`);
	}
	return { svg, removed: [...removed] };
}

/**
 * An SVG made safe to draw on this server, for one that is kept as it came (a picture uploaded as
 * SVG) rather than cleaned like a logo. resvg reads any file path an `<image>` names, relative or
 * absolute, so an uploaded SVG could otherwise draw another brand's files, or any picture on the
 * disk, into the preview this server makes and serves. Only references inside the file itself
 * (`#id`) and embedded `data:` pictures are left; entity declarations and scripts go too.
 */
export function drawableSvg(text: string): string {
	return text
		.replace(/^﻿/, '')
		.replace(/<!DOCTYPE[^[>]*(\[[\s\S]*?\])?\s*>/gi, '')
		.replace(/<script[\s\S]*?<\/script\s*>|<script[^>]*\/>/gi, '')
		.replace(/\s(?:xlink:)?(?:href|src)\s*=\s*("\s*(?!#|data:)[^"]*"|'\s*(?!#|data:)[^']*'|(?!["'#]|data:)[^\s>]+)/gi, '')
		.replace(/@import[^;]*;?/gi, '')
		.replace(/url\(\s*(?!["']?\s*#)[^)]*\)/gi, 'none');
}

/** The size the SVG declares (its width and height, else its viewBox), in its own units. */
export function svgSize(svg: string): { width: number; height: number } {
	const resvg = new Resvg(svg, QUICK);
	return { width: Math.round(resvg.width * 100) / 100, height: Math.round(resvg.height * 100) / 100 };
}

/** The colours the SVG names in fills, strokes and gradient stops, as lower-case hex, in order of first use. */
export function svgColors(svg: string): string[] {
	const found = new Set<string>();
	const values = svg.matchAll(/(?:fill|stroke|stop-color|flood-color|lighting-color|color)\s*(?:=\s*["']|:\s*)([^"';>]+)/gi);
	for (const [, value] of values) {
		const text = value.trim();
		if (/^(none|currentcolor|inherit|transparent|url\()/i.test(text)) continue;
		const color = parse(text);
		if (color) found.add(formatHex(color).toLowerCase());
	}
	return [...found];
}

/** True if the SVG paints with `currentColor`, which an `<img>` shows as black. */
export const usesCurrentColor = (svg: string) => /currentcolor/i.test(svg);

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

const decode = (text: string) =>
	text.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (whole, code: string) => {
		if (code[0] !== '#') return ENTITIES[code.toLowerCase()] ?? whole;
		const hex = code[1].toLowerCase() === 'x';
		const point = parseInt(code.slice(hex ? 2 : 1), hex ? 16 : 10);
		return point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : whole;
	});

/**
 * The live text the SVG sets (letters drawn by a font at display time, not outlined) and the
 * families it asks for. A logo with live text looks different wherever that font is missing.
 */
export function svgText(svg: string): { words: string[]; families: string[] } {
	const words = [...svg.matchAll(/<text\b[^>]*>([\s\S]*?)<\/text\s*>/gi)]
		.map(([, inner]) => decode(inner.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim())
		.filter(Boolean);
	const families = new Set<string>();
	if (words.length || /<textPath\b/i.test(svg))
		for (const match of svg.matchAll(/font-family\s*(?:=\s*"([^"]*)"|=\s*'([^']*)'|:\s*([^;"'>}]+))/gi))
			for (const family of decode(match[1] ?? match[2] ?? match[3] ?? '').split(','))
				if (family.trim()) families.add(family.trim().replace(/^["']|["']$/g, ''));
	return { words, families: [...families] };
}

/** The name the SVG gives itself: its `<title>` or the `aria-label` of the root, if any. */
export function svgTitle(svg: string): string | undefined {
	const title = svg.match(/<title\b[^>]*>([\s\S]*?)<\/title\s*>/i)?.[1];
	const label = svg.match(/^<svg\b[^>]*\saria-label\s*=\s*("([^"]*)"|'([^']*)')/i);
	const text = decode(title ?? label?.[2] ?? label?.[3] ?? '').replace(/\s+/g, ' ').trim();
	return text || undefined;
}
