import { converter, formatHex, wcagContrast } from 'culori';
import type { ColorRecipe, ContrastCheck, Palette, Token, Tokens } from '#lib/brand.ts';

/**
 * Works out a full shadcn/ui colour set, light and dark, from the few decisions in a recipe. All
 * the maths is in OKLCH, where equal steps look equal; contrast is measured the WCAG 2 way on the
 * colours a screen ends up showing. Pure: no state, no SvelteKit, so it runs in plain Node.
 */

type Lch = { l: number; c: number; h: number };
type Mode = 'light' | 'dark';
type Harmony = ColorRecipe['harmony'];
type Sheet = Record<Token, Lch>;

/** WCAG AA for normal text. */
const AA = 4.5;
/** Below this chroma a colour is a grey: its hue is noise and cannot carry a harmony. */
const GREY = 0.02;
/** How far (in lightness) the brand colour may be darkened just to keep white text on it. */
const NUDGE = 0.08;
/** The least difference (OKLab distance) from the page for a filled button: what shadcn's border line has. */
const VISIBLE = 0.08;
/** The least difference between the brand colour and the error red. */
const DISTINCT = 0.12;
/** Contrast the dark text on the dark-mode brand colour is aimed at: a little above the minimum. */
const DARK_PRIMARY = 5;
const STEP = 0.005;

const toOklch = converter('oklch');
const toRgb = converter('rgb');

const round = (n: number) => Math.round(n * 1000) / 1000;
const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));
const turn = (h: number, by: number) => (((h + by) % 360) + 360) % 360;

/** Whether every sRGB channel is within `slack` of the range a screen can show. */
const inSrgb = (color: Lch, slack = 1e-6) => {
	const { r, g, b } = toRgb({ mode: 'oklch', ...color });
	return [r, g, b].every((v) => v >= -slack && v <= 1 + slack);
};

/** Half of one 8-bit step: a channel this far out is shown exactly as if it were in range. */
const HALF_STEP = 0.5 / 255;

/** The most chroma up to `c` that fits at this lightness and hue, to three decimals. */
function chromaThatFits(l: number, c: number, h: number, slack?: number): number {
	if (inSrgb({ l, c, h }, slack)) return c;
	let low = 0;
	let high = c;
	for (let i = 0; i < 24; i++) {
		const mid = (low + high) / 2;
		if (inSrgb({ l, c: mid, h }, slack)) low = mid;
		else high = mid;
	}
	return Math.floor(low * 1000) / 1000;
}

/**
 * The colour as it is written out: three decimals, inside sRGB. Chroma is lowered until it fits
 * (hue and lightness stay), because clipping channels would shift the hue.
 *
 * At a corner of the gamut (pure blue, say) the rounded lightness and hue can run just outside an
 * edge, and strict fitting would throw away a sixth of the chroma to cure an error no screen can
 * show. Only there, a channel may sit up to half an 8-bit step outside.
 */
function fit(color: Lch): Lch {
	const l = round(clamp(color.l, 0, 1));
	const h = round(turn(color.h, 0));
	const wanted = round(Math.max(0, color.c));
	const strict = chromaThatFits(l, wanted, h);
	const loose = chromaThatFits(l, wanted, h, HALF_STEP);
	const c = loose - strict > 0.003 ? loose : strict;
	return { l, c, h: c === 0 ? 0 : h };
}

const css = ({ l, c, h }: Lch) => `oklch(${l} ${c} ${h})`;
const hex = (color: Lch) => formatHex({ mode: 'oklch', ...color }).toUpperCase();

/** WCAG 2 contrast of the two colours as an 8-bit screen shows them. */
const contrast = (a: Lch, b: Lch) => wcagContrast(hex(a), hex(b));

/** How different two colours look: the straight-line distance in OKLab. */
function distance(a: Lch, b: Lch): number {
	const rad = Math.PI / 180;
	return Math.hypot(
		a.l - b.l,
		a.c * Math.cos(a.h * rad) - b.c * Math.cos(b.h * rad),
		a.c * Math.sin(a.h * rad) - b.c * Math.sin(b.h * rad)
	);
}

/**
 * Moves lightness one way, a small step at a time, until `ok` holds. Chroma is taken from `from`
 * at every step, so a colour that had to give up chroma on the way gets it back where there is room.
 */
function slide(from: Lch, direction: 1 | -1, ok: (color: Lch) => boolean, reach = 1): Lch | undefined {
	for (let step = 0; step * STEP <= reach + 1e-9; step++) {
		const next = fit({ ...from, l: from.l + direction * step * STEP });
		if (ok(next)) return next;
		if (next.l <= 0 || next.l >= 1) return undefined;
	}
	return undefined;
}

type Anchor = Lch & { grey: boolean; hex: string };

