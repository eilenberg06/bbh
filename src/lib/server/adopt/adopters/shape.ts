import { converter, formatRgb, parse } from 'culori';
import type { Brand, Entry, MotionValue } from '#lib/brand-json.ts';
import { CONFIDENT, type Motion, type Origin, type Roundness, type Surface } from '#lib/brand.ts';
import type { Source } from '#lib/intake.ts';
import { MOTIONS, ROUNDNESS, SURFACES } from '#lib/presets.ts';
import type { Adopter, Evidence, Reading } from '../index.ts';

/**
 * Roundness, surface and motion as the brand's own material measured them: corner radii of cards
 * and buttons, borders and shadows, transition durations and easings. Each becomes a value with
 * `id: 'captured'` (not a preset), and where the material disagrees with itself the nearest
 * presets come along as alternatives.
 *
 * The shadcn theme has one `--radius` and derives every corner from it (`src/app.css`: sm 0.6, md
 * 0.8, lg 1, xl 1.4, 2xl 1.8 times the radius), and its Card is drawn `rounded-xl`, its Button
 * and Input `rounded-md`. So a measured radius is placed on the step its element uses, and the
 * radius is the one that puts most of what was seen where it was seen. Cards weigh most: they are
 * the largest rounded surfaces and fix the character of a page. A pill button cannot be a step of
 * a scale that also holds a 20 px card; it is reported as lost, with the class that brings it back.
 *
 * Everything measured is rebuilt from numbers before it is stored, never copied as text: these
 * values end up in style attributes and in exported CSS.
 */

/** How much each kind of measurement counts. Cards weigh most, then the main button; a corner seen somewhere else counts a little. */
const SITE_WEIGHT = { card: 4, primary: 2.5, button: 1, other: 1, file: 0.5 };

/** How far apart two measurements are, relative to the larger; small values count as at least 4 px so 1 px against 2 px is not "twice". */
const apart = (a: number, b: number) => Math.abs(a - b) / Math.max(a, b, 4);

/** Two measurements closer than this are the same thing seen twice. */
const AGREE = 0.2;

const clamp = (n: number, low: number, high: number) => Math.min(high, Math.max(low, n));
const round = (n: number, digits = 2) => Number(n.toFixed(digits));
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

const countOf = (entry: Entry<unknown>) => entry.evidence.reduce((n, seen) => n + (seen.count ?? 1), 0) || 1;
const pagesOf = (entry: Entry<unknown>) => new Set(entry.evidence.map((seen) => seen.page)).size;
const isDeclared = (entry: Entry<unknown>) => entry.source === 'declared' || entry.source === 'both';

/** Where the captured site is, for titles: its source's name (the host). */
const siteName = (evidence: Evidence) => evidence.captured?.source.name ?? 'the site';

/** The extracts that are not the captured website itself (that one is read from its `brand.json`). */
const otherExtracts = (evidence: Evidence) =>
	evidence.extracts.filter(({ source }) => source.id !== evidence.captured?.source.id);

function originOf(sources: Source[], confidence: number, note: string): Origin {
	return { from: 'captured', sources: [...new Set(sources.map((source) => source.id))], confidence: round(clamp(confidence, 0.2, 0.95)), note };
}

// ------------------------------------------------------------------ roundness

/** A radius in words, for a title: "Small corners, 6 px". */
function cornersTitle(px: number, pills: boolean): string {
	const size = Math.round(px);
	const words = size <= 0 ? 'Square corners' : size <= 4 ? `Small corners, ${size} px` : size <= 10 ? `Medium corners, ${size} px` : `Round corners, ${size} px`;
	return `${words}${pills ? ', pill buttons' : ''}`;
}

/** The steps of the radius scale, as in `src/app.css` and the theme exports. */
export const RADIUS_STEPS = [
	{ step: 'sm', factor: 0.6 },
	{ step: 'md', factor: 0.8 },
	{ step: 'lg', factor: 1 },
	{ step: 'xl', factor: 1.4 },
	{ step: '2xl', factor: 1.8 }
] as const;
type RadiusStep = (typeof RADIUS_STEPS)[number]['step'];
const factorOf = (step: RadiusStep) => RADIUS_STEPS.find((entry) => entry.step === step)!.factor;

/** One rounded thing that was measured. `step` is fixed for elements whose shadcn component has one. */
export type Corner = { px: number; weight: number; confidence: number; what: string; step?: RadiusStep; declared?: boolean; pages: number };
export type Pill = { what: string; weight: number; confidence: number };

/** A radius that large, or half the element's height and more, is a pill. */
const isPill = (radius: number, height?: number) => radius >= 999 || (height !== undefined && height > 0 && radius >= height / 2 - 0.5);

/** The rounded things the material shows: corners with a size, and pills. */
export function cornersOf(evidence: Evidence): { corners: Corner[]; pills: Pill[]; sources: Source[] } {
	const corners: Corner[] = [];
	const pills: Pill[] = [];
	const sources: Source[] = [];
	const brand = evidence.captured?.brand;
	if (brand) {
		const seen = new Set<number>();
		const card = isCard(brand) ? brand.components.card : null;
		if (card && Number.isFinite(card.value.radius)) {
			seen.add(card.value.radius);
			if (isPill(card.value.radius)) pills.push({ what: 'cards', weight: SITE_WEIGHT.card, confidence: card.confidence });
			else
				corners.push({ px: card.value.radius, weight: SITE_WEIGHT.card, confidence: card.confidence, what: 'cards', step: 'xl', pages: pagesOf(card) });
		}
		for (const button of brand.components.buttons) {
			const { radius, height } = button.value;
			if (!Number.isFinite(radius)) continue;
			seen.add(radius);
			const weight = /primary/.test(button.role) ? SITE_WEIGHT.primary : SITE_WEIGHT.button;
			const what = /primary/.test(button.role) ? 'buttons' : 'secondary buttons';
			if (isPill(radius, height)) pills.push({ what, weight, confidence: button.confidence });
			else corners.push({ px: radius, weight, confidence: button.confidence, what, step: 'md', pages: pagesOf(button) });
		}
		// Every kind of button a pill: one finding ("buttons"), not one per kind of button.
		const buttonPills = pills.filter((pill) => /button/.test(pill.what));
		if (buttonPills.length > 1 && buttonPills.length === brand.components.buttons.length) {
			pills.splice(0, pills.length, ...pills.filter((pill) => !buttonPills.includes(pill)), {
				what: 'buttons',
				weight: buttonPills.reduce((sum, pill) => sum + pill.weight, 0),
				confidence: Math.max(...buttonPills.map((pill) => pill.confidence))
			});
		}
		for (const entry of brand.shape.radii) {
			const px = entry.value.px;
			// The same elements as a card or button above, measured once more as a plain corner.
			if (!Number.isFinite(px) || seen.has(px)) continue;
			if (isPill(px) || entry.role === 'pill') {
				if (!pills.length) pills.push({ what: 'pill-shaped parts', weight: SITE_WEIGHT.other, confidence: entry.confidence });
				continue;
			}
			const declared = isDeclared(entry);
			corners.push({
				px,
				weight: SITE_WEIGHT.other * (declared ? 2 : 1),
				confidence: entry.confidence,
				what: declared ? 'the guideline' : 'other parts',
				declared,
				pages: pagesOf(entry)
			});
		}
		if (corners.length || pills.length) sources.push(evidence.captured!.source);
	}
	for (const { source, extract } of otherExtracts(evidence)) {
		const radii = (extract.radii ?? []).filter(Number.isFinite);
		radii.forEach((px, i) => {
			if (isPill(px)) pills.push({ what: `pill-shaped parts in ${source.name}`, weight: SITE_WEIGHT.file / (i + 1), confidence: 0.5 });
			else corners.push({ px, weight: SITE_WEIGHT.file / (i + 1), confidence: 0.5, what: source.name, pages: 1 });
		});
		if (radii.length) sources.push(source);
	}
	return { corners, pills, sources };
}

