import { parse } from 'culori';
import { TOKENS, type Draft, type FontFace, type OptionStep, type Token, type Tokens } from '#lib/brand.ts';
import { headingWeight, type Look } from '#lib/theme.ts';
import { typeScale } from '#lib/components/kit/typography/scale.ts';
import { brandUrl } from '#lib/server/links.ts';
import { publicReason } from '#lib/exports.ts';
import type { ExportContext } from '../index.ts';
import { slug } from '../slug.ts';
import { curveOf, genericOf, msOf, pxOf, rgbaOf, shadowLayers, stackOf, type Curve, type Rgba, type ShadowLayer } from './values.ts';

/**
 * The brand's tokens once, in numbers and names, for every token format (`formats/tokens.ts`,
 * `tailwind.ts`, `native.ts`). Built from the look the pages render (`lookOf`), so each file
 * says what `/brand` shows: the decided steps, shadcn's defaults for the rest, and the captured
 * values of an existing brand exactly as measured.
 */

export const MODES = ['light', 'dark'] as const;
export type Mode = (typeof MODES)[number];

/** What each colour role is for, as a token's description. */
export const ROLE: Record<Token, string> = {
	background: 'The page background.',
	foreground: 'Text on the page background.',
	card: 'The background of cards.',
	'card-foreground': 'Text on cards.',
	popover: 'The background of menus, popovers and tooltips.',
	'popover-foreground': 'Text in menus, popovers and tooltips.',
	primary: 'The brand colour: primary buttons, links, active states.',
	'primary-foreground': 'Text and icons on the brand colour.',
	secondary: 'Secondary buttons and quiet fills.',
	'secondary-foreground': 'Text on secondary fills.',
	muted: 'Muted backgrounds: table stripes, disabled fields, code.',
	'muted-foreground': 'Secondary text: captions, hints, placeholders.',
	accent: 'Hover and selected backgrounds of menu items and list rows.',
	'accent-foreground': 'Text on the accent background.',
	destructive: 'Errors and destructive actions.',
	border: 'Borders and dividers.',
	input: 'The borders of form fields.',
	ring: 'The focus ring.',
	'chart-1': 'The first chart series.',
	'chart-2': 'The second chart series.',
	'chart-3': 'The third chart series.',
	'chart-4': 'The fourth chart series.',
	'chart-5': 'The fifth chart series.'
};

export type ColorToken = { token: Token; description: string } & Record<Mode, Rgba>;

export type FontRole = 'heading' | 'body' | 'mono';

export type Font = {
	role: FontRole;
	face: FontFace;
	/** The family first, then the fallback stack, without quotes. */
	stack: string[];
	generic: 'serif' | 'sans-serif' | 'monospace';
	/** Where it loads from, in words for a comment or a description. */
	loads: string;
	/** The weight this role is set in (headings: semibold or the face's heaviest). */
	weight: number;
	/** Font files with absolute addresses, for a face the brand serves itself. */
	files: { url: string; weight: string; style: string; format?: string }[];
};

export type TextStyle = {
	id: string;
	name: string;
	role: FontRole;
	size: number;
	/** The size on a phone, where a heading shrinks with the screen. */
	minSize?: number;
	/** A multiple of the size. */
	lineHeight: number;
	/** In px, for formats that have no `em`. */
	letterSpacing: number;
	/** The same in em, as the pages write it. */
	letterSpacingEm: number;
	weight: number;
};

export type Shadow = { size: 'sm' | 'md' | 'lg'; css: string; description: string } & Record<Mode, ShadowLayer[]>;

