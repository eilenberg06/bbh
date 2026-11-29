import { converter, parse, wcagContrast } from 'culori';
import type { Alternative, Finding, FixAction, Severity } from '#lib/audit.ts';
import { STEPS, missingStrategy, type ColorRecipe, type Draft, type Palette, type Token } from '#lib/brand.ts';
import type { Conflict } from '#lib/brand-json.ts';
import { hex } from '#lib/brand-json.ts';
import type { SourceKind } from '#lib/intake.ts';
import { derivePalette } from '../../palette.ts';
import type { AuditContext, Rule } from '../index.ts';

/**
 * The audit of the colours: text that cannot be read in the chosen palette, a brand colour that is
 * too light or too grey to do its work, colours in the material that are nearly the same or too
 * many, guideline against site, named colours the palette leaves out, and a palette that sits on a
 * competitor's colours.
 *
 * Every measurement is made the way `palette.ts` makes it: contrast the WCAG 2 way on the 8-bit
 * colours a screen shows, likeness as the straight-line distance in OKLab. A way out is a palette
 * the server can compute: picked with `choose` when it is already on the table, otherwise put on
 * the table with `propose_colors`. That tool takes exactly three options, one per distance to the
 * category, so a proposal here always carries the way out as option A and two further directions
 * worked out from the competitors' colours.
 */

type Lch = { l: number; c: number; h: number };
type Mode = 'light' | 'dark';

const MODES: Mode[] = ['light', 'dark'];

/** WCAG AA for normal text. */
const AA = 4.5;
/** Below this chroma a colour is a grey (as in `palette.ts`). */
const GREY = 0.02;
/** From this chroma on, a colour reads as a colour and not as a tinted grey. */
const CHROMATIC = 0.04;
/** The least distance a filled button needs from the page (as in `palette.ts`). */
const VISIBLE = 0.08;
/** The least distance between the brand colour and the error red (as in `palette.ts`). */
const DISTINCT = 0.12;
/** The least distance between the brand colour and a grey of the same lightness. */
const NOT_GREY = 0.045;
/** Under this distance two colours are the same one, written slightly differently. */
const SAME = 0.004;
/** Under this distance two colours are a hair apart: one of them is meant. */
const HAIR = 0.04;
/** A named colour this close to a colour of the palette counts as in it. */
const IN_PALETTE = 0.035;
/** Colours closer than this count as one brand colour when counting them. */
const ONE_COLOUR = 0.08;
/** A theme carries one brand colour; with an accent and a few supporting colours this many fit. */
const MOST = 4;
/** A brand colour within this many degrees of hue of a competitor's colour sits on it. */
const NEAR_HUE = 20;

const toOklch = converter('oklch');
const toOklab = converter('oklab');

function lch(css: string): Lch | undefined {
	const color = toOklch(parse(css) ?? css);
	if (!color || Number.isNaN(color.l)) return undefined;
	return { l: color.l, c: color.c ?? 0, h: color.h ?? 0 };
}

/** A CSS colour as `#RRGGBB`, the way people talk about colours. */
const hexOf = (css: string) => hex(css).toUpperCase();

/** How different two colours look: the straight-line distance in OKLab. Infinite if one does not parse. */
function gap(a: string, b: string): number {
	const x = toOklab(parse(a) ?? a);
	const y = toOklab(parse(b) ?? b);
	if (!x || !y) return Infinity;
	return Math.hypot(x.l - y.l, x.a - y.a, x.b - y.b);
}

/** WCAG 2 contrast as a screen shows the pair, rounded down like the palette's own checks. */
const ratio = (text: string, on: string) => Math.floor(wcagContrast(hexOf(text), hexOf(on)) * 100) / 100;

const hueGap = (a: number, b: number) => {
	const d = Math.abs((((a - b) % 360) + 360) % 360);
	return Math.min(d, 360 - d);
};

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** A list in words: "a, b and c". */
const words = (items: string[]) =>
	items.length <= 1 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;

const HUE_NAMES: [number, string][] = [
	[15, 'pink'],
	[45, 'red'],
	[70, 'orange'],
	[100, 'yellow'],
	[130, 'olive'],
	[165, 'green'],
	[205, 'teal'],
	[235, 'cyan'],
	[285, 'blue'],
	[315, 'violet'],
	[350, 'magenta'],
	[360, 'pink']
];

/** A colour in a word a person uses: "a red", "a grey". */
function hueName(color: Lch): string {
	if (color.c < CHROMATIC) return color.l > 0.9 ? 'an off-white' : color.l < 0.3 ? 'a near-black' : 'a grey';
	if (color.h >= 40 && color.h < 100 && color.l < 0.55) return 'a brown';
	const name = HUE_NAMES.find(([upTo]) => color.h < upTo)?.[1] ?? 'pink';
	return `${/^[aeiou]/.test(name) ? 'an' : 'a'} ${name}`;
}
const bare = (color: Lch) => hueName(color).replace(/^an? /, '');

// ---------------------------------------------------------------------------------------------
// The palette

/** The text and background pairs that must be readable; the same pairs `palette.ts` checks. */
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

const PLAIN: Partial<Record<Token, string>> = {
	foreground: 'the text',
	background: 'the page',
	'card-foreground': 'the text on cards',
	card: 'cards',
	'popover-foreground': 'the text in popovers',
	popover: 'popovers',
	'primary-foreground': 'the text on buttons',
	primary: 'the brand colour',
	'secondary-foreground': 'the text on the secondary colour',
	secondary: 'the secondary colour',
	'muted-foreground': 'the muted text',
	muted: 'muted surfaces',
	'accent-foreground': 'the text on the accent',
	accent: 'the accent'
};
const plain = (token: Token) => PLAIN[token] ?? token;

type Failure = { text: Token; on: Token; ratio: number };

/** The pairs of one mode that do not reach 4.5 to 1, measured afresh from the tokens. */
function failures(palette: Palette, mode: Mode): Failure[] {
	const sheet = palette[mode];
	return PAIRS.flatMap(([text, on]) => {
		const measured = ratio(sheet[text], sheet[on]);
		return measured < AA ? [{ text, on, ratio: measured }] : [];
	});
}

const readable = (palette: Palette) => MODES.every((mode) => failures(palette, mode).length === 0);

/** The colours that show a palette at a glance: brand colour, page, text, accent, dark brand colour. */
const swatchesOf = (palette: Palette) =>
	[palette.light.primary, palette.light.background, palette.light.foreground, palette.light['chart-2'], palette.dark.primary].map(
		hexOf
	);

function computed(recipe: ColorRecipe): Palette | undefined {
	try {
		return derivePalette(recipe);
	} catch {
		return undefined;
	}
}