/**
 * Whether the capture's "card" is one. A square block with no line and no shadow is a section of
 * the page (a white panel on a cream page), not a card: taking its 0 px for the cards' corners made
 * telli square although its cards are rounded.
 */
function isCard(brand: Brand): boolean {
	const card = brand.components.card?.value;
	if (!card) return false;
	const lined = card.borderWidth > 0 && Boolean(card.borderColor);
	const shadow = (parseShadow(card.shadow) ?? []).some((layer) => !isEmpty(layer));
	return card.radius > 1 || lined || shadow;
}

/** Pill buttons, kept as their own radius: shadcn's scale cannot make a pill and a 12 px card at once. */
const PILL = '9999px';

type Placed = { corner: Corner; step: RadiusStep; off: number; px: number };

/**
 * Whether a corner sits where the scale puts it. Within 2 px it does, however small the corner:
 * a site with 8 px cards and 6 px buttons is consistent, and its buttons drawn at 4.6 px on a
 * scale whose cards are 8 px would look the same; the scale's fixed steps cannot do better.
 */
const onScale = (placed: Placed) => placed.off <= AGREE || placed.px <= 2;

/** The step a corner sits on for a radius, and how far off it is. */
function place(corner: Corner, radius: number): Placed {
	const steps = corner.step ? [corner.step] : RADIUS_STEPS.map((entry) => entry.step);
	let best: Placed | undefined;
	for (const step of steps) {
		const off = apart(corner.px, radius * factorOf(step));
		if (!best || off < best.off) best = { corner, step, off, px: Math.abs(corner.px - radius * factorOf(step)) };
	}
	return best!;
}

/**
 * The one radius that explains the measured corners best: every corner is placed on its step
 * (fixed for cards and buttons, the nearest one for anything else) and the weighted distance is
 * kept as small as possible. A corner without a fixed step is a little more likely to be the base
 * (`lg`) than another step, which settles the case where several radii would explain it equally.
 */
export function fitRadius(corners: Corner[]): { px: number; placed: Placed[] } {
	if (corners.every((corner) => corner.px <= 1)) return { px: 0, placed: corners.map((corner) => place(corner, 0)) };
	const candidates = new Set<number>();
	for (const corner of corners) {
		if (corner.px <= 1) continue;
		for (const { step, factor } of RADIUS_STEPS) if (!corner.step || corner.step === step) candidates.add(corner.px / factor);
	}
	let best = { px: 0, score: Infinity };
	for (const px of candidates) {
		if (px > 48) continue;
		const score = corners.reduce((sum, corner) => {
			const placed = place(corner, px);
			return sum + corner.weight * (placed.off + (!corner.step && placed.step !== 'lg' ? 0.02 : 0));
		}, 0);
		if (score < best.score - 1e-9) best = { px, score };
	}
	if (!Number.isFinite(best.score)) best.px = 16;
	return { px: best.px, placed: corners.map((corner) => place(corner, best.px)) };
}

/** px to the theme's rem, in steps of 0.025rem (0.4 px), which every measured corner survives. */
export const toRem = (px: number) => `${round(Math.round((px / 16) * 40) / 40, 3)}rem`;
const remToPx = (radius: string) => parseFloat(radius) * (radius.trim().endsWith('px') ? 1 : 16);

const nearestRoundness = (px: number, not?: number) =>
	[...ROUNDNESS]
		.filter((preset) => not === undefined || Math.abs(remToPx(preset.radius) - not) > 0.5)
		.sort((a, b) => Math.abs(remToPx(a.radius) - px) - Math.abs(remToPx(b.radius) - px));

const describeCorner = (placed: Placed) => `${placed.corner.what} ${Math.round(placed.corner.px)} px`;

