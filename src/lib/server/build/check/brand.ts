import { converter, formatHex, parse, wcagContrast } from 'culori';
import { TOKENS, type Draft, type Token } from '#lib/brand.ts';
import { lookOf, type Look } from '#lib/theme.ts';

/**
 * What a piece of code is measured against: the brand's tokens as plain values (hex colours per
 * mode, the radius in pixels, the duration in milliseconds, the three faces), and the colour maths
 * the checks share. Colours are compared the way the audit compares them (`audit/rules/colors.ts`):
 * contrast the WCAG 2 way on the 8-bit colour a screen shows, likeness as the straight-line
 * distance in OKLab.
 */

export type Mode = 'light' | 'dark';

export type Reference = {
	name: string;
	/** Every colour role as hex, per mode. */
	tokens: Record<Mode, Record<Token, string>>;
	colorsDecided: boolean;
	/** `--radius` in pixels (1rem = 16px), and as written. */
	radius: number;
	radiusCss: string;
	/** The brand has no shadows: `shadow-*` are empty. */
	flat: boolean;
	shadows: { sm: string; md: string; lg: string };
	duration: number;
	durationCss: string;
	easing: string;
	/** The brand's own speed and curve for what appears on load or on scroll, where it has one. */
	entrance?: { duration: number; durationCss: string; easing: string };
	fonts: { heading: string; body: string; mono: string };
	/** The colours of the chosen logo's SVG, so an inline copy of the logo is not reported. */
	logoColours: string[];
};

const toOklab = converter('oklab');
const toOklch = converter('oklch');

/** Without a hue to speak of: a grey, white or black (Tailwind's greys carry a little blue). */
export function isGrey(hex: string): boolean {
	const colour = toOklch(hex);
	return !colour || (colour.c ?? 0) < 0.045;
}
const toRgb = converter('rgb');

/** A CSS colour as `#rrggbb`, or undefined if it is not one. Alpha is dropped; see `alphaOf`. */
export function hexOf(css: string): string | undefined {
	try {
		const colour = parse(css.trim());
		return colour ? formatHex(colour) : undefined;
	} catch {
		return undefined;
	}
}

/** The alpha of a CSS colour (1 when it has none). */
export function alphaOf(css: string): number {
	try {
		const alpha = parse(css.trim())?.alpha;
		return typeof alpha === 'number' ? alpha : 1;
	} catch {
		return 1;
	}
}

/** How far apart two colours are: the distance in OKLab (0 the same, about 0.04 a hair, 1 black to white). */
export function gap(a: string, b: string): number {
	const x = toOklab(a);
	const y = toOklab(b);
	if (!x || !y) return Infinity;
	return Math.hypot(x.l - y.l, x.a - y.a, x.b - y.b);
}

/** WCAG 2 contrast of two hex colours, rounded down to two places the way the audit reports it. */
export const contrast = (text: string, on: string) => Math.floor(wcagContrast(text, on) * 100) / 100;

/** A colour with alpha laid over an opaque one, as the screen shows it. */
export function over(top: string, alpha: number, below: string): string {
	if (alpha >= 1) return top;
	const t = toRgb(top);
	const b = toRgb(below);
	if (!t || !b) return top;
	const mix = (x: number, y: number) => x * alpha + y * (1 - alpha);
	return formatHex({ mode: 'rgb', r: mix(t.r, b.r), g: mix(t.g, b.g), b: mix(t.b, b.b) });
}

export const isWhite = (hex: string) => hex.toLowerCase() === '#ffffff';
export const isBlack = (hex: string) => hex.toLowerCase() === '#000000';

/** Within this distance two colours are the same to the eye (8-bit rounding included). */
export const SAME = 0.012;
/** Within this, close enough that the role was surely meant. */
export const CLOSE = 0.05;
/** Beyond this, no role is near. */
export const FAR = 0.12;

// ---------------------------------------------------------------- Tailwind's own palette

export { TAILWIND_COLOURS } from './tailwind-palette.ts';

/** Tailwind's own radius steps beyond the brand's (`rounded-xs`, `-3xl`, `-4xl`), in pixels. */
export const TAILWIND_RADII: Record<string, number> = { xs: 2, '3xl': 24, '4xl': 32 };

// ---------------------------------------------------------------- the brand

/** The brand's radius steps, as `src/app.css` and the theme export define them. */
export const RADIUS_STEPS: [string, number][] = [
	['sm', 0.6],
	['md', 0.8],
	['lg', 1],
	['xl', 1.4],
	['2xl', 1.8]
];

/** A CSS length in pixels (rem and em at 16px), or undefined if it is not a plain length. */
export function pixels(css: string): number | undefined {
	const match = css.trim().match(/^(-?\d*\.?\d+)(px|rem|em)?$/i);
	if (!match) return undefined;
	const n = Number(match[1]);
	if (!Number.isFinite(n)) return undefined;
	const unit = (match[2] ?? 'px').toLowerCase();
	return unit === 'px' ? n : n * 16;
}