export type BrandTokens = {
	name: string;
	/** A file name and identifier base: lower case, dashes. */
	slug: string;
	/** The brand page on this server, for a file's header. */
	page: string;
	/** The steps still at shadcn's default, in words for a header ("colors, motion"). */
	undecided: OptionStep[];
	colors: ColorToken[];
	fonts: Font[];
	/** One Google Fonts stylesheet for the faces that are on Google, or `undefined` when none is. */
	googleFonts?: string;
	/** `@font-face` rules for the faces the brand serves from files. */
	fontFaceCss: string;
	radius: {
		css: string;
		px: number;
		steps: { name: 'sm' | 'md' | 'lg' | 'xl' | '2xl'; factor: number; px: number }[];
		description: string;
		/** Buttons' own radius where the brand sets one apart (pill buttons beside small corners). */
		button?: { css: string; px: number };
	};
	/** The mode the brand itself appears in, when its material shows it is dark first. */
	ownMode?: 'dark';
	border: { css: string; px: number; outline: boolean; description: string };
	shadows: Shadow[];
	/** Shadow CSS that could not be read into layers, with the size it belongs to. Empty normally. */
	unreadShadows: string[];
	motion: {
		duration: string;
		ms: number;
		easing: string;
		curve: Curve;
		exact: boolean;
		description: string;
		/** How things appear on load or on scroll, where the brand has a speed of its own for that. */
		entrance?: { duration: string; ms: number; easing: string; curve: Curve; exact: boolean };
	};
	text: TextStyle[];
	/** What each visual step is, for a group's description, with where it came from. */
	about: Record<'fonts' | 'colors' | 'roundness' | 'surface' | 'motion', string>;
};

const VISUAL = ['fonts', 'colors', 'roundness', 'surface', 'motion'] as const;

/** The brand's name as a file name, as every export spells it. */
export const slugOf = slug;

/**
 * Text from the brand (its name, reasons, notes) as it may stand in any file's comments: one
 * line, and never the end of a block comment.
 */