export function readRoundness(evidence: Evidence): Reading<'roundness'> | undefined {
	const { corners, pills, sources } = cornersOf(evidence);
	if (!corners.length && !pills.length) return undefined;
	const site = siteName(evidence);
	const buttonPills = pills.filter((pill) => /button/.test(pill.what));
	const pillNames = buttonPills.map((pill) => pill.what).join(' and ');

	if (!corners.length) {
		// Only pills: no corner says how round the rest is. The roundest preset is the nearest the
		// scale gets, and the person decides.
		const preset = ROUNDNESS[ROUNDNESS.length - 1];
		const value: Roundness = {
			id: 'captured',
			title: buttonPills.length ? 'Pill buttons, round corners' : 'Pill shapes, round corners',
			note: `Measured: ${pills.map((pill) => pill.what).join(', ')} pill-shaped, no other corners.`,
			radius: preset.radius,
			...(buttonPills.length ? { buttonRadius: PILL } : {})
		};
		return {
			area: 'roundness',
			value,
			title: value.title,
			reason: `On ${site} the ${pills.map((pill) => pill.what).join(' and ')} are pill-shaped and nothing else is rounded, so the material does not say how round cards and fields should be. This takes the roundest step of the scale (${preset.radius}); a pill itself cannot be the radius of a whole interface, so ${buttonPills.length ? 'buttons keep their pill shape as a radius of their own' : 'to keep pill buttons give them rounded-full'}.`,
			origin: originOf(sources, 0.5, `${pills.map((pill) => pill.what).join(', ')} pill-shaped on ${site}`),
			alternatives: nearestRoundness(remToPx(preset.radius), remToPx(preset.radius))
				.slice(0, 2)
				.map((entry) => ({ title: entry.title, reason: `The preset "${entry.title}" (${entry.radius}). ${entry.note}`, value: entry }))
		};
	}

	const fit = fitRadius(corners);
	const radius = toRem(fit.px);
	const px = remToPx(radius);
	const placed = corners.map((corner) => place(corner, px));
	const total = corners.reduce((sum, corner) => sum + corner.weight, 0);
	const anchor = [...placed].sort((a, b) => b.corner.weight - a.corner.weight)[0];
	const agree = placed.filter((entry) => entry !== anchor && onScale(entry));
	const disagree = placed.filter((entry) => !onScale(entry) && entry.corner.weight / total >= 0.15);
	const consistent = disagree.length === 0;

	let confidence = anchor.corner.confidence + Math.min(0.15, 0.05 * agree.length) + (anchor.corner.pages > 1 ? 0.05 : 0);
	if (corners.some((corner) => corner.declared)) confidence += 0.1;
	if (!consistent) confidence *= 0.7;

	const steps = (['sm', 'md', 'lg', 'xl'] as const).map((step) => `${step} ${round(px * factorOf(step), 1)} px`).join(', ');
	const fits = placed
		.filter(onScale)
		.map((entry) => `${describeCorner(entry)} as ${entry.step}`)
		.join(', ');
	const sentences = [
		`Measured on ${site}: ${[...corners.map((corner) => `${corner.what} ${Math.round(corner.px)} px`), ...pills.map((pill) => `${pill.what} pill-shaped`)].join(', ')}.`,
		anchor.corner.step === 'xl'
			? `Cards are drawn with the xl step (1.4 times the radius), so the radius is ${radius} (${round(px, 1)} px): ${steps}.`
			: `The radius that fits them best is ${radius} (${round(px, 1)} px): ${steps}.`,
		fits ? `On that scale: ${fits}.` : '',
		disagree.length
			? `It does not fit ${disagree.map((entry) => `${describeCorner(entry)} (nearest step ${entry.step}, ${Math.round(px * factorOf(entry.step))} px)`).join(', ')}: the site is not consistent here.`
			: '',
		buttonPills.length
			? `The ${pillNames} there are pills, and one radius cannot make pills and ${Math.round(anchor.corner.px)} px ${anchor.corner.what} at once, so buttons keep the pill as a radius of their own (--radius-button); everything else follows the scale.`
			: ''
	];
	const value: Roundness = {
		id: 'captured',
		title: cornersTitle(px, buttonPills.length > 0),
		note: `Measured: ${[...corners.map((corner) => `${corner.what} ${Math.round(corner.px)} px`), ...pills.map((pill) => `${pill.what} pill-shaped`)].slice(0, 4).join(', ')}.${buttonPills.length ? ' Pill buttons.' : ''}`,
		radius,
		...(buttonPills.length ? { buttonRadius: PILL } : {})
	};

	const alternatives: NonNullable<Reading<'roundness'>['alternatives']> = [];
	if (!consistent || confidence < CONFIDENT) {
		const other = disagree.sort((a, b) => b.corner.weight - a.corner.weight)[0];
		if (other) {
			const otherRadius = toRem(other.corner.px / factorOf(other.step));
			if (otherRadius !== radius)
				alternatives.push({
					title: `As the ${other.corner.what}`,
					reason: `Takes the ${other.corner.what} (${Math.round(other.corner.px)} px, the ${other.step} step) as the measure instead of the ${anchor.corner.what}: radius ${otherRadius}.`,
					value: { ...value, title: `As the ${other.corner.what}`, radius: otherRadius },
					// Another measurement of the brand's own site.
					real: true
				});
		}
		for (const preset of nearestRoundness(px, px)) {
			if (alternatives.length >= 2) break;
			alternatives.push({
				title: preset.title,
				reason: `The nearest preset, "${preset.title}" (${preset.radius}).${buttonPills.length ? ' Buttons stay pills.' : ''} ${preset.note}`,
				value: buttonPills.length ? { ...preset, buttonRadius: PILL } : preset
			});
		}
	}

	return {
		area: 'roundness',
		value,
		title: value.title,
		reason: sentences.filter(Boolean).join(' '),
		origin: originOf(
			sources,
			confidence,
			`${[...corners.slice(0, 3).map((corner) => `${corner.what} ${Math.round(corner.px)} px`), ...pills.map((pill) => `${pill.what} pill-shaped`)].join(', ')} on ${site}`
		),
		...(alternatives.length ? { alternatives } : {})
	};
}

// ------------------------------------------------------------------ surface

/** One layer of a `box-shadow`, in px. */
export type ShadowLayer = { inset: boolean; x: number; y: number; blur: number; spread: number; color: string; alpha: number; lightness: number };

const toOklch = converter('oklch');

