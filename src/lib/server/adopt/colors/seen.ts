import { Resvg } from '@resvg/resvg-js';
import { converter, differenceEuclidean, formatHex, parse } from 'culori';
import type { Brand } from '#lib/brand-json.ts';
import type { SeenColor, SourceKind } from '#lib/intake.ts';
import type { Evidence } from '../index.ts';

/**
 * Every colour the material shows, gathered from all sources into one list. The same colour seen
 * on the site, named in a guideline and written in a leaflet is one entry that knows all three, so
 * the reading can weigh how it is used (area, buttons, text) against what the brand says about it.
 */

export type Seen = {
	/** As `#RRGGBB`. A declared value wins over a measured one that renders a hair apart. */
	hex: string;
	l: number;
	c: number;
	h: number;
	/** Share of the website's screen area, 0 to 1 (0 if it was not seen there). */
	share: number;
	/** Share of the website's area where it is a background, and where it is text. */
	background: number;
	text: number;
	/** Share of the area of PDFs and pictures, where it is not a website colour. */
	elsewhere: number;
	/** Stated by the brand itself: a guideline, a named swatch in a PDF, a text that writes it out. */
	declared: boolean;
	/** Stated as the brand's main colour: a guideline's "primary", or the one colour a text names. */
	primary: boolean;
	/** How often it fills a primary button or a link on the site, and the text colour on it. */
	buttons: number;
	buttonText?: string;
	/** What the capture made of it: background, text, primary, accent, card, page and so on. */
	roles: string[];
	/** Names the brand gives it, the guideline's first: "Crust rust", then "rust" from `--rust`. */
	names: string[];
	/** Named by the site's authors in a custom property (`--volt`); its name is code and never shown. */
	named?: boolean;
	/** The share of the brand's logo it covers, 0 to 1. */
	logo?: number;
	/** For a logo colour: the share of the site its hue family covers (set while reading). */
	family?: number;
	/** Ids of the sources it was seen in. */
	sources: string[];
	/** Where it was seen, in short lines for the person: "the buttons of lumenandrye.example". */
	where: string[];
};

/** A colour clearly tinted: below this chroma it reads as a grey (the capture's own line). */
export const CHROMATIC = 0.045;
/** Colours closer than this (OKLab) are taken as one: a declared value and its rendering. */
const SAME = 0.02;

const toOklch = converter('oklch');
export const colorDistance = differenceEuclidean('oklab');

/** A CSS colour as `#RRGGBB`, or `undefined` if it is not a solid colour. */
export function hexOf(value: string | null | undefined): string | undefined {
	if (!value) return undefined;
	const color = parse(value.trim());
	if (!color || (color.alpha !== undefined && color.alpha < 0.95)) return undefined;
	return formatHex(color).toUpperCase();
}

const MAIN = /\b(primary|brand|main|key|hero|signature)\b/i;

/** A custom property that names the brand colour itself: `--brand`, `--primary`, `--color-brand-bg`. */
const BRAND_VARIABLE = /\b(brand|primary)\b/i;
/** ...but not a link's, a text's, a state's or a tint of it: "color link primary", "brand hover". */
const NOT_BRAND = /\b(link|text|fg|foreground|border|hover|active|focus|pressed|disabled|muted|subtle|dim|faint|selection|shadow|overlay|toast|on|secondary|tertiary|light|lighter|dark|darker|\d{2,3})\b/i;

class Collection {
	list: Seen[] = [];

	/** Like `add`, but only for a colour that is already there: it never adds one. */
	touch(hex: string, from: string, change: (entry: Seen) => void): void {
		if (this.list.some((seen) => colorDistance(seen.hex, hex) < SAME)) this.add(hex, from, change);
	}

	add(hex: string, from: string, change: (entry: Seen) => void): void {
		let entry = this.list.find((seen) => colorDistance(seen.hex, hex) < SAME);
		if (!entry) {
			const { l, c, h } = toOklch(hex)!;
			entry = {
				hex,
				l,
				c,
				h: h ?? 0,
				share: 0,
				background: 0,
				text: 0,
				elsewhere: 0,
				declared: false,
				primary: false,
				buttons: 0,
				roles: [],
				names: [],
				sources: [],
				where: []
			};
			this.list.push(entry);
		}
		const wasDeclared = entry.declared;
		change(entry);
		// The brand's own value wins over the rendering of it.
		if (entry.declared && !wasDeclared && entry.hex !== hex) {
			const { l, c, h } = toOklch(hex)!;
			Object.assign(entry, { hex, l, c, h: h ?? 0 });
		}
		if (!entry.sources.includes(from)) entry.sources.push(from);
	}
}

