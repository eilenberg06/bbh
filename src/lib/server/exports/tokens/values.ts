import { converter, formatHex, formatHex8, interpolate, parse, toGamut, type Color } from 'culori';
import type { Token, Tokens } from '#lib/brand.ts';

/**
 * Reading the CSS values a look is made of (colours, lengths, shadows, durations, curves) into
 * numbers, so that formats which cannot hold CSS (design token files, Swift, Kotlin, Android)
 * get the same thing the pages draw. Captured values are not presets: they arrive as whatever a
 * site wrote (`20px`, `1.25rem`, `0.22s`, `ease-out`, a shadow in `color-mix`), so every reader
 * here accepts the CSS forms and says when it had to give up.
 */

const toOklch = converter('oklch');
const toRgb = converter('rgb');
const intoSrgb = toGamut('rgb', 'oklch');

const round = (n: number, digits = 4) => {
	const k = 10 ** digits;
	return Math.round(n * k) / k;
};

/** A colour as every format needs it: OKLCH components, the sRGB fallback, and the alpha. */
export type Rgba = {
	/** The colour as written in the look (`oklch(...)`), or as resolved for a shadow. */
	css: string;
	/** OKLCH components: lightness 0 to 1, chroma, hue in degrees (0 for a grey). */
	oklch: [number, number, number];
	/** sRGB channels from 0 to 1, mapped into the sRGB gamut (a colour outside keeps its hue and lightness). */
	srgb: [number, number, number];
	/** `#rrggbb`, from the gamut-mapped sRGB. */
	hex: string;
	/** `#rrggbbaa` when not opaque, otherwise the same as `hex`. */
	hex8: string;
	alpha: number;
};

/** A parsed colour as an `Rgba`; black for something that is not a colour, like `hex()` in brand-json. */
export function rgbaOf(color: Color | undefined, css: string): Rgba {
	const alpha = round(color?.alpha ?? 1, 3);
	const opaque = color ? { ...color, alpha: undefined } : undefined;
	const lch = opaque ? toOklch(opaque) : undefined;
	const mapped = opaque ? toRgb(intoSrgb(opaque)) : undefined;
	const srgb: [number, number, number] = mapped
		? [mapped.r, mapped.g, mapped.b].map((n) => round(Math.min(1, Math.max(0, n)))) as [number, number, number]
		: [0, 0, 0];
	const hex = mapped ? formatHex({ mode: 'rgb', r: srgb[0], g: srgb[1], b: srgb[2] }) : '#000000';
	const l = lch?.l ?? 0;
	const c = lch?.c ?? 0;
	// A grey has no hue; culori leaves it out, and every format here wants a number.
	const h = c < 1e-4 || lch?.h === undefined || Number.isNaN(lch.h) ? 0 : lch.h;
	return {
		css,
		oklch: [round(l), round(c), round(((h % 360) + 360) % 360, 3)],
		srgb,
		hex,
		hex8: alpha < 1 ? formatHex8({ mode: 'rgb', r: srgb[0], g: srgb[1], b: srgb[2], alpha }) : hex,
		alpha
	};
}

/** Splits at a separator that is not inside brackets. */
export function splitTop(value: string, separator: RegExp): string[] {
	const parts: string[] = [];
	let depth = 0;
	let current = '';
	for (const char of value) {
		if (char === '(') depth++;
		if (char === ')') depth = Math.max(0, depth - 1);
		if (depth === 0 && separator.test(char)) {
			if (current.trim()) parts.push(current.trim());
			current = '';
		} else current += char;
	}
	if (current.trim()) parts.push(current.trim());
	return parts;
}

/**
 * A CSS colour resolved against a theme: `var(--token)` takes the theme's colour, and
 * `color-mix(in <space>, a p%, b q%)` is mixed (the mix of the soft surface's shadows). Gives
 * `undefined` for what it cannot read.
 */