/** Splits at a separator that is not inside brackets. */
function splitTop(value: string, separator: RegExp): string[] {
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

const LENGTH = /^(-?\d*\.?\d+)(px|rem|em)?$/;

/** A CSS `box-shadow` as layers, or `undefined` if it is not one this reads. `none` is no layers. */
export function parseShadow(value: string | null | undefined): ShadowLayer[] | undefined {
	if (value === null || value === undefined) return [];
	if (value.trim() === 'none' || !value.trim()) return [];
	const layers: ShadowLayer[] = [];
	for (const part of splitTop(value, /,/)) {
		const lengths: number[] = [];
		const rest: string[] = [];
		let inset = false;
		for (const token of splitTop(part, /\s/)) {
			const length = token.match(LENGTH);
			if (token === 'inset') inset = true;
			else if (length) lengths.push(Number(length[1]) * (length[2] === 'rem' || length[2] === 'em' ? 16 : 1));
			else rest.push(token);
		}
		if (lengths.length < 2 || lengths.length > 4 || rest.length > 1) return undefined;
		const parsed = rest.length ? parse(rest[0]) : parse('black');
		if (!parsed) return undefined;
		const [x, y, blur = 0, spread = 0] = lengths;
		layers.push({
			inset,
			x,
			y,
			blur: Math.max(0, blur),
			spread,
			color: formatRgb({ ...parsed, alpha: 1 }),
			alpha: parsed.alpha ?? 1,
			lightness: toOklch(parsed)?.l ?? 0
		});
	}
	return layers;
}

/** A layer that draws nothing: no size or no colour. */
const isEmpty = (layer: ShadowLayer) => layer.alpha < 0.01 || (!layer.x && !layer.y && !layer.blur && !layer.spread);
/** A ring: a line around the element made with a shadow, which is a border and not depth. */
const isRing = (layer: ShadowLayer) => !layer.x && !layer.y && layer.blur <= 1 && layer.spread > 0;

export type ShadowKind = 'none' | 'soft' | 'hard';

/** Depth by blur (soft), by a hard offset copy (hard), or none at all. Insets and rings are not depth. */
export function shadowKind(layers: ShadowLayer[]): ShadowKind {
	const depth = layers.filter((layer) => !layer.inset && !isEmpty(layer) && !isRing(layer));
	if (!depth.length) return 'none';
	return depth.some((layer) => layer.blur <= 1 && Math.abs(layer.x) + Math.abs(layer.y) >= 1 && layer.alpha >= 0.4) ? 'hard' : 'soft';
}

const pxText = (n: number) => (n === 0 ? '0' : `${round(n, 1)}px`);

/** The most a captured soft shadow may weigh: the soft preset's deepest layer (17%, 32 px blur). */
const MAX_ALPHA = 0.17;
const MAX_BLUR = 32;

/**
 * A layer's colour for the theme. A soft shadow keeps its own colour at its measured strength (up
 * to the soft preset's): drawn in the text colour it became a light halo around every card in dark
 * mode (Linear's cards). A black shadow on a dark page sinks out of sight, which is how a lifted
 * layer looks in the dark. A hard offset shadow (a graphic edge, not depth) is drawn in the text
 * colour like the bold preset, so it stays the brand's outline in both modes. Light or coloured
 * shadows stay as they were measured.
 */
function themeColor(layer: ShadowLayer, hard: boolean): string {
	const parsed = parse(layer.color);
	if (layer.lightness >= 0.45) return parsed ? formatRgb({ ...parsed, alpha: round(layer.alpha, 3) }) : 'transparent';
	if (hard) {
		const share = Math.round(clamp(layer.alpha, 0, 1) * 100);
		return share >= 100 ? 'var(--foreground)' : `color-mix(in oklab, var(--foreground) ${share}%, transparent)`;
	}
	return parsed ? formatRgb({ ...parsed, alpha: round(Math.min(layer.alpha, MAX_ALPHA), 3) }) : 'transparent';
}

/** The layers written out again, scaled by `k` (offsets, blur and spread), with theme colours. */
export function writeShadow(layers: ShadowLayer[], k = 1): string {
	const drawn = layers.filter((layer) => !isEmpty(layer));
	if (!drawn.length) return '0 0 #0000';
	const hard = shadowKind(layers) === 'hard';
	return drawn
		.map((layer) =>
			[layer.inset ? 'inset' : '', pxText(layer.x * k), pxText(layer.y * k), pxText(Math.min(layer.blur * k, hard ? Infinity : MAX_BLUR)), pxText(layer.spread * k), themeColor(layer, hard)]
				.filter(Boolean)
				.join(' ')
		)
		.join(', ');
}

const ZERO = { sm: '0 0 #0000', md: '0 0 #0000', lg: '0 0 #0000' };

/**
 * The three depths from one measured shadow. The measured one is `sm`, because shadcn's Card is
 * drawn with `shadow-sm` and the cards are where it was measured; `md` (menus, popovers) and `lg`
 * (dialogs) are the same shadow larger, at least as large as the soft preset's steps.
 */
export function shadowSteps(layers: ShadowLayer[], kind: ShadowKind): Surface['shadow'] {
	if (kind === 'none') return ZERO;
	const depth = layers.filter((layer) => !layer.inset && !isEmpty(layer) && !isRing(layer));
	const size = Math.max(1, ...depth.map((layer) => Math.max(Math.abs(layer.y), Math.abs(layer.x), layer.blur / 2)));
	const md = kind === 'hard' ? 2 : Math.max(1.5, 6 / size);
	const lg = kind === 'hard' ? 4 : Math.max(2.5, 16 / size);
	return { sm: writeShadow(layers), md: writeShadow(layers, md), lg: writeShadow(layers, lg) };
}

type SeenShadow = { layers: ShadowLayer[]; kind: ShadowKind; weight: number; confidence: number; what: string; pages: number; declared?: boolean };

function shadowsOf(evidence: Evidence): { seen: SeenShadow[]; sources: Source[] } {
	const seen: SeenShadow[] = [];
	const sources: Source[] = [];
	const add = (value: string | null | undefined, rest: Omit<SeenShadow, 'layers' | 'kind'>) => {
		const layers = parseShadow(value);
		if (layers) seen.push({ layers, kind: shadowKind(layers), ...rest });
	};
	const brand = evidence.captured?.brand;
	if (brand) {
		const card = isCard(brand) ? brand.components.card : null;
		const known = new Set<string>();
		if (card) {
			add(card.value.shadow, { weight: SITE_WEIGHT.card, confidence: card.confidence, what: 'cards', pages: pagesOf(card) });
			if (card.value.shadow) known.add(card.value.shadow);
		}
		for (const button of brand.components.buttons)
			if (button.value.shadow && !known.has(button.value.shadow)) {
				known.add(button.value.shadow);
				add(button.value.shadow, { weight: SITE_WEIGHT.button, confidence: button.confidence, what: 'buttons', pages: pagesOf(button) });
			}
		for (const entry of brand.shape.shadows) {
			// The card's own shadow, counted once more as a plain shadow: more pages, not more evidence.
			if (known.has(entry.value)) continue;
			add(entry.value, {
				weight: SITE_WEIGHT.other * (isDeclared(entry) ? 2 : 1) * Math.min(2, Math.log2(1 + countOf(entry))),
				confidence: entry.confidence,
				what: isDeclared(entry) ? 'the guideline' : 'other parts',
				pages: pagesOf(entry),
				declared: isDeclared(entry)
			});
		}
		if (seen.length || card) sources.push(evidence.captured!.source);
	}
	for (const { source, extract } of otherExtracts(evidence)) {
		(extract.shadows ?? []).forEach((value, i) =>
			add(value, { weight: SITE_WEIGHT.file / (i + 1), confidence: 0.5, what: source.name, pages: 1 })
		);
		if (extract.shadows?.length) sources.push(source);
	}
	return { seen, sources };
}

const describeShadow = (layers: ShadowLayer[]) => {
	const depth = layers.filter((layer) => !isEmpty(layer));
	return depth
		.map((layer) => `${pxText(layer.x)} ${pxText(layer.y)} ${pxText(layer.blur)}${layer.spread ? ` ${pxText(layer.spread)}` : ''} at ${Math.round(layer.alpha * 100)}%`)
		.join(' and ');
};

const KIND_PRESETS: Record<ShadowKind, string[]> = { none: ['flat', 'soft'], soft: ['soft', 'flat'], hard: ['bold', 'soft'] };

export function readSurface(evidence: Evidence): Reading<'surface'> | undefined {
	const { seen, sources } = shadowsOf(evidence);
	const card = evidence.captured && isCard(evidence.captured.brand) ? evidence.captured.brand.components.card : null;
	if (!seen.length && !card) return undefined;
	const site = siteName(evidence);

	// The card is the surface; without one, the shadow seen most.
	const main = seen.find((entry) => entry.what === 'cards') ?? [...seen].sort((a, b) => b.weight - a.weight)[0];
	const kind = main?.kind ?? 'none';
	const total = seen.reduce((sum, entry) => sum + entry.weight, 0);
	const same = seen.filter((entry) => entry.kind === kind).reduce((sum, entry) => sum + entry.weight, 0);
	const consistent = !total || same / total >= 0.7;

	const buttons = evidence.captured?.brand.components.buttons ?? [];
	const lined = buttons.find((button) => button.value.borderWidth > 0 && button.value.borderColor);
	const cardLine = card && card.value.borderWidth > 0 && card.value.borderColor ? card.value.borderWidth : 0;
	const borderWidth = Math.round(clamp(cardLine || lined?.value.borderWidth || 1, 1, 4));
	const lineColor = parse((cardLine ? card?.value.borderColor : lined?.value.borderColor) ?? '');
	const darkLine = lineColor ? (toOklch(lineColor)?.l ?? 1) < 0.45 : false;
	const outline = kind === 'hard' && borderWidth >= 2 && darkLine;

	let confidence = (main?.confidence ?? card?.confidence ?? 0.5) + ((main?.pages ?? 0) > 1 ? 0.05 : 0);
	confidence += Math.min(0.1, 0.05 * seen.filter((entry) => entry !== main && entry.kind === kind).length);
	if (seen.some((entry) => entry.declared)) confidence += 0.1;
	if (!consistent) confidence *= 0.7;

	const shadow = main ? shadowSteps(main.layers, kind) : ZERO;
	const cardSays =
		card && main?.what === 'cards'
			? `Cards on ${site} have ${cardLine ? `a ${cardLine} px border` : 'no border'} and ${kind === 'none' ? 'no shadow' : `a ${kind} shadow (${describeShadow(main.layers)})`}`
			: main
				? `The shadow seen most on ${site} is ${kind === 'none' ? 'none at all' : `${kind} (${describeShadow(main.layers)})`}`
				: `Cards on ${site} have ${cardLine ? `a ${cardLine} px border` : 'no border'} and no shadow`;
	const lost: string[] = [];
	if (card && !cardLine) lost.push(`cards there have no border, but one line width serves every border here, so cards get the ${borderWidth} px line that fields and outline buttons need`);
	if (kind !== 'none' && buttons.length && buttons.every((button) => !button.value.shadow))
		lost.push("the buttons there have no shadow, while shadcn's buttons and fields take the smallest step (sm)");
	const sentences = [
		`${cardSays}${seen.length > 1 ? `; ${plural(seen.length, 'shadow style')} in all` : ''}.`,
		kind === 'none'
			? `So the surface is flat: depth comes from fills and ${borderWidth} px lines.`
			: `That shadow is the sm step here (shadcn draws cards with shadow-sm); md and lg are the same shadow larger.${kind === 'hard' ? ' Its colour follows the text colour, so the hard edge shows in dark mode too.' : ' It keeps its own colour, at most as deep as the soft preset, so it lifts cards in light mode and sinks out of sight on a dark page instead of glowing.'}`,
		consistent ? '' : `The site mixes ${[...new Set(seen.map((entry) => entry.kind))].join(' and ')} surfaces, so the nearest presets are offered too.`,
		lost.length ? `Lost: ${lost.join('; ')}.` : ''
	];
	const value: Surface = {
		id: 'captured',
		title: kind === 'none' ? `Flat, ${borderWidth} px lines` : kind === 'soft' ? 'Soft shadows' : outline ? 'Hard shadows, strong outlines' : 'Hard shadows',
		note:
			kind === 'none'
				? `Measured: no shadows, ${borderWidth} px lines.`
				: `Measured: ${kind === 'soft' ? 'soft' : 'hard offset'} shadows${main?.what === 'cards' ? ' on cards' : ''}${cardLine ? ` with ${cardLine} px borders` : card ? ' without borders' : ''}.`,
		borderWidth: `${borderWidth}px`,
		...(outline ? { outline: true } : {}),
		shadow
	};

	const alternatives: NonNullable<Reading<'surface'>['alternatives']> = [];
	if (!consistent || confidence < CONFIDENT)
		for (const id of KIND_PRESETS[kind]) {
			const preset = SURFACES.find((entry) => entry.id === id)!;
			alternatives.push({ title: preset.title, reason: `The nearest preset, "${preset.title}". ${preset.note}`, value: preset });
		}

	return {
		area: 'surface',
		value,
		title: value.title,
		reason: sentences.filter(Boolean).join(' '),
		origin: originOf(sources, confidence, `${kind === 'none' ? 'no shadows' : `${kind} shadow ${describeShadow(main!.layers)}`}${main?.what === 'cards' ? ' on cards' : ''} on ${site}`),
		...(alternatives.length ? { alternatives } : {})
	};
}

// ------------------------------------------------------------------ motion

/** The CSS easing keywords as the curves they stand for. */
const KEYWORDS: Record<string, [number, number, number, number]> = {
	ease: [0.25, 0.1, 0.25, 1],
	'ease-in': [0.42, 0, 1, 1],
	'ease-out': [0, 0, 0.58, 1],
	'ease-in-out': [0.42, 0, 0.58, 1],
	linear: [0, 0, 1, 1]
};

/** An easing as its four control points, or `undefined` for one that is not a curve (`steps()`, `linear(...)` lists). */
export function curveOf(easing: string): [number, number, number, number] | undefined {
	const text = easing.trim().toLowerCase();
	if (KEYWORDS[text]) return KEYWORDS[text];
	const numbers = text.match(/^cubic-bezier\(([^)]+)\)$/)?.[1].split(',').map(Number);
	if (numbers?.length !== 4 || !numbers.every(Number.isFinite)) return undefined;
	const [x1, y1, x2, y2] = numbers;
	// Outside 0..1 on the time axis is not valid CSS.
	if (x1 < 0 || x1 > 1 || x2 < 0 || x2 > 1) return undefined;
	return [x1, clamp(y1, -2, 3), x2, clamp(y2, -2, 3)];
}

