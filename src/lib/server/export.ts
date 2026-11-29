import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { converter, differenceCiede2000 } from 'culori';
import {
	hex,
	type Brand,
	type ButtonValue,
	type CardValue,
	type ColorValue,
	type Entry,
	type Evidence,
	type FontFaceFile,
	type FontFamilyValue,
	type ImageValue,
	type LogoValue,
	type Source as EntrySource,
	type TextStyleValue
} from '#lib/brand-json.ts';
import { TOKENS, type DecisionArea, type Draft, type FontFace, type Origin, type Step, type Token } from '#lib/brand.ts';
import { SOURCE_NAMES, sourceFileUrl, type SeenColor, type SeenImage, type SeenLogo, type Source } from '#lib/intake.ts';
import { cssFamily, fontsHref, headingWeight, lookOf, sharedVars, type Look } from '#lib/theme.ts';
import { typeScale } from '#lib/components/kit/typography/scale.ts';
import { SVG_HEADERS, file, finished } from './board.ts';
import { loadDraft } from './draft.ts';
import { contextOf, exporterFor, registryEntries } from './exports/index.ts';
import { slug } from './exports/slug.ts';
import { publicReason, type ExportEntry } from '#lib/exports.ts';
import { sourcePath } from './intake/sources.ts';
import { brandPath, brandUrl, selfFetch } from './links.ts';
import { exportDraft, visibleSources } from './public-view.ts';
import { checkedSvg, png } from './logo.ts';
import { drawableOnly, forLightGround, renderPng } from './logo-variants.ts';

/**
 * Everything a finished brand can be taken away as: `brand.json`, the shadcn/ui theme as a
 * registry item and as CSS, the logo files, and the brand page as one HTML file. The theme is
 * built from the same variables the pages render with (`theme.ts`), so it matches the preview.
 *
 * A brand adopted from its own material may have faces that are not on Google Fonts: the brand's
 * own font files (`source: 'files'`) or a face the reader has installed (`system`). Those cannot
 * be shadcn `registry:font` items (the CLI only knows Google), so the theme brings them itself:
 * `@font-face` rules, and the font variable and its selector set the way the CLI sets them for a
 * Google face.
 */

export const EXPORTS = [
	'brand.json',
	'theme.json',
	'theme.css',
	'logo.svg',
	'logo.png',
	'logo-animated.svg',
	'brand.html'
] as const;
export type ExportName = (typeof EXPORTS)[number];

/**
 * The three fonts as registry items of their own. `theme.json` names them as its dependencies, so
 * the shadcn CLI fetches them with it; nobody needs to open them by hand.
 */
const FONTS = {
	'font-sans.json': { face: 'body', variable: '--font-sans', selector: undefined },
	'font-heading.json': { face: 'heading', variable: '--font-heading', selector: 'h1, h2, h3, h4, h5, h6' },
	// Without a selector the CLI would put the mono font on <html>, next to the body font.
	'font-mono.json': { face: 'mono', variable: '--font-mono', selector: 'code, kbd, samp, pre' }
} as const;
type FontFile = keyof typeof FONTS;

/** The role of a face in a look, as `FONTS` names it. */
type FontRole = (typeof FONTS)[FontFile]['face'];

/** A face is on Google Fonts unless it says otherwise (every preset is). */
export const onGoogle = (face: FontFace) => (face.source ?? 'google') === 'google';


const VISUAL = ['fonts', 'colors', 'roundness', 'surface', 'motion'] as const satisfies readonly Step[];

/** The steps without a decision. Their part of the theme is shadcn's default until they have one. */
export const undecided = (draft: Draft): Step[] => VISUAL.filter((step) => draft.chosen[step] === undefined);

// ---------- theme ----------

/** shadcn's sidebar component has colour roles of its own; they follow the roles the brand has. */
const SIDEBAR: Record<string, Token> = {
	sidebar: 'card',
	'sidebar-foreground': 'foreground',
	'sidebar-primary': 'primary',
	'sidebar-primary-foreground': 'primary-foreground',
	'sidebar-accent': 'accent',
	'sidebar-accent-foreground': 'accent-foreground',
	'sidebar-border': 'border',
	'sidebar-ring': 'ring'
};

type Vars = Record<string, string>;

/**
 * The theme as three sets of variables, named without the leading dashes as a registry item wants
 * them: `light` for `:root`, `dark` for `.dark`, and `theme` for Tailwind's `@theme inline`.
 * The fonts are not in here: the registry item and the CSS file deliver them differently.
 */
function themeVarsOf(look: Look): { light: Vars; dark: Vars; theme: Vars } {
	const shared = sharedVars(look);
	const colours = (mode: 'light' | 'dark') => ({
		...look.colors[mode],
		// An outlined surface draws its borders in the text colour, as `themeVars` does for the pages.
		...(look.surface.outline ? { border: look.colors[mode].foreground, input: look.colors[mode].foreground } : {}),
		...Object.fromEntries(Object.entries(SIDEBAR).map(([name, token]) => [name, look.colors[mode][token]]))
	});
	// Tailwind puts every shadow in one list with its rings, and `none` in a list is not valid CSS:
	// the whole box-shadow, focus ring included, would be dropped. This is its own "no shadow".
	const shadow = (size: 'sm' | 'md' | 'lg') => shared[`--shadow-${size}`].replace(/^none$/, '0 0 #0000');
	return {
		// Buttons' own radius only where the brand sets one apart, so nothing changes for the others.
		light: {
			...colours('light'),
			radius: shared['--radius'],
			...(look.roundness.buttonRadius ? { 'radius-button': look.roundness.buttonRadius } : {}),
			// How things appear, only where the brand has a speed of its own for that (as `themeVars`).
			...(look.motion.entrance ? { 'duration-entrance': look.motion.entrance.duration, 'easing-entrance': look.motion.entrance.easing } : {})
		},
		dark: colours('dark'),
		// The radius steps are the ones the brand pages use (`app.css`), so a corner is as round in
		// the project as in the preview.
		theme: {
			'radius-sm': 'calc(var(--radius) * 0.6)',
			'radius-md': 'calc(var(--radius) * 0.8)',
			'radius-lg': 'var(--radius)',
			'radius-xl': 'calc(var(--radius) * 1.4)',
			'radius-2xl': 'calc(var(--radius) * 1.8)',
			// shadcn components ask for `shadow-xs` on buttons and inputs: the smallest step.
			'shadow-xs': shadow('sm'),
			'shadow-sm': shadow('sm'),
			'shadow-md': shadow('md'),
			'shadow-lg': shadow('lg'),
			// Every `border` and every `transition-*` utility follows the brand.
			'default-border-width': shared['--border-width'],
			'default-transition-duration': shared['--duration'],
			'default-transition-timing-function': shared['--easing'],
			'ease-brand': shared['--easing']
		}
	};
}

/** The font stacks under their variable names, for `@theme inline`. */
const fontVars = (look: Look): Vars =>
	Object.fromEntries(Object.values(FONTS).map(({ variable }) => [variable.slice(2), sharedVars(look)[variable]]));

/** Families that have no variable version, on Google Fonts or on Fontsource: one file per weight. */
const STATIC = new Set(['Anton', 'IBM Plex Mono', 'Instrument Serif']);

/**
 * One font of the brand as a `registry:font` item. The shadcn CLI turns it into what the project's
 * framework wants: `next/font/google` in the layout of a Next.js app, and elsewhere the Fontsource
 * npm package with an `@import` in the CSS. Either way the font files are served by the project
 * itself, and the font variable is set in `@theme inline`.
 */