function readAnchor(value: unknown): Anchor {
	const text = typeof value === 'string' ? value.trim() : '';
	if (!/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(text))
		throw new Error(
			`The anchor ${JSON.stringify(value)} is not a hex colour. Write it as # and six hex digits, for example #2F6FED.`
		);
	const { l, c, h } = toOklch(text)!;
	return { ...fit({ l, c, h: h ?? 0 }), grey: c < GREY, hex: (formatHex(text) ?? text).toUpperCase() };
}

/**
 * The grey scale. `warm` and `cool` lean towards a fixed warm and cool hue; `neutral` takes the
 * brand colour's own hue, fainter. Chroma follows lightness: next to nothing near white (a tinted
 * white looks dirty), most in the mid tones, less again in the dark surfaces so dark mode stays calm.
 */
const TINTS = { warm: { h: 68, strength: 0.026 }, cool: { h: 256, strength: 0.034 } };
const NEUTRAL_STRENGTH = 0.012;
const CURVE: [number, number][] = [
	[0, 0.3],
	[0.145, 0.42],
	[0.27, 0.6],
	[0.5, 1],
	[0.7, 0.8],
	[0.92, 0.36],
	[0.97, 0.2],
	[0.985, 0.15],
	[1, 0]
];

function greys(recipe: ColorRecipe, anchor: Anchor): (l: number) => Lch {
	const tint =
		recipe.neutral === 'neutral' ? { h: anchor.h, strength: anchor.grey ? 0 : NEUTRAL_STRENGTH } : TINTS[recipe.neutral];
	return (l) => {
		if (tint.strength === 0 || l >= 1) return fit({ l, c: 0, h: 0 });
		const upper = CURVE.findIndex(([at]) => at >= l);
		const [l0, f0] = CURVE[upper - 1] ?? CURVE[0];
		const [l1, f1] = CURVE[upper];
		const factor = l1 === l0 ? f1 : f0 + ((f1 - f0) * (l - l0)) / (l1 - l0);
		return fit({ l, c: Math.max(0.002, tint.strength * factor), h: tint.h });
	};
}

/** Where the accent sits on the colour wheel, measured from the brand colour. */
const ACCENT_TURN: Record<Harmony, number> = { monochrome: 0, analogous: 30, complementary: 180, triadic: 120 };

/**
 * The five chart colours: the harmony at full strength. Each is a turn of the hue and a lightness,
 * spread so neighbours differ in both. In `monochrome` they are steps of the one hue.
 */
const CHARTS: Record<Harmony, [number, number][]> = {
	monochrome: [
		[0, 0.82],
		[0, 0.7],
		[0, 0.58],
		[0, 0.47],
		[0, 0.37]
	],
	analogous: [
		[0, 0.6],
		[30, 0.72],
		[-30, 0.5],
		[60, 0.8],
		[-60, 0.42]
	],
	complementary: [
		[0, 0.6],
		[180, 0.72],
		[0, 0.8],
		[180, 0.52],
		[0, 0.42]
	],
	triadic: [
		[0, 0.6],
		[120, 0.7],
		[240, 0.65],
		[120, 0.48],
		[240, 0.82]
	]
};

/** shadcn's reds for errors. Its light one is written wider than sRGB; `fit` brings it in. */
const RED: Record<Mode, Lch> = { light: { l: 0.577, c: 0.245, h: 27.325 }, dark: { l: 0.704, c: 0.191, h: 22.216 } };

/**
 * The brand colour and the text on it for light mode. The colour is used as given unless that
 * cannot work: white text is preferred when a small darkening makes it readable (WCAG 2 favours
 * black on mid blues and reds, where white reads better), otherwise the text is near-black.
 */
function lightPrimary(anchor: Anchor, background: Lch, notes: string[]): [Lch, Lch] {
	const white = fit({ l: 0.985, c: Math.min(anchor.c, 0.012), h: anchor.h });
	const black = fit({ l: 0.16, c: Math.min(anchor.c, 0.03), h: anchor.h });
	if (anchor.grey && anchor.l > 0.85) {
		notes.push(
			'The brand colour is too light to be seen on a light page, so light mode uses near-black for buttons; the light colour itself appears in dark mode.'
		);
		return [fit({ l: 0.205, c: 0, h: 0 }), white];
	}
	const given = fit(anchor);
	if (contrast(white, given) >= AA) return [given, white];
	// Orange and yellow turn brown when darkened, so they are left alone and take dark text.
	const reach = anchor.h > 35 && anchor.h < 120 ? 0.03 : NUDGE;
	const darker = slide(given, -1, (color) => contrast(white, color) >= AA, reach);
	if (darker) {
		notes.push(
			`Darkened the brand colour in light mode (${anchor.hex} became ${hex(darker)}) so white text on it is readable.`
		);
		return [darker, white];
	}
	let primary = given;
	if (contrast(black, primary) < AA) {
		primary = slide(given, 1, (color) => contrast(black, color) >= AA) ?? given;
		notes.push(
			`Lightened the brand colour in light mode (${anchor.hex} became ${hex(primary)}) so dark text on it is readable.`
		);
	}
	if (distance(primary, background) < VISIBLE) {
		primary = slide(primary, -1, (color) => distance(color, background) >= VISIBLE) ?? primary;
		notes.push(
			`Darkened the brand colour in light mode (${anchor.hex} became ${hex(primary)}) so buttons stand out from the page.`
		);
	}
	return [primary, black];
}