/** A CSS time in milliseconds, or undefined. */
export function millis(css: string): number | undefined {
	const match = css.trim().match(/^(\d*\.?\d+)(ms|s)$/i);
	if (!match) return undefined;
	return match[2].toLowerCase() === 's' ? Number(match[1]) * 1000 : Number(match[1]);
}

const none = (shadow: string) => /^(none|0 0 #0000|)$/.test(shadow.trim());

/** The colours an SVG paints with, as hex. */
export function svgColours(svg: string): string[] {
	const found = new Set<string>();
	for (const match of svg.matchAll(/(?:fill|stroke|stop-color|color)\s*[:=]\s*["']?\s*(#[0-9a-f]{3,8}\b|rgba?\([^)]*\)|[a-z]+)/gi)) {
		const hex = hexOf(match[1]);
		if (hex) found.add(hex);
	}
	return [...found];
}

/** The reference for a brand. `logoSvg` is the chosen logo, if there is one. */
export function referenceOf(draft: Draft, logoSvg?: string, look: Look = lookOf(draft)): Reference {
	const tokens = { light: {}, dark: {} } as Reference['tokens'];
	for (const mode of ['light', 'dark'] as const)
		for (const token of TOKENS) tokens[mode][token] = hexOf(look.colors[mode][token]) ?? '#000000';
	if (look.surface.outline)
		for (const mode of ['light', 'dark'] as const) tokens[mode].border = tokens[mode].input = tokens[mode].foreground;
	return {
		name: draft.name,
		tokens,
		colorsDecided: Boolean(draft.chosen.colors),
		radius: pixels(look.roundness.radius) ?? 8,
		radiusCss: look.roundness.radius,
		flat: none(look.surface.shadow.md),
		shadows: look.surface.shadow,
		duration: millis(look.motion.duration) ?? 150,
		durationCss: look.motion.duration,
		easing: look.motion.easing,
		...(look.motion.entrance
			? { entrance: { duration: millis(look.motion.entrance.duration) ?? 0, durationCss: look.motion.entrance.duration, easing: look.motion.entrance.easing } }
			: {}),
		fonts: { heading: look.fonts.heading.family, body: look.fonts.body.family, mono: look.fonts.mono.family },
		logoColours: logoSvg ? svgColours(logoSvg) : []
	};
}

/** The radius steps of this brand in pixels, rounded to a tenth as people read them. */
export const stepsOf = (reference: Reference): [string, number][] =>
	RADIUS_STEPS.map(([name, factor]) => [name, Math.round(reference.radius * factor * 10) / 10]);

/** The roles a colour may stand for, by what it paints. */
const ROLES_FOR: Record<string, Token[]> = {
	text: ['foreground', 'muted-foreground', 'primary', 'primary-foreground', 'secondary-foreground', 'accent-foreground', 'card-foreground', 'destructive'],
	bg: ['background', 'card', 'primary', 'secondary', 'muted', 'accent', 'destructive', 'popover', 'chart-1', 'chart-2', 'chart-3', 'chart-4', 'chart-5'],
	border: ['border', 'input', 'ring', 'primary', 'foreground', 'destructive'],
	any: [...TOKENS]
};

export type Nearest = { token: Token; hex: string; distance: number };

/** The role nearest to a colour, among the roles that fit what it paints; the exact role wins wherever it is. */
export function nearestRole(reference: Reference, hex: string, paints: 'text' | 'bg' | 'border' | 'any'): Nearest {
	const rank = (candidates: readonly Token[]) =>
		candidates
			.flatMap((token) => (['light', 'dark'] as const).map((mode) => ({ token, hex: reference.tokens[mode][token], distance: gap(hex, reference.tokens[mode][token]) })))
			.sort((a, b) => a.distance - b.distance)[0];
	const anywhere = rank(TOKENS);
	if (anywhere.distance < SAME) return anywhere;
	return rank(ROLES_FOR[paints] ?? TOKENS);
}

/** Roles without a hue in most palettes, for a grey that should be one of them. */
const NEUTRAL_FOR: Record<string, Token[]> = {
	text: ['foreground', 'muted-foreground'],
	bg: ['background', 'card', 'muted', 'foreground'],
	border: ['border', 'input', 'foreground'],
	any: ['foreground', 'muted-foreground', 'background', 'card', 'muted', 'border']
};

/** The two neutral roles nearest a grey, for advice when no role is near enough to be meant. */
export function neutralRoles(reference: Reference, hex: string, paints: 'text' | 'bg' | 'border' | 'any'): Token[] {
	return (NEUTRAL_FOR[paints] ?? NEUTRAL_FOR.any)
		.map((token) => ({ token, distance: gap(hex, reference.tokens.light[token]) }))
		.sort((a, b) => a.distance - b.distance)
		.slice(0, 2)
		.map(({ token }) => token);
}

/** Whether a colour is exactly one of the tokens (in either mode). */
export const isToken = (reference: Reference, hex: string) =>
	(['light', 'dark'] as const).some((mode) => TOKENS.some((token) => gap(hex, reference.tokens[mode][token]) < SAME));
