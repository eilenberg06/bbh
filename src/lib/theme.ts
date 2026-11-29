import type { Draft, FontFace, FontSystem, Motion, Option, OptionStep, Palette, Roundness, Surface, Tokens } from './brand.ts';
import { FONT_SYSTEMS, MOTIONS, ROUNDNESS, SURFACES } from './presets.ts';

/**
 * Turns decisions into CSS variables in the shadcn/ui vocabulary. The pages and the exports both
 * use this, so what is previewed is what is exported.
 */

/** Everything visual that is needed to render something. */
export type Look = { fonts: FontSystem; colors: Palette; roundness: Roundness; surface: Surface; motion: Motion };

const NEUTRAL_LIGHT: Tokens = {
	background: 'oklch(1 0 0)',
	foreground: 'oklch(0.145 0 0)',
	card: 'oklch(1 0 0)',
	'card-foreground': 'oklch(0.145 0 0)',
	popover: 'oklch(1 0 0)',
	'popover-foreground': 'oklch(0.145 0 0)',
	primary: 'oklch(0.205 0 0)',
	'primary-foreground': 'oklch(0.985 0 0)',
	secondary: 'oklch(0.97 0 0)',
	'secondary-foreground': 'oklch(0.205 0 0)',
	muted: 'oklch(0.97 0 0)',
	'muted-foreground': 'oklch(0.50 0 0)',
	accent: 'oklch(0.97 0 0)',
	'accent-foreground': 'oklch(0.205 0 0)',
	destructive: 'oklch(0.577 0.245 27.325)',
	border: 'oklch(0.922 0 0)',
	input: 'oklch(0.922 0 0)',
	ring: 'oklch(0.708 0 0)',
	'chart-1': 'oklch(0.646 0.222 41.116)',
	'chart-2': 'oklch(0.6 0.118 184.704)',
	'chart-3': 'oklch(0.398 0.07 227.392)',
	'chart-4': 'oklch(0.828 0.189 84.429)',
	'chart-5': 'oklch(0.769 0.188 70.08)'
};

const NEUTRAL_DARK: Tokens = {
	background: 'oklch(0.145 0 0)',
	foreground: 'oklch(0.985 0 0)',
	card: 'oklch(0.205 0 0)',
	'card-foreground': 'oklch(0.985 0 0)',
	popover: 'oklch(0.205 0 0)',
	'popover-foreground': 'oklch(0.985 0 0)',
	primary: 'oklch(0.922 0 0)',
	'primary-foreground': 'oklch(0.205 0 0)',
	secondary: 'oklch(0.269 0 0)',
	'secondary-foreground': 'oklch(0.985 0 0)',
	muted: 'oklch(0.269 0 0)',
	'muted-foreground': 'oklch(0.708 0 0)',
	accent: 'oklch(0.269 0 0)',
	'accent-foreground': 'oklch(0.985 0 0)',
	destructive: 'oklch(0.704 0.191 22.216)',
	border: 'oklch(0.3 0 0)',
	input: 'oklch(0.33 0 0)',
	ring: 'oklch(0.556 0 0)',
	'chart-1': 'oklch(0.488 0.243 264.376)',
	'chart-2': 'oklch(0.696 0.17 162.48)',
	'chart-3': 'oklch(0.769 0.188 70.08)',
	'chart-4': 'oklch(0.627 0.265 303.9)',
	'chart-5': 'oklch(0.645 0.246 16.439)'
};

/** shadcn's neutral theme: what things look like until colours are chosen. */
export const NEUTRAL_PALETTE: Palette = {
	recipe: { anchor: '#171717', harmony: 'monochrome', neutral: 'neutral', distance: 'between' },
	light: NEUTRAL_LIGHT,
	dark: NEUTRAL_DARK,
	checks: [],
	adjusted: []
};

/** The look before anything is decided: shadcn's own defaults. */
export const DEFAULT_LOOK: Look = {
	fonts: FONT_SYSTEMS[0],
	colors: NEUTRAL_PALETTE,
	roundness: ROUNDNESS[2],
	surface: SURFACES[1],
	motion: MOTIONS[1]
};

const VISUAL = ['fonts', 'colors', 'roundness', 'surface', 'motion'] as const;

/**
 * The look of a brand so far: what is chosen, defaults for the rest. Pass a step and one of its
 * options to see that option on top of everything already decided.
 */
export function lookOf(draft?: Draft | null, step?: OptionStep, option?: Option): Look {
	const look: Look = { ...DEFAULT_LOOK };
	for (const key of VISUAL) {
		const chosen = draft?.chosen[key];
		if (chosen) Object.assign(look, { [key]: chosen });
	}
	if (step && option && (VISUAL as readonly string[]).includes(step)) Object.assign(look, { [step]: option.value });
	return look;
}

const stack = (face: FontFace) => `"${cssFamily(face.family)}", ${face.fallback}`;

/** The weight headings are set in: semibold if the face has it, otherwise its heaviest (some have one weight). */
export const headingWeight = (face: FontFace) => (face.weights.includes(600) ? 600 : Math.max(...face.weights));

/** The CSS variables of a look for light or dark, keyed with their leading dashes. */
export function themeVars(look: Look, mode: 'light' | 'dark' = 'light'): Record<string, string> {
	const vars: Record<string, string> = {};
	for (const [token, value] of Object.entries(look.colors[mode])) vars[`--${token}`] = value;
	// An outlined surface draws its borders in the text colour, so the outline is as strong as its shadow.
	if (look.surface.outline) vars['--border'] = vars['--input'] = look.colors[mode].foreground;
	return { ...vars, ...sharedVars(look) };
}

