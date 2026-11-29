import { converter, parse, wcagContrast } from 'culori';
import { TOKENS, type Draft, type Origin, type Palette, type Token } from '#lib/brand.ts';
import { hex } from '#lib/brand-json.ts';
import type { Source } from '#lib/intake.ts';

/**
 * Everything the kit's Colours page shows, worked out once on the server from the chosen palette:
 * each colour in the formats people paste elsewhere, the text pairs with their measured contrast,
 * the shares, the code to copy and where the palette came from. Pure, so it can be tested and the
 * page needs no colour maths in the browser.
 */

export type Mode = 'light' | 'dark';

/** One colour in every format the page offers. `css` is the palette's own value, untouched. */
export type Formats = { css: string; hex: string; rgb: string; hsl: string; oklch: string; cmyk: string };

/** A colour that names the brand, shown large: the brand colour, the page, the text and the rest. */
export type BrandColour = {
	token: Token;
	/** What to call it: "Brand colour", "Background". */
	name: string;
	/** Its hue in a plain word: green, warm grey. */
	family: string;
	/** What it is for, in a sentence. */
	role: string;
	/** The other roles that have exactly this colour in light. */
	alsoAs: Token[];
	light: Formats;
	dark: Formats;
	/** The colour text is set in on it, per mode, so the swatch can carry its own name legibly. */
	ink: Record<Mode, string>;
};

export type RoleGroup = { title: string; roles: { token: Token; what: string; light: Formats; dark: Formats }[] };

/** AAA: 7 to 1. AA: 4.5 to 1, for any text. large: 3 to 1, only for large or bold text and shapes. */
export type Level = 'AAA' | 'AA' | 'large' | 'fail';

export type Pair = {
	text: Token | 'white';
	on: Token;
	/** What the pair is used for. */
	use: string;
	textCss: string;
	onCss: string;
	ratio: number;
	level: Level;
	/** True for pairs that only ever carry large text or shapes, where 3 to 1 is enough. */
	largeOnly: boolean;
};

export type Share = { tokens: Token[]; name: string; light: string; dark: string; share: number };

export type SeenSource = { id: string; name: string; colors: { hex: string; share: number; where: string; name?: string }[] };

export type ColourSheet = {
	/** The palette's own name, from when it was picked ("Machine green"), and why. */
	title?: string;
	reason?: string;
	recipe: Palette['recipe'];
	/** Set when the theme's brand colour is not exactly the one the palette was built from. */
	anchor?: { given: string; used: string };
	brand: BrandColour[];
	roles: RoleGroup[];
	pairs: Record<Mode, Pair[]>;
	charts: Record<Mode, { token: Token; formats: Formats }[]>;
	shares: Share[];
	css: string;
	tailwind: string;
	origin: { from: Origin['from']; confidence?: number; note?: string; sources: SeenSource[] };
	adjusted: string[];
};

const toRgb = converter('rgb');
const toHsl = converter('hsl');
const toOklch = converter('oklch');

const round = (n: number, places = 0) => {
	const f = 10 ** places;
	return Math.round(n * f) / f;
};

/**
 * A colour in every format. The palette keeps its own OKLCH; everything else is worked out from
 * the sRGB colour a screen shows (`hex`, which maps a colour outside sRGB by lowering its chroma),
 * so HEX, RGB, HSL and CMYK always agree with each other.
 */
export function formatsOf(css: string): Formats {
	const value = hex(css);
	const { r, g, b } = toRgb(value)!;
	const { h = 0, s = 0, l = 0 } = toHsl(value)!;
	const lch = toOklch(parse(css) ?? value)!;
	const [r8, g8, b8] = [r, g, b].map((v) => Math.round(v * 255));
	return {
		css,
		hex: value.toUpperCase(),
		rgb: `rgb(${r8} ${g8} ${b8})`,
		hsl: `hsl(${round(s ? h : 0)} ${round(s * 100)}% ${round(l * 100)}%)`,
		oklch: css.trim().startsWith('oklch(')
			? css.trim()
			: `oklch(${round(lch.l, 3)} ${round(lch.c, 3)} ${round(lch.c > 0.0005 ? (lch.h ?? 0) : 0, 2)})`,
		cmyk: cmykOf(r8 / 255, g8 / 255, b8 / 255)
	};
}