/**
 * The brand colour for dark mode: the same hue, light enough to stand out from the dark page and
 * to carry dark text, which is easier on the eye there than a saturated block with white text.
 */
function darkPrimary(anchor: Anchor, background: Lch, notes: string[]): [Lch, Lch] {
	const ink = fit({ l: 0.16, c: Math.min(anchor.c, 0.03), h: anchor.h });
	// A grey brand flips like shadcn's own theme: near-black in light mode, near-white in dark.
	const start = anchor.grey ? fit({ ...anchor, l: anchor.l < 0.5 ? 0.922 : Math.min(anchor.l, 0.922) }) : fit(anchor);
	const primary =
		slide(start, 1, (color) => contrast(ink, color) >= DARK_PRIMARY && contrast(color, background) >= AA) ??
		fit({ l: 0.985, c: 0, h: 0 });
	if (primary.l - anchor.l >= 0.2)
		notes.push(
			`The brand colour is dark, so dark mode uses a much lighter version of it (${hex(primary)}) that stays visible on the dark page.`
		);
	return [primary, ink];
}

/**
 * A red for errors that cannot be mistaken for the brand colour. If shadcn's red is too close, it
 * moves away in lightness and hue together, a step at a time, until the two are clearly apart. It
 * must stay readable as text on the page, and stay a red: towards crimson there is room, towards
 * orange very little in light mode, because a dark orange reads as brown, not as an error.
 */
function destructive(mode: Mode, primary: Lch, background: Lch, notes: string[]): Lch {
	const red = RED[mode];
	const stock = fit(red);
	if (distance(stock, primary) >= DISTINCT) return stock;
	const [floor, ceiling, orange] = mode === 'light' ? [0.36, red.l, 30] : [0.58, 0.78, 36];
	const towardsOrange = turn(primary.h - red.h + 180, 0) - 180 < 0;
	// Away from the brand colour's lightness first; the other way only if that runs out of room.
	const away = primary.l >= stock.l ? -1 : 1;
	let best = stock;
	search: for (const direction of [away, -away])
		for (let step = 1; step <= 18; step++) {
			const moved = fit({
				l: clamp(red.l + direction * 0.012 * step, floor, ceiling),
				c: red.c,
				h: towardsOrange ? Math.min(red.h + 0.5 * step, orange) : Math.max(red.h - 1.8 * step, 4)
			});
			if (contrast(moved, background) < AA) continue;
			if (distance(moved, primary) > distance(best, primary)) best = moved;
			if (distance(best, primary) >= DISTINCT) break search;
		}
	const line = 'The brand colour is close to the red used for errors, so the error red was shifted to stay distinguishable from it.';
	if (!notes.includes(line)) notes.push(line);
	return best;
}

const PLAIN: Partial<Record<Token, string>> = {
	foreground: 'the text',
	'card-foreground': 'the text on cards',
	'popover-foreground': 'the text in popovers',
	'secondary-foreground': 'the text on the secondary colour',
	'muted-foreground': 'the muted text',
	'accent-foreground': 'the text on the accent'
};

/** WCAG's minimum for what a person must see to use a control: a focus ring, a field's edge. */
const CONTROL = 3;

/**
 * Makes the parts that are not text but must be seen strong enough, and the error red usable as a
 * fill with text on it. Runs last, on computed and captured palettes alike:
 *
 * - `ring` reaches 3 to 1 against the page, cards and muted surfaces (rings are drawn at full
 *   strength): darker in light mode, lighter in dark.
 * - `input`, the edge of fields, checkboxes and switches, reaches 3 to 1 against the page and cards.
 *   `border` stays quiet: it is decoration.
 * - `destructive` carries white text in light mode and text in the page's colour in dark mode (the
 *   rule the components follow), at 4.5 to 1, and still reads as text on the page.
 */