export const writeCurve = (curve: [number, number, number, number]) => `cubic-bezier(${curve.map((n) => round(n, 3)).join(', ')})`;

/** The curve in words, for the person. */
export function describeCurve([x1, y1, x2, y2]: [number, number, number, number]): string {
	if (y1 > 1 || y2 > 1) return 'with a slight overshoot';
	if (Math.abs(x1 - y1) < 0.05 && Math.abs(x2 - y2) < 0.05) return 'evenly, without easing';
	if (y1 - x1 >= 0.2 || (x1 <= 0.1 && y2 >= 0.95 && x2 <= 0.6)) return 'starting quickly and settling gently';
	if (y1 <= x1 && y2 >= 0.95 && x2 >= 0.9) return 'starting slowly and speeding up';
	return 'easing in and out';
}

type Seen<T> = { value: T; weight: number; confidence: number; pages: number; where?: string; declared?: boolean };

/** Adds up what was seen by value, heaviest first. */
function tally<T>(seen: Seen<T>[], key: (value: T) => string) {
	const groups = new Map<string, Seen<T>[]>();
	for (const entry of seen) groups.set(key(entry.value), [...(groups.get(key(entry.value)) ?? []), entry]);
	return [...groups.values()]
		.map((group) => ({
			value: group[0].value,
			weight: group.reduce((sum, entry) => sum + entry.weight, 0),
			confidence: Math.max(...group.map((entry) => entry.confidence)),
			pages: Math.max(...group.map((entry) => entry.pages)),
			where: group.find((entry) => entry.where)?.where,
			declared: group.some((entry) => entry.declared)
		}))
		.sort((a, b) => b.weight - a.weight);
}