const push = <T>(list: T[], value: T | undefined) => {
	if (value !== undefined && !list.includes(value)) list.push(value);
};

/** Adds what the capture of the website measured and read in its guidelines. */
function fromCapture(into: Collection, brand: Brand, sourceId: string, site: string): void {
	for (const entry of brand.colors) {
		const hex = hexOf(entry.value.hex);
		if (!hex) continue;
		const declared = entry.source === 'declared' || entry.source === 'both';
		into.add(hex, sourceId, (seen) => {
			seen.share += entry.value.share;
			seen.background += entry.value.usage.background;
			seen.text += entry.value.usage.text;
			push(seen.roles, entry.role);
			if (declared) {
				seen.declared = true;
				push(seen.names, entry.value.name);
				if (entry.role === 'primary' || MAIN.test(`${entry.value.group ?? ''} ${entry.value.name ?? ''}`)) seen.primary = true;
				push(seen.where, 'named in the guidelines');
			}
			if (entry.value.share >= 0.001) push(seen.where, `${Math.max(1, Math.round(entry.value.share * 100))}% of the screen on ${site}`);
		});
	}
	for (const button of brand.components.buttons) {
		const hex = hexOf(button.value.background);
		if (!hex || !/primary/i.test(button.role)) continue;
		const count = button.evidence.reduce((sum, seen) => sum + (seen.count ?? 1), 0) || 1;
		into.add(hex, sourceId, (seen) => {
			seen.buttons += count;
			seen.buttonText ??= hexOf(button.value.color);
			push(seen.roles, 'button');
			push(seen.where, `the buttons of ${site}`);
		});
	}
	const card = brand.components.card?.value;
	if (card) {
		const surface = hexOf(card.background);
		const canvas = hexOf(card.canvas);
		if (surface) into.add(surface, sourceId, (seen) => push(seen.roles, 'card'));
		if (canvas) into.add(canvas, sourceId, (seen) => push(seen.roles, 'page'));
	}
	// Custom properties say a site's authors gave a colour a name of its own. Their names are code
	// ("colors bg inverse", "color link primary"), never shown to a person.
	for (const variable of brand.cssVariables ?? []) {
		const hex = hexOf(variable.value);
		if (!hex) continue;
		const name = variable.name.replace(/^--/, '').replace(/[-_]+/g, ' ').trim();
		// A quiet grey a property names is often a line colour the capture's colour list misses (the
		// bakery's oat borders); a strong colour no element shows is a toast's, a menu's or a test's.
		const quiet = (toOklch(hex)?.c ?? 0) < CHROMATIC;
		// The brand colour a property names (Linear's --color-brand-bg) counts even where no element showed it.
		const brandColour = BRAND_VARIABLE.test(name) && !NOT_BRAND.test(name);
		(quiet || brandColour ? into.add : into.touch).call(into, hex, sourceId, (seen) => {
			seen.named = true;
			push(seen.roles, 'variable');
			if (brandColour) {
				seen.primary = true;
				push(seen.where, "named the brand colour in the site's stylesheet");
			}
		});
	}
	// The logo's colours, by how much of it each covers: what the logo is drawn in is the brand's
	// colour more surely than a button is (Ritter Sport's blue, not one button's).
	const logo = brand.logos.find((entry) => entry.value.kind !== 'favicon' && entry.value.svg);
	for (const [hex, share] of logo?.value.svg ? logoShares(logo.value.svg) : [])
		into.add(hex, sourceId, (seen) => {
			seen.logo = Math.max(seen.logo ?? 0, share);
			push(seen.where, `the logo of ${site}`);
		});
}

/**
 * The colours an SVG logo paints with and the share of its drawn area each covers, from a small
 * render (a class in a `<style>` block paints as surely as a `fill` attribute). Empty if it does
 * not render or names no colour.
 */