function usable(sheet: Sheet, mode: Mode, notes: string[]): void {
	const light = mode === 'light';
	const away: 1 | -1 = light ? -1 : 1;
	const grounds = [sheet.background, sheet.card, sheet.muted];
	const sees = (color: Lch, on: Lch[], ratio: number) => on.every((ground) => contrast(color, ground) >= ratio);
	const strengthen = (token: Token, on: Lch[], ratio: number, line: string) => {
		if (sees(sheet[token], on, ratio)) return;
		sheet[token] = slide(sheet[token], away, (color) => sees(color, on, ratio)) ?? fit({ l: light ? 0.3 : 0.85, c: 0, h: 0 });
		notes.push(line);
	};
	strengthen('ring', grounds, CONTROL, `${light ? 'Darkened' : 'Lightened'} the focus ring in ${mode} mode so it stands out (3 to 1) from the page and cards.`);
	strengthen('input', [sheet.background, sheet.card], CONTROL, `${light ? 'Darkened' : 'Lightened'} the edges of fields in ${mode} mode so they can be seen (3 to 1).`);
	const onRed = destructiveText(sheet, mode);
	const red = (color: Lch) => contrast(onRed, color) >= AA && contrast(color, sheet.background) >= AA;
	if (!red(sheet.destructive)) {
		sheet.destructive = slide(sheet.destructive, away, red) ?? sheet.destructive;
		notes.push(`${light ? 'Darkened' : 'Lightened'} the error red in ${mode} mode so text on it and the red as text both read.`);
	}
}

/** The text set on the error red: white in light mode, the page's colour in dark mode. */
const destructiveText = (sheet: Sheet, mode: Mode): Lch => (mode === 'light' ? { l: 1, c: 0, h: 0 } : sheet.background);

/** The text and background pairs that must be readable. The muted text is used on both surfaces. */
const PAIRS: [Token, Token][] = [
	['foreground', 'background'],
	['card-foreground', 'card'],
	['popover-foreground', 'popover'],
	['primary-foreground', 'primary'],
	['secondary-foreground', 'secondary'],
	['muted-foreground', 'muted'],
	['muted-foreground', 'background'],
	['accent-foreground', 'accent']
];

/** Moves a text colour away from its background until it is readable, and says so. */
function readable(sheet: Sheet, mode: Mode, text: Token, on: Token, notes: string[]): void {
	if (contrast(sheet[text], sheet[on]) >= AA) return;
	const direction = sheet[text].l < sheet[on].l ? -1 : 1;
	const moved = slide(sheet[text], direction, (color) => contrast(color, sheet[on]) >= AA);
	// Out of room: take black or white, the furthest the text can go.
	sheet[text] = moved ?? fit({ l: direction < 0 ? 0 : 1, c: 0, h: 0 });
	notes.push(
		`${direction < 0 ? 'Darkened' : 'Lightened'} ${PLAIN[text] ?? text} in ${mode} mode so it is readable on ${on === 'background' ? 'the page' : `the ${on} colour`}.`
	);
}

function sheetFor(mode: Mode, recipe: ColorRecipe, anchor: Anchor, notes: string[]): Sheet {
	const grey = greys(recipe, anchor);
	const light = mode === 'light';
	// shadcn's own lightness levels. A tinted page sits just under white so the tint can show.
	const L = light
		? { page: recipe.neutral === 'neutral' ? 1 : 0.985, card: 1, text: 0.145, quiet: 0.5, soft: 0.965, line: 0.92, input: 0.92 }
		: { page: 0.145, card: 0.205, text: 0.985, quiet: 0.708, soft: 0.269, line: 0.3, input: 0.34 };

	const background = grey(L.page);
	const [primary, primaryText] = light ? lightPrimary(anchor, background, notes) : darkPrimary(anchor, background, notes);

	// Soft surfaces: a light tint in light mode, a deep shade in dark mode, with strong text on top.
	const surface = (h: number, chroma: number) =>
		anchor.grey ? grey(L.soft) : fit({ l: light ? 0.955 : 0.285, c: chroma, h });
	const onSurface = (h: number, chroma: number) =>
		anchor.grey ? grey(light ? 0.205 : 0.985) : fit({ l: light ? 0.26 : 0.96, c: light ? chroma : chroma / 3, h });

	// Vivid brands get a clearer tint, muted brands a quieter one.
	const vivid = clamp(anchor.c / 0.2, 0.4, 1);
	const accentHue = turn(anchor.h, ACCENT_TURN[recipe.harmony]);
	// In a triad the third hue has no other place in the interface, so the secondary surface takes it.
	const secondaryHue = recipe.harmony === 'triadic' ? turn(anchor.h, 240) : anchor.h;

	const chartChroma = Math.max(anchor.c, 0.1);
	const charts = CHARTS[recipe.harmony].map(([by, l], index) => {
		const level = (index === 0 && recipe.harmony !== 'monochrome' ? clamp(primary.l, 0.5, 0.82) : l) + (light ? 0 : 0.05);
		return anchor.grey ? grey(level) : fit({ l: level, c: chartChroma, h: turn(anchor.h, by) });
	});

	const sheet: Sheet = {
		background,
		foreground: grey(L.text),
		card: grey(L.card),
		'card-foreground': grey(L.text),
		popover: grey(L.card),
		'popover-foreground': grey(L.text),
		primary,
		'primary-foreground': primaryText,
		secondary: surface(secondaryHue, 0.022 * vivid),
		'secondary-foreground': onSurface(secondaryHue, 0.06),
		muted: grey(L.soft),
		'muted-foreground': grey(L.quiet),
		accent: surface(accentHue, 0.04 * vivid),
		'accent-foreground': onSurface(accentHue, 0.07),
		destructive: destructive(mode, primary, background, notes),
		border: grey(L.line),
		input: grey(L.input),
		ring: anchor.grey ? grey(light ? 0.708 : 0.556) : fit({ l: light ? 0.65 : 0.6, c: Math.min(anchor.c, 0.15), h: anchor.h }),
		'chart-1': charts[0],
		'chart-2': charts[1],
		'chart-3': charts[2],
		'chart-4': charts[3],
		'chart-5': charts[4]
	};
	for (const [text, on] of PAIRS) if (text !== 'primary-foreground') readable(sheet, mode, text, on, notes);
	usable(sheet, mode, notes);
	return sheet;
}