export const plain = (text: string) => text.replace(/\s+/g, ' ').replace(/\*\//g, '* /').trim();

const round = (n: number, digits = 2) => Math.round(n * 10 ** digits) / 10 ** digits;

/** The heaviest weight of a face up to `limit`, or its lightest if all are heavier. */
const weightUpTo = (face: FontFace, limit: number) =>
	face.weights.length ? Math.max(...face.weights.filter((w) => w <= limit), Math.min(...face.weights)) : limit;

/** The colours of one mode as the pages set them: an outlined surface draws borders in the text colour. */
const modeTokens = (look: Look, mode: Mode): Tokens =>
	look.surface.outline
		? { ...look.colors[mode], border: look.colors[mode].foreground, input: look.colors[mode].foreground }
		: look.colors[mode];

/** What a step is and where it came from, in a sentence or two. */
function aboutOf(draft: Draft, look: Look, step: (typeof VISUAL)[number]): string {
	if (draft.chosen[step] === undefined) return "Not decided yet: shadcn/ui's default until it is.";
	const origin = draft.origins?.[step];
	const sentence = (text: string) => text.trim().replace(/[.\s]*$/, '.');
	// A captured value says what was measured in its origin's note; its own note says the same.
	if (origin?.from === 'captured')
		return sentence(`Captured from the brand's own material${origin.note ? `: ${origin.note}` : ''}`);
	const shape = step === 'roundness' || step === 'surface' || step === 'motion' ? look[step] : undefined;
	const what = {
		fonts: `${look.fonts.heading.family} for headings, ${look.fonts.body.family} for text, ${look.fonts.mono.family} for code`,
		colors: `Built around ${look.colors.recipe.anchor}`,
		roundness: '',
		surface: '',
		motion: ''
	}[step];
	return [shape ? `${shape.title}: ${shape.note}` : what, publicReason(draft.reasons?.[step]?.reason)].filter(Boolean).map((part) => sentence(part!)).join(' ');
}

function fontOf(role: FontRole, face: FontFace, origin: string): Font {
	const files = face.source === 'files' ? (face.files ?? []) : [];
	const loads =
		face.source === 'system'
			? 'the reader’s own system (nothing to load)'
			: face.source === 'files'
				? files.length
					? 'the brand’s own font files'
					: 'font files the brand has that this server does not serve (install them)'
				: 'Google Fonts';
	return {
		role,
		face,
		stack: stackOf(face.family, face.fallback),
		generic: genericOf(face.fallback),
		loads,
		weight: role === 'heading' ? headingWeight(face) : weightUpTo(face, 400),
		files: files.map((file) => ({
			...file,
			// A source file is served by this server (`/sources/...`); an address of the brand's own site stays.
			url: /^https?:\/\//.test(file.url) ? file.url : brandUrl(origin, file.url.startsWith('/') ? file.url : `/${file.url}`)
		}))
	};
}

const FORMAT: Record<string, string> = { woff2: 'woff2', woff: 'woff', ttf: 'truetype', otf: 'opentype' };

/** `@font-face` rules for faces that are served from files, with absolute addresses. */
function fontFaces(fonts: Font[]): string {
	const seen = new Set<string>();
	const rules: string[] = [];
	for (const font of fonts)
		for (const file of font.files) {
			const key = `${font.face.family}|${file.url}`;
			if (seen.has(key)) continue;
			seen.add(key);
			const ext = file.url.split('?')[0].split('.').pop()?.toLowerCase() ?? '';
			const format = file.format ?? FORMAT[ext];
			rules.push(
				`@font-face {\n\tfont-family: "${font.face.family.replace(/"/g, '\\"')}";\n\tsrc: url("${file.url.replace(/"/g, '%22')}")${format ? ` format("${format}")` : ''};\n\tfont-weight: ${file.weight || '400'};\n\tfont-style: ${file.style || 'normal'};\n\tfont-display: swap;\n}`
			);
		}
	return rules.join('\n\n');
}

/** One Google Fonts stylesheet for the faces on Google (left out: file and system faces). */
function googleFontsHref(fonts: Font[]): string | undefined {
	const weights = new Map<string, Set<number>>();
	for (const { face } of fonts) {
		if (face.source && face.source !== 'google') continue;
		const set = weights.get(face.family) ?? new Set<number>();
		for (const weight of face.weights) set.add(weight);
		weights.set(face.family, set);
	}
	if (!weights.size) return undefined;
	const families = [...weights].map(
		([family, set]) => `family=${encodeURIComponent(family).replace(/%20/g, '+')}${set.size ? `:wght@${[...set].sort((a, b) => a - b).join(';')}` : ''}`
	);
	return `https://fonts.googleapis.com/css2?${families.join('&')}&display=swap`;
}

/** The brand's tokens for an export. */
export function brandTokens(context: ExportContext): BrandTokens {
	const { draft, look, origin } = context;
	const tokens = { light: modeTokens(look, 'light'), dark: modeTokens(look, 'dark') };
	const about = Object.fromEntries(VISUAL.map((step) => [step, plain(aboutOf(draft, look, step))])) as BrandTokens['about'];

	const colors: ColorToken[] = TOKENS.map((token) => ({
		token,
		description: ROLE[token],
		light: rgbaOf(parse(tokens.light[token]) ?? undefined, tokens.light[token]),
		dark: rgbaOf(parse(tokens.dark[token]) ?? undefined, tokens.dark[token])
	}));

	const fonts = [
		fontOf('heading', look.fonts.heading, origin),
		fontOf('body', look.fonts.body, origin),
		fontOf('mono', look.fonts.mono, origin)
	];

	const radiusPx = pxOf(look.roundness.radius) ?? 0;
	const steps = ([
		['sm', 0.6],
		['md', 0.8],
		['lg', 1],
		['xl', 1.4],
		['2xl', 1.8]
	] as const).map(([name, factor]) => ({ name, factor, px: round(radiusPx * factor) }));

	const unreadShadows: string[] = [];
	const shadows: Shadow[] = (['sm', 'md', 'lg'] as const).map((size) => {
		const css = look.surface.shadow[size];
		const read = (mode: Mode) => {
			const layers = shadowLayers(css, tokens[mode]);
			if (!layers && mode === 'light') unreadShadows.push(`${size}: ${css}`);
			return layers ?? [];
		};
		return {
			size,
			css,
			description: {
				sm: 'Small elevation: cards, buttons, fields.',
				md: 'Medium elevation: menus and popovers.',
				lg: 'Large elevation: dialogs and sheets.'
			}[size],
			light: read('light'),
			dark: read('dark')
		};
	});

	const { curve, exact } = curveOf(look.motion.easing);
	const body = fonts[1];
	const heading = fonts[0];
	const style = (id: string, name: string, font: Font, size: number, lineHeight: number, em: number, weight: number): TextStyle => ({
		id,
		name,
		role: font.role,
		size,
		lineHeight,
		letterSpacing: round(em * size, 3),
		letterSpacingEm: em,
		weight
	});
	// Headings from the kit's type scale (its Typography page), the same as in brand.json; the text
	// steps are the sizes and leading shadcn/ui's components are set in.
	const scale = typeScale(look.fonts);
	const text = [
		...scale.steps
			.filter((step) => /^h[1-4]$/.test(step.id))
			.map((step) => ({
				...style(`heading-${step.id.slice(1)}`, step.name, heading, step.px, step.lineHeight, step.tracking, headingWeight(look.fonts.heading)),
				...(step.minPx < step.px ? { minSize: step.minPx } : {})
			})),
		style('body', 'Body', body, 16, 1.5, 0, weightUpTo(body.face, 400)),
		style('small', 'Small', body, 14, 1.43, 0, weightUpTo(body.face, 400)),
		style('button', 'Button', body, 14, 1.43, 0, weightUpTo(body.face, 500)),
		style('code', 'Code', fonts[2], 14, 1.43, 0, weightUpTo(fonts[2].face, 400))
	];

	return {
		name: plain(draft.name || 'Brand'),
		slug: slugOf(draft.name || 'brand'),
		page: brandUrl(origin, '/brand'),
		undecided: VISUAL.filter((step) => draft.chosen[step] === undefined),
		colors,
		fonts,
		googleFonts: googleFontsHref(fonts),
		fontFaceCss: fontFaces(fonts),
		radius: {
			css: look.roundness.radius,
			px: radiusPx,
			steps,
			description: `The base corner radius (lg); the other steps are multiples of it. ${about.roundness}`,
			...(look.roundness.buttonRadius ? { button: { css: look.roundness.buttonRadius, px: pxOf(look.roundness.buttonRadius) ?? 9999 } } : {})
		},
		...(look.colors.ownMode === 'dark' ? { ownMode: 'dark' as const } : {}),
		border: {
			css: look.surface.borderWidth,
			px: pxOf(look.surface.borderWidth) ?? 1,
			outline: Boolean(look.surface.outline),
			description: `The width of every border. ${about.surface}`
		},
		shadows,
		unreadShadows,
		motion: {
			duration: look.motion.duration,
			ms: msOf(look.motion.duration),
			easing: look.motion.easing,
			curve,
			exact,
			description: about.motion,
			...(look.motion.entrance
				? { entrance: { duration: look.motion.entrance.duration, ms: msOf(look.motion.entrance.duration), easing: look.motion.entrance.easing, ...curveOf(look.motion.entrance.easing) } }
				: {})
		},
		text,
		about
	};
}

/** The header line every file starts with: what it is, and what is not decided yet. */
export function headline(tokens: BrandTokens, what: string): string[] {
	return [
		`${tokens.name}: ${what}`,
		`Made from the brand at ${tokens.page}; it matches what that page shows.`,
		...(tokens.undecided.length ? [`Not decided yet, so still shadcn/ui's default: ${tokens.undecided.join(', ')}.`] : [])
	];
}