export function resolveColor(css: string, tokens: Tokens): Color | undefined {
	const text = css.trim();
	const variable = text.match(/^var\(\s*--([a-z0-9-]+)\s*(?:,\s*(.+))?\)$/i);
	if (variable) {
		const value = tokens[variable[1] as Token];
		if (value !== undefined) return resolveColor(value, tokens);
		return variable[2] ? resolveColor(variable[2], tokens) : undefined;
	}
	const mix = text.match(/^color-mix\((.*)\)$/is);
	if (mix) return mixOf(mix[1], tokens);
	return parse(text) ?? undefined;
}

function mixOf(inner: string, tokens: Tokens): Color | undefined {
	const [method, ...rest] = splitTop(inner, /,/);
	const space = method.match(/^in\s+([a-z0-9-]+)/i)?.[1].toLowerCase();
	if (!space || rest.length !== 2) return undefined;
	const sides = rest.map((part) => {
		const words = splitTop(part, /\s/);
		const percent = words.length > 1 && /%$/.test(words[words.length - 1]) ? parseFloat(words.pop()!) / 100 : undefined;
		return { color: resolveColor(words.join(' '), tokens), percent };
	});
	if (sides.some((side) => !side.color)) return undefined;
	let [p1, p2] = sides.map((side) => side.percent);
	if (p1 === undefined && p2 === undefined) p1 = p2 = 0.5;
	else if (p1 === undefined) p1 = 1 - p2!;
	else if (p2 === undefined) p2 = 1 - p1;
	const sum = p1! + p2!;
	if (sum <= 0) return undefined;
	// Percentages under 100% in total leave the rest transparent (CSS Color 5, "alpha multiplier").
	const multiplier = Math.min(1, sum);
	const [a, b] = sides.map((side) => side.color!);
	const t = p2! / sum;
	const transparent = (color: Color) => (color.alpha ?? 1) === 0;
	let mixed: Color;
	if (transparent(b)) mixed = { ...a, alpha: (a.alpha ?? 1) * (1 - t) };
	else if (transparent(a)) mixed = { ...b, alpha: (b.alpha ?? 1) * t };
	else {
		const mode = (['oklab', 'oklch', 'lab', 'lch', 'rgb', 'hsl'] as const).find((m) => m === space || (m === 'rgb' && space === 'srgb')) ?? 'oklab';
		mixed = interpolate([a, b], mode)(t);
	}
	return { ...mixed, alpha: (mixed.alpha ?? 1) * multiplier };
}

/** A CSS length in px: `px`, `rem` and `em` (16 px), a bare `0`. `undefined` for what is not one. */
export function pxOf(length: string): number | undefined {
	const match = length.trim().match(/^(-?\d*\.?\d+(?:e-?\d+)?)(px|rem|em)?$/i);
	if (!match) return undefined;
	const n = Number(match[1]);
	if (!match[2]) return n === 0 ? 0 : undefined;
	return match[2].toLowerCase() === 'px' ? n : n * 16;
}

/** One layer of a shadow, in px, with its colour resolved for one theme. */
export type ShadowLayer = { inset: boolean; x: number; y: number; blur: number; spread: number; color: Rgba };

/**
 * A CSS `box-shadow` as layers for one theme. Layers that draw nothing (`0 0 #0000`, a
 * transparent colour) are left out, so a flat surface has none. `undefined` when it is not a
 * shadow this can read.
 */
export function shadowLayers(css: string, tokens: Tokens): ShadowLayer[] | undefined {
	const text = css.trim();
	if (!text || text === 'none') return [];
	const layers: ShadowLayer[] = [];
	for (const part of splitTop(text, /,/)) {
		const lengths: number[] = [];
		const rest: string[] = [];
		let inset = false;
		for (const word of splitTop(part, /\s/)) {
			const length = word === 'inset' ? undefined : pxOf(word);
			if (word === 'inset') inset = true;
			else if (length !== undefined) lengths.push(length);
			else rest.push(word);
		}
		if (lengths.length < 2 || lengths.length > 4 || rest.length > 1) return undefined;
		// Without a colour a shadow takes `currentColor`: the text colour, here the theme's.
		const color = resolveColor(rest[0] ?? 'var(--foreground)', tokens);
		if (!color) return undefined;
		const [x, y, blur = 0, spread = 0] = lengths;
		const rgba = rgbaOf(color, rest[0] ?? 'currentColor');
		if (rgba.alpha === 0 || (!x && !y && !blur && !spread)) continue;
		layers.push({ inset, x: round(x, 2), y: round(y, 2), blur: round(Math.max(0, blur), 2), spread: round(spread, 2), color: rgba });
	}
	return layers;
}