/** The anchor of a recipe, after checking the recipe's words. Throws with what to write instead. */
function readRecipe(recipe: ColorRecipe): Anchor {
	const anchor = readAnchor(recipe.anchor);
	if (!Object.keys(CHARTS).includes(recipe.harmony))
		throw new Error(
			recipe.harmony === undefined
				? 'The recipe has no harmony. Give one of monochrome, analogous, complementary or triadic.'
				: `Unknown harmony "${recipe.harmony}". Use monochrome, analogous, complementary or triadic.`
		);
	if (!['warm', 'neutral', 'cool'].includes(recipe.neutral))
		throw new Error(
			recipe.neutral === undefined
				? 'The recipe has no neutral (the grey temperature). Give one of warm, neutral or cool.'
				: `Unknown neutral "${recipe.neutral}". Use warm, neutral or cool.`
		);
	return anchor;
}

function write(sheet: Sheet): Tokens {
	return Object.fromEntries(Object.entries(sheet).map(([token, color]) => [token, css(color)])) as Tokens;
}

function measure(mode: Mode, sheet: Sheet): ContrastCheck[] {
	// Rounded down, so a pair shown as 4.5 really reaches it.
	const floor = (n: number) => Math.floor(n * 100) / 100;
	const pairs = PAIRS.map(([text, on]) => {
		const ratio = floor(contrast(sheet[text], sheet[on]));
		return { mode, text, on, ratio, pass: ratio >= AA };
	});
	// The error red, as a fill with text on it (white in light mode, listed as the page's colour,
	// which is the lighter of the two that matters least) and as text on the page.
	const onRed = floor(Math.min(contrast(destructiveText(sheet, mode), sheet.destructive), contrast(sheet.background, sheet.destructive)));
	const asText = floor(contrast(sheet.destructive, sheet.background));
	return [
		...pairs,
		{ mode, text: 'background' as Token, on: 'destructive' as Token, ratio: onRed, pass: onRed >= AA },
		{ mode, text: 'destructive' as Token, on: 'background' as Token, ratio: asText, pass: asText >= AA }
	];
}

/**
 * The whole colour set for a recipe. `primary` is the anchor in light mode unless text on it would
 * be unreadable; everything the maths had to change is listed in `adjusted`, in plain words.
 * `distance` plays no part in the maths. Throws if the anchor is not a hex colour.
 */
export function derivePalette(recipe: ColorRecipe): Palette {
	const anchor = readRecipe(recipe);
	const adjusted: string[] = [];
	if (anchor.grey && recipe.harmony !== 'monochrome')
		adjusted.push(
			`The brand colour is a grey without a hue of its own, so the ${recipe.harmony} harmony has nothing to turn: accent and chart colours are steps of grey.`
		);
	const light = sheetFor('light', recipe, anchor, adjusted);
	const dark = sheetFor('dark', recipe, anchor, adjusted);
	return {
		recipe,
		light: write(light),
		dark: write(dark),
		checks: [...measure('light', light), ...measure('dark', dark)],
		adjusted
	};
}

// A palette from the colours a brand already uses. Nothing above changes for it: a recipe gives
// exactly the palette it always gave (`palette.test.ts` holds the digest).

