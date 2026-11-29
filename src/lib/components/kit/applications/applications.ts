import type { Draft } from '#lib/brand.ts';
import { copyOf } from '#lib/components/brand/kit.ts';
import { contrastOf } from '#lib/components/kit/colors/sheet.ts';
import { hexOf, mediaOf } from '#lib/components/kit/media/media.ts';
import type { ScaleStep, Scale } from '#lib/components/kit/typography/scale.ts';
import type { ExportEntry } from '#lib/exports.ts';
import type { Source } from '#lib/intake.ts';
import type { Look } from '#lib/theme.ts';

/**
 * What the kit's Applications page is made of, without drawing anything: the eight pieces of the
 * brand at work and their real sizes, the brand's own words to set them in, which logo goes on
 * which ground, the pictures the sources hold, the type scale at the size of a piece, and the
 * email signature as HTML to paste. The page and the PNG exporter both read the list from here,
 * so a piece that is shown can always be downloaded at its real size.
 */

/** One piece of the brand at work, at its real size. */
export type Application = {
	/** In the address (`?only=<name>`) and in the export's file name (`applications/<name>.png`). */
	name: string;
	title: string;
	/** What it is for, in a sentence. */
	what: string;
	/** Its size in CSS pixels: what it is laid out in. */
	width: number;
	height: number;
	/** Pixels per CSS pixel in the PNG. */
	scale: number;
	/** Its real size as a person says it ("1080 × 1080 px", "85 × 55 mm at 300 dpi"). */
	size: string;
	/** Dots to the inch of a printed piece, written into the PNG so a layout program places it at its real size. */
	dpi?: number;
	/** The widest it is shown on the page, in CSS pixels; tall pieces stay small enough to see whole. */
	shown: number;
};

/**
 * Print resolution for the business card. The card is laid out in printer's dots, one CSS pixel
 * each, so its PNG comes out at exactly 85 by 55 mm at 300 dpi (a browser takes pictures in whole
 * CSS pixels, which millimetres at 96 to the inch are not).
 */
const DPI = 300;
/** Pixels of the business card in a millimetre. */
export const MM = DPI / 25.4;
/** Pixels of the business card in a typographic point. */
export const PT = DPI / 72;

export const APPLICATIONS: Application[] = [
	{
		name: 'landing',
		title: 'Landing page',
		what: 'The first screen of the website: the promise, what it means, and the one thing to do.',
		width: 1440,
		height: 900,
		scale: 2,
		size: '1440 × 900 px, at 2×',
		shown: 1440
	},
	{
		name: 'product',
		title: 'Product card',
		what: 'What the brand offers, on one card, as it appears on a pricing or product page.',
		width: 720,
		height: 900,
		scale: 2,
		size: '720 × 900 px, at 2×',
		shown: 420
	},
	{
		name: 'app-screen',
		title: 'App screen',
		what: 'The brand on a phone: the home screen of an app.',
		width: 390,
		height: 844,
		scale: 3,
		size: '390 × 844 pt, at 3×',
		shown: 300
	},
	{
		name: 'post',
		title: 'Social post',
		what: 'A square post for Instagram, LinkedIn and the like.',
		width: 1080,
		height: 1080,
		scale: 1,
		size: '1080 × 1080 px',
		shown: 560
	},
	{
		name: 'story',
		title: 'Story',
		what: 'A full-screen story, 9 to 16, for Instagram, TikTok and WhatsApp.',
		width: 1080,
		height: 1920,
		scale: 1,
		size: '1080 × 1920 px',
		shown: 320
	},
	{
		name: 'slide',
		title: 'Presentation slide',
		what: 'A slide of a deck, 16 to 9: the brand’s promise and what it stands on.',
		width: 1920,
		height: 1080,
		scale: 1,
		size: '1920 × 1080 px',
		shown: 1440
	},
	{
		name: 'business-card',
		title: 'Business card, front',
		what: 'The front of the business card.',
		width: Math.round(85 * MM),
		height: Math.round(55 * MM),
		scale: 1,
		size: '85 × 55 mm at 300 dpi',
		dpi: DPI,
		shown: 440
	},
	{
		name: 'business-card-back',
		title: 'Business card, back',
		what: 'The back of the business card.',
		width: Math.round(85 * MM),
		height: Math.round(55 * MM),
		scale: 1,
		size: '85 × 55 mm at 300 dpi',
		dpi: DPI,
		shown: 440
	},
	{
		name: 'email-signature',
		title: 'Email signature',
		what: 'The signature under every email, as a picture and as HTML to paste into a mail program.',
		width: 600,
		height: 200,
		scale: 2,
		size: '600 × 200 px, at 2×',
		shown: 600
	}
];