/** The layers written back as CSS with plain colours, for a reader that has no variables. */
export function shadowCss(layers: ShadowLayer[]): string {
	if (!layers.length) return '0 0 #0000';
	const length = (n: number) => (n === 0 ? '0' : `${n}px`);
	const color = (c: Rgba) =>
		c.alpha < 1 ? `rgba(${c.srgb.map((n) => Math.round(n * 255)).join(', ')}, ${round(c.alpha, 3)})` : c.hex;
	return layers
		.map((l) => [l.inset ? 'inset' : '', length(l.x), length(l.y), length(l.blur), length(l.spread), color(l.color)].filter(Boolean).join(' '))
		.join(', ');
}

/** A CSS time in milliseconds (`150ms`, `0.22s`); 0 for what is not one. */
export function msOf(time: string): number {
	const match = time.trim().match(/^(-?\d*\.?\d+)(ms|s)$/i);
	if (!match) return 0;
	return round(Number(match[1]) * (match[2].toLowerCase() === 's' ? 1000 : 1), 1);
}

export type Curve = [number, number, number, number];

/** The CSS easing keywords as the curves they stand for. */
const KEYWORDS: Record<string, Curve> = {
	linear: [0, 0, 1, 1],
	ease: [0.25, 0.1, 0.25, 1],
	'ease-in': [0.42, 0, 1, 1],
	'ease-out': [0, 0, 0.58, 1],
	'ease-in-out': [0.42, 0, 0.58, 1]
};

/**
 * An easing as four control points. Easings that are no curve (`steps()`, a `linear(...)` list)
 * become `ease`, and `exact` says so, so a format can tell its reader.
 */
export function curveOf(easing: string): { curve: Curve; exact: boolean } {
	const text = easing.trim().toLowerCase();
	if (KEYWORDS[text]) return { curve: KEYWORDS[text], exact: true };
	const numbers = text.match(/^cubic-bezier\(([^)]+)\)$/)?.[1].split(',').map(Number);
	if (numbers && numbers.length === 4 && numbers.every(Number.isFinite)) {
		// The x values of a curve lie between 0 and 1 (CSS and the token format both require it).
		const [x1, y1, x2, y2] = numbers;
		const clamp = (n: number) => Math.min(1, Math.max(0, n));
		return { curve: [clamp(x1), y1, clamp(x2), y2], exact: clamp(x1) === x1 && clamp(x2) === x2 };
	}
	return { curve: KEYWORDS.ease, exact: false };
}

/** A family stack (`"Figtree", ui-sans-serif, sans-serif`) as its names, without quotes. */
export const stackOf = (family: string, fallback: string) => [
	family,
	...fallback
		.split(',')
		.map((name) => name.trim().replace(/^["']|["']$/g, ''))
		.filter(Boolean)
];

/** A name of a stack as CSS writes it: the brand's face and any name that is no plain word quoted. */
export const cssFamily = (name: string, i: number) =>
	i === 0 || /[^a-zA-Z0-9-]/.test(name) ? `"${name.replace(/["\\]/g, '\\$&')}"` : name;

/** A stack as a CSS `font-family` value. */
export const cssStack = (stack: string[]) => stack.map(cssFamily).join(', ');

/** The generic family a fallback stack ends in: what a platform without the face should use. */
export function genericOf(fallback: string): 'serif' | 'sans-serif' | 'monospace' {
	const names = fallback.toLowerCase().split(',').map((name) => name.trim().replace(/^["']|["']$/g, ''));
	if (names.some((name) => name.includes('mono'))) return 'monospace';
	if (names.some((name) => name === 'serif' || name === 'ui-serif')) return 'serif';
	return 'sans-serif';
}