// ---------------------------------------------------------------------------------------------
// Ways out: a palette picked from the table, or three put on it

type Wanted = { title: string; reason: string; recipe: ColorRecipe };

const DISTANCES: ColorRecipe['distance'][] = ['close', 'between', 'apart'];
const PLACE: Record<ColorRecipe['distance'], string> = {
	close: 'close to the colours of the category',
	between: 'between fitting in and standing out',
	apart: 'apart from the category'
};
const TITLE: Record<ColorRecipe['distance'], string> = { close: 'nearer the category', between: 'in between', apart: 'apart' };

/** Whether `propose_colors` would accept a proposal now (the order of the steps, for a fresh brand). */
function canPropose(draft: Draft): boolean {
	if (draft.path === 'existing') return true;
	if (missingStrategy(draft).length) return false;
	return STEPS.slice(0, STEPS.indexOf('colors')).every((step) => draft.chosen[step] !== undefined);
}

/** The colours of a palette's neutral, for recipes made here: kept from the chosen one where there is one. */
const baseRecipe = (draft: Draft): Pick<ColorRecipe, 'harmony' | 'neutral' | 'distance'> => {
	const chosen = draft.chosen.colors?.recipe;
	return { harmony: chosen?.harmony ?? 'analogous', neutral: chosen?.neutral ?? 'neutral', distance: chosen?.distance ?? 'between' };
};

/** A recipe with this brand colour, the rest as the chosen palette has it. */
const recipeWith = (draft: Draft, anchor: string): ColorRecipe => ({ ...baseRecipe(draft), anchor: hexOf(anchor) });

type Rival = { name: string; word: string; color: Lch; hex: string };

/** Colour words people write for competitors ("signal red, white"), as a colour each. */
const COLOUR_WORDS: Record<string, string> = {
	red: '#D62828',
	crimson: '#B0123A',
	scarlet: '#E02A1A',
	rust: '#B4472B',
	burgundy: '#7A1F2B',
	maroon: '#7A1F2B',
	orange: '#F28C28',
	amber: '#F5A623',
	gold: '#C9A227',
	golden: '#C9A227',
	yellow: '#F2C80F',
	mustard: '#C9A227',
	lime: '#8BC34A',
	green: '#2E8B57',
	olive: '#6B7A2A',
	moss: '#5E6B3A',
	mint: '#6FCF97',
	teal: '#14827A',
	petrol: '#1B5E6B',
	turquoise: '#30BFBF',
	cyan: '#00B7D4',
	blue: '#2563EB',
	navy: '#1E2A5A',
	indigo: '#4B3FA8',
	violet: '#7C3AED',
	purple: '#7E3AA8',
	lilac: '#B79CD8',
	lavender: '#B79CD8',
	magenta: '#C2187A',
	pink: '#E85A9A',
	brown: '#8B5A2B',
	beige: '#E5D8C0',
	cream: '#F5EEDC',
	black: '#111111',
	white: '#FFFFFF',
	grey: '#888888',
	gray: '#888888',
	silver: '#C0C0C0',
	charcoal: '#333333'
};