export const applicationOf = (name: string) => APPLICATIONS.find((app) => app.name === name);

/** The PNG's own size in pixels. */
export const pixels = (app: Application) => ({ width: Math.round(app.width * app.scale), height: Math.round(app.height * app.scale) });

/** The export file of a piece: `applications/<name>.png`, and `-dark` for the dark version. */
export const pngFile = (name: string, mode: 'light' | 'dark' = 'light') => `applications/${name}${mode === 'dark' ? '-dark' : ''}.png`;

/** The piece and the mode an export file stands for, or undefined if it is none of them. */
export function parsePngFile(file: string): { app: Application; mode: 'light' | 'dark' } | undefined {
	const match = /^applications\/([a-z-]+?)(-dark)?\.png$/.exec(file);
	const app = match && applicationOf(match[1]);
	return app ? { app, mode: match[2] ? 'dark' : 'light' } : undefined;
}

/** Everything a piece is drawn from. */
export type Brand = {
	name: string;
	words: Words;
	logos: Logos | null;
	pictures: Picture[];
	scale: Scale;
	look: Look;
	mode: 'light' | 'dark';
};

/**
 * A file name from a brand name, the same rule as the exports' `slug` (`server/exports/slug.ts`,
 * which a page cannot import): "Rocket & Code" is `rocket-and-code` in every file of a brand. A test
 * keeps the two alike.
 */
export const slug = (name: string) =>
	name
		.normalize('NFKD')
		.replace(/[\u0300-\u036f]/g, '')
		.replace(/ß/g, 'ss')
		.toLowerCase()
		.replace(/&/g, ' and ')
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '') || 'brand';

// ---------- the brand's words ----------

/** A point the brand makes: a value with its meaning, or one sentence of its own material. */
export type Point = { title?: string; text: string };

export type Words = {
	headline: string;
	body: string;
	button: string;
	/** A short line the brand states about itself, when it is not the headline already. */
	tagline?: string;
	/** Up to four things the brand stands on. */
	points: Point[];
	/** Its website, as a person writes it (`lumenandrye.example`), if a source says. */
	domain?: string;
	/** The website's address, for a link. */
	site?: string;
};

const clean = (text: string | undefined) => text?.replace(/\s+/g, ' ').trim() ?? '';
const same = (a: string, b: string) => clean(a).toLowerCase().replace(/[.!?]$/, '') === clean(b).toLowerCase().replace(/[.!?]$/, '');

