import { converter } from 'culori';
import { safeSvg } from '../../export.ts';

/**
 * The brand's logo made ready to sit inline in a React component. The logo came from outside (an
 * F13 drawing or an upload), so it is checked again here (`checkedSvg`: it parses, no scripts, no
 * event attributes, no outside references) before anything of it reaches a component; a logo
 * that fails gives no inline SVG at all, and the component shows the name instead.
 *
 * Inlined twice on one page (a header and a footer), an SVG's ids would clash, and the drawings
 * F13 makes use plain numbers as ids. So every id and class the logo defines is renamed with the
 * marker `PREFIX`, which the component replaces with an id of its own on each render.
 */

/** Stands for the per-instance prefix in the SVG text; the component replaces it with `useId()`. */
export const PREFIX = '__bl__';

export type InlineLogo = {
	/** The logo in its own colours, root sized to its box, ids and classes renamed with `PREFIX`. */
	color: string;
	/** The same drawing in one colour: every paint is `currentColor`, near-white paints are left out. */
	mono: string;
	/** Width divided by height, from the view box. */
	ratio: number;
	/** Which background the coloured logo cannot be read on: a dark logo vanishes on dark, a light one on light. */
	tone: 'dark' | 'light' | 'mixed';
	/** The drawing sets the name itself (a wordmark or a lockup): `showName` adds nothing beside it. */
	named: boolean;
};

const oklch = converter('oklch');

/** Paint values that are not a colour to change. */
const KEEP = /^(none|transparent|inherit|currentcolor|context-fill|context-stroke)$/i;