/**
 * CMYK by the plain formula from RGB, without a colour profile. Printers convert with a profile
 * for their paper and press, and get other numbers; the page says so.
 */
export function cmykOf(r: number, g: number, b: number): string {
	const k = 1 - Math.max(r, g, b);
	if (k >= 1) return 'cmyk(0% 0% 0% 100%)';
	const part = (v: number) => Math.round(((1 - v - k) / (1 - k)) * 100);
	return `cmyk(${part(r)}% ${part(g)}% ${part(b)}% ${Math.round(k * 100)}%)`;
}

/** Contrast the WCAG 2 way, on the colours as an 8-bit screen shows them, to two decimals. */
export const contrastOf = (text: string, on: string) => round(wcagContrast(hex(text), hex(on)), 2);

/**
 * The colour to write on a swatch: the palette's own ink when it reads (4.5 to 1), else whichever
 * of black and white reads better. A label on a swatch is text, whatever the palette pairs.
 */
export function legibleOn(swatch: string, ink: string): string {
	if (contrastOf(ink, swatch) >= 4.5) return ink;
	return contrastOf('#000000', swatch) >= contrastOf('#ffffff', swatch) ? '#000000' : '#ffffff';
}

/** A name inside a CSS comment, so that a brand whose name holds the comment's end cannot end it early. */
const commentSafe = (text: string) => text.replace(/\*\//g, '* /');

export function levelOf(ratio: number): Level {
	if (ratio >= 7) return 'AAA';
	if (ratio >= 4.5) return 'AA';
	if (ratio >= 3) return 'large';
	return 'fail';
}

/** The colour's hue in a plain word; the thresholds are those of `brand.json`'s colour families. */
export function familyOf(css: string): string {
	const { l = 0, c = 0, h = 0 } = toOklch(parse(css) ?? '#000') ?? {};
	if (c < 0.045) {
		if (l < 0.25) return 'black';
		if (c < 0.005) return l > 0.95 ? 'white' : 'grey';
		// A light tint is still read by its hue ("pale teal"); a mid tone by its temperature.
		if (l > 0.9) return c >= 0.008 ? `pale ${hueName(l, c, h)}` : 'white';
		return `${h >= 20 && h < 110 ? 'warm' : h >= 150 && h < 300 ? 'cool' : 'tinted'} grey`;
	}
	return hueName(l, c, h);
}

function hueName(l: number, c: number, h: number): string {
	if (h < 20 || h >= 350) return 'pink';
	if (h < 45) return 'red';
	if (h < 75) return l < 0.6 && c < 0.16 ? 'brown' : 'orange';
	if (h < 110) return 'yellow';
	if (h < 165) return 'green';
	if (h < 215) return 'teal';
	if (h < 275) return 'blue';
	if (h < 320) return 'purple';
	return 'pink';
}

/** What each role is for, as a person using the kit would say it. */
export const ROLE_USE: Record<Token, string> = {
	background: 'The page behind everything.',
	foreground: 'Headings and body text on the page.',
	card: 'Cards and panels that sit on the page.',
	'card-foreground': 'Text on cards.',
	popover: 'Menus, popovers and dialogs.',
	'popover-foreground': 'Text in menus and popovers.',
	primary: 'Main buttons, links, the active state: the brand colour at work.',
	'primary-foreground': 'Text and icons on the brand colour.',
	secondary: 'Quieter buttons and tags.',
	'secondary-foreground': 'Text on secondary fills.',
	muted: 'Quiet backgrounds: table stripes, code, disabled fields.',
	'muted-foreground': 'Captions, hints and other quiet text.',
	accent: 'Hover and highlight: a row under the pointer, the chosen menu item.',
	'accent-foreground': 'Text on the accent fill.',
	destructive: 'Errors and actions that delete; its text is white in light and the page colour in dark.',
	border: 'Lines between things: card edges, dividers.',
	input: 'The edges of fields and other controls.',
	ring: 'The focus ring around whatever the keyboard is on.',
	'chart-1': 'The first series of a chart.',
	'chart-2': 'The second series of a chart.',
	'chart-3': 'The third series of a chart.',
	'chart-4': 'The fourth series of a chart.',
	'chart-5': 'The fifth series of a chart.'
};

const GROUPS: { title: string; tokens: Token[] }[] = [
	{ title: 'Surfaces', tokens: ['background', 'card', 'popover', 'muted'] },
	{ title: 'Text', tokens: ['foreground', 'card-foreground', 'popover-foreground', 'muted-foreground'] },
	{ title: 'Brand and emphasis', tokens: ['primary', 'primary-foreground', 'secondary', 'secondary-foreground', 'accent', 'accent-foreground'] },
	{ title: 'State and lines', tokens: ['destructive', 'border', 'input', 'ring'] },
	{ title: 'Charts', tokens: ['chart-1', 'chart-2', 'chart-3', 'chart-4', 'chart-5'] }
];

/** The colours shown large, in this order; one that repeats an earlier colour is left out. */
const BRAND: { token: Token; name: string; ink: Token | 'white'; role: string }[] = [
	{ token: 'primary', name: 'Brand colour', ink: 'primary-foreground', role: 'The colour people know the brand by: main buttons, links, the active state.' },
	{ token: 'background', name: 'Background', ink: 'foreground', role: 'The page. Most of every screen is this.' },
	{ token: 'foreground', name: 'Text', ink: 'background', role: 'Headings and body text.' },
	{ token: 'secondary', name: 'Secondary', ink: 'secondary-foreground', role: 'Quieter buttons and tags, beside the brand colour.' },
	{ token: 'accent', name: 'Accent', ink: 'accent-foreground', role: 'Hover and highlight.' },
	{ token: 'muted-foreground', name: 'Quiet text', ink: 'background', role: 'Captions, hints, anything that should step back.' },
	{ token: 'destructive', name: 'Error', ink: 'white', role: 'Errors and actions that delete.' }
];

/**
 * The pairs text is set in. Most are the palette's own checks; white on the error red and the
 * brand colour as text on the page are added, because shadcn uses both and they are easy to miss.
 */
const PAIRS: { text: Token | 'white'; on: Token; use: string; largeOnly?: boolean }[] = [
	{ text: 'foreground', on: 'background', use: 'Text on the page' },
	{ text: 'muted-foreground', on: 'background', use: 'Quiet text on the page' },
	{ text: 'card-foreground', on: 'card', use: 'Text on a card' },
	{ text: 'popover-foreground', on: 'popover', use: 'Text in a menu' },
	{ text: 'primary-foreground', on: 'primary', use: 'A main button' },
	{ text: 'secondary-foreground', on: 'secondary', use: 'A secondary button' },
	{ text: 'accent-foreground', on: 'accent', use: 'A highlighted item' },
	{ text: 'muted-foreground', on: 'muted', use: 'Quiet text on a quiet fill' },
	{ text: 'primary', on: 'background', use: 'A link in the brand colour' },
	{ text: 'white', on: 'destructive', use: 'An error button' },
	{ text: 'ring', on: 'background', use: 'The focus ring (a shape: 3 to 1 is enough)', largeOnly: true }
];

/** What a pair from the palette's checks is for, from its roles: "Text on the error colour". */
function pairUse(text: Token, on: Token): string {
	const surface: Partial<Record<Token, string>> = {
		background: 'the page',
		card: 'a card',
		popover: 'a menu',
		primary: 'the brand colour',
		secondary: 'a secondary fill',
		accent: 'the accent fill',
		muted: 'a quiet fill',
		destructive: 'the error colour'
	};
	const what = text.endsWith('foreground') ? (text === 'muted-foreground' ? 'Quiet text' : 'Text') : `--${text}`;
	return `${what} on ${surface[on] ?? `--${on}`}`;
}

/**
 * Roughly how much of a screen each role covers; every role not listed counts 1. The same weights
 * as the shares in `brand.json` (`WEIGHT` in `src/lib/server/export.ts`), so the two agree.
 */
const WEIGHT: Partial<Record<Token, number>> = {
	background: 60,
	foreground: 12,
	primary: 10,
	secondary: 4,
	muted: 4,
	accent: 4,
	border: 2
};
const weightOf = (token: Token) => WEIGHT[token] ?? 1;

const SHARE_NAMES: Partial<Record<Token, string>> = {
	background: 'Background',
	foreground: 'Text',
	primary: 'Brand colour',
	secondary: 'Secondary',
	muted: 'Quiet fills',
	accent: 'Accent',
	border: 'Lines',
	destructive: 'Error'
};

/** One share per distinct colour of the light theme, largest first, as in `brand.json`. */
function sharesOf(palette: Palette): Share[] {
	const byWeight = [...TOKENS].sort((a, b) => weightOf(b) - weightOf(a));
	const groups = new Map<string, Token[]>();
	for (const token of byWeight) {
		const key = hex(palette.light[token]);
		groups.set(key, [...(groups.get(key) ?? []), token]);
	}
	const total = TOKENS.reduce((sum, token) => sum + weightOf(token), 0);
	return [...groups.values()]
		.map((tokens) => ({
			tokens,
			name: SHARE_NAMES[tokens[0]] ?? tokens[0],
			light: palette.light[tokens[0]],
			dark: palette.dark[tokens[0]],
			share: tokens.reduce((sum, token) => sum + weightOf(token), 0) / total
		}))
		.sort((a, b) => b.share - a.share);
}

const block = (selector: string, palette: Palette, mode: Mode, indent = '\t') =>
	`${selector} {\n${TOKENS.map((token) => `${indent}--${token}: ${palette[mode][token]};`).join('\n')}\n}`;

/** The colour variables as plain CSS: light on `:root`, dark under `.dark`, the way shadcn/ui reads them. */
export function cssOf(name: string, palette: Palette): string {
	return [`/* ${commentSafe(name)}: colours. Light on :root, dark under .dark. */`, block(':root', palette, 'light'), block('.dark', palette, 'dark')].join('\n\n');
}

/** The same for Tailwind 4: the variables, the dark variant and `@theme inline`, so `bg-primary` follows the mode. */
export function tailwindOf(name: string, palette: Palette): string {
	const theme = `@theme inline {\n${TOKENS.map((token) => `\t--color-${token}: var(--${token});`).join('\n')}\n}`;
	return [
		`/* ${commentSafe(name)}: colours for Tailwind 4. Paste under @import "tailwindcss"; then use bg-primary, text-muted-foreground and so on. */`,
		'@custom-variant dark (&:is(.dark *));',
		block(':root', palette, 'light'),
		block('.dark', palette, 'dark'),
		theme
	].join('\n\n');
}

/** A seen colour is only shown if it reads as a colour; it then goes into a style as a plain hex. */
function cleanHex(value: string): string | undefined {
	const color = parse(value);
	return color ? hex(value).toUpperCase() : undefined;
}

/** The colours of the sources a captured palette was read from, for the "where it came from" part. */
function seenIn(origin: Origin | undefined, sources: Source[]): SeenSource[] {
	if (!origin || origin.from !== 'captured') return [];
	return origin.sources.flatMap((id) => {
		const source = sources.find((s) => s.id === id);
		if (!source) return [];
		const colors = (source.extract?.colors ?? [])
			.flatMap((seen) => {
				const value = cleanHex(seen.hex);
				return value ? [{ hex: value, share: seen.share, where: seen.where, ...(seen.name ? { name: seen.name } : {}) }] : [];
			})
			.slice(0, 12);
		return [{ id: source.id, name: source.name, colors }];
	});
}

/** The sheet for a brand whose colours are decided; `undefined` before that. */
export function colourSheet(draft: Draft, sources: Source[] = []): ColourSheet | undefined {
	const palette = draft.chosen.colors;
	if (!palette) return undefined;
	// Text on the error colour, as the kit's button sets it: white in light, the page colour in dark
	// (`text-white dark:text-background`), where the error red is light.
	const at = (mode: Mode, token: Token | 'white') => (token === 'white' ? (mode === 'light' ? '#ffffff' : palette.dark.background) : palette[mode][token]);
	// The swatch carries its own name and value: in its ink where that reads, else in black or white.
	const ink = (mode: Mode, token: Token, role: Token | 'white') => legibleOn(palette[mode][token], at(mode, role));

	const own: Mode = palette.ownMode ?? 'light';
	const seen = new Set<string>();
	const brand: BrandColour[] = [];
	for (const entry of BRAND) {
		// Named and grouped in the brand's own mode: a dark-first brand's background is black, not white.
		const key = hex(palette[own][entry.token]);
		if (seen.has(key)) continue;
		seen.add(key);
		brand.push({
			token: entry.token,
			name: entry.name,
			family: familyOf(palette[own][entry.token]),
			role: entry.role,
			alsoAs: TOKENS.filter((token) => token !== entry.token && hex(palette[own][token]) === key),
			light: formatsOf(palette.light[entry.token]),
			dark: formatsOf(palette.dark[entry.token]),
			ink: { light: ink('light', entry.token, entry.ink), dark: ink('dark', entry.token, entry.ink) }
		});
	}

	// The page's own pairs, then every pair the palette checks that is not among them (the palette's
	// owner adds pairs, such as text on the error red), so the table never falls behind `checks`.
	const pairs = (mode: Mode): Pair[] => {
		const listed = new Set(PAIRS.map(({ text, on }) => `${text} ${on}`));
		const checked = (palette.checks ?? [])
			.filter((check) => check.mode === mode && !listed.has(`${check.text} ${check.on}`) && listed.add(`${check.text} ${check.on}`))
			.map(({ text, on }) => ({ text: text as Token | 'white', on, use: pairUse(text, on), largeOnly: false }));
		return [...PAIRS, ...checked].map(({ text, on, use, largeOnly = false }) => {
			const ratio = contrastOf(at(mode, text), at(mode, on));
			return { text, on, use, textCss: at(mode, text), onCss: at(mode, on), ratio, level: levelOf(ratio), largeOnly };
		});
	};

	const given = palette.recipe.anchor.toUpperCase();
	const used = hex(palette.light.primary).toUpperCase();
	const origin = draft.origins?.colors;
	const why = draft.reasons.colors;

	return {
		...(why ? { title: why.title, reason: why.reason } : {}),
		recipe: palette.recipe,
		...(cleanHex(given) && cleanHex(given) !== used ? { anchor: { given: cleanHex(given)!, used } } : {}),
		brand,
		roles: GROUPS.map(({ title, tokens }) => ({
			title,
			roles: tokens.map((token) => ({ token, what: ROLE_USE[token], light: formatsOf(palette.light[token]), dark: formatsOf(palette.dark[token]) }))
		})),
		pairs: { light: pairs('light'), dark: pairs('dark') },
		charts: Object.fromEntries(
			(['light', 'dark'] as const).map((mode) => [
				mode,
				(['chart-1', 'chart-2', 'chart-3', 'chart-4', 'chart-5'] as const).map((token) => ({ token, formats: formatsOf(palette[mode][token]) }))
			])
		) as ColourSheet['charts'],
		shares: sharesOf(palette),
		css: cssOf(draft.name, palette),
		tailwind: tailwindOf(draft.name, palette),
		origin: {
			from: origin?.from ?? 'generated',
			...(origin ? { confidence: origin.confidence } : {}),
			...(origin?.note ? { note: origin.note } : {}),
			sources: seenIn(origin, sources)
		},
		adjusted: palette.adjusted
	};
}