export function fontItem(draft: Draft, file: FontFile) {
	const { face: role, variable, selector } = FONTS[file];
	const face = lookOf(draft).fonts[role];
	const fixed = STATIC.has(face.family);
	const id = slug(face.family);
	return {
		$schema: 'https://ui.shadcn.com/schema/registry-item.json',
		name: `${file.replace('.json', '')}-${id}`,
		type: 'registry:font',
		title: face.family,
		description: `${face.family}: the ${role} font of ${draft.name}.`,
		font: {
			// Fontsource registers a variable font under its name plus "Variable".
			family: `'${face.family}${fixed ? '' : ' Variable'}', ${face.fallback}`,
			provider: 'google',
			import: face.family.replaceAll(' ', '_'),
			variable,
			// A variable font has every weight. A fixed one must name them for next/font; its
			// Fontsource package brings the regular weight only, heavier ones are synthesised.
			...(fixed ? { weight: face.weights.map(String) } : {}),
			subsets: ['latin'],
			...(selector ? { selector } : {}),
			dependency: `@fontsource${fixed ? '' : '-variable'}/${id}`
		}
	};
}

/** The roles of a look whose face is not on Google Fonts, with that face. */
const ownFaces = (look: Look) =>
	(Object.entries(FONTS) as [FontFile, (typeof FONTS)[FontFile]][])
		.map(([file, spec]) => ({ file, ...spec, font: look.fonts[spec.face as FontRole] }))
		.filter(({ font }) => !onGoogle(font));

/**
 * The Google Fonts stylesheet for the faces of a look that are on Google, or nothing if none is.
 * A face that is not on Google is swapped for one that is: `fontsHref` merges a family it sees
 * twice, so the swap adds nothing, and with every face on Google the address is the one the pages
 * load.
 */
export function googleFontsHref(look: Look): string | undefined {
	const faces = [look.fonts.heading, look.fonts.body, look.fonts.mono];
	const google = faces.find(onGoogle);
	if (!google) return undefined;
	const pick = (face: FontFace) => (onGoogle(face) ? face : google);
	return fontsHref([{ ...look, fonts: { ...look.fonts, heading: pick(look.fonts.heading), body: pick(look.fonts.body), mono: pick(look.fonts.mono) } }]);
}

/** One `@font-face` rule of a face that loads from its own files. */
export type FaceRule = {
	family: string;
	weight: string;
	style: string;
	/** Absolute address of the file. */
	url: string;
	format?: string;
	/**
	 * For a file of a source: its name among the exports (`fonts/fraunces-600-normal.woff2`) and
	 * where it is on disk. It is served from there rather than from `/sources/`, because a page
	 * on another site may only use a font that is sent with CORS headers.
	 */
	file?: string;
	path?: string;
};

const FORMATS: Record<string, string> = { woff2: 'woff2', woff: 'woff', ttf: 'truetype', otf: 'opentype' };
const MEDIA: Record<string, string> = { woff2: 'font/woff2', woff: 'font/woff', truetype: 'font/ttf', opentype: 'font/otf' };