/** The variables that are the same in light and dark: type, shape, depth and motion. */
export function sharedVars(look: Look): Record<string, string> {
	return {
		'--radius': look.roundness.radius,
		// Buttons rounder than everything else (pills) keep a radius of their own; without one the
		// variable is left out and buttons fall back to the scale (`var(--radius-button, ...)`).
		...(look.roundness.buttonRadius ? { '--radius-button': look.roundness.buttonRadius } : {}),
		'--font-heading': stack(look.fonts.heading),
		'--heading-weight': String(headingWeight(look.fonts.heading)),
		'--font-sans': stack(look.fonts.body),
		'--font-mono': stack(look.fonts.mono),
		'--border-width': look.surface.borderWidth,
		'--shadow-sm': look.surface.shadow.sm,
		'--shadow-md': look.surface.shadow.md,
		'--shadow-lg': look.surface.shadow.lg,
		'--duration': look.motion.duration,
		'--easing': look.motion.easing,
		// Only a brand whose own entrances were seen has these; without them whatever appears uses
		// the one duration and curve (`var(--duration-entrance, var(--duration))`).
		...(look.motion.entrance ? { '--duration-entrance': look.motion.entrance.duration, '--easing-entrance': look.motion.entrance.easing } : {})
	};
}

/** Variables as an inline `style` value, to scope a look to one element. */
export const styleOf = (vars: Record<string, string>) =>
	Object.entries(vars)
		.map(([name, value]) => `${name}:${value}`)
		.join(';');

const facesOf = (looks: Look[]) => looks.flatMap((look) => [look.fonts.heading, look.fonts.body, look.fonts.mono]);

/** Where a face loads from; left out, it is Google Fonts (every preset is). */
const sourceOf = (face: FontFace) => face.source ?? 'google';

/**
 * One Google Fonts stylesheet address that loads every face of the given looks that is on Google
 * Fonts. Faces loaded from files (`fontFaceCss`) or left to the system are skipped. If no face is
 * on Google the address is empty: a `<link>` with an empty `href` loads nothing, so leave the link
 * out (or keep it, it does no harm).
 */
export function fontsHref(looks: Look[]): string {
	const weights = new Map<string, Set<number>>();
	for (const look of looks)
		for (const face of [look.fonts.heading, look.fonts.body, look.fonts.mono]) {
			if (sourceOf(face) !== 'google') continue;
			const set = weights.get(face.family) ?? new Set<number>();
			for (const weight of face.weights) set.add(weight);
			weights.set(face.family, set);
		}
	const families = [...weights].map(
		([family, set]) => `family=${family.replaceAll(' ', '+')}:wght@${[...set].sort((a, b) => a - b).join(';')}`
	);
	if (!families.length) return '';
	return `https://fonts.googleapis.com/css2?${families.join('&')}&display=swap`;
}

/** A font address this app may write into CSS: its own (`/sources/...`) or an absolute http(s) one (a document opened elsewhere), without characters that could end the `url("...")`. */
const SAFE_URL = /^(\/|https?:\/\/)[A-Za-z0-9\-._~/%?=&+:@!$,;]*$/;
const SAFE_WEIGHT = /^(normal|bold|\d{1,4}( \d{1,4})?)$/;
const FORMATS = new Set(['woff2', 'woff', 'truetype', 'opentype', 'collection']);
const FORMAT_NAMES: Record<string, string> = { ttf: 'truetype', otf: 'opentype' };

/**
 * A family name as it may stand in CSS between double quotes: letters, digits, spaces and a few
 * marks. Every preset name passes unchanged; a captured name with anything else is cut down to
 * what is safe, the same way wherever it is written (`--font-*` variables and `@font-face`).
 */
export const cssFamily = (family: string) => family.replace(/[^\p{L}\p{N} &'._-]/gu, '').trim();

/**
 * The `@font-face` rules for every face of the given looks that loads from files, as one block of
 * CSS (empty if there is none). Font addresses are stored as addresses of this app without the
 * brand prefix (`/sources/<id>/fonts/x.woff2`), so `address` turns each into the address to write:
 * pages pass `at`, the server passes `(url) => brandUrl(origin, url)`, and a document meant to be
 * opened elsewhere passes something that makes them absolute. Everything that goes into the CSS is
 * checked, because it was read from a brand's material: a file whose address, weight or style is
 * not plain is left out rather than written.
 */
export function fontFaceCss(looks: Look[], address: (url: string) => string = (url) => url): string {
	const rules = new Set<string>();
	for (const face of facesOf(looks)) {
		if (sourceOf(face) !== 'files') continue;
		const family = cssFamily(face.family);
		if (!family) continue;
		for (const file of face.files ?? []) {
			const url = file.url?.trim() ?? '';
			if (!SAFE_URL.test(url) || url.startsWith('//')) continue;
			const href = url.startsWith('/') ? address(url) : url;
			if (!SAFE_URL.test(href) || href.startsWith('//')) continue;
			const weight = (file.weight ?? '400').trim().toLowerCase() || '400';
			if (!SAFE_WEIGHT.test(weight)) continue;
			const style = /^(italic|oblique)$/i.test(file.style?.trim() ?? '') ? file.style.trim().toLowerCase() : 'normal';
			const format = FORMAT_NAMES[file.format ?? ''] ?? file.format;
			const src = `url("${href}")${format && FORMATS.has(format) ? ` format("${format}")` : ''}`;
			rules.add(`@font-face{font-family:"${family}";src:${src};font-weight:${weight};font-style:${style};font-display:swap}`);
		}
	}
	return [...rules].join('\n');
}