const motionDistance = (a: { ms: number; curve: number[] }, b: Motion) => {
	const curve = curveOf(b.easing) ?? KEYWORDS.ease;
	return Math.abs(Math.log(a.ms / parseFloat(b.duration))) + curve.reduce((sum, n, i) => sum + Math.abs(n - a.curve[i]), 0) / 2;
};

/**
 * How much a duration says about how the interface answers a person, best first: seen playing
 * under the pointer; stated (by the guideline, or named as a variable); a transition of colour,
 * background, border, opacity, transform or shadow; any other transition; and last an entrance or
 * a scroll reveal, which plays once as something appears and is far slower than an interaction.
 */
const TIERS = { hover: 1, declared: 2, feedback: 3, transition: 4, entrance: 5 } as const;
type Tier = (typeof TIERS)[keyof typeof TIERS];

type Pace = {
	ms: number;
	tier: Tier;
	weight: number;
	confidence: number;
	pages: number;
	/** Stated by the guideline, or named as a variable. */
	declared: boolean;
	/** Stated by the guideline. */
	stated?: boolean;
	/** The curve it was seen playing with. */
	curve?: Curve;
	/** What moved, in the capture's words: "background", "all properties". */
	what?: string;
	/** What was hovered, in the capture's words: "3 buttons". */
	hovered?: string;
	/** For an entrance or reveal: what was seen setting it off. Without one it was only guessed. */
	trigger?: 'load' | 'scroll' | 'hover';
};
type Curve = [number, number, number, number];

const FEEDBACK = /colou?r|background|border|opacity|transform|translate|scale|rotate|shadow/i;

/** Steps of one scale lie this close to their neighbour (150, 200, 300), and a scale spans no more than `SCALE`. */
const STEP = 2;
const SCALE = 3;
/** Two groups of durations weigh the same when the lighter has this share of the heavier. */
const RIVAL = 0.8;

const msOf = (value: { ms?: number; value: string }) => value.ms ?? parseFloat(value.value) * (/\bs$/.test(value.value.trim()) && !/ms$/.test(value.value.trim()) ? 1000 : 1);

/** One duration of a capture, sorted into its tier. Captures from before the motion watcher have only the text of their evidence to go by. */
function paceOf(entry: Entry<MotionValue>, variables: string[]): Pace | undefined {
	const ms = Math.round(msOf(entry.value));
	// An instant change is no motion; past two seconds it is an ambient animation, not a transition.
	if (!Number.isFinite(ms) || ms <= 0 || ms > 2000) return undefined;
	const where = entry.evidence.map((seen) => seen.where ?? '').join(' ');
	const what = `${entry.value.name ?? ''} ${where}`;
	const plays = entry.value.plays ?? 0;
	const stated = isDeclared(entry);
	const appears = entry.role === 'entrance' || entry.role === 'reveal' || (/entrance/i.test(what) && !FEEDBACK.test(where));
	const tier: Tier = appears
		? TIERS.entrance
		: entry.role === 'hover' && plays > 0
			? TIERS.hover
			: stated || variables.includes(`${ms}ms`)
				? TIERS.declared
				: FEEDBACK.test(what)
					? TIERS.feedback
					: TIERS.transition;
	return {
		ms,
		tier,
		// What was seen playing counts by the elements it played on; the rest by how often it is written.
		weight: (tier === TIERS.hover ? plays : countOf(entry)) * (stated ? 2 : 1),
		confidence: entry.confidence,
		pages: pagesOf(entry),
		declared: stated || variables.includes(`${ms}ms`),
		stated,
		curve: entry.value.easing ? curveOf(entry.value.easing) : undefined,
		what: entry.value.name && !/entrance|reveal|stated/i.test(entry.value.name) ? entry.value.name : undefined,
		hovered: entry.evidence.map((seen) => seen.where?.match(/^seen on hovering (.+)$/)?.[1]).find(Boolean),
		trigger: entry.value.trigger
	};
}