/** The sentences of a text. */
export const sentences = (text: string) =>
	clean(text)
		.split(/(?<=[.!?])\s+(?=[A-ZÄÖÜ0-9"“‘'])/)
		.map((part) => part.trim())
		.filter(Boolean);

/**
 * Sentences of the brand's own material that can stand alone on a card: short enough, a whole
 * sentence, and not a note about the material itself (a hex value, a list after a colon).
 */
function standalone(text: string): string[] {
	return sentences(text).filter(
		(line) => line.length >= 24 && line.length <= 110 && /[.!?]$/.test(line) && !/[#:;()[\]{}<>@]|https?:/.test(line) && !broken(line)
	);
}

/**
 * A line that lost words on the way ("U1, U2, and U3" with the names in links read as ", , and "):
 * doubled commas, or a list that ends on its "and".
 */
export const broken = (line: string) => /,\s*,|,\s*(and|or|und|oder)\s*[,.]|\b(and|or|und|oder)\s*[.!?]?$/i.test(line.trim());

/** The brand's website from its sources: the host without `www.`, and the address. */
function siteOf(sources: Source[]): { domain: string; site: string } | undefined {
	for (const source of sources) {
		if (source.kind !== 'website' || !source.url) continue;
		try {
			const url = new URL(source.url);
			if (url.protocol === 'http:' || url.protocol === 'https:') return { domain: url.hostname.replace(/^www\./, ''), site: url.origin };
		} catch {
			// not an address: skip it
		}
	}
	return undefined;
}

/**
 * The words the pieces are set in, all of them the brand's own: the voice's samples once it is
 * decided; before that what its material states (the tagline and description a website gave,
 * its copy), then its strategy (`copyOf`). The points are its values with their meanings, or else
 * sentences from its material.
 */
export function wordsOf(draft: Draft, sources: Source[]): Words {
	const fallback = copyOf(draft);
	const read = sources.filter((source) => source.status === 'read' && source.extract);
	const facts = read.map((source) => source.extract!.facts ?? {});
	const copy = read.map((source) => source.extract!.copy);
	const stated = (pick: (f: (typeof facts)[number]) => string | undefined) => facts.map((f) => clean(pick(f))).find(Boolean);
	const voice = draft.chosen.voice?.samples;

	const tagline = stated((f) => f.tagline);
	// The first line of the material that is whole: a fragment is no headline.
	const whole = (kind: 'headlines' | 'body' | 'buttons') => clean(copy.find((c) => c?.[kind]?.length)?.[kind].find((line) => clean(line) && !broken(line)));
	const headline = clean(voice?.headline) || tagline || whole('headlines') || fallback.headline;
	const body = clean(voice?.body) || stated((f) => f.description) || whole('body') || fallback.body;
	const button = clean(voice?.button) || whole('buttons') || fallback.button;

	let points: Point[] = (draft.chosen.values ?? []).map((value) => ({ title: value.value, text: value.meaning }));
	if (!points.length) {
		const texts = [
			...facts.map((f) => f.description ?? ''),
			...sources.filter((source) => source.kind === 'text').map((source) => source.text ?? source.extract?.text ?? ''),
			...read.filter((source) => source.kind !== 'text').map((source) => source.extract!.text ?? ''),
			draft.strategy.mission ?? '',
			draft.strategy.vision ?? '',
			draft.strategy.positioning ?? ''
		];
		const seen = new Set<string>();
		for (const line of texts.flatMap(standalone)) {
			const key = line.toLowerCase();
			if (seen.has(key) || same(line, headline) || clean(body).includes(line)) continue;
			seen.add(key);
			points.push({ text: line });
		}
	}
	if (!points.length && draft.strategy.personality?.length)
		points = draft.strategy.personality.map((word) => ({ text: word.charAt(0).toUpperCase() + word.slice(1) }));

	return {
		headline,
		body: same(body, headline) ? '' : body,
		button,
		...(tagline && !same(tagline, headline) ? { tagline } : {}),
		points: points.slice(0, 4),
		...siteOf(sources)
	};
}

// ---------- the logo on each ground ----------

/** A logo to set on a ground: the picture, and whether it needs a small tile of the light ground behind it to read. */
/** A logo where it sits: `tile` puts it on a small tile of the light background (`tileOn` dark: of the dark one). */
export type PlacedLogo = { src: string; tile: boolean; tileOn?: 'light' | 'dark' };

export type Logos = {
	/** On the page's own background in the open mode. */
	ground: PlacedLogo;
	/** On the brand colour. */
	brand: PlacedLogo;
	/** True when the logo already carries the name (a wordmark or a lockup), so the name is not set beside it. */
	named: boolean;
	/** Width to height of the drawing. */
	ratio: number;
};

const ready = (exports: ExportEntry[], file: string) => exports.find((entry) => entry.file === file && !entry.unavailable)?.href;

/** Whether a colour is light: its relative luminance is above the middle grey's. */
export function isLight(color: string): boolean {
	const hex = hexOf(color);
	if (!hex) return true;
	const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
	return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.3;
}

/**
 * Which logo goes where. On light grounds the logo as it is; on dark ones the version made for
 * them, else the white one-colour logo; on the brand colour the one-colour logo in the colour of
 * the text that sits there. Where no version exists, the logo sits on a small tile of the light
 * background rather than vanishing. `address` turns an export's address into one to load
 * (pages pass `at`). `readable`, where the kit has measured it (the layout's `frameLogo`), names
 * the file that really reads on the light and the dark ground and wins: a logo stored white is
 * invisible on a light page however it is placed.
 */
export function logosOf(
	logo: string | null,
	exports: ExportEntry[],
	look: Look,
	mode: 'light' | 'dark',
	shape: { ratio: number; text: boolean } | null,
	address: (path: string) => string,
	readable?: { light: string | null; dark: string | null }
): Logos | null {
	if (!logo) return null;
	const file = (name: string) => {
		const href = ready(exports, name);
		return href ? address(href) : undefined;
	};
	const white = file('logo-mono-white.svg');
	const black = file('logo-mono-black.svg');
	const onDark = file('logo-on-dark.svg') ?? white;
	const placed: PlacedLogo = mode === 'dark' ? (onDark ? { src: onDark, tile: false } : { src: logo, tile: true }) : { src: logo, tile: false };
	const measured = readable?.[mode];
	// Nothing reads on this ground: the logo is drawn for the other one, so it sits on a tile of that.
	const ground: PlacedLogo = !readable
		? placed
		: measured
			? { src: measured, tile: false }
			: { src: logo, tile: true, tileOn: mode === 'light' ? 'dark' : 'light' };
	const lightText = isLight(look.colors[mode]['primary-foreground']);
	const mono = lightText ? white : black;
	const brand: PlacedLogo = mono ? { src: mono, tile: false } : { src: logo, tile: true };
	const ratio = shape?.ratio && Number.isFinite(shape.ratio) && shape.ratio > 0 ? shape.ratio : 1;
	return { ground, brand, named: Boolean(shape?.text) || ratio >= 2.4, ratio };
}

/** Width, height and whether it holds lettering, read from an SVG's source. */
export function svgShape(svg: string): { ratio: number; text: boolean } | null {
	const box = /viewBox\s*=\s*["']\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(svg);
	const width = Number(box?.[1] ?? /\swidth\s*=\s*["']([\d.]+)/i.exec(svg)?.[1]);
	const height = Number(box?.[2] ?? /\sheight\s*=\s*["']([\d.]+)/i.exec(svg)?.[1]);
	if (!(width > 0 && height > 0)) return null;
	return { ratio: width / height, text: /<text[\s>]/i.test(svg) };
}

// ---------- pictures ----------

export type Picture = { src: string; alt: string; ratio?: number };

/** The brand's own pictures from its sources, large ones first; logos and films are left out. */
export function picturesOf(sources: Source[], address: (path: string) => string): Picture[] {
	return mediaOf(sources)
		.filter((item) => item.kind === 'image' && !/\.svg$/i.test(item.download) && (!item.width || item.width >= 480))
		.sort((a, b) => (b.width ?? 600) * (b.height ?? 600) - (a.width ?? 600) * (a.height ?? 600))
		.map((item) => ({ src: address(item.src), alt: item.alt, ratio: item.width && item.height ? item.width / item.height : undefined }));
}

// ---------- type at the size of a piece ----------

/**
 * A step of the brand's type scale as an inline style, for a piece where the running text is
 * `base` pixels instead of the screen's 16: every step grows by the same factor, so the steps keep
 * the brand's ratio, weights, leading and spacing.
 */
export function typeAt(scale: Scale, id: string, base: number): string {
	const step: ScaleStep | undefined = scale.steps.find((entry) => entry.id === id);
	if (!step) return '';
	const px = Math.round(step.px * (base / scale.base) * 10) / 10;
	const family = step.role === 'heading' ? 'var(--font-heading)' : step.role === 'mono' ? 'var(--font-mono)' : 'var(--font-sans)';
	const weight = step.role === 'heading' ? 'var(--heading-weight)' : String(step.weight);
	return [
		`font-family:${family}`,
		`font-size:${px}px`,
		`font-weight:${weight}`,
		`line-height:${step.lineHeight}`,
		step.tracking ? `letter-spacing:${step.tracking}em` : '',
		step.role === 'heading' ? 'text-wrap:balance' : 'text-wrap:pretty'
	]
		.filter(Boolean)
		.join(';');
}

/**
 * The heading step a line is set in: the largest of `steps` (largest first) that a line this long
 * fills without running to too many lines.
 */
export function stepFor(text: string, steps: string[], limits: number[]): string {
	const length = text.length;
	for (let i = 0; i < steps.length; i++) if (length <= (limits[i] ?? Infinity)) return steps[i];
	return steps.at(-1)!;
}

/** A radius of the brand, grown with a piece: `rounded-lg` is the brand's radius at 16 px text. */
export const radiusAt = (factor: number, times = 1) => `calc(var(--radius) * ${times * factor})`;

/**
 * A button's radius, grown with a piece as `radiusAt` does: the brand's button radius where it
 * has one (`--radius-button`, a pill stays a pill), else shadcn's `rounded-md`.
 */
export const buttonRadiusAt = (factor: number) => `calc(var(--radius-button, calc(var(--radius) * 0.8)) * ${factor})`;

// ---------- the email signature as HTML ----------

const escape = (text: string) =>
	text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** A family for an email: the brand's face first, then a safe face of the same kind, without quotes that would end the attribute. */
const mailFamily = (family: string, fallback: string) => {
	const kind = /(^|[\s,])serif\b/.test(fallback) && !/sans-serif/.test(fallback) ? "Georgia, 'Times New Roman', serif" : 'Helvetica, Arial, sans-serif';
	return `'${family.replace(/[^\p{L}\p{N} -]/gu, '')}', ${kind}`;
};

/**
 * The signature as HTML a mail program takes: one table, inline styles, colours in hex (mail
 * programs do not read OKLCH), the logo as a picture from this server at `logoUrl`. Always light,
 * since most mail is read on white.
 */
export function signatureHtml(options: { name: string; words: Words; look: Look; logoUrl?: string; named: boolean }): string {
	const { name, words, look, logoUrl, named } = options;
	const site = words.site;
	const colors = look.colors.light;
	const hex = (token: keyof typeof colors, fallback: string) => hexOf(colors[token]) ?? fallback;
	const ink = hex('foreground', '#111111');
	const muted = hex('muted-foreground', '#666666');
	const accent = hex('primary', '#111111');
	// The link is text on white: the brand colour only where it reads there, else the ink.
	const link = contrastOf(accent, '#ffffff') >= 4.5 ? accent : ink;
	const heading = mailFamily(look.fonts.heading.family, look.fonts.heading.fallback);
	const body = mailFamily(look.fonts.body.family, look.fonts.body.fallback);
	const line = words.tagline ?? words.headline;
	const rows = [
		named && logoUrl ? '' : `<div style="font-family:${heading};font-size:18px;line-height:24px;font-weight:600;color:${ink};">${escape(name)}</div>`,
		line ? `<div style="font-family:${body};font-size:13px;line-height:19px;color:${muted};padding-top:2px;">${escape(line)}</div>` : '',
		words.domain && site
			? `<div style="font-family:${body};font-size:13px;line-height:19px;padding-top:6px;"><a href="${escape(site)}" style="color:${link};text-decoration:none;font-weight:600;">${escape(words.domain)}</a></div>`
			: ''
	].filter(Boolean);
	const logoCell = logoUrl
		? `<td style="padding:0 16px 0 0;vertical-align:middle;"><img src="${escape(logoUrl)}" alt="${escape(name)}" height="${named ? 32 : 48}" style="display:block;height:${named ? 32 : 48}px;width:auto;border:0;"></td>`
		: '';
	return [
		'<table cellpadding="0" cellspacing="0" border="0" role="presentation" style="border-collapse:collapse;">',
		'<tr>',
		logoCell,
		`<td style="padding:0 0 0 16px;border-left:3px solid ${accent};vertical-align:middle;">${rows.join('')}</td>`,
		'</tr>',
		'</table>'
	]
		.filter(Boolean)
		.join('\n');
}