const PAINT_ATTRIBUTE = /(\s(?:fill|stroke|stop-color|flood-color|lighting-color|color)\s*=\s*)(["'])([^"']*)\2/gi;
const PAINT_PROPERTY = /((?:^|[;{\s"'])(?:fill|stroke|stop-color|flood-color|lighting-color|color)\s*:\s*)([^;}"'!]+)/gi;

const lightness = (value: string) => {
	const colour = oklch(value.trim());
	return colour ? colour.l : undefined;
};

/** Every colour the logo paints with, as written (attributes, inline styles, its own stylesheet). */
function paints(svg: string): string[] {
	const found: string[] = [];
	for (const [, , , value] of svg.matchAll(PAINT_ATTRIBUTE)) found.push(value);
	for (const [, , value] of svg.matchAll(PAINT_PROPERTY)) found.push(value);
	return found.map((value) => value.trim()).filter((value) => value && !KEEP.test(value) && !/^url\(/i.test(value));
}

/**
 * Whether the logo is mostly dark, mostly light or neither, by the median lightness of its
 * paints. Elements without a paint are black, so a logo that names no colour at all is dark.
 */
export function toneOf(svg: string): InlineLogo['tone'] {
	const values = paints(svg)
		.map(lightness)
		.filter((l): l is number => l !== undefined)
		.sort((a, b) => a - b);
	if (!values.length) return 'dark';
	const median = values[Math.floor(values.length / 2)];
	return median < 0.4 ? 'dark' : median > 0.85 ? 'light' : 'mixed';
}

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Renames the ids and classes the SVG defines, and every reference to them. */
function prefixNames(svg: string): string {
	const ids = new Set([...svg.matchAll(/\sid\s*=\s*(["'])([^"']+)\1/g)].map((m) => m[2]));
	const classes = new Set(
		[...svg.matchAll(/\sclass\s*=\s*(["'])([^"']+)\1/g)].flatMap((m) => m[2].split(/\s+/).filter(Boolean))
	);
	let out = svg
		.replace(/(\sid\s*=\s*)(["'])([^"']+)\2/g, (_, a, q, id) => `${a}${q}${PREFIX}${id}${q}`)
		.replace(/(\sclass\s*=\s*)(["'])([^"']+)\2/g, (_, a, q, names: string) =>
			`${a}${q}${names
				.split(/\s+/)
				.filter(Boolean)
				.map((name) => PREFIX + name)
				.join(' ')}${q}`
		)
		.replace(/url\(\s*(["']?)#([^)"'\s]+)\1\s*\)/g, (whole, q, id) => (ids.has(id) ? `url(${q}#${PREFIX}${id}${q})` : whole))
		.replace(/(\s(?:xlink:)?href\s*=\s*)(["'])#([^"']+)\2/g, (whole, a, q, id) =>
			ids.has(id) ? `${a}${q}#${PREFIX}${id}${q}` : whole
		);
	// Selectors in the logo's own stylesheet: only names the logo defines, so `#fff` stays a colour.
	out = out.replace(/(<style[^>]*>)([\s\S]*?)(<\/style>)/gi, (_, open, css: string, close) => {
		let rules = css;
		for (const id of ids) rules = rules.replace(new RegExp(`#${escapeRegExp(id)}(?![\\w-])`, 'g'), `#${PREFIX}${id}`);
		for (const name of classes)
			rules = rules.replace(new RegExp(`\\.${escapeRegExp(name)}(?![\\w-])`, 'g'), `.${PREFIX}${name}`);
		return `${open}${rules}${close}`;
	});
	return out;
}

const number = (value: string | undefined) => {
	const n = value === undefined ? NaN : parseFloat(value);
	return Number.isFinite(n) && n > 0 ? n : undefined;
};

const attribute = (tag: string, name: string) =>
	tag.match(new RegExp(`\\s${name}\\s*=\\s*(["'])([^"']*)\\1`, 'i'))?.[2];

/**
 * The root `<svg>` sized to the box around it: width and height go (the box decides), the view
 * box stays or is made from them, and the drawing is hidden from screen readers, because the
 * component names the brand itself.
 */
function fitRoot(svg: string): { svg: string; ratio: number } {
	const root = svg.match(/<svg\b[^>]*>/i)?.[0];
	if (!root) throw new Error('The logo has no <svg> element');
	const width = number(attribute(root, 'width'));
	const height = number(attribute(root, 'height'));
	let viewBox = attribute(root, 'viewBox');
	const box = viewBox?.trim().split(/[\s,]+/).map(Number);
	const valid = box?.length === 4 && box.every(Number.isFinite) && box[2] > 0 && box[3] > 0;
	if (!valid) viewBox = `0 0 ${width ?? 100} ${height ?? 100}`;
	const [, , w, h] = viewBox!.trim().split(/[\s,]+/).map(Number);
	const kept = root
		.replace(/\s(?:width|height|x|y|viewBox|role|aria-hidden|aria-label|focusable)\s*=\s*(["'])[^"']*\1/gi, '')
		.replace(/^<svg/i, `<svg viewBox="${viewBox}" width="100%" height="100%" aria-hidden="true" focusable="false"`);
	return { svg: svg.replace(root, kept), ratio: Math.round((w / h) * 10000) / 10000 };
}

/** Near white: a background or a highlight, which a one-colour version leaves out. */
const nearWhite = (value: string) => (lightness(value) ?? 0) > 0.95;

const monoPaint = (value: string) => {
	const v = value.trim();
	if (KEEP.test(v)) return v;
	if (/^url\(/i.test(v)) return 'currentColor';
	return nearWhite(v) ? 'none' : 'currentColor';
};

/** The one-colour version: every paint follows the text colour around the logo. */
function monoOf(svg: string): string {
	const painted = svg
		.replace(PAINT_ATTRIBUTE, (_, a, q, value) => `${a}${q}${monoPaint(value)}${q}`)
		.replace(PAINT_PROPERTY, (_, a, value) => `${a}${monoPaint(value)}`);
	// Shapes without a paint of their own are black by default; on the root they inherit the text colour.
	return painted.replace(/<svg\b([^>]*)>/i, (whole, rest: string) =>
		/\sfill\s*=/.test(rest) ? whole : `<svg fill="currentColor"${rest}>`
	);
}

/**
 * The logo ready for the component, or `undefined` when it fails the check: it is then not
 * inlined at all.
 */
export function inlineLogo(svg: string, name?: string): InlineLogo | undefined {
	// The export's own check (`safeSvg`: `checkedSvg` and the stricter rules of an export).
	const checked = safeSvg(svg);
	if (!checked) return undefined;
	const clean = checked
		.replace(/<\?xml[\s\S]*?\?>/g, '')
		.replace(/<!DOCTYPE[\s\S]*?>/gi, '')
		.replace(/<!--[\s\S]*?-->/g, '')
		.replace(/<(metadata|title|desc)\b[\s\S]*?<\/\1>/gi, '')
		.trim();
	const { svg: fitted, ratio } = fitRoot(clean);
	const color = prefixNames(fitted);
	// Its live text holds the name, or the drawing is as wide as a wordmark is.
	const words = clean
		.match(/<text\b[\s\S]*?<\/text>/gi)
		?.join(' ')
		.replace(/<[^>]+>/g, '')
		.replace(/&amp;/g, '&')
		.replace(/\s+/g, ' ')
		.toLowerCase();
	const named = (!!name && !!words?.includes(name.trim().toLowerCase())) || ratio >= 2.2;
	return { color, mono: monoOf(color), ratio, tone: toneOf(clean), named };
}