/** The competitors' colours from the strategy, each colour on its own. */
function rivals(draft: Draft): Rival[] {
	return (draft.strategy.competitors ?? []).flatMap((competitor) => {
		const text = competitor.colors ?? '';
		const given = [...text.matchAll(/#(?:[0-9a-f]{6}|[0-9a-f]{3})\b/gi)].map((match) => ({ word: match[0], hex: match[0] }));
		const named = (text.toLowerCase().match(/[a-z]+/g) ?? [])
			.filter((word) => word in COLOUR_WORDS)
			.map((word) => ({ word, hex: COLOUR_WORDS[word] }));
		return [...given, ...named].flatMap(({ word, hex: value }) => {
			const color = lch(value);
			return color ? [{ name: competitor.name, word, color, hex: hexOf(value) }] : [];
		});
	});
}

/** The hues the category already uses: the competitors' colours that are colours, not greys. */
const categoryHues = (draft: Draft) => rivals(draft).filter((rival) => rival.color.c >= CHROMATIC).map((rival) => rival.color.h);

const nearestHue = (h: number, hues: number[]) => Math.min(...hues.map((other) => hueGap(h, other)));

/** close, between or apart, measured from the competitors' hues. */
function placeOf(h: number, hues: number[]): ColorRecipe['distance'] {
	const d = nearestHue(h, hues);
	return d < 25 ? 'close' : d < 75 ? 'between' : 'apart';
}

/** A hue at the wanted distance from the category, as near to `from` as that allows. */
function hueFor(target: ColorRecipe['distance'], from: Lch, kept: ColorRecipe['distance'], hues: number[]): number {
	if (!hues.length) {
		// No competitor colours to measure against: the kept option's own distance is the reference.
		const nominal = { close: 0, between: 55, apart: 150 };
		return (((from.h + nominal[target] - nominal[kept]) % 360) + 360) % 360;
	}
	const candidates = Array.from({ length: 72 }, (_, i) => i * 5).filter((h) => placeOf(h, hues) === target);
	const pool = candidates.length ? candidates : Array.from({ length: 72 }, (_, i) => i * 5);
	const score = (h: number) =>
		target === 'apart' ? -nearestHue(h, hues) * 4 + hueGap(h, from.h) : target === 'close' ? hueGap(h, from.h) + nearestHue(h, hues) : hueGap(h, from.h);
	return pool.reduce((best, h) => (score(h) < score(best) ? h : best), pool[0]);
}

/** The anchor of another direction: the same strength and lightness, turned to another hue. */
function turned(from: Lch, h: number): string {
	return hexOf(`oklch(${from.l} ${Math.max(from.c, 0.1)} ${h})`);
}

/**
 * A `propose_colors` call with `kept` as option A and two further directions, so the three
 * differ in their distance to the category as the tool requires. `undefined` if the tool would
 * refuse it now.
 */
function proposal(context: AuditContext, kept: Wanted): FixAction | undefined {
	const { draft } = context;
	if (!canPropose(draft)) return undefined;
	const from = lch(kept.recipe.anchor);
	if (!from) return undefined;
	const hues = categoryHues(draft);
	const keptPlace = hues.length && from.c >= CHROMATIC ? placeOf(from.h, hues) : kept.recipe.distance;
	const against = [...new Set(rivals(draft).map((rival) => rival.name))];
	const others = DISTANCES.filter((distance) => distance !== keptPlace).map((distance) => {
		const anchor = turned(from, hueFor(distance, from, keptPlace, hues));
		const color = lch(anchor)!;
		return {
			title: `${bare(color)[0].toUpperCase()}${bare(color).slice(1)}, ${TITLE[distance]}`,
			reason: `The same strength and lightness as ${hexOf(kept.recipe.anchor)}, turned to ${hueName(color)} to sit ${PLACE[distance]}${against.length ? ` (the category: ${words(against)})` : ''}. A further direction beside option A.`,
			recipe: { ...kept.recipe, anchor, distance }
		};
	});
	const options = [{ ...kept, recipe: { ...kept.recipe, anchor: hexOf(kept.recipe.anchor), distance: keptPlace } }, ...others];
	if (options.some((option) => !computed(option.recipe))) return undefined;
	return {
		tool: 'propose_colors',
		input: {
			options: options.map((option, index) => ({
				label: 'ABC'[index],
				title: option.title,
				reason: option.reason,
				...option.recipe
			}))
		}
	};
}

/** The option on the table that gives this brand colour, picked with `choose`. */
function onTable(draft: Draft, test: (palette: Palette) => boolean): FixAction | undefined {
	const option = draft.options.colors?.find((entry) => test(entry.value));
	return option ? { tool: 'choose', input: { step: 'colors', label: option.label } } : undefined;
}

/** The way to this brand colour: its option on the table, or a proposal with it as A. */
function wayTo(context: AuditContext, wanted: Wanted): FixAction | undefined {
	const anchor = wanted.recipe.anchor;
	return (
		onTable(context.draft, (palette) => readable(palette) && (gap(palette.recipe.anchor, anchor) < SAME * 5 || gap(palette.light.primary, anchor) < SAME * 5)) ??
		proposal(context, wanted)
	);
}

/** What an action does, for the note of an alternative. */
const how = (action: FixAction | undefined) =>
	!action
		? ''
		: action.tool === 'choose'
			? ` It is on the table as option ${action.input.label}.`
			: ' Puts it on the table as option A, beside two further directions, for the person to pick from.';

/**
 * A brand that exists and has its colours decided: its palette is its own, read from its material.
 * A way out for it never computes new palettes (an accent would turn into the brand colour, a
 * deeper shade would replace Klarna's pink); it says what the answer means and leaves it to the person.
 */
export const ownPalette = (draft: Draft) => draft.path === 'existing' && draft.chosen.colors !== undefined;

/**
 * Whether a way out may offer this colour as the brand colour: never a near-black or near-white
 * (Klarna's ink #0B051D is its text, not its brand), and never in place of a decided palette that
 * is the brand's own.
 */
const mayLead = (context: AuditContext, value: string) => {
	const color = lch(value);
	// A tinted ink (#0B051D has some chroma) is still a near-black: lightness decides that, chroma a grey.
	return !ownPalette(context.draft) && !!color && color.c >= CHROMATIC && color.l >= 0.25 && color.l <= 0.95;
};

/** An alternative that makes `anchor` the brand colour. */
function asBrandColour(context: AuditContext, label: string, anchor: string, title: string, note: string): Alternative {
	if (ownPalette(context.draft))
		return {
			label,
			title,
			note: `${note} The palette stays as it was read; only if ${hexOf(anchor)} should really lead the interface, ask for palettes built on it.`,
			swatches: [hexOf(anchor)]
		};
	const recipe = recipeWith(context.draft, anchor);
	const palette = computed(recipe);
	const action = wayTo(context, { title, reason: note, recipe });
	return {
		label,
		title,
		note: `${note}${how(action)}`,
		swatches: palette ? swatchesOf(palette) : [hexOf(anchor)],
		action
	};
}

// ---------------------------------------------------------------------------------------------
// The colours the material shows

type Seen = {
	hex: string;
	color: Lch;
	share: number;
	names: string[];
	/** Stated by the brand (a guideline, a text, a PDF swatch), not only measured. */
	named: boolean;
	roles: string[];
	kinds: SourceKind[];
	evidence: string[];
};

/** Kinds of source whose colours are brand colours. A photo's colours are the photo's. */
const BRAND_KINDS: SourceKind[] = ['website', 'pdf', 'text', 'logo'];

function place(page: string): string {
	try {
		const url = new URL(page);
		return `${url.host}${url.pathname === '/' ? '' : url.pathname}`;
	} catch {
		return page;
	}
}

/** Every colour the material shows, one entry per colour, from the capture and the extracts. */
function seenColours({ captured, extracts }: AuditContext): Seen[] {
	const byHex = new Map<string, Seen>();
	const add = (value: string, entry: Omit<Seen, 'hex' | 'color'>) => {
		const color = lch(value);
		if (!color || !/^#?[0-9a-f]{3,8}$/i.test(value.trim())) return;
		const key = hexOf(value);
		const known = byHex.get(key);
		if (!known) return void byHex.set(key, { hex: key, color, ...entry });
		known.share = Math.max(known.share, entry.share);
		known.named ||= entry.named;
		for (const name of entry.names) if (!known.names.includes(name)) known.names.push(name);
		for (const role of entry.roles) if (!known.roles.includes(role)) known.roles.push(role);
		for (const kind of entry.kinds) if (!known.kinds.includes(kind)) known.kinds.push(kind);
		for (const line of entry.evidence) if (!known.evidence.includes(line) && known.evidence.length < 4) known.evidence.push(line);
	};
	for (const entry of captured?.colors ?? [])
		add(entry.value.hex, {
			share: entry.value.share,
			names: entry.value.name ? [entry.value.name] : [],
			named: entry.source === 'declared' || entry.source === 'both',
			roles: [entry.role],
			kinds: ['website'],
			evidence: entry.evidence.slice(0, 2).map((evidence) => `${place(evidence.page)}: ${evidence.where}`)
		});
	for (const { source, extract } of extracts) {
		if (!BRAND_KINDS.includes(source.kind)) continue;
		for (const seen of extract.colors ?? [])
			add(seen.hex, {
				share: seen.share,
				names: seen.name ? [seen.name] : [],
				named: Boolean(seen.name) || source.kind === 'text' || /named|guideline|declared|swatch/i.test(seen.where),
				roles: [],
				kinds: [source.kind],
				evidence: [`${source.name}: ${seen.where}`]
			});
	}
	return [...byHex.values()];
}

const called = (seen: Seen) => (seen.names.length ? `${seen.names[0]} ${seen.hex}` : seen.hex);

/** How much a colour counts as the brand's: stated, used for buttons and links, or covering area. */
const weight = (seen: Seen) =>
	(seen.named ? 2 : 0) + (seen.roles.includes('primary') ? 1.5 : 0) + (seen.kinds.includes('logo') ? 1 : 0) + Math.min(seen.share * 20, 1);

/** Colours of the material that count as brand colours: colours (not greys), stated, used or seen widely. */
const brandColours = (seen: Seen[]) =>
	seen
		.filter(
			(entry) =>
				entry.color.c >= CHROMATIC &&
				(entry.named ||
					entry.roles.some((role) => ['primary', 'accent', 'brand'].includes(role)) ||
					entry.share >= 0.005 ||
					entry.kinds.some((kind) => kind === 'logo' || kind === 'pdf'))
		)
		.sort((a, b) => weight(b) - weight(a));

const brandOf = (palette: Palette) => [palette.recipe.anchor, palette.light.primary];
const isBrand = (palette: Palette | undefined, value: string, within = HAIR) =>
	Boolean(palette && brandOf(palette).some((brand) => gap(brand, value) < within));

// ---------------------------------------------------------------------------------------------
// The rules

/** Which rule a finding belongs to, from the start of its id. */
const RULE_OF: [string, string][] = [
	['colors-links', 'colors-contrast'],
	['colors-error-text', 'colors-contrast'],
	['colors-error-brand', 'colors-brand'],
	['colors-brand', 'colors-brand']
];

const finding = (
	id: string,
	kind: Finding['kind'],
	severity: Severity,
	fields: Omit<Finding, 'id' | 'rule' | 'area' | 'kind' | 'severity'>
): Finding => {
	const head = id.split(':')[0];
	const rule = RULE_OF.find(([prefix]) => head.startsWith(prefix))?.[1] ?? head;
	return { id, rule, area: 'colors', kind, severity, ...fields };
};

/** The palette as the server would compute it from its own recipe: every pair repaired. */
function repaired(context: AuditContext, palette: Palette): Alternative[] {
	const fixed = computed(palette.recipe);
	if (!fixed || !readable(fixed)) return [];
	const title = 'Repaired by the server';
	const note = `Keeps the brand colour ${hexOf(palette.recipe.anchor)} and the recipe (${palette.recipe.harmony} harmony, ${palette.recipe.neutral} greys) and lets the server move the failing colours until every pair reaches 4.5 to 1.`;
	const action =
		onTable(context.draft, (option) => readable(option) && gap(option.recipe.anchor, palette.recipe.anchor) < HAIR) ??
		proposal(context, { title, reason: note, recipe: palette.recipe });
	return [{ label: 'A', title, note: `${note}${how(action)}`, swatches: swatchesOf(fixed), action }];
}

const contrast: Rule = {
	id: 'colors-contrast',
	area: 'colors',
	check(context) {
		const palette = context.draft.chosen.colors;
		if (!palette) return [];
		const findings: Finding[] = [];
		for (const mode of MODES) {
			const failed = failures(palette, mode);
			const sheet = palette[mode];
			if (failed.length)
				findings.push(
					finding(`colors-contrast:${mode}`, 'wrong', 'blocker', {
						title: `Text cannot be read in ${mode} mode: ${plural(failed.length, 'pair')} below 4.5 to 1`,
						detail: `Below 4.5 to 1: ${failed.map((f) => `${plain(f.text)} on ${plain(f.on)} (${hexOf(sheet[f.text])} on ${hexOf(sheet[f.on])}) is ${f.ratio} to 1`).join('; ')}.`,
						evidence: [`the chosen palette, ${mode} mode`],
						fix: 'Put a repaired palette on the table with propose_colors (the server makes every pair pass) and let the person pick it with choose.',
						todo: `Take the repaired palette: the same brand colour, with every text readable in ${mode} mode.`,
						alternatives: repaired(context, palette)
					})
				);

			// Links and link buttons are the brand colour as text on the page; the palette's maths only promises that in dark mode.
			const links = ratio(sheet.primary, sheet.background);
			const own = ownPalette(context.draft);
			if (links < AA)
				findings.push(
					// For a brand that exists, a light brand colour is the brand (Klarna's pink): the answer is
					// which colour links take, never another brand colour, so it is a remark with that advice.
					finding(`colors-links:${mode}`, 'wrong', own ? 'nice' : 'should', {
						title: `Links in the brand colour are hard to read in ${mode} mode`,
						detail: `The brand colour ${hexOf(sheet.primary)} as text on the page ${hexOf(sheet.background)} is ${links} to 1, below 4.5. Links and link buttons use it.`,
						evidence: [`the chosen palette, ${mode} mode`],
						fix: own
							? 'Set links in the text colour and keep the brand colour for filled buttons and surfaces; accept this finding once that is agreed.'
							: 'Pick a deeper brand colour (propose_colors), or use the text colour for links and keep the brand colour for filled buttons.',
					todo: own
						? 'Set links in the text colour and keep the brand colour for buttons and surfaces.'
						: 'Pick a deeper brand colour, or set links in the text colour and keep the brand colour for buttons.',
						alternatives: own
							? [
									{
										label: 'A',
										title: 'Links in the text colour',
										note: `Links and link buttons take the text colour ${hexOf(sheet.foreground)}, underlined; ${hexOf(sheet.primary)} stays for filled buttons and surfaces, where its own text colour reads.`,
										swatches: [hexOf(sheet.foreground), hexOf(sheet.primary)]
									}
								]
							: deeper(context, palette)
					})
				);

			const error = ratio(sheet.destructive, sheet.background);
			if (error < AA)
				findings.push(
					finding(`colors-error-text:${mode}`, 'wrong', 'should', {
						title: `Error messages are hard to read in ${mode} mode`,
						detail: `The error red ${hexOf(sheet.destructive)} on the page ${hexOf(sheet.background)} is ${error} to 1, below 4.5.`,
						evidence: [`the chosen palette, ${mode} mode`],
						fix: 'Put the palette through the server again with propose_colors; it keeps the error red readable on the page.',
						todo: 'Take the repaired palette, which keeps error messages readable on the page.',
						alternatives: repaired(context, palette)
					})
				);
		}
		return findings;
	}
};

/** The brand colour made deeper until white text on it reads, with the same hue. */
function deeperAnchor(palette: Palette): string | undefined {
	const from = lch(palette.recipe.anchor);
	if (!from || from.c < GREY) return undefined;
	for (let l = from.l; l >= 0.25; l -= 0.005) {
		const anchor = hexOf(`oklch(${l} ${from.c} ${from.h})`);
		// A little above 4.5: the palette's white is tinted, not pure.
		if (ratio('#FFFFFF', anchor) < 4.8) continue;
		const result = computed({ ...palette.recipe, anchor });
		if (result && (lch(result.light['primary-foreground'])?.l ?? 0) > 0.9 && ratio(result.light.primary, result.light.background) >= AA)
			return anchor;
	}
	return undefined;
}

function deeper(context: AuditContext, palette: Palette): Alternative[] {
	// An existing brand's colour is not ours to darken; what goes on it is the question there.
	if (ownPalette(context.draft)) return [];
	const anchor = deeperAnchor(palette);
	if (!anchor) return [];
	return [
		asBrandColour(
			context,
			'A',
			anchor,
			'Deeper brand colour',
			`The same hue, darker (${anchor} instead of ${hexOf(palette.recipe.anchor)}): white text on buttons and links on the page both read.`
		)
	];
}

const brand: Rule = {
	id: 'colors-brand',
	area: 'colors',
	check(context) {
		const palette = context.draft.chosen.colors;
		if (!palette) return [];
		const findings: Finding[] = [];
		const anchor = lch(palette.recipe.anchor);
		const primary = lch(palette.light.primary);
		const muted = lch(palette.light.muted);
		if (!anchor || !primary || !muted) return [];

		// Too grey: a grey anchor, or a primary hardly further from the greys than they are from each other.
		const greyTwin = `oklch(${primary.l} ${muted.c} ${muted.h})`;
		const fromGreys = gap(palette.light.primary, greyTwin);
		const own = ownPalette(context.draft);
		const candidates = brandColours(seenColours(context)).filter((seen) => !isBrand(palette, seen.hex)).slice(0, 2);
		// A brand that exists and shows no colour of its own is black and white on purpose (Prufrock):
		// nothing to say. If its material does show a colour, that is worth a remark.
		if ((anchor.c < GREY || fromGreys < NOT_GREY) && !(own && !candidates.length)) {
			const stronger = anchor.c >= GREY && !own ? hexOf(`oklch(${anchor.l} ${Math.max(anchor.c * 2.2, 0.11)} ${anchor.h})`) : undefined;
			findings.push(
				finding('colors-brand-grey', 'unclear', own ? 'nice' : 'should', {
					title: anchor.c < GREY ? 'The brand colour is a grey' : 'The brand colour is hard to tell from the greys',
					detail:
						anchor.c < GREY
							? `${hexOf(palette.recipe.anchor)} has no hue of its own, so buttons, links and focus rings are black or grey and the accent and chart colours are steps of grey. That is right for a black-and-white brand and wrong for one that has a colour.`
							: `The brand colour ${hexOf(palette.light.primary)} is only ${fromGreys.toFixed(3)} away from a grey of the same lightness (it needs at least ${NOT_GREY}): next to the borders and muted surfaces, buttons hardly read as the brand.`,
					evidence: ['the chosen palette, light mode'],
					fix: 'Ask the person whether the brand is meant to be greyscale. If so, accept this finding (accept_finding); if not, propose palettes with a real colour as the anchor (propose_colors).',
					todo: own ? 'Say whether the brand is black and white on purpose, or whether one of the colours its material shows should lead.' : 'Say whether the brand is meant to be black and white; if not, pick a brand colour with a real hue.',
					alternatives: [
						{
							label: 'A',
							title: 'Greyscale on purpose',
							note: 'The brand works in black, white and greys; keep the palette and accept this finding.'
						},
						...(stronger
							? [asBrandColour(context, 'B', stronger, 'Stronger brand colour', `The same hue with more colour (${stronger}), so it stands apart from the greys.`)]
							: []),
						...candidates.filter((seen) => mayLead(context, seen.hex)).map((seen, index) =>
							asBrandColour(
								context,
								'BC'[index + (stronger ? 1 : 0)] ?? 'C',
								seen.hex,
								`${called(seen)} from the material`,
								`The material shows ${hueName(seen.color)} ${seen.hex}${seen.evidence[0] ? ` (${seen.evidence[0]})` : ''}; make it the brand colour.`
							)
						)
					].slice(0, 3)
				})
			);
		}

		// Too light: white text does not read on the brand colour, so the server put dark text on it.
		// For a brand that exists, the light colour is the brand's own and dark text on it is how it is worn.
		if (ratio('#FFFFFF', palette.light.primary) < AA && anchor.c >= GREY && !own)
			findings.push(
				finding('colors-brand-light', 'unclear', 'nice', {
					title: 'The brand colour is too light for white text',
					detail: `White on ${hexOf(palette.light.primary)} is ${ratio('#FFFFFF', palette.light.primary)} to 1, so buttons carry dark text (${hexOf(palette.light['primary-foreground'])}). That works, and it is a look: a light, loud button instead of a solid one.`,
					evidence: ['the chosen palette, light mode'],
					fix: 'Show the person a button in the brand colour. If dark text is right, accept this finding; if white text is wanted, propose a deeper brand colour with propose_colors.',
					todo: 'Look at a button in the brand colour: keep the dark text on it, or pick a deeper brand colour for white text.',
					alternatives: deeper(context, palette)
				})
			);

		for (const mode of MODES) {
			const sheet = palette[mode];
			const apart = gap(sheet.primary, sheet.background);
			if (apart < VISIBLE)
				findings.push(
					finding(`colors-brand-faint:${mode}`, 'wrong', 'should', {
						title: `Buttons in the brand colour hardly stand out from the page in ${mode} mode`,
						detail: `The brand colour ${hexOf(sheet.primary)} is ${apart.toFixed(3)} from the page ${hexOf(sheet.background)}; a filled button needs at least ${VISIBLE}, the difference a border line has.`,
						evidence: [`the chosen palette, ${mode} mode`],
						fix: 'Put a repaired palette on the table with propose_colors and let the person pick it.',
						todo: `Take the repaired palette, in which buttons stand out from the page in ${mode} mode.`,
						alternatives: repaired(context, palette)
					})
				);
		}

		const close = MODES.filter((mode) => gap(palette[mode].primary, palette[mode].destructive) < DISTINCT);
		if (close.length)
			findings.push(
				finding('colors-error-brand', 'wrong', 'should', {
					title: 'Errors look like the brand colour',
					detail: `The error red and the brand colour are too alike in ${words(close.map((mode) => `${mode} mode`))} (${close.map((mode) => `${hexOf(palette[mode].destructive)} and ${hexOf(palette[mode].primary)}`).join('; ')}): a warning and a button cannot be told apart.`,
					evidence: close.map((mode) => `the chosen palette, ${mode} mode`),
					fix: 'Put the palette through the server again with propose_colors; it moves the error red away from the brand colour.',
					todo: 'Take the repaired palette, in which errors no longer look like the brand colour.',
					alternatives: repaired(context, palette)
				})
			);
		return findings;
	}
};

const near: Rule = {
	id: 'colors-near',
	area: 'colors',
	check(context) {
		const seen = seenColours(context).filter((entry) => entry.color.c >= CHROMATIC);
		const palette = context.draft.chosen.colors;
		// A pair the capture already asks about (guideline against site) is that finding's, not this one's.
		const asked = (context.captured?.conflicts ?? [])
			.filter((conflict) => conflict.topic === 'colour')
			.map((conflict) => `${conflict.declared ?? ''} ${conflict.observed ?? ''}`.toUpperCase());
		const findings: Finding[] = [];
		for (let i = 0; i < seen.length; i++)
			for (let j = i + 1; j < seen.length; j++) {
				const [a, b] = [seen[i], seen[j]].sort((x, y) => weight(y) - weight(x));
				const apart = gap(a.hex, b.hex);
				if (apart < SAME || apart >= HAIR) continue;
				if (asked.some((line) => line.includes(a.hex) && line.includes(b.hex))) continue;
				// The palette is built on one of the two and a person picked it: the question is answered.
				// A palette read from the material only shows which one the site uses most, so it still asks.
				// The person said the two are one (set_colors merge): answered.
				if (palette?.roles?.merged.some((pair) => [pair.from, pair.into].includes(a.hex) && [pair.from, pair.into].includes(b.hex))) continue;
				const settled = Boolean(palette) && [a, b].some((entry) => isBrand(palette, entry.hex, SAME * 2));
				if (settled && context.draft.origins?.colors?.from !== 'captured') continue;
				const matters =
					(isBrand(palette, a.hex) || isBrand(palette, b.hex) || [a, b].some((entry) => entry.named || entry.roles.includes('primary') || entry.share >= 0.01));
				const pick = (entry: Seen, label: string): Alternative => {
					const other = entry === a ? b : a;
					// Recording the answer folds the other colour into this one, and the question is settled.
					const merge = palette ? { tool: 'set_colors', input: { merge: [{ from: other.hex, into: entry.hex }] } } : undefined;
					if (palette && isBrand(palette, entry.hex, SAME * 2))
						return { label, title: `It is ${called(entry)}`, note: `The palette already uses it; ${other.hex} is recorded as drift of it.`, swatches: [entry.hex, other.hex], action: merge };
					// An existing brand's palette stays as read: the answer only says which hex is the colour.
					if (ownPalette(context.draft))
						return {
							label,
							title: `It is ${called(entry)}`,
							note: `${entry.hex} is the one meant and ${other.hex} is drift: recorded as one colour, ${other.hex} folded into ${entry.hex}.${isBrand(palette, other.hex, SAME * 2) ? ` The palette is built on ${other.hex}; to move it to ${entry.hex}, ask for palettes built on it.` : ''}`,
							swatches: [entry.hex, other.hex],
							action: { tool: 'set_colors', input: { merge: [{ from: other.hex, into: entry.hex }] } }
						};
					return asBrandColour(
						context,
						label,
						entry.hex,
						`It is ${called(entry)}`,
						`${entry.hex} is the one meant${entry.evidence[0] ? ` (as in ${entry.evidence[0]})` : ''}; build the palette on it.`
					);
				};
				findings.push(
					finding(`colors-near:${[a.hex, b.hex].map((value) => value.slice(1).toLowerCase()).sort().join('-')}`, 'unclear', matters ? 'should' : 'nice', {
						title: `Two ${bare(a.color)}s a hair apart: ${a.hex} and ${b.hex}`,
						detail: `${called(a)} and ${called(b)} differ by ${apart.toFixed(3)}, too little to be two colours on purpose and enough to show side by side. One of them is meant.`,
						evidence: [...a.evidence.slice(0, 2), ...b.evidence.slice(0, 2)],
						fix: 'Ask the person which one is the brand colour (the guideline usually knows). If the palette has the wrong one, put palettes with the right one on the table with propose_colors.',
						todo: `Say which of the two is the colour meant: ${a.hex} or ${b.hex}.`,
						alternatives: [pick(a, 'A'), pick(b, 'B')]
					})
				);
			}
		return findings;
	}
};

const count: Rule = {
	id: 'colors-count',
	area: 'colors',
	check(context) {
		// One entry per colour a person would name: colours closer than ONE_COLOUR count once.
		const groups: Seen[][] = [];
		for (const seen of brandColours(seenColours(context))) {
			const group = groups.find((members) => gap(members[0].hex, seen.hex) < ONE_COLOUR);
			if (group) group.push(seen);
			else groups.push([seen]);
		}
		if (groups.length <= MOST) return [];
		const leads = groups.map((members) => members[0]);
		const palette = context.draft.chosen.colors;
		// A brand that exists with its palette decided: one colour already leads; the question is only
		// what the others are for, and the answer changes nothing in the palette.
		// The person named the colour that leads (set_colors): the question is answered.
		if (palette?.roles?.lead) return [];
		if (palette && ownPalette(context.draft)) {
			const lead = hexOf(palette.light.primary);
			const others = leads.filter((seen) => !isBrand(palette, seen.hex, ONE_COLOUR));
			return [
				finding('colors-count', 'unclear', 'nice', {
					title: `The material shows ${others.length} more colours besides the brand colour`,
					detail: `The palette is built on ${lead}. Also seen: ${others.map((seen) => `${hueName(seen.color)} ${called(seen)}`).join(', ')}. The theme has one brand colour and works out its accent and chart colours from it, so these stay outside it unless the brand says what each is for.`,
					evidence: others.flatMap((seen) => seen.evidence.slice(0, 1)),
					fix: 'Ask the person what the other colours are for (illustration, campaigns, a product line, nothing any more) and record the answer with set_colors (lead and accents).',
					todo: 'Say what the other colours are for: illustration, campaigns, a product line, or nothing any more.',
					alternatives: [
						{
							label: 'A',
							title: `${lead} leads, the others are accents`,
							note: 'The palette stays as it is; the other colours are recorded as accents for illustration, charts and campaigns, outside the interface.',
							swatches: [lead, ...others.slice(0, 3).map((seen) => seen.hex)],
							action: { tool: 'set_colors', input: { lead, accents: others.map((seen) => seen.hex) } }
						},
						{
							label: 'B',
							title: 'The others are no longer in use',
							note: `They are left over from earlier work and the brand drops them; ${lead} is recorded as the colour that leads, with no accents.`,
							swatches: others.slice(0, 4).map((seen) => seen.hex),
							action: { tool: 'set_colors', input: { lead, accents: [] } }
						}
					]
				})
			];
		}
		return [
			finding('colors-count', 'unclear', 'should', {
				title: `The material uses ${groups.length} brand colours; a design system holds about ${MOST}`,
				detail: `Seen: ${leads.map((seen) => `${hueName(seen.color)} ${called(seen)}`).join(', ')}. The theme carries one brand colour (buttons, links, focus) and works out its accent and chart colours from it, so the others have no place unless the brand says what each is for.`,
				evidence: leads.flatMap((seen) => seen.evidence.slice(0, 1)),
				fix: 'Ask the person which colour leads and what the others are for (campaigns, a product line, nothing any more). Build the palette on the lead with propose_colors.',
				todo: 'Say which colour leads and what the others are for.',
				alternatives: leads
					.slice(0, 3)
					.map((seen, index) =>
						asBrandColour(
							context,
							'ABC'[index],
							seen.hex,
							`Lead with ${called(seen)}`,
							`Make ${seen.hex} the brand colour; the palette's accent and chart colours follow from it, and the other colours stay out of the system.`
						)
					)
			})
		];
	}
};

const HEXES = /#[0-9a-f]{6}\b/gi;
const hexesIn = (text = '') => [...text.matchAll(HEXES)].map((match) => match[0].toUpperCase());

const conflicts: Rule = {
	id: 'colors-conflict',
	area: 'colors',
	check(context) {
		const palette = context.draft.chosen.colors;
		const related = (conflict: Conflict) =>
			(context.captured?.colors ?? []).filter((entry) => conflict.related.includes(entry.id));
		return (context.captured?.conflicts ?? [])
			.filter((conflict) => conflict.topic === 'colour')
			.map((conflict) => {
				const declared = hexesIn(conflict.declared);
				const observed = hexesIn(conflict.observed);
				const evidence = conflict.evidence.map((item) => `${place(item.page)}: ${item.where}`);
				const id = `colors-conflict:${conflict.id}`;
				// The guideline names one colour and the site renders another: which is it?
				if (declared.length === 1 && observed.length === 1) {
					const [guide, site] = [declared[0], observed[0]];
					const aboutBrand =
						!palette ||
						isBrand(palette, guide, 0.07) ||
						isBrand(palette, site, 0.07) ||
						related(conflict).some((entry) => entry.role === 'primary');
					const settled = palette && (isBrand(palette, guide, SAME * 2) || isBrand(palette, site, SAME * 2));
					const pick = (value: string, label: string, title: string, note: string): Alternative =>
						aboutBrand && mayLead(context, value) && !(palette && isBrand(palette, value, SAME * 2))
							? asBrandColour(context, label, value, title, note)
							: { label, title, note: palette && isBrand(palette, value, SAME * 2) ? `${note} The palette already uses it.` : note, swatches: [value] };
					return finding(id, 'unclear', settled ? 'nice' : 'should', {
						title: 'The guideline and the site disagree on a colour',
						detail: `${conflict.question}${settled ? ` The palette uses ${isBrand(palette, guide, SAME * 2) ? guide : site}; if that is the answer, accept this finding.` : ''}`,
						evidence,
						fix: 'Ask the person which one is right; the guideline usually wins. If the palette should change, put palettes with that colour on the table with propose_colors.',
						todo: 'Say which is right, the guideline or the site; the guideline usually wins.',
						alternatives: [
							pick(guide, 'A', `As the guideline says: ${guide}`, 'The guideline is the brand as it is meant; the site drifted.'),
							pick(site, 'B', `As the site shows: ${site}`, 'The site is the brand as people see it; the guideline is out of date.')
						]
					});
				}
				// The guideline names colours the site never shows.
				if (declared.length && !observed.length)
					return finding(id, 'unclear', 'nice', {
						title: 'The guideline names colours the site does not use',
						detail: conflict.question,
						evidence,
						fix: 'Ask the person whether these colours are still part of the brand. Accept this finding with the answer; a colour that is in use can become the brand colour with propose_colors.',
						todo: 'Say whether these colours are still part of the brand, or reserved for campaigns, or no longer in use.',
						alternatives: [
							{ label: 'A', title: 'Reserved for campaigns', note: 'Part of the brand, but not of the interface: leave them out of the palette.', swatches: declared },
							{ label: 'B', title: 'No longer in use', note: 'Drop them; the guideline is older than the site.', swatches: declared }
						]
					});
				// The site shows a colour the guideline does not name.
				const value = observed[0];
				const isPrimary = related(conflict).some((entry) => entry.role === 'primary');
				return finding(id, 'unclear', isPrimary && !isBrand(palette, value ?? '') ? 'should' : 'nice', {
					title: 'The site uses a colour the guideline does not list',
					detail: conflict.question,
					evidence,
					fix: 'Ask the person whether it belongs to the brand. If it leads, build the palette on it with propose_colors; otherwise accept this finding.',
					todo: 'Say whether this colour belongs to the brand, or was one page or campaign.',
					alternatives: value
						? [
								{ label: 'A', title: 'Leave it out', note: 'A colour of one page or campaign, not of the brand.', swatches: [value] },
								...(isPrimary && !isBrand(palette, value) && mayLead(context, value)
									? [asBrandColour(context, 'B', value, `Make ${value} the brand colour`, 'The site uses it for buttons and links, so it already acts as the brand colour.')]
									: [])
							]
						: undefined
				});
			});
	}
};

const named: Rule = {
	id: 'colors-named',
	area: 'colors',
	check(context) {
		const palette = context.draft.chosen.colors;
		if (!palette) return [];
		const tokens = [palette.recipe.anchor, ...Object.values(palette.light), ...Object.values(palette.dark)];
		const missing = seenColours(context)
			.filter((seen) => seen.named)
			.map((seen) => ({ seen, nearest: Math.min(...tokens.map((token) => gap(token, seen.hex))) }))
			.filter(({ nearest }) => nearest >= IN_PALETTE);
		if (!missing.length) return [];
		const colours = missing.filter(({ seen }) => seen.color.c >= CHROMATIC);
		// A person picked a palette built on one of the named colours: the lead is settled, and the
		// theme has no place for the others (campaign, product line). A remark then; for a palette read
		// from the material, a guideline colour left out is still worth asking about.
		const leads =
			context.draft.origins?.colors?.from !== 'captured' &&
			seenColours(context).some((seen) => seen.named && seen.color.c >= CHROMATIC && isBrand(palette, seen.hex));
		return [
			finding('colors-named', 'unclear', colours.length && !leads ? 'should' : 'nice', {
				title: `${plural(missing.length, 'colour')} the material names ${missing.length === 1 ? 'is' : 'are'} not in the palette`,
				detail: `${missing.map(({ seen, nearest }) => `${called(seen)} (nearest colour of the palette is ${nearest.toFixed(3)} away)`).join('; ')}.${colours.length < missing.length ? ' A named page or text colour can only be matched closely: the palette works out its greys from the grey temperature.' : ''}`,
				evidence: missing.flatMap(({ seen }) => seen.evidence.slice(0, 1)),
				fix: 'Ask the person whether these colours belong in the system. To build on one, propose palettes with it as the anchor (propose_colors); to leave them out, accept this finding.',
				todo: context.draft.path === 'existing' ? 'Say whether these colours belong in the design system, or stay outside it.' : 'Say whether these colours should be in the palette, or stay out of it.',
				alternatives: [
					{ label: 'A', title: 'Leave them out', note: 'Keep the palette; the named colours are not part of the interface.' },
					...colours
						.filter(({ seen }) => mayLead(context, seen.hex))
						.slice(0, 2)
						.map(({ seen }, index) =>
							asBrandColour(context, 'BC'[index], seen.hex, `Build on ${called(seen)}`, `Make the named colour ${seen.hex} the brand colour.`)
						)
				]
			})
		];
	}
};

const competitor: Rule = {
	id: 'colors-competitor',
	area: 'colors',
	check(context) {
		const { draft } = context;
		const palette = draft.chosen.colors;
		// A brand that exists is not told to change its colour because a competitor wears a similar one.
		if (!palette || draft.path === 'existing') return [];
		const primary = lch(palette.light.primary);
		if (!primary || primary.c < CHROMATIC) return [];
		const close = rivals(draft).filter(
			(rival) =>
				rival.color.c >= CHROMATIC &&
				(rival.word.startsWith('#') ? gap(rival.hex, palette.light.primary) < 0.1 : hueGap(rival.color.h, primary.h) < NEAR_HUE)
		);
		if (!close.length) return [];
		const recorded = palette.recipe.distance;
		const captured = draft.origins?.colors?.from === 'captured';
		// Fitting in was the plan for a "close" palette, and an existing brand's colour is its own: then it is a remark.
		const meant = recorded === 'close' || captured;
		const names = [...new Set(close.map((rival) => rival.name))];
		const action = proposal(context, { title: draft.reasons.colors?.title ?? 'As it is', reason: draft.reasons.colors?.reason ?? 'The palette as chosen.', recipe: palette.recipe });
		const options = (action?.input.options ?? []) as (ColorRecipe & { label: string; title: string })[];
		return [
			finding('colors-competitor', meant ? 'unclear' : 'wrong', meant ? 'nice' : 'should', {
				title: `The brand colour sits on ${words(names)}'s colours`,
				detail: `The brand colour ${hexOf(palette.light.primary)} is ${hueName(primary)}, like ${words(close.map((rival) => `${rival.name}'s ${rival.word}`))}.${recorded === 'close' ? ' The palette was proposed as close to the category, so this may be the plan.' : ` The palette was proposed as "${recorded}", which this contradicts.`}${captured ? ' It is the brand\'s own colour, read from its material.' : ''}`,
				evidence: close.map((rival) => `strategy, competitor ${rival.name}: ${rival.word}`),
				fix: 'Show the person the brand colour beside the competitors. To stand apart, put palettes further from the category on the table with propose_colors.',
				todo: 'Look at the brand colour beside the competitors: keep it close to them on purpose, or pick one further away.',
				alternatives: [
					{ label: 'A', title: 'Keep it', note: 'Close to the category on purpose: accept this finding.', swatches: [...new Set([hexOf(palette.light.primary), ...close.map((rival) => rival.hex)])].slice(0, 4) },
					...options.slice(1).map((option, index) => {
						const result = computed(option);
						return {
							label: 'BC'[index],
							title: option.title,
							note: `A brand colour ${PLACE[option.distance]}: ${option.anchor}. Puts it on the table as option ${option.label}, beside the current palette as A and one more direction, for the person to pick from.`,
							swatches: result ? swatchesOf(result) : [option.anchor],
							action
						};
					})
				]
			})
		];
	}
};

/** The share of the measured page ground and surfaces that must be dark for a site to count as dark throughout. */
const DARK_THROUGHOUT = 0.7;

const darkSite: Rule = {
	id: 'colors-dark-site',
	area: 'colors',
	check({ draft, captured }) {
		const palette = draft.chosen.colors;
		if (!palette || !captured) return [];
		const page = captured.colors.filter((entry) => entry.role === 'background').sort((a, b) => b.value.share - a.value.share)[0];
		const seen = page && lch(page.value.hex);
		const light = lch(palette.light.background);
		// The site is dark throughout, while the kit and the exports open in light mode. One dark band
		// (Ritter Sport's 54% navy section between white ones) is not a dark site: the page ground and the
		// surfaces on it together must be dark over most of what was seen.
		const grounds = captured.colors.filter((entry) => entry.role === 'background' || entry.role === 'surface');
		const darkShare = grounds.filter((entry) => (lch(entry.value.hex)?.l ?? 1) <= 0.35).reduce((sum, entry) => sum + entry.value.share, 0);
		const lightShare = grounds.filter((entry) => (lch(entry.value.hex)?.l ?? 0) > 0.35).reduce((sum, entry) => sum + entry.value.share, 0);
		if (!seen || !light || seen.l > 0.35 || light.l < 0.6 || palette.ownMode) return [];
		if (darkShare < DARK_THROUGHOUT || lightShare > 0.05) return [];
		const site = place(captured.meta.url);
		return [
			finding('colors-dark-site', 'unclear', 'should', {
				title: 'The site is dark, but the kit opens in light mode',
				detail: `${Math.round(darkShare * 100)}% of what was measured on ${site} is dark ground (the page ${hexOf(page.value.hex)} and the surfaces on it); the palette's light mode (page ${hexOf(palette.light.background)}) is what the kit, the components and the exports show first. The dark mode (page ${hexOf(palette.dark.background)}) is the one that looks like the brand.`,
				evidence: page.evidence.slice(0, 2).map((evidence) => `${place(evidence.page)}: ${evidence.where}`),
				fix: 'Ask the person whether the brand is dark first, and record the answer with set_colors (own_mode).',
				todo: 'Say whether the brand is dark first, so its pages open in the mode it lives in.',
				alternatives: [
					{
						label: 'A',
						title: 'Dark first',
						note: "The brand lives on dark ground: its pages open in dark mode.",
						swatches: [hexOf(palette.dark.background), hexOf(palette.dark.primary)],
						action: { tool: 'set_colors', input: { own_mode: 'dark' } }
					},
					{
						label: 'B',
						title: 'Light is fine',
						note: 'The site is dark, but the brand works on light ground too: its pages open in light mode.',
						swatches: [hexOf(palette.light.background), hexOf(palette.light.primary)],
						action: { tool: 'set_colors', input: { own_mode: 'light' } }
					}
				]
			})
		];
	}
};

export const rules: Rule[] = [contrast, brand, near, count, conflicts, named, competitor, darkSite];