/** The colours a brand was seen using, by the part they play there. Hex values, as measured. */
export type SeenColors = {
	/** The text seen on the brand colour (a button's label). */
	onPrimary?: string;
	/** The page of the brand's light look and the text on it. */
	background?: string;
	foreground?: string;
	/** A raised surface on that page (cards). */
	card?: string;
	/** A quiet light colour beside the page, for lines and soft fills. */
	soft?: string;
	/** The brand's quieter text (captions, lead paragraphs), lighter than its text. */
	muted?: string;
	/** The brand's own dark surface and the text on it (a dark band, a dark site), for dark mode. */
	darkBackground?: string;
	darkForeground?: string;
	/** The quieter text on that dark surface. */
	darkMuted?: string;
	/**
	 * The brand is dark throughout (`ownMode: 'dark'`): its dark sheet is the one it shows, so the
	 * brand colour and its button text stay as measured there, and the light sheet is the derived one.
	 */
	darkFirst?: boolean;
	/**
	 * The accent role is a tint of the brand colour, not of the first further colour: set when that
	 * colour is only seen in small amounts (Linear's lime), which as the accent would colour every
	 * hovered and active item.
	 */
	accentFromBrand?: boolean;
	/** Further brand colours, the most important first. */
	accents?: string[];
};

/** Contrast a chart colour needs against the page: WCAG's minimum for graphics. */
const GRAPHIC = 3;
/** A chart colour closer than this to one already taken is skipped. */
const CHART_APART = 0.08;

/**
 * A measured colour, written with as few decimals as still give back exactly the hex it was
 * measured as. Three, as everywhere else, are not always enough: near a corner of the gamut they
 * can move a channel by a few steps, and a brand's own colour should come out as the brand wrote it.
 */
function readSeen(value: string | undefined, part: string): Lch | undefined {
	if (value === undefined) return undefined;
	const text = value.trim();
	if (!/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(text))
		throw new Error(`The ${part} colour ${JSON.stringify(value)} is not a hex colour. Write it as # and six hex digits.`);
	const want = formatHex(text)!.toUpperCase();
	const { l, c, h } = toOklch(text)!;
	let color: Lch = fit({ l, c, h: h ?? 0 });
	for (let digits = 3; digits <= 6 && hex(color) !== want; digits++) {
		const at = (n: number) => Math.round(n * 10 ** digits) / 10 ** digits;
		const chroma = at(c);
		color = { l: at(l), c: chroma, h: chroma === 0 ? 0 : at(h ?? 0) };
	}
	return color;
}

/**
 * A colour at another lightness with the tint of `like`. A colour without a tint of its own (white,
 * a pure grey) takes the tint of `fallback`, so the surfaces keep the recipe's grey temperature.
 */
function toneOf(like: Lch, fallback: Lch, l: number): Lch {
	const own = like.c >= 0.004;
	return fit({ l, c: own ? Math.min(like.c * 1.2, 0.04) : fallback.c, h: own ? like.h : fallback.h });
}

/**
 * Brand colours first; where the brand has fewer than five, lighter and darker steps of its own
 * colours, which stay in its family where the recipe's harmony would bring in hues it never uses;
 * the recipe's chart colours only as a last resort.
 */
function chartsOf(mode: Mode, own: Lch[], derived: Lch[], background: Lch): Lch[] {
	// The brand shows its colours on a light page; on the dark one they are lifted until they show.
	const show = (color: Lch) =>
		mode === 'light' ? color : (slide(color, 1, (next) => contrast(next, background) >= GRAPHIC) ?? color);
	// A lighter step gives up some chroma, as a tint does, so it does not glow.
	const steps = [0.22, -0.15].flatMap((by) =>
		own.map((color) => {
			const l = clamp(color.l + (color.l < 0.6 ? by : -by), 0.3, 0.85);
			return fit({ ...color, l, c: l > color.l ? color.c * 0.65 : color.c });
		})
	);
	const list: Lch[] = [];
	for (const color of [...own.map(show), ...steps.map(show), ...derived])
		if (list.length < 5 && list.every((other) => distance(other, color) >= CHART_APART)) list.push(color);
	for (const color of derived) if (list.length < 5 && !list.includes(color)) list.push(color);
	return list;
}

const ratio = (a: Lch, b: Lch) => Math.floor(contrast(a, b) * 100) / 100;

/**
 * The brand colour and its text for light mode. The colour stays as measured; the text on it is the
 * one the brand uses when that reads, otherwise white or near-black, whichever reads. Only `repair`
 * may move the colour, the way `derivePalette` moves an anchor.
 */