export function logoShares(svg: string): Map<string, number> {
	const named = [...new Set([...svg.matchAll(/(?:fill|stroke|stop-color)\s*(?:=\s*["']|:\s*)(#[0-9a-f]{3,8})\b/gi)].flatMap((match) => hexOf(match[1]) ?? []))];
	const shares = new Map<string, number>();
	if (!named.length) return shares;
	let pixels: Uint8Array;
	try {
		// The longer side is fitted: a logo 1 wide and 300 tall, fitted by width, would render 96 by 28,800.
		const size = new Resvg(svg, { font: { loadSystemFonts: false } });
		const fitTo = size.width >= size.height ? { mode: 'width' as const, value: 96 } : { mode: 'height' as const, value: 96 };
		pixels = new Resvg(svg, { fitTo, font: { loadSystemFonts: false } }).render().pixels;
	} catch {
		return shares;
	}
	const rgb = named.map((hex) => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)]);
	const counts = named.map(() => 0);
	let drawn = 0;
	for (let i = 0; i < pixels.length; i += 4) {
		if (pixels[i + 3] < 200) continue;
		drawn++;
		let best = -1;
		let least = 60 * 60;
		rgb.forEach(([r, g, b], k) => {
			const d = (pixels[i] - r) ** 2 + (pixels[i + 1] - g) ** 2 + (pixels[i + 2] - b) ** 2;
			if (d < least) [best, least] = [k, d];
		});
		if (best >= 0) counts[best]++;
	}
	named.forEach((hex, k) => {
		if (counts[k]) shares.set(hex, counts[k] / Math.max(drawn, 1));
	});
	return shares;
}

const WHERE: Partial<Record<SourceKind, string>> = { pdf: 'PDF', image: 'picture', video: 'video', social: 'profile', logo: 'logo' };

/** Adds the colours another kind of source saw: a PDF, a text, a picture, a profile. */
function fromExtract(into: Collection, colors: SeenColor[], kind: SourceKind, sourceId: string, sourceName: string): void {
	const chromatic = colors.filter((color) => (toOklch(color.hex)?.c ?? 0) >= CHROMATIC);
	for (const color of colors) {
		const hex = hexOf(color.hex);
		if (!hex) continue;
		into.add(hex, sourceId, (seen) => {
			const words = `${color.name ?? ''} ${color.where}`;
			if (kind === 'website') {
				// A website read without a capture says in words how a colour is used.
				seen.share += color.share;
				if (/background|page|fill/i.test(color.where)) seen.background += color.share;
				if (/text|type|heading/i.test(color.where)) seen.text += color.share;
				if (/button|link|interactive|cta/i.test(color.where)) seen.buttons += 1;
			} else seen.elsewhere += color.share;
			// A text that writes a colour out, or a guideline that names it, states it.
			if (kind === 'text' || ((kind === 'pdf' || kind === 'website') && color.name)) {
				seen.declared = true;
				push(seen.names, color.name);
				if (MAIN.test(words) || (kind === 'text' && chromatic.length === 1 && chromatic[0] === color)) seen.primary = true;
				push(seen.where, kind === 'text' ? `named in ${sourceName}` : `named${color.name ? ` "${color.name}"` : ''} in ${sourceName}`);
			} else if (color.share >= 0.02) push(seen.where, `${Math.round(color.share * 100)}% of ${WHERE[kind] ?? kind} ${sourceName}`);
		});
	}
}

export type Disagreement = { declared: string; observed: string; question: string };

/** The capture asked which of several colours is the brand's, with nothing the brand states to settle it. */
export type Doubt = { colors: string[]; question: string };

/** All colours of the material, and where the guideline and the site disagree about them. */
export function collect(evidence: Evidence): { seen: Seen[]; disagreements: Disagreement[]; doubts: Doubt[]; site?: string } {
	const into = new Collection();
	const captured = evidence.captured;
	const site = captured ? captured.source.name : evidence.sources.find((source) => source.kind === 'website')?.name;
	if (captured) fromCapture(into, captured.brand, captured.source.id, captured.source.name);
	for (const { source, extract } of evidence.extracts) {
		// The capture already gave this website's colours, with more detail than its extract.
		if (captured && source.id === captured.source.id) continue;
		if (extract.colors?.length) fromExtract(into, extract.colors, source.kind, source.id, source.name);
	}
	const disagreements: Disagreement[] = [];
	const doubts: Doubt[] = [];
	for (const conflict of captured?.brand.conflicts ?? []) {
		if (conflict.topic !== 'colour') continue;
		const declared = hexOf(conflict.declared?.split(/\s+/)[0]);
		const observed = (conflict.observed ?? '').split(/\s+/).map(hexOf).filter((hex): hex is string => hex !== undefined);
		if (declared && observed.length) disagreements.push({ declared, observed: observed[0], question: conflict.question });
		// "Main buttons are filled X, while the most-used brand colour is Y": two observed, none declared.
		else if (!declared && observed.length >= 2) doubts.push({ colors: observed, question: conflict.question });
	}
	return { seen: into.list, disagreements, doubts, site };
}