const extensionOf = (url: string) => url.split(/[?#]/)[0].toLowerCase().match(/\.([a-z0-9]+)$/)?.[1] ?? '';

/** The file on disk behind a `/sources/<id>/<path>` address, if it is one. */
function sourceFileOf(url: string): string | undefined {
	const match = url.match(/^\/sources\/([^/?#]+)\/([^?#]+)$/);
	if (!match) return undefined;
	try {
		return sourcePath(decodeURIComponent(match[1]), ...match[2].split('/').map(decodeURIComponent));
	} catch {
		return undefined;
	}
}

/** An address as it can be used outside this server: absolute, under the brand's prefix. */
const absolute = (origin: string, url: string) =>
	/^[a-z][a-z0-9+.-]*:/i.test(url) ? url : brandUrl(origin, url.startsWith('/') ? url : `/${url}`);

/**
 * The `@font-face` rules of a look's faces that have files, one per file, without repeats (a
 * family used for two roles is loaded once).
 */
export function faceRules(look: Look, origin: string): FaceRule[] {
	const rules = new Map<string, FaceRule>();
	const names = new Set<string>();
	for (const { font } of ownFaces(look)) {
		if (font.source !== 'files') continue;
		for (const given of font.files ?? []) {
			const key = `${font.family}|${given.weight}|${given.style}|${given.url}`;
			if (rules.has(key)) continue;
			const path = sourceFileOf(given.url);
			// A file of a source that is gone (removed, or never copied) would only answer 404.
			if (path && !existsSync(path)) continue;
			const weight = given.weight || '400';
			const style = given.style || 'normal';
			let file: string | undefined;
			if (path) {
				const stem = `fonts/${slug(font.family)}-${slug(weight)}-${slug(style)}`;
				const extension = extensionOf(given.url) || 'font';
				file = `${stem}.${extension}`;
				for (let n = 2; names.has(file); n++) file = `${stem}-${n}.${extension}`;
				names.add(file);
			}
			rules.set(key, {
				family: font.family,
				weight,
				style,
				url: file ? brandUrl(origin, `/brand/export/${file}`) : absolute(origin, given.url),
				format: given.format ?? FORMATS[extensionOf(given.url)],
				...(file ? { file, path } : {})
			});
		}
	}
	return [...rules.values()];
}

/** A font file of the brand's own faces, as an export: with CORS, so any site can load it. */
async function fontFile(rule: FaceRule): Promise<Response> {
	try {
		return new Response(new Uint8Array(await readFile(rule.path!)), {
			headers: {
				'content-type': (rule.format && MEDIA[rule.format]) || 'application/octet-stream',
				'access-control-allow-origin': '*',
				'x-content-type-options': 'nosniff',
				'cache-control': 'public, max-age=300'
			}
		});
	} catch {
		throw new NotAvailable(`The font file ${rule.file} could not be read; add the font again as a source.`);
	}
}

/**
 * Font files above this size together are not put into `theme.json`: the CSS would weigh more than
 * the page it styles. They are linked instead.
 */
export const EMBED_LIMIT = 600 * 1024;

/**
 * The brand's own font files as `data:` addresses, keyed by their address, for `theme.json`: once
 * installed, the project then needs nothing from this server. All of them or none: if one cannot
 * be read, or together they weigh more than `EMBED_LIMIT`, every face is linked to this server
 * instead, and `theme.json` says so.
 */
export async function embeddedFonts(draft: Draft, origin: string): Promise<Map<string, string>> {
	const rules = faceRules(lookOf(draft), origin);
	const embedded = new Map<string, string>();
	let total = 0;
	for (const rule of rules) {
		const media = rule.format && MEDIA[rule.format];
		if (!rule.path || !media) return new Map();
		let bytes: Buffer;
		try {
			bytes = await readFile(rule.path);
		} catch {
			return new Map();
		}
		total += bytes.byteLength;
		if (total > EMBED_LIMIT) return new Map();
		embedded.set(rule.url, `data:${media};base64,${bytes.toString('base64')}`);
	}
	return embedded;
}

/**
 * A family name or a weight as it may stand in CSS. They were read from the brand's material, so
 * nothing in them may end a string, a comment or a rule.
 */
const plain = (text: string) => text.replace(/["'\\;{}<>\n\r]|\*\/|\/\*/g, '').trim();

/**
 * The declarations of one `@font-face` rule. The family is cut down the way `theme.ts` cuts it for
 * the `--font-*` variables and for the pages' own rules, so the name the rule gives is the name
 * the theme asks for; the style is the same choice of three.
 */
const faceDeclarations = (rule: FaceRule, src: string): Vars => ({
	'font-family': `"${cssFamily(rule.family)}"`,
	src: `url("${src.replace(/["\\\s()]/g, encodeURIComponent)}")${rule.format ? ` format("${rule.format}")` : ''}`,
	'font-weight': plain(rule.weight) || '400',
	'font-style': /^(italic|oblique)$/i.test(rule.style.trim()) ? rule.style.trim().toLowerCase() : 'normal',
	'font-display': 'swap'
});

/** The words for the faces that are not on Google, for the theme's notes. */
function ownFacesNote(look: Look, origin: string, embedded: boolean): string {
	const own = ownFaces(look);
	if (!own.length) return '';
	const names = (source: FontFace['source']) => [
		...new Set(own.filter(({ font }) => font.source === source).map(({ font }) => plain(font.family)))
	];
	const files = names('files');
	const system = names('system');
	const linked = faceRules(look, origin).length > 0;
	return [
		files.length
			? !linked
				? ` ${files.join(' and ')} should load from the brand's own font files, but none is known yet: it shows in the fallback font.`
				: embedded
					? ` ${files.join(' and ')} ${files.length > 1 ? 'are' : 'is'} the brand's own ${files.length > 1 ? 'fonts' : 'font'}, embedded in this theme's CSS: the project needs nothing more to load ${files.length > 1 ? 'them' : 'it'}.`
					: ` ${files.join(' and ')} ${files.length > 1 ? 'are' : 'is'} the brand's own ${files.length > 1 ? 'fonts' : 'font'}, loaded from this server. To keep ${files.length > 1 ? 'them' : 'it'} working without the server, copy the font files (they are listed with the exports at ${brandUrl(origin, '/kit/downloads')}) into the project and change the addresses in the @font-face rules.`
			: '',
		system.length
			? ` ${system.join(' and ')} ${system.length > 1 ? 'are' : 'is'} not loaded: ${system.length > 1 ? 'they are' : 'it is'} used where installed, the fallback font elsewhere.`
			: ''
	].join('');
}

/**
 * The theme as a shadcn registry item, for `npx shadcn@latest add <address>`.
 *
 * Fonts: the three fonts are `registry:font` items that this item depends on (see `fontItem`).
 * A face that is not on Google cannot be one (the CLI only knows Google): its `@font-face` rules,
 * its variable and its selector are in this item itself, and its files are put into the CSS as
 * `data:` addresses when they are small enough (`embeddedFonts`), so the project does not need
 * this server to stay up.
 * Importing the Google Fonts stylesheet through the item's `css` was tried first and does not
 * hold: the CLI writes the `@import url(...)` below the project's other imports, and a Tailwind 4
 * build then drops it without a word, because an external import must be the first rule.
 */
export function themeItem(draft: Draft, origin: string, embedded: Map<string, string> = new Map()) {
	const open = undecided(draft);
	const look = lookOf(draft);
	const own = ownFaces(look);
	const vars = themeVarsOf(look);
	const rules = faceRules(look, origin);
	// How the CLI writes `css`: a key that starts with "@" is an at-rule whose string values it
	// reads as nested rules, so `@font-face` with declarations breaks the install ("Unknown word").
	// A key that does not start with "@" is written as it is, with its declarations: so each rule
	// is keyed by a comment that names it, followed by `@font-face`, which in the project's CSS is
	// a plain `@font-face` rule. The comment also keeps the keys apart. Installing again adds the
	// rules a second time (the CLI does not find them again); a repeated `@font-face` is harmless.
	const faces: Record<string, Vars> = {};
	for (const rule of rules) {
		const name = `${plain(rule.family)} ${plain(rule.weight)} ${plain(rule.style)}${rule.format ? ` ${rule.format}` : ''}`;
		let key = `/* ${name} */ @font-face`;
		for (let n = 2; key in faces; n++) key = `/* ${name} (${n}) */ @font-face`;
		faces[key] = faceDeclarations(rule, embedded.get(rule.url) ?? rule.url);
	}
	// Each own face is set the way the CLI sets a Google one: its variable in `@theme inline`, and
	// `@apply font-...` on its selector (the body font on <html>).
	// The three roles have three different selectors, so none is set twice.
	const selectors = Object.fromEntries(own.map(({ variable, selector }) => [selector ?? 'html', { [`@apply ${variable.slice(2)}`]: {} }]));
	return {
		$schema: 'https://ui.shadcn.com/schema/registry-item.json',
		name: `${slug(draft.name)}-theme`,
		type: 'registry:theme',
		title: `${draft.name} theme`,
		description: `The look of ${draft.name}: colours in light and dark, radius, fonts, shadows and motion.`,
		registryDependencies: (Object.keys(FONTS) as FontFile[])
			.filter((file) => onGoogle(look.fonts[FONTS[file].face]))
			.map((file) => brandUrl(origin, `/brand/export/${file}`)),
		cssVars: own.length
			? {
					...vars,
					theme: { ...vars.theme, ...Object.fromEntries(own.map(({ variable }) => [variable.slice(2), sharedVars(look)[variable]])) }
				}
			: vars,
		...(own.length ? { css: { ...faces, '@layer base': selectors } } : {}),
		docs:
			'Headings (h1 to h6) are set in the heading font, code in the mono font, everything else in the body font.' +
			ownFacesNote(look, origin, rules.length > 0 && rules.every((rule) => embedded.has(rule.url))) +
			(open.length ? ` Not decided yet, so still the shadcn default: ${open.join(', ')}.` : ''),
		meta: { brand: brandUrl(origin, '/brand'), undecided: open }
	};
}

/** A CSS rule from declarations. */
const cssRule = (selector: string, declarations: Vars) =>
	`${selector} {\n${Object.entries(declarations)
		.map(([name, value]) => `\t${name}: ${value};`)
		.join('\n')}\n}`;

const block = (selector: string, vars: Vars) =>
	`${selector} {\n${Object.entries(vars)
		.map(([name, value]) => `\t--${name}: ${value};`)
		.join('\n')}\n}`;

/**
 * The same theme as CSS to paste into the `globals.css` of a shadcn/ui project on Tailwind 4.
 * Here the fonts come from the Google Fonts stylesheet the preview loads; pasted by hand, its
 * `@import` can be put where it works, on the first line.
 */
export function themeCss(draft: Draft, origin = '', embedded: Map<string, string> = new Map()): string {
	const look = lookOf(draft);
	const { light, dark, theme } = themeVarsOf(look);
	const open = undecided(draft);
	const colours = Object.fromEntries(
		[...TOKENS, ...Object.keys(SIDEBAR)].map((name) => [`color-${name}`, `var(--${name})`])
	);
	const note = open.length ? `\n * Not decided yet, so still the shadcn default: ${open.join(', ')}.` : '';
	const google = googleFontsHref(look);
	const rules = faceRules(look, origin);
	const own = ownFacesNote(look, origin, rules.length > 0 && rules.every((rule) => embedded.has(rule.url)))
		.trim()
		.replace(/([^\n]{1,92})(\s+|$)/g, '\n * $1')
		.replace(/^\n \* $/, '');
	const parts = [
		`/*
 * ${draft.name}: theme for shadcn/ui on Tailwind 4.${note}${own ? `\n *${own}` : ''}
 *
 * Paste into globals.css in place of the :root, .dark and @theme inline blocks that are there.${
		google
			? `
 * The @import line below must be the first line of that file, above @import "tailwindcss":
 * anywhere else the build drops it and the fonts do not load.`
			: ''
	}
 */`,
		...(google ? [`@import url("${google}");`] : []),
		// The brand's own font files inside the CSS when they are small enough (`embeddedFonts`), so a
		// project, a skill or a page made from this file needs nothing from this server.
		...rules.map((rule) => cssRule('@font-face', faceDeclarations(rule, embedded.get(rule.url) ?? rule.url))),
		block(':root', light),
		block('.dark', dark),
		block('@theme inline', { ...colours, ...fontVars(look), ...theme }),
		`@layer base {\n\t${FONTS['font-heading.json'].selector} {\n\t\tfont-family: var(--font-heading);\n\t}\n}`
	];
	return `${parts.join('\n\n')}\n`;
}

// ---------- brand.json ----------

/** A drawn logo with its files, or nothing. */
type Finished = Awaited<ReturnType<typeof finished>>;

const oklch = converter('oklch');

/** Plain-language hue family, with the thresholds of the onboarding app's `hueFamily`. */
function family(css: string): string {
	const { l = 0, c = 0, h = 0 } = oklch(css) ?? {};
	if (c < 0.045) return l > 0.93 ? 'white' : l < 0.3 ? 'black' : l > 0.8 ? 'light neutral' : 'grey';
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

function generated<T>(id: string, role: string, value: T, reason?: string, label?: string): Entry<T> {
	return {
		id,
		value,
		role,
		...(label ? { label } : {}),
		source: 'generated',
		confidence: 1,
		evidence: [],
		...(reason ? { reason } : {})
	};
}

/** What `brand.json` needs to say where things came from: the brand's sources and this server's address. */
type Provenance = { origin: string; sources: Map<string, Source> };

/** Kinds of source that state the brand (a guideline, a text) rather than show it in use. */
const STATING = new Set<Source['kind']>(['pdf', 'text']);

/** Where a source can be looked at: its address, the file on this server, or nothing for a pasted text. */
const addressOf = (source: Source, origin: string) =>
	source.url ?? (source.file ? brandUrl(origin, sourceFileUrl(source.id, source.file.path)) : '');

/** Seen in use (`observed`), stated (`declared`), or both, by the kinds of sources a decision was read from. */
function kindOf(sources: Source[]): EntrySource {
	const declared = sources.some((source) => STATING.has(source.kind));
	const observed = sources.some((source) => !STATING.has(source.kind));
	return declared && observed ? 'both' : declared ? 'declared' : 'observed';
}

/** A line of evidence for something read from a source. A pasted text has no address, so its name goes in the line. */
const evidenceIn = (source: Source, where: string, origin: string, share?: number): Evidence => {
	const page = addressOf(source, origin);
	return {
		page,
		where: page ? where : `${where} (${SOURCE_NAMES[source.kind].toLowerCase()} "${source.name}")`,
		...(share ? { share: Math.round(share * 1000) / 1000 } : {})
	};
};

type Make = <T>(id: string, role: string, value: T, reason?: string, label?: string) => Entry<T>;

/**
 * Makes the entries of one decision. A generated decision (every one of a fresh brand) gives
 * `generated` entries. A captured one says how it was read (`observed` on a site or in assets,
 * `declared` in a guideline or a text), its evidence from the origin's note and sources, and how
 * sure the reading is. One the person stated is `declared` with no evidence beyond the reason.
 */
function maker(draft: Draft, area: DecisionArea, provenance: Provenance): Make {
	const origin = draft.origins?.[area];
	return (id, role, value, reason, label) => {
		const entry = generated(id, role, value, reason, label);
		if (!origin || origin.from === 'generated') return entry;
		if (origin.from === 'person') return { ...entry, source: 'declared', confidence: origin.confidence };
		return { ...entry, source: kindOf(sourcesOf(origin, provenance)), confidence: origin.confidence, evidence: evidenceOf(origin, provenance) };
	};
}

/** The sources an origin names that still exist. */
const sourcesOf = (origin: Origin, provenance: Provenance) =>
	origin.sources.flatMap((id) => provenance.sources.get(id) ?? []);

/** One line of evidence per source a decision was read from, with what was seen there. */
function evidenceOf(origin: Origin, provenance: Provenance): Evidence[] {
	const known = sourcesOf(origin, provenance);
	if (!known.length) return origin.note ? [{ page: '', where: origin.note }] : [];
	return known.map((source) =>
		evidenceIn(source, origin.note ?? `read from ${SOURCE_NAMES[source.kind].toLowerCase()} ${source.name}`, provenance.origin)
	);
}

/** Colours closer than this (CIEDE2000) count as the same colour: what was measured, rounded on the way. */
const SAME_COLOUR = 2.5;

const colourDistance = differenceCiede2000();

/** The colours seen in the sources a decision was read from, each with its source. */
function seenColours(origin: Origin | undefined, provenance: Provenance): { colour: SeenColor; source: Source }[] | undefined {
	if (origin?.from !== 'captured') return undefined;
	return sourcesOf(origin, provenance).flatMap((source) => (source.extract?.colors ?? []).map((colour) => ({ colour, source })));
}

/** Roughly how much of a screen each role covers; every role not listed counts 1. */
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

/** Tokens in the order that decides which one names a colour that several of them share. */
const BY_WEIGHT = [...TOKENS].sort((a, b) => weightOf(b) - weightOf(a));

const usageOf = (token: Token) =>
	token.endsWith('foreground')
		? 'text'
		: token === 'border' || token === 'input' || token === 'ring'
			? 'border'
			: token.startsWith('chart')
				? 'graphic'
				: 'background';

/**
 * One entry per distinct colour of the light theme. Several roles often share a colour (card and
 * popover on the background's): the entry is named after the weightiest and lists them all in
 * `cssVars`. Every role with its exact value, light and dark, is in `cssVariables`.
 */
function colourEntries(
	look: Look,
	reason: string,
	make: Make,
	seen?: { colour: SeenColor; source: Source }[],
	origin = ''
): Entry<ColorValue>[] {
	const groups = new Map<string, Token[]>();
	for (const token of BY_WEIGHT) {
		const value = hex(look.colors.light[token]);
		groups.set(value, [...(groups.get(value) ?? []), token]);
	}
	const total = TOKENS.reduce((sum, token) => sum + weightOf(token), 0);
	return [...groups].map(([value, tokens]) => {
		const usage = { background: 0, text: 0, border: 0, graphic: 0 };
		for (const token of tokens) usage[usageOf(token)]++;
		const share = tokens.reduce((sum, token) => sum + weightOf(token), 0) / total;
		// A captured palette carries the brand's real colours where the material showed them, and
		// colours worked out for the roles it never shows (dark mode, charts). Only the first are
		// evidence of anything; the others say they were completed.
		const matches = seen?.filter(({ colour }) => colourDistance(colour.hex, value) <= SAME_COLOUR) ?? [];
		const name = matches.find(({ colour }) => colour.name)?.colour.name;
		const colour: ColorValue = {
			hex: value,
			share: Math.round(share * 1000) / 1000,
			...(name ? { name } : {}),
			family: family(look.colors.light[tokens[0]]),
			usage,
			cssVars: tokens.map((token) => `--${token}`),
			dark: hex(look.colors.dark[tokens[0]])
		};
		if (!seen) return make<ColorValue>(`color-${tokens[0]}`, tokens[0], colour, reason, tokens.join(', '));
		if (!matches.length)
			return generated<ColorValue>(
				`color-${tokens[0]}`,
				tokens[0],
				colour,
				`${reason} Not seen in the material: worked out for this role from the brand's colours.`,
				tokens.join(', ')
			);
		const entry = make<ColorValue>(`color-${tokens[0]}`, tokens[0], colour, reason, tokens.join(', '));
		return {
			...entry,
			source: kindOf([...new Set(matches.map((match) => match.source))]),
			evidence: matches.map(({ colour, source }) => evidenceIn(source, colour.where, origin, colour.share))
		};
	});
}

const px = (length: string) => (length.endsWith('rem') ? parseFloat(length) * 16 : parseFloat(length)) || 0;
const tenth = (n: number) => Math.round(n * 10) / 10;
const ms = (time: string) => (time.endsWith('ms') ? parseFloat(time) : parseFloat(time) * 1000) || 0;

/** The heaviest weight of a face up to `limit`, or its lightest if all are heavier. */
const weight = (face: FontFace, limit: number) =>
	Math.max(...face.weights.filter((w) => w <= limit), Math.min(...face.weights));

/**
 * Why each visual decision was made: the reason the option was proposed with, followed by what
 * the option itself says. Brands decided before reasons were kept have only the second part.
 */
function reasons(draft: Draft) {
	const facts = descriptions(draft);
	return Object.fromEntries(
		Object.entries(facts).map(([step, fact]) => {
			const given = publicReason(draft.reasons?.[step as keyof typeof facts]?.reason);
			return [step, fact && [given, fact].filter(Boolean).join(' ')];
		})
	) as typeof facts;
}

function descriptions(draft: Draft) {
	const { fonts, colors, roundness, surface, motion } = draft.chosen;
	const where = {
		close: 'close to what is usual in the category',
		between: 'between the usual in the category and standing apart from it',
		apart: 'set apart from what is usual in the category'
	};
	return {
		fonts: fonts && `${fonts.note} Moods: ${fonts.moods.join(', ')}.`,
		colors:
			colors &&
			[
				`Built around ${colors.recipe.anchor} with a ${colors.recipe.harmony} harmony and ${colors.recipe.neutral} greys, ${where[colors.recipe.distance]}.`,
				...colors.adjusted
			].join(' '),
		roundness: roundness && `${roundness.title}. ${roundness.note}`,
		surface: surface && `${surface.title}. ${surface.note}`,
		motion: motion && `${motion.title}. ${motion.note}`
	};
}

/** More pictures than this are left out of `brand.json`; the sources still have them all. */
const MAX_IMAGES = 60;

// `brand.json` has no word for a mark with the name: it is the version that carries the name.
const LOGO_KINDS = { wordmark: 'wordmark', mark: 'mark', lockup: 'wordmark', favicon: 'favicon', unknown: 'mark' } as const;

/**
 * The brand's own logos and pictures, as its sources hold them: every logo found (the chosen one
 * is listed apart, as the primary logo), the pictures, and a favicon if one was found. Each points
 * at the file on this server.
 */
/** The most lines of each kind of copy that go into brand.json. */
const COPY_LINES = 20;

/**
 * The brand's own words as its sources carry them: headlines, button texts and body lines, each
 * once, with the source it stands in. Only what the caller's sources hold (`visibleSources`), so
 * the public file has what the public kit has.
 */
function ownCopy({ origin, sources }: Provenance): Brand['copy'] {
	const read = [...sources.values()].filter((source) => source.status === 'read');
	const lines = (kind: 'headlines' | 'buttons' | 'body'): Entry<string>[] => {
		const seen = new Set<string>();
		const entries: Entry<string>[] = [];
		for (const source of read)
			for (const raw of source.extract?.copy?.[kind] ?? []) {
				const line = typeof raw === 'string' ? raw.replace(/\s+/g, ' ').trim() : '';
				const key = line.toLowerCase();
				if (!line || seen.has(key) || entries.length >= COPY_LINES) continue;
				seen.add(key);
				entries.push({
					id: `copy-${kind}-${entries.length + 1}`,
					value: line,
					role: kind === 'headlines' ? 'headline' : kind === 'buttons' ? 'button' : 'body',
					source: kindOf([source]),
					confidence: 1,
					evidence: [evidenceIn(source, `${kind === 'headlines' ? 'a headline' : kind === 'buttons' ? 'a button' : 'a line of text'} in ${source.name}`, origin)]
				});
			}
		return entries;
	};
	return { headlines: lines('headlines'), buttons: lines('buttons'), body: lines('body') };
}

function ownAssets({ origin, sources }: Provenance): {
	logos: Entry<LogoValue>[];
	images: Entry<ImageValue>[];
	favicon: string | null;
} {
	const read = [...sources.values()].filter((source) => source.status === 'read');
	const fileUrl = (source: Source, file: string) => brandUrl(origin, sourceFileUrl(source.id, file));
	const found = (source: Source, where: string) => ({
		source: kindOf([source]),
		confidence: 1,
		evidence: [evidenceIn(source, where, origin)]
	});

	const seenLogos = read.flatMap((source): { source: Source; logo: SeenLogo }[] => {
		const logos = source.extract?.logos ?? [];
		// An uploaded logo whose reading named no file of its own is the upload itself.
		if (!logos.length && source.kind === 'logo' && source.file)
			return [{ source, logo: { file: source.file.path, kind: 'unknown', format: /svg/.test(source.file.type) ? 'svg' : 'raster' } }];
		return logos.map((logo) => ({ source, logo }));
	});
	const logos = seenLogos.map(({ source, logo }, i): Entry<LogoValue> => ({
		id: `logo-found-${i + 1}`,
		value: {
			file: `${source.id}/${logo.file}`,
			src: fileUrl(source, logo.file),
			kind: LOGO_KINDS[logo.kind],
			...(logo.onDark !== undefined ? { onDark: logo.onDark } : {})
		},
		role: `${logo.kind === 'unknown' ? 'logo' : logo.kind} found in ${source.name}`,
		...found(source, `${logo.format === 'svg' ? 'vector' : 'raster'} ${logo.kind === 'unknown' ? 'logo' : logo.kind}`)
	}));

	const seenImages = read.flatMap((source): { source: Source; image: SeenImage }[] => {
		const images = source.extract?.images ?? [];
		if (!images.length && source.kind === 'image' && source.file)
			return [{ source, image: { file: source.file.path, width: 0, height: 0 } }];
		return images.map((image) => ({ source, image }));
	});
	const images = seenImages.slice(0, MAX_IMAGES).map(({ source, image }, i): Entry<ImageValue> => ({
		id: `image-${i + 1}`,
		value: {
			file: `${source.id}/${image.file}`,
			src: fileUrl(source, image.file),
			alt: image.alt ?? '',
			width: image.width,
			height: image.height
		},
		role: 'image',
		...(image.alt ? { label: image.alt } : {}),
		...found(source, image.where ?? `picture in ${source.name}`)
	}));

	const favicon = seenLogos.find(({ logo }) => logo.kind === 'favicon');
	return { logos, images, favicon: favicon ? fileUrl(favicon.source, favicon.logo.file) : null };
}

/**
 * The brand in the `brand.json` format. Only what is decided is in it: a step without a decision
 * leaves its part empty, where the theme exports fall back to shadcn's defaults.
 *
 * `sources` are the brand's sources (`listSources`). With them, a decision read from the brand's
 * material says where it came from, and the logos and pictures found in the sources are listed as
 * the brand's own assets. Without them (a fresh brand has none) every entry is `generated`.
 */
export function brandJson(draft: Draft, origin: string, logo?: Finished, sources: Source[] = []): Brand {
	const { chosen, strategy } = draft;
	const look = lookOf(draft);
	const why = reasons(draft);
	const provenance: Provenance = { origin, sources: new Map(sources.map((source) => [source.id, source])) };
	const make = (area: DecisionArea) => maker(draft, area, provenance);
	const sample = chosen.voice?.samples;
	const light = (token: Token) => hex(look.colors.light[token]);
	const radius = px(look.roundness.radius);
	const border = px(look.surface.borderWidth);
	// A shadow may name a colour variable; a reader of this file has no variables.
	const shadowOf = (size: 'sm' | 'md' | 'lg') =>
		look.surface.shadow[size] === 'none'
			? null
			: look.surface.shadow[size].replace(/var\(--([a-z0-9-]+)\)/g, (_, token: Token) => light(token));

	const faces = chosen.fonts
		? ([
				['heading', 'headings', chosen.fonts.heading],
				['body', 'body & UI', chosen.fonts.body],
				['mono', 'code', chosen.fonts.mono]
			] as const)
		: [];
	const families = new Map<string, Entry<FontFamilyValue>>();
	// How much of the text a site set in a family, where a reading measured it (0 when none did).
	const shareOf = (family: string) =>
		Math.max(0, ...sources.flatMap((source) => (source.status === 'read' ? (source.extract?.fonts ?? []) : []).filter((font) => font.family.toLowerCase() === family.toLowerCase()).map((font) => font.share ?? 0)));
	// The brand's own font files, by the absolute address the theme loads them from: `file` is
	// where a reader gets the file.
	const rules = faceRules(look, origin);
	const filesOf = (face: FontFace): FontFaceFile[] =>
		face.source === 'files'
			? rules.filter((rule) => rule.family === face.family).map((rule) => ({ file: rule.url, weight: rule.weight, style: rule.style }))
			: [];
	for (const [id, usage, face] of faces) {
		const same = families.get(face.family);
		if (same) {
			same.value.usage += `, ${usage}`;
			same.value.weights = [...new Set([...same.value.weights, ...face.weights])].sort((a, b) => a - b);
			const known = new Set(same.value.files.map((file) => `${file.file}|${file.weight}|${file.style}`));
			same.value.files.push(...filesOf(face).filter((file) => !known.has(`${file.file}|${file.weight}|${file.style}`)));
		} else
			families.set(
				face.family,
				make('fonts')(
					`font-${id}`,
					id,
					{
						family: face.family,
						weights: face.weights,
						files: filesOf(face),
						usage,
						share: shareOf(face.family),
						...(onGoogle(face) ? { foundry: 'Google Fonts' } : {})
					},
					why.fonts
				)
			);
	}

	const style = (
		role: string,
		face: FontFace,
		size: number,
		weightLimit: number,
		leading: number,
		letterSpacing: number,
		text: string,
		/** For headings: the one weight the pages set them in, and the size on a phone. */
		heading?: { weight: number; minSize: number }
	): Entry<TextStyleValue> =>
		generated(
			`style-${slug(role)}`,
			role,
			{
				family: face.family,
				size,
				...(heading && heading.minSize < size ? { minSize: heading.minSize } : {}),
				weight: heading?.weight ?? weight(face, weightLimit),
				lineHeight: Math.round(size * leading),
				letterSpacing,
				transform: 'none',
				...(chosen.colors ? { color: light('foreground') } : {}),
				sample: text
			},
			why.fonts
		);
	const { fonts, motion } = chosen;
	// Headings as the kit's Typography page sets them: one scale and one weight, wherever the brand is read.
	const scale = fonts ? typeScale(fonts) : undefined;
	const styles = fonts && scale
		? [
				...scale.steps
					.filter((step) => /^h[1-4]$/.test(step.id))
					.map((step) =>
						style(step.name, fonts.heading, step.px, 0, step.lineHeight, step.tracking, sample?.headline ?? draft.name, { weight: headingWeight(fonts.heading), minSize: step.minPx })
					),
				style('Body', fonts.body, 16, 400, 1.5, 0, sample?.body ?? draft.idea),
				style('Small', fonts.body, 14, 400, 1.43, 0, sample?.body ?? draft.idea),
				style('Button', fonts.body, 14, 500, 1.43, 0, sample?.button ?? 'Get started'),
				style('Code', fonts.mono, 14, 400, 1.43, 0, 'const brand = true;')
			]
		: [];

	// shadcn's default button (h-9 px-4 py-2 rounded-md text-sm font-medium) and card (rounded-xl
	// py-6 shadow-sm), in the brand's look.
	const derived = "shadcn/ui's own component in the brand's colours, radius, surface and type.";
	const button = (role: string, fill: Token, text: Token): Entry<ButtonValue> =>
		generated(
			`button-${role}`,
			role,
			{
				text: sample?.button ?? 'Get started',
				background: light(fill),
				color: light(text),
				borderColor: null,
				borderWidth: 0,
				radius: tenth(radius * 0.8),
				paddingX: 16,
				paddingY: 8,
				height: 36,
				family: look.fonts.body.family,
				size: 14,
				weight: weight(look.fonts.body, 500),
				letterSpacing: 0,
				transform: 'none',
				shadow: shadowOf('sm')
			},
			derived
		);
	const card: Entry<CardValue> = generated(
		'card',
		'card',
		{
			background: light('card'),
			borderColor: light('border'),
			borderWidth: border,
			radius: tenth(radius * 1.4),
			shadow: shadowOf('sm'),
			padding: 24,
			canvas: light('background')
		},
		derived
	);

	const lines = sample ? [sample.headline, sample.body, sample.button] : [];
	const address = (file: ExportName) => brandUrl(origin, `/brand/export/${file}`);
	const assets = ownAssets(provenance);
	const captured = draft.origins?.logo?.from === 'captured';
	// For a brand adopted from its material, the address it was measured on.
	const website = draft.path === 'existing' ? sources.find((source) => source.kind === 'website' && source.url) : undefined;
	// The theme as it is exported, once any of it is decided.
	const sets = themeVarsOf(look);
	const variables = {
		':root': sets.light,
		'.dark': sets.dark,
		'@theme inline': { ...fontVars(look), ...sets.theme }
	};

	return {
		meta: {
			id: slug(draft.name),
			name: draft.name,
			url: website?.url ?? brandUrl(origin, '/brand'),
			...(website?.guidelineUrl ? { guidelineUrl: website.guidelineUrl } : {}),
			createdAt: draft.createdAt,
			...(look.colors.ownMode === 'dark' ? { ownMode: 'dark' as const } : {}),
			durationMs: 0,
			pages: [],
			analysis: {
				by: 'claude',
				note:
					draft.path === 'existing'
						? `Adopted from the brand's own material${sources.length ? ` (${sources.map((source) => source.name).join(', ')})` : ''}. Each entry says whether it was observed in use, declared in a guideline or text, or generated here, with its evidence and confidence.`
						: 'Generated for a fresh idea in conversation; nothing was measured on a website.'
			}
		},
		strategy: {
			idea: draft.idea,
			purpose: strategy.purpose ?? '',
			mission: strategy.mission ?? '',
			vision: strategy.vision ?? '',
			audience: strategy.audience ?? '',
			positioning: strategy.positioning ?? '',
			competitors: strategy.competitors ?? [],
			personality: strategy.personality ?? [],
			values: chosen.values ?? []
		},
		logos: [
			...(logo
				? [
						make('logo')(
							'logo',
							'primary logo',
							{ svg: logo.svg, src: address('logo.svg'), kind: 'mark' as const },
							captured
								? "The brand's own logo, as found in its material."
								: logo.logo.stylised
									? 'A flat geometric mark designed for the brand.'
									: 'A drawing of the real thing, reviewed before use.',
							logo.logo.subject
						),
					...(logo.animation
						? [
								generated(
									'logo-animated',
									'animated logo',
									{ svg: logo.animation.svg, src: address('logo-animated.svg'), kind: 'mark' as const },
									undefined,
									logo.animation.motion
								)
							]
						: [])
					]
				: []),
			...assets.logos
		],
		colors: chosen.colors
			? colourEntries(look, why.colors!, make('colors'), seenColours(draft.origins?.colors, provenance), origin)
			: [],
		cssVariables:
			undecided(draft).length < VISUAL.length
				? Object.entries(variables).flatMap(([page, set]) =>
						Object.entries(set).map(([name, value]) => ({ name: `--${name}`, value, page }))
					)
				: [],
		typography: {
			families: [...families.values()],
			styles,
			scale: scale
				? generated(
						'type-scale',
						'scale',
						{ sizes: [...new Set(scale.steps.map((step) => step.px))].sort((a, b) => a - b), base: scale.base, ratio: scale.ratio, ratioName: scale.ratioName },
						scale.reason
					)
				: null,
			...(fonts && googleFontsHref(look) ? { stylesheet: googleFontsHref(look) } : {})
		},
		shape: {
			radii: chosen.roundness
				? ([
						['sm', 0.6],
						['md', 0.8],
						['lg', 1],
						['xl', 1.4]
					] as const)
						.map(([label, factor]) => ({ label, px: tenth(radius * factor) }))
						.filter((r, i, all) => all.findIndex((other) => other.px === r.px) === i)
						.map((r) => make('roundness')(`radius-${r.label}`, r.label, r, why.roundness))
				: [],
			shadows: chosen.surface
				? (['sm', 'md', 'lg'] as const).flatMap((size) => {
						const value = shadowOf(size);
						return value ? [make('surface')(`shadow-${size}`, size, value, why.surface)] : [];
					})
				: [],
			spacing: [],
			baseUnit: 4
		},
		motion: {
			durations: motion
				? [
						make('motion')('duration', 'standard', { value: motion.duration, ms: ms(motion.duration), name: motion.title }, why.motion),
						// How things appear, where the brand's own site was seen doing that at its own speed.
						...(motion.entrance
							? [make('motion')('duration-entrance', 'entrance', { value: motion.entrance.duration, ms: ms(motion.entrance.duration), name: 'entrances', easing: motion.entrance.easing }, why.motion)]
							: [])
					]
				: [],
			easings: motion
				? [make('motion')('easing', 'standard', { value: motion.easing, name: motion.title }, why.motion)]
				: []
		},
		components: chosen.colors
			? {
					buttons: [
						button('primary', 'primary', 'primary-foreground'),
						button('secondary', 'secondary', 'secondary-foreground')
					],
					card
				}
			: { buttons: [], card: null },
		assets: { favicon: assets.favicon, images: assets.images },
		copy: ownCopy(provenance),
		// Each trait is shown with the sample lines of the voice; a different line leads each time.
		voice: (chosen.voice?.traits ?? []).map((trait, i) =>
			make('voice')(`voice-${i + 1}`, 'trait', {
				...trait,
				quotes: lines.map((_, j) => ({ text: lines[(i + j) % lines.length], page: '' }))
			})
		),
		imagery: chosen.imagery
			? make('imagery')('imagery', 'imagery', { summary: chosen.imagery.summary, attributes: chosen.imagery.attributes })
			: null,
		signatureMoves: [],
		conflicts: []
	};
}

// ---------- files ----------

/**
 * Why each export cannot be had right now, in words a caller can act on. An export that is not
 * listed is available. Without a draft nothing is.
 */
export function unavailable(draft: Draft, logo: Finished): Partial<Record<ExportName, string>> {
	const n = draft.chosen.logo;
	if (n === undefined) {
		const reason = 'no logo is chosen yet: draw one with draw_logo and record it with choose_logo';
		return { 'logo.svg': reason, 'logo.png': reason, 'logo-animated.svg': reason };
	}
	if (!logo) {
		const reason = `logo ${n} is chosen but cannot be exported (it is no longer drawn, or its SVG does not pass the safety check: no scripts, no outside references): draw a logo and record it with choose_logo`;
		return { 'logo.svg': reason, 'logo.png': reason, 'logo-animated.svg': reason };
	}
	return logo.animation
		? {}
		: {
				'logo-animated.svg': `no animation of logo ${n} is approved yet: build options with animate_logo and approve one with approve_animation`
			};
}

/**
 * What an exported logo may not hold even if `checkedSvg` let it through: a script element under a
 * namespace prefix (`<s:script>`), `<set>` or `<animate>` that rewrites a link, a CSS escape (which
 * can spell `url(` or `expression`), and the elements that embed other documents. A logo needs none
 * of these. Kept beside the shared check so an export stays harmless whichever is stricter.
 */
const UNSAFE =
	/<(?:[\w.-]+:)?(?:script|foreignObject|iframe|embed|object|handler)\b|<(?:[\w.-]+:)?(?:set|animate\w*)\b[^>]*attributeName\s*=\s*["']?(?:[\w.-]+:)?href|\\[0-9a-f]{1,6}|\\[^\n0-9a-f]|javascript:/i;

/** The SVG elements a logo may be drawn with. Anything else (HTML, another namespace, a prefix) is refused. */
const SVG_ELEMENTS = new Set(
	(
		'svg g defs symbol use path rect circle ellipse line polyline polygon text tspan textPath title desc style image ' +
		'linearGradient radialGradient stop clipPath mask pattern marker filter switch a view animate animateTransform animateMotion mpath ' +
		'feBlend feColorMatrix feComponentTransfer feComposite feConvolveMatrix feDiffuseLighting feDisplacementMap feDistantLight ' +
		'feDropShadow feFlood feFuncA feFuncB feFuncG feFuncR feGaussianBlur feImage feMerge feMergeNode feMorphology feOffset ' +
		'fePointLight feSpecularLighting feSpotLight feTile feTurbulence'
	).split(' ')
);

/** The namespaces a logo may declare: SVG's and XLink's. */
const NAMESPACES = new Set(['http://www.w3.org/2000/svg', 'http://www.w3.org/1999/xlink']);

/**
 * The export's own rule, an allow-list: the logo leaves the server only if every element is an
 * SVG element without a prefix, it declares no namespace but SVG's and XLink's, no attribute is an
 * event handler (after any separator an HTML parser accepts, `/` included), no attribute carries a
 * prefix but `xlink:`, `xml:` or `xmlns:`, and there is no CDATA, doctype or processing instruction
 * outside a `<style>`. A logo put into an HTML page cannot then break out of its `<svg>`.
 */
export function exportable(svg: string): boolean {
	if (UNSAFE.test(svg)) return false;
	const outside = svg.replace(/<!--[\s\S]*?-->/g, '').replace(/(<style\b[^>]*>)[\s\S]*?(<\/style\s*>)/gi, '$1$2');
	if (/<!|<\?/.test(outside)) return false;
	for (const tag of outside.matchAll(/<\/?\s*([^\s/>]+)/g)) if (!SVG_ELEMENTS.has(tag[1])) return false;
	if (/[\s/"'](?:[\w.-]+:)?on[a-z]+\s*=/i.test(outside)) return false;
	for (const ns of outside.matchAll(/\sxmlns(?::[\w.-]+)?\s*=\s*(["'])([\s\S]*?)\1/g)) if (!NAMESPACES.has(ns[2].trim())) return false;
	for (const attr of outside.matchAll(/[\s/"']([\w.-]+):[\w.-]+\s*=/g)) if (!['xlink', 'xml', 'xmlns'].includes(attr[1])) return false;
	return true;
}

/** An SVG that passes `checkedSvg` now and the export's own rule (`exportable`), or `undefined`. */
export const safeSvg = (svg: string) => {
	try {
		// A raster logo is wrapped as an SVG with the picture inside (`data:`), so pictures are allowed.
		const checked = checkedSvg(svg, 'logo', { rasters: true });
		return exportable(checked) ? checked : undefined;
	} catch {
		return undefined;
	}
};
const safe = safeSvg;

/** The version of a logo's SVG: the first ten hex digits of its SHA-1, as `logo.svg?v=` takes it. */
export const logoVersion = (svg: string) => createHash('sha1').update(svg).digest('hex').slice(0, 10);

/**
 * The address of the chosen logo for a page to show it by (`<img src>`), unprefixed as stored
 * addresses are (pages put it through `at()`): `/brand/export/logo.svg?v=<version>`. The version
 * changes with the drawing, so the file may be kept for a year. `undefined` without a logo that can
 * be exported. Nothing calls it yet: the kit layout builds the same address with `logoAddress` in
 * `routes/kit/logo-grounds.ts` (the same recipe, the SHA-1 of the stored file); the studio and the
 * front door can take this one.
 */
export async function logoHref(draft: Draft): Promise<string | undefined> {
	const version = await storedLogoVersion(draft);
	return (await chosenLogo(draft)) && version ? `/brand/export/logo.svg?v=${version}` : undefined;
}

/**
 * The version of the chosen logo as it is stored (`logo-<n>.svg`), which is what pages hash for
 * the address (`logoAddress` in the kit): the file served is the checked form of the same drawing,
 * so it changes exactly when this does.
 */
export async function storedLogoVersion(draft: Draft): Promise<string | undefined> {
	if (draft.chosen.logo === undefined) return undefined;
	const svg = await file(`logo-${draft.chosen.logo}.svg`).catch(() => undefined);
	return svg ? logoVersion(svg) : undefined;
}

/**
 * The chosen logo with its files, if there is one. Every export a logo leaves the server in (the
 * files, the logo pack, the components that inline it, the Claude Design export, the brand page)
 * takes it from here, so it is checked again at the moment of export, not only when it was
 * stored: a logo stored before the check was tightened is held back rather than sent out. A
 * drawing that fails counts as no logo; an animation that fails counts as none approved.
 */
export async function chosenLogo(draft: Draft): Promise<Finished> {
	if (draft.chosen.logo === undefined) return undefined;
	const logo = await finished(draft.chosen.logo);
	const svg = logo && safe(logo.svg);
	if (!logo || !svg) return undefined;
	const animated = logo.animation && safe(logo.animation.svg);
	return { ...logo, svg, animation: logo.animation && animated ? { ...logo.animation, svg: animated } : undefined };
}

const FIRST: Record<ExportName, Pick<ExportEntry, 'title' | 'what' | 'group' | 'install'>> = {
	'brand.json': {
		title: 'brand.json',
		what: 'The whole brand as data: strategy, values, colours, type, shape, motion, voice, imagery, logo.',
		group: 'data'
	},
	'theme.json': {
		title: 'shadcn/ui theme',
		what: 'The theme as a shadcn/ui registry item: colours in light and dark, radius, fonts, shadows, motion.',
		group: 'theme',
		install: 'npx shadcn@latest add {url}'
	},
	'theme.css': {
		title: 'Theme as CSS',
		what: 'The same theme as CSS to paste into the globals.css of a shadcn/ui project on Tailwind 4.',
		group: 'theme'
	},
	'logo.svg': { title: 'Logo (SVG)', what: 'The final logo as a vector file.', group: 'logo' },
	'logo.png': {
		title: 'Logo (PNG)',
		what: 'The final logo as an image for light backgrounds, its longer side 1024 pixels, on a transparent ground; a light logo comes in its version for light grounds (logo-on-dark.svg is the one for dark).',
		group: 'logo'
	},
	'logo-animated.svg': { title: 'Animated logo', what: 'The final logo with its approved animation.', group: 'logo' },
	'brand.html': {
		title: 'Brand page as one file',
		what: 'The brand page as one HTML file that opens without this server; printing it gives a PDF.',
		group: 'kit'
	}
};

/**
 * Every export there is, the first seven and the registry's, each with why it cannot be had if it
 * cannot. For `export_brand`, the brand page and the kit's downloads page.
 */
export async function listExports(draft: Draft, origin: string, fetch: typeof globalThis.fetch = globalThis.fetch): Promise<ExportEntry[]> {
	const logo = await chosenLogo(draft);
	const missing = unavailable(draft, logo);
	const first: ExportEntry[] = EXPORTS.map((file) => ({
		file,
		...FIRST[file],
		href: `/brand/export/${file}`,
		...(missing[file] ? { unavailable: missing[file] } : {})
	}));
	// The brand's own font files, for a project that should not depend on this server.
	const fonts: ExportEntry[] = faceRules(lookOf(draft), origin).flatMap((rule) =>
		rule.file
			? [
					{
						file: rule.file,
						title: `${rule.family} ${rule.weight}${rule.style === 'normal' ? '' : ` ${rule.style}`}`,
						what: `${rule.family}, weight ${rule.weight}, ${rule.style}: a font file of the brand's own, as theme.css loads it.`,
						group: 'theme' as const,
						href: `/brand/export/${rule.file}`
					}
				]
			: []
	);
	return [...first, ...fonts, ...registryEntries(contextOf(draft, origin, logo, fetch))];
}

/** Thrown for an export that does not exist or cannot be had yet. The message is the reason. */
export class NotAvailable extends Error {}

const sentence = (text: string) => `${text[0].toUpperCase()}${text.slice(1)}.`;

/**
 * One export, ready to send, of the current brand. `brand.html` asks this server for its page
 * in-process (`selfFetch`), as the visitor who asked; `fetch` is handed on to the exporters.
 * `brand.json` lists the sources as whoever asks may see them (`public-view.ts`).
 */
export async function exportFile(name: string, origin: string, fetch: typeof globalThis.fetch): Promise<Response> {
	if (name.startsWith('fonts/')) {
		const draft = await loadDraft();
		const rule = draft && faceRules(lookOf(draft), origin).find((entry) => entry.file === name);
		if (!rule) throw new NotAvailable(`There is no font file called ${name}: the brand's fonts do not use it.`);
		return fontFile(rule);
	}
	const isFont = name in FONTS;
	const extra = !isFont && !(EXPORTS as readonly string[]).includes(name) ? exporterFor(name) : undefined;
	if (!isFont && !extra && !(EXPORTS as readonly string[]).includes(name))
		throw new NotAvailable(`There is no export called ${name}.`);
	const stored = await loadDraft();
	if (!stored) throw new NotAvailable('No brand has been started yet.');
	// What the asker may see of it: no competitors or assistant's words for the public (`public-view.ts`).
	const draft = exportDraft(stored);
	if (extra) {
		// A format from the registry (`exports/formats/`).
		const context = contextOf(draft, origin, await chosenLogo(draft), fetch);
		const reason = extra.unavailable?.(context);
		if (reason) throw new NotAvailable(sentence(reason));
		return extra.build(context, name);
	}
	const text = (body: string, type: string) =>
		new Response(body, { headers: { 'content-type': `${type}; charset=utf-8`, 'cache-control': 'no-store' } });
	const json = (value: unknown) => text(JSON.stringify(value, null, 2), 'application/json');
	if (isFont) {
		const role = FONTS[name as FontFile].face;
		const face = lookOf(draft).fonts[role];
		// The CLI only knows Google faces; theme.json brings the others in its own CSS.
		if (!onGoogle(face))
			throw new NotAvailable(
				`The ${role} font, ${face.family}, is not on Google Fonts, so it has no font item of its own: theme.json brings it in its own CSS.`
			);
		return json(fontItem(draft, name as FontFile));
	}
	const logo = await chosenLogo(draft);
	const missing = unavailable(draft, logo)[name as ExportName];
	if (missing) throw new NotAvailable(sentence(missing));

	switch (name as ExportName) {
		case 'brand.json':
			return json(brandJson(draft, origin, logo, await visibleSources()));
		case 'theme.json':
			return json(themeItem(draft, origin, await embeddedFonts(draft, origin)));
		case 'theme.css':
			return text(themeCss(draft, origin, await embeddedFonts(draft, origin)), 'text/css');
		case 'logo.svg':
			return new Response(logo!.svg, { headers: SVG_HEADERS });
		case 'logo-animated.svg':
			return new Response(logo!.animation!.svg, { headers: SVG_HEADERS });
		case 'logo.png':
			// Rendered without anything from outside the file (`drawableOnly`), whatever the check let through.
			// On the light ground it is described for: a light logo is shown in its version for light grounds.
			// The longer side is 1024 px: a very tall logo fitted by its width would take gigabytes.
			return new Response(renderPng(forLightGround(logo!.svg, lookOf(draft).colors), 1024) as BodyInit, {
				headers: { 'content-type': 'image/png', 'cache-control': 'no-store' }
			});
		case 'brand.html': {
			// The page without scripts and with its styles inline, built by the /brand/standalone route.
			const page = await selfFetch('/brand/standalone');
			if (!page.ok)
				throw new NotAvailable(
					`The brand page as one file could not be made: ${brandPath('/brand/standalone')} answered ${page.status}.`
				);
			return new Response(await page.text(), {
				headers: {
					'content-type': 'text/html; charset=utf-8',
					'content-disposition': `attachment; filename="${slug(draft.name)}-brand.html"`,
					'cache-control': 'no-store'
				}
			});
		}
	}
}