/** The middle of some durations by weight, as one of them. */
function weightedMedian(paces: Pace[]): Pace {
	const sorted = [...paces].sort((a, b) => a.ms - b.ms);
	const half = sorted.reduce((sum, pace) => sum + pace.weight, 0) / 2;
	let run = 0;
	for (const pace of sorted) {
		run += pace.weight;
		if (run >= half) return pace;
	}
	return sorted[sorted.length - 1];
}

/** Durations as scales: neighbours within `STEP` of each other belong together, as long as the whole spans no more than `SCALE`. */
function scalesOf(paces: Pace[]): Pace[][] {
	const scales: Pace[][] = [];
	for (const pace of [...paces].sort((a, b) => a.ms - b.ms)) {
		const last = scales[scales.length - 1];
		if (last && pace.ms / last[last.length - 1].ms <= STEP && pace.ms / last[0].ms <= SCALE) last.push(pace);
		else scales.push([pace]);
	}
	return scales;
}

const weightOf = (paces: { weight: number }[]) => paces.reduce((sum, pace) => sum + pace.weight, 0);
const sameCurve = (a: Curve, b: Curve) => a.every((n, i) => Math.abs(n - b[i]) <= 0.15);

/** "150 ms", "150 and 300 ms", "150, 220 and 300 ms". */
const listMs = (values: number[]) => `${values.length > 1 ? `${values.slice(0, -1).join(', ')} and ` : ''}${values[values.length - 1]} ms`;

/** What changes on a hover, for a sentence: "changes their background", "moves them". */
function changeOf(what: string | undefined): string {
	if (!what || /all properties/.test(what)) return 'changes them';
	if (/transform|translate|scale|rotate/.test(what)) return 'moves them';
	if (/opacity/.test(what)) return 'fades them';
	if (/shadow/.test(what)) return 'changes their shadow';
	if (/background/.test(what)) return 'changes their background';
	if (/border/.test(what)) return 'changes their border';
	if (/colou?r/.test(what)) return 'changes their colour';
	return 'changes them';
}

/** "2 buttons and 1 link" as what is hovered in general: "buttons and links". */
const hoveredWords = (seen: string | undefined) =>
	seen
		?.split(' and ')
		.map((part) => part.replace(/^\d+ /, '').replace(/([^s])$/, '$1s'))
		.join(' and ') ?? 'things';