function seenLightPrimary(anchor: Anchor, background: Lch, onPrimary: Lch | undefined, repair: boolean, keepText: boolean, notes: string[]): [Lch, Lch] {
	const given = readSeen(anchor.hex, 'brand')!;
	const white = fit({ l: 0.985, c: Math.min(anchor.c, 0.012), h: anchor.h });
	const black = fit({ l: 0.16, c: Math.min(anchor.c, 0.03), h: anchor.h });
	if (onPrimary && (keepText || contrast(onPrimary, given) >= AA)) return [given, onPrimary];
	const reads = [white, black].find((text) => contrast(text, given) >= AA);
	if (reads) {
		if (onPrimary)
			notes.push(
				`The brand sets ${hex(onPrimary)} text on its colour, which reads at ${ratio(onPrimary, given)} to 1; light mode uses ${reads === white ? 'white' : 'near-black'} text instead and keeps the colour as it is.`
			);
		return [given, reads];
	}
	if (repair) return lightPrimary(anchor, background, notes);
	// Nothing reads on it: left as measured, and the checks say so.
	return [given, onPrimary ?? (contrast(white, given) >= contrast(black, given) ? white : black)];
}

/** The brand colour for dark mode on the brand's own dark page, with that page's colour as its text. */
function seenDarkPrimary(anchor: Anchor, background: Lch, notes: string[]): [Lch, Lch] {
	const ink = background.l <= 0.3 ? background : fit({ l: 0.16, c: Math.min(anchor.c, 0.03), h: anchor.h });
	const start = anchor.grey ? fit({ ...anchor, l: anchor.l < 0.5 ? 0.922 : Math.min(anchor.l, 0.922) }) : fit(anchor);
	const primary =
		slide(start, 1, (color) => contrast(ink, color) >= DARK_PRIMARY && contrast(color, background) >= AA) ??
		fit({ l: 0.985, c: 0, h: 0 });
	if (primary.l - anchor.l >= 0.1)
		notes.push(
			`Dark mode uses a lighter version of the brand colour (${hex(primary)}) so it stands out on the dark page and carries dark text.`
		);
	return [primary, contrast(ink, primary) >= AA ? ink : fit({ l: 0.16, c: 0, h: 0 })];
}

/**
 * The brand colour in the dark mode of a brand that is dark throughout: the colour and the text on
 * its buttons as the site shows them, where that pair reads (Linear's #5E6AD2 with white, about 4.9
 * to 1); else white or near-black on the same colour; only when neither reads, the lighter version
 * a completed dark mode uses.
 */
function ownDarkPrimary(anchor: Anchor, background: Lch, onPrimary: Lch | undefined, notes: string[]): [Lch, Lch] {
	const given = readSeen(anchor.hex, 'brand')!;
	if (onPrimary && contrast(onPrimary, given) >= AA) return [given, onPrimary];
	const white = fit({ l: 0.985, c: Math.min(anchor.c, 0.012), h: anchor.h });
	const black = fit({ l: 0.16, c: Math.min(anchor.c, 0.03), h: anchor.h });
	const reads = [white, black].find((text) => contrast(text, given) >= AA);
	if (reads) return [given, reads];
	return seenDarkPrimary(anchor, background, notes);
}

type SeenOptions = { repair: boolean; keepButtonText: boolean };