export function readMotion(evidence: Evidence): Reading<'motion'> | undefined {
	const paces: Pace[] = [];
	const easings: Seen<Curve>[] = [];
	const sources: Source[] = [];
	const brand: Brand | undefined = evidence.captured?.brand;
	const variables = (brand?.cssVariables ?? []).map((variable) => variable.value.trim().toLowerCase());
	if (brand) {
		for (const entry of brand.motion.durations) {
			const pace = paceOf(entry, variables);
			if (pace) paces.push(pace);
		}
		for (const entry of brand.motion.easings) {
			const curve = curveOf(entry.value.value);
			if (!curve) continue;
			const declared = isDeclared(entry) || variables.includes(entry.value.value.trim().toLowerCase());
			easings.push({ value: curve, weight: countOf(entry) * (isDeclared(entry) ? 2 : 1), confidence: entry.confidence, pages: pagesOf(entry), declared });
		}
		if (paces.length || easings.length) sources.push(evidence.captured!.source);
	}
	for (const { source, extract } of otherExtracts(evidence)) {
		const motion = extract.motion;
		if (!motion) continue;
		motion.durations.forEach((ms, i) => {
			if (Number.isFinite(ms) && ms > 0 && ms <= 2000) paces.push({ ms: Math.round(ms), tier: TIERS.transition, weight: 1 / (i + 1), confidence: 0.5, pages: 1, declared: false });
		});
		motion.easings.forEach((easing, i) => {
			const curve = curveOf(easing);
			if (curve) easings.push({ value: curve, weight: 1 / (i + 1), confidence: 0.5, pages: 1 });
		});
		if (motion.durations.length || motion.easings.length) sources.push(source);
	}
	if (!paces.length) return undefined;
	const site = siteName(evidence);

	// ---- the duration: the best tier that has anything, and the middle of what it holds
	const tier = Math.min(...paces.map((pace) => pace.tier)) as Tier;
	const onHover = tier === TIERS.hover;
	const onlyAppears = tier === TIERS.entrance;
	// How things appear: what was seen starting, unless it is ambient. One that only waits off
	// screen may as well be a hover overlay, so it is not leaned on. What plays as a page opens
	// meets every visitor and comes before a reveal further down; within each the surest.
	const appearing = paces
		.filter((pace) => pace.tier === TIERS.entrance && (pace.trigger === 'load' || pace.trigger === 'scroll') && pace.ms <= 1200)
		.sort((a, b) => Number(b.trigger === 'load') - Number(a.trigger === 'load') || b.confidence - a.confidence || b.weight - a.weight);
	const appears = appearing[0];
	const reveal = appearing.find((pace) => pace.trigger === 'scroll' && pace !== appears && pace.ms !== appears.ms);
	const chosen = (onlyAppears && appears) || weightedMedian(paces.filter((pace) => pace.tier === tier));
	const ms = chosen.ms;
	// What it is compared with: what was seen on a hover only with other hovers (a carousel's slow
	// slide is no rival to a button that was watched), everything else with every transition.
	const pool = paces.filter((pace) => (onHover || onlyAppears ? pace.tier === tier : pace.tier < TIERS.entrance));
	const scales = scalesOf(pool);
	const own = scales.find((scale) => scale.includes(chosen))!;
	// A second rhythm is one that is far off (more than twice as slow or as quick) and as common.
	const rival = onlyAppears
		? undefined
		: scales
				.filter((scale) => scale !== own)
				.map((scale) => ({ scale, middle: weightedMedian(scale), weight: weightOf(scale) }))
				.filter(({ middle, weight }) => Math.max(middle.ms, ms) / Math.min(middle.ms, ms) > STEP && Math.min(weight, weightOf(own)) / Math.max(weight, weightOf(own)) >= RIVAL)
				.sort((a, b) => b.weight - a.weight)[0];

	// ---- the curve: the one the duration was seen playing with, else the one the site uses most
	const byEasing = tally(easings, (curve) => writeCurve(curve));
	const played = onlyAppears ? undefined : chosen.curve;
	const top = byEasing[0];
	const curve = played ?? top?.value ?? chosen.curve ?? KEYWORDS.ease;
	const listed = byEasing.find((entry) => writeCurve(entry.value) === writeCurve(curve));
	const nearCurves = weightOf(byEasing.filter((entry) => sameCurve(entry.value, curve)));
	// Seen playing, the curve is not in question; else two curves are a doubt only when the other is as common.
	const otherCurves = played ? 0 : Math.max(0, ...byEasing.filter((entry) => !sameCurve(entry.value, curve)).map((entry) => entry.weight));
	const curvesAgree = !otherCurves || otherCurves / nearCurves < RIVAL;
	const consistent = !rival && curvesAgree;
	// `ease` is what a browser reports when a site never set an easing.
	const browserDefault = writeCurve(curve) === writeCurve(KEYWORDS.ease);
	const anyPlayedCurve = paces.some((pace) => pace.tier === TIERS.hover && pace.curve);

	const sameMs = paces.filter((pace) => pace.ms === ms && pace.tier < TIERS.entrance);
	const declared = chosen.declared || sameMs.some((pace) => pace.declared) || Boolean(listed?.declared);
	const curveConfidence = played ? chosen.confidence : (listed?.confidence ?? 0.4);
	let confidence = (chosen.confidence + curveConfidence) / 2;
	if (Math.max(chosen.pages, ...sameMs.map((pace) => pace.pages), listed?.pages ?? 0) >= 3) confidence += 0.1;
	if (declared) confidence += 0.1;
	if (onHover) confidence += 0.15;
	if (browserDefault && !anyPlayedCurve) confidence -= 0.15;
	if (!consistent) confidence *= 0.7;
	// An entrance says how things appear, not how the interface answers: a guess at best.
	if (onlyAppears) confidence = Math.min(confidence, 0.4);

	const entrance = appears ? { duration: `${appears.ms}ms`, easing: writeCurve(appears.curve ?? curve) } : undefined;

	const words = describeCurve(curve);
	const curveText = browserDefault
		? "on the browser's default curve (ease), so the site probably never chose one"
		: `on ${listed?.declared ? 'a curve the site names as a variable' : 'one curve'}, ${writeCurve(curve)}, ${words}`;
	const also = [...new Set(pool.map((pace) => pace.ms))].filter((other) => other !== ms).sort((a, b) => a - b).slice(0, 3);
	const appearText = appears
		? `${appears.trigger === 'scroll' ? 'Sections fade in on scroll' : 'Things appear as a page opens'} over ${appears.ms} ms${reveal ? `; sections fade in on scroll over ${reveal.ms} ms` : ''}.`
		: '';
	const stated = sameMs.some((pace) => pace.stated);
	const sentences = onlyAppears
		? [
				`Nothing on ${site} was seen answering the pointer; the only motion found is how things appear, over ${ms} ms, ${curveText}.`,
				'That is slow for a button or a link, so this is a guess to confirm.'
			]
		: [
				onHover
					? `Hovering ${hoveredWords(chosen.hovered)} on ${site} ${changeOf(chosen.what)} in ${ms} ms, ${curveText}.`
					: `Transitions on ${site} take ${ms} ms${chosen.what ? ` (seen on ${chosen.what})` : ''}, ${curveText}.`,
				stated ? 'The guidelines state the same duration.' : '',
				appearText,
				also.length ? `Also seen: ${listMs(also)}.` : '',
				rival
					? `The site has a second rhythm of ${rival.middle.ms} ms that is as common, so both are offered.`
					: !curvesAgree
						? 'The site uses a second curve as often, so the nearest presets are offered too.'
						: also.length
							? 'These lie close enough to be one scale.'
							: onHover
								? ''
								: 'Every transition here uses that duration and curve.'
			];
	const value: Motion = {
		id: 'captured',
		title: `${ms} ms, ${words}`,
		note: `Measured: ${ms} ms, ${words}.${entrance && !onlyAppears ? ` Entrances take ${appears!.ms} ms.` : ''}`,
		duration: `${ms}ms`,
		easing: writeCurve(curve),
		...(entrance ? { entrance } : {})
	};

	const alternatives: NonNullable<Reading<'motion'>['alternatives']> = [];
	if (!consistent || confidence < CONFIDENT) {
		// The other duration is another rhythm of the interface itself, never how things appear.
		if (rival) {
			const other = rival.middle.ms;
			alternatives.push({
				title: `${other} ms`,
				reason: `The other duration the site uses, ${other} ms, on the same curve.`,
				value: { ...value, title: `${other} ms`, note: `Measured: ${other} ms, ${words}.${entrance ? ` Entrances take ${appears!.ms} ms.` : ''}`, duration: `${other}ms` },
				real: true
			});
		}
		const nearest = [...MOTIONS].sort((a, b) => motionDistance({ ms, curve }, a) - motionDistance({ ms, curve }, b));
		for (const preset of nearest) {
			if (alternatives.length >= 2) break;
			alternatives.push({ title: preset.title, reason: `The nearest preset, "${preset.title}" (${preset.duration}). ${preset.note}`, value: preset });
		}
	}

	return {
		area: 'motion',
		value,
		title: value.title,
		reason: sentences.filter(Boolean).join(' '),
		origin: originOf(sources, confidence, `${ms} ms, ${writeCurve(curve)} on ${site}${onHover ? ', seen on hover' : onlyAppears ? ', an entrance only' : ''}`),
		...(alternatives.length ? { alternatives } : {})
	};
}

export const adopters: Adopter[] = [
	{ area: 'roundness', read: async (evidence) => readRoundness(evidence) },
	{ area: 'surface', read: async (evidence) => readSurface(evidence) },
	{ area: 'motion', read: async (evidence) => readMotion(evidence) }
];