function seenSheet(mode: Mode, recipe: ColorRecipe, anchor: Anchor, seen: SeenColors, { repair, keepButtonText }: SeenOptions, notes: string[]): Sheet {
	const light = mode === 'light';
	// The recipe's own palette fills every part the brand does not show.
	const base = sheetFor(mode, recipe, anchor, []);
	/** Parts that are the brand's own colours, unchanged. */
	const kept = new Set<Token>();
	const take = (token: Token, value: string | undefined, part: string): Lch | undefined => {
		const color = readSeen(value, part);
		if (color) kept.add(token);
		return color;
	};

	const background = take('background', light ? seen.background : seen.darkBackground, 'background') ?? base.background;
	const foreground = take('foreground', light ? seen.foreground : seen.darkForeground, 'text') ?? base.foreground;
	const accents = (seen.accents ?? []).map((value, i) => readSeen(value, `accent ${i + 1}`)!);
	const ownPage = kept.has('background');

	const [primary, primaryText] = light
		? seenLightPrimary(anchor, background, readSeen(seen.onPrimary, 'button text'), repair, keepButtonText, notes)
		: ownPage
			? seen.darkFirst
				? ownDarkPrimary(anchor, background, readSeen(seen.onPrimary, 'button text'), notes)
				: seenDarkPrimary(anchor, background, notes)
			: [base.primary, base['primary-foreground']];

	// Surfaces step away from the brand's page the way shadcn's levels step away from white and black.
	const at = (offset: number) => toneOf(background, base.muted, background.l + (light ? -offset : offset));
	const card = light ? (take('card', seen.card, 'card') ?? base.card) : ownPage ? at(0.05) : base.card;
	const muted = ownPage ? at(light ? 0.03 : 0.1) : base.muted;
	const soft = light ? take('secondary', seen.soft, 'soft') : undefined;
	const border = soft ?? (ownPage ? at(light ? 0.075 : 0.13) : base.border);
	const input = soft ?? (ownPage ? at(light ? 0.075 : 0.16) : base.input);
	// The brand's own quieter text where it was seen with its page; otherwise a step of its text colour.
	const ownQuiet = kept.has('background') ? readSeen(light ? seen.muted : seen.darkMuted, 'muted text') : undefined;
	const quiet = ownQuiet ?? toneOf(foreground, base['muted-foreground'], light ? 0.5 : 0.72);

	// The accent: a quiet tint of the brand's next colour, with that colour itself as its text.
	let accent = base.accent;
	let accentText = base['accent-foreground'];
	const accentSource = seen.accentFromBrand ? readSeen(anchor.hex, 'brand') : accents[0];
	if (accentSource) {
		const own = accentSource;
		accent = fit({
			l: light ? Math.min(background.l - 0.02, 0.955) : background.l + 0.07,
			c: Math.min(own.c * (light ? 0.35 : 0.45), 0.045),
			h: own.h
		});
		// A light brand colour cannot be text on a light tint as it is: it goes darker, never lighter.
		const reads = (color: Lch) => contrast(color, accent) >= AA;
		accentText = (reads(own) ? own : slide(own, light ? -1 : 1, reads)) ?? foreground;
		if (light && accentText !== own)
			notes.push(`Darkened ${hex(own)} for the text on the accent in light mode (${hex(accentText)}) so it is readable.`);
	}

	const charts = chartsOf(
		mode,
		[light ? readSeen(anchor.hex, 'brand')! : primary, ...accents],
		(['chart-1', 'chart-2', 'chart-3', 'chart-4', 'chart-5'] as const).map((token) => base[token]),
		background
	);

	const sheet: Sheet = {
		background,
		foreground,
		card,
		'card-foreground': foreground,
		popover: card,
		'popover-foreground': foreground,
		primary,
		'primary-foreground': primaryText,
		secondary: soft ?? (ownPage ? muted : base.secondary),
		'secondary-foreground': soft || ownPage ? foreground : base['secondary-foreground'],
		muted,
		'muted-foreground': quiet,
		accent,
		'accent-foreground': accentText,
		destructive: destructive(mode, primary, background, notes),
		border,
		input,
		ring: base.ring,
		'chart-1': charts[0],
		'chart-2': charts[1],
		'chart-3': charts[2],
		'chart-4': charts[3],
		'chart-5': charts[4]
	};
	if (kept.has('foreground')) for (const token of ['card-foreground', 'popover-foreground', 'secondary-foreground'] as const) kept.add(token);
	if (kept.has('card')) kept.add('popover');

	for (const [text, on] of PAIRS) {
		if (text === 'primary-foreground') continue;
		// A pair the brand shows itself is reported as it is; only the repaired reading moves it.
		if (!repair && kept.has(text) && kept.has(on)) continue;
		readable(sheet, mode, text, on, notes);
	}
	// Focus, field edges and the error red are the system's, never the brand's own colours: always usable.
	usable(sheet, mode, notes);
	return sheet;
}

/**
 * The palette a brand already has. The colours it was seen using stay as they are: the brand colour
 * in light mode exactly as `recipe.anchor`, the page, the text, cards, lines, and its further
 * colours as the accent and the first chart colours. What a website never shows (dark mode unless
 * the brand has a dark surface, the error red, focus, the rest of the charts) is completed from the
 * recipe. Text the brand did not set is made readable and listed in `adjusted`; a pair the brand
 * shows itself is measured and left alone, so `checks` says where its own colours fall short. With
 * `repair` those pairs are moved too, and the brand colour as `derivePalette` would move it. The
 * label colour the brand sets on its buttons is the one exception: where it does not read, white
 * or near-black takes its place even without `repair`, unless `keepButtonText` keeps it as shown.
 */
export function seenPalette(recipe: ColorRecipe, seen: SeenColors, options: { repair?: boolean; keepButtonText?: boolean } = {}): Palette {
	const anchor = readRecipe(recipe);
	const adjusted: string[] = [];
	const settings: SeenOptions = { repair: options.repair ?? false, keepButtonText: !options.repair && (options.keepButtonText ?? false) };
	const light = seenSheet('light', recipe, anchor, seen, settings, adjusted);
	const dark = seenSheet('dark', recipe, anchor, seen, settings, adjusted);
	return {
		recipe,
		light: write(light),
		dark: write(dark),
		checks: [...measure('light', light), ...measure('dark', dark)],
		adjusted
	};
}
