import { converter } from 'culori';
import {
	hex,
	type Brand,
	type ButtonValue,
	type CardValue,
	type ColorValue,
	type Entry,
	type FontFamilyValue,
	type TextStyleValue
} from '#lib/brand-json.ts';
import { TOKENS, type Draft, type FontFace, type Step, type Token } from '#lib/brand.ts';
import { fontsHref, lookOf, sharedVars, type Look } from '#lib/theme.ts';
import { SVG_HEADERS, finished } from './board.ts';
import { loadDraft } from './draft.ts';
import { contextOf, exporterFor, registryEntries } from './exports/index.ts';
import type { ExportEntry } from '#lib/exports.ts';
import { png } from './logo.ts';

/**
 * Everything a finished brand can be taken away as: `brand.json`, the shadcn/ui theme as a
 * registry item and as CSS, the logo files, and the brand page as one HTML file. The theme is
 * built from the same variables the pages render with (`theme.ts`), so it matches the preview.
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

/** A file name from a brand name: lower case, dashes. */
const slug = (name: string) =>
	name
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '') || 'brand';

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
		light: { ...colours('light'), radius: shared['--radius'] },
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

/**
 * The theme as a shadcn registry item, for `npx shadcn@latest add <address>`.
 *
 * Fonts: the three fonts are `registry:font` items that this item depends on (see `fontItem`).
 * Importing the Google Fonts stylesheet through the item's `css` was tried first and does not
 * hold: the CLI writes the `@import url(...)` below the project's other imports, and a Tailwind 4
 * build then drops it without a word, because an external import must be the first rule.
 */
export function themeItem(draft: Draft, origin: string) {
	const open = undecided(draft);
	return {
		$schema: 'https://ui.shadcn.com/schema/registry-item.json',
		name: `${slug(draft.name)}-theme`,
		type: 'registry:theme',
		title: `${draft.name} theme`,
		description: `The look of ${draft.name}: colours in light and dark, radius, fonts, shadows and motion.`,
		registryDependencies: Object.keys(FONTS).map((file) => `${origin}/brand/export/${file}`),
		cssVars: themeVarsOf(lookOf(draft)),
		docs:
			'Headings (h1 to h6) are set in the heading font, code in the mono font, everything else in the body font.' +
			(open.length ? ` Not decided yet, so still the shadcn default: ${open.join(', ')}.` : ''),
		meta: { brand: `${origin}/brand`, undecided: open }
	};
}

const block = (selector: string, vars: Vars) =>
	`${selector} {\n${Object.entries(vars)
		.map(([name, value]) => `\t--${name}: ${value};`)
		.join('\n')}\n}`;

/**
 * The same theme as CSS to paste into the `globals.css` of a shadcn/ui project on Tailwind 4.
 * Here the fonts come from the Google Fonts stylesheet the preview loads; pasted by hand, its
 * `@import` can be put where it works, on the first line.
 */
export function themeCss(draft: Draft): string {
	const look = lookOf(draft);
	const { light, dark, theme } = themeVarsOf(look);
	const open = undecided(draft);
	const colours = Object.fromEntries(
		[...TOKENS, ...Object.keys(SIDEBAR)].map((name) => [`color-${name}`, `var(--${name})`])
	);
	const note = open.length ? `\n * Not decided yet, so still the shadcn default: ${open.join(', ')}.` : '';
	const parts = [
		`/*
 * ${draft.name}: theme for shadcn/ui on Tailwind 4.${note}
 *
 * Paste into globals.css in place of the :root, .dark and @theme inline blocks that are there.
 * The @import line below must be the first line of that file, above @import "tailwindcss":
 * anywhere else the build drops it and the fonts do not load.
 */`,
		`@import url("${fontsHref([look])}");`,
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
function colourEntries(look: Look, reason: string): Entry<ColorValue>[] {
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
		return generated<ColorValue>(
			`color-${tokens[0]}`,
			tokens[0],
			{
				hex: value,
				share: Math.round(share * 1000) / 1000,
				family: family(look.colors.light[tokens[0]]),
				usage,
				cssVars: tokens.map((token) => `--${token}`),
				dark: hex(look.colors.dark[tokens[0]])
			},
			reason,
			tokens.join(', ')
		);
	});
}

const px = (length: string) => (length.endsWith('rem') ? parseFloat(length) * 16 : parseFloat(length)) || 0;
const tenth = (n: number) => Math.round(n * 10) / 10;
const ms = (time: string) => (time.endsWith('ms') ? parseFloat(time) : parseFloat(time) * 1000) || 0;

/** The heaviest weight of a face up to `limit`, or its lightest if all are heavier. */
const weight = (face: FontFace, limit: number) =>
	Math.max(...face.weights.filter((w) => w <= limit), Math.min(...face.weights));

/** Tailwind's type sizes, which the brand's components are set in. */
const SIZES = [12, 14, 16, 18, 20, 24, 30, 36, 48];

/**
 * Why each visual decision was made: the reason the option was proposed with, followed by what
 * the option itself says. Brands decided before reasons were kept have only the second part.
 */
function reasons(draft: Draft) {
	const facts = descriptions(draft);
	return Object.fromEntries(
		Object.entries(facts).map(([step, fact]) => {
			const given = draft.reasons?.[step as keyof typeof facts]?.reason;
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

/**
 * The brand in the `brand.json` format. Only what is decided is in it: a step without a decision
 * leaves its part empty, where the theme exports fall back to shadcn's defaults.
 */
export function brandJson(draft: Draft, origin: string, logo?: Finished): Brand {
	const { chosen, strategy } = draft;
	const look = lookOf(draft);
	const why = reasons(draft);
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
	for (const [id, usage, face] of faces) {
		const same = families.get(face.family);
		if (same) {
			same.value.usage += `, ${usage}`;
			same.value.weights = [...new Set([...same.value.weights, ...face.weights])].sort((a, b) => a - b);
		} else
			families.set(
				face.family,
				generated(
					`font-${id}`,
					id,
					{ family: face.family, weights: face.weights, files: [], usage, share: 0, foundry: 'Google Fonts' },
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
		text: string
	): Entry<TextStyleValue> =>
		generated(
			`style-${slug(role)}`,
			role,
			{
				family: face.family,
				size,
				weight: weight(face, weightLimit),
				lineHeight: Math.round(size * leading),
				letterSpacing,
				transform: 'none',
				...(chosen.colors ? { color: light('foreground') } : {}),
				sample: text
			},
			why.fonts
		);
	const { fonts, motion } = chosen;
	const styles = fonts
		? [
				style('Heading 1', fonts.heading, 36, 700, 1.2, -0.025, sample?.headline ?? draft.name),
				style('Heading 2', fonts.heading, 30, 700, 1.25, -0.02, sample?.headline ?? draft.name),
				style('Heading 3', fonts.heading, 24, 600, 1.3, -0.015, sample?.headline ?? draft.name),
				style('Heading 4', fonts.heading, 20, 600, 1.4, -0.01, sample?.headline ?? draft.name),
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
	const address = (file: ExportName) => `${origin}/brand/export/${file}`;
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
			url: `${origin}/brand`,
			createdAt: draft.createdAt,
			durationMs: 0,
			pages: [],
			analysis: {
				by: 'claude',
				note: 'Generated for a fresh idea in conversation; nothing was measured on a website.'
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
		logos: logo
			? [
					generated(
						'logo',
						'primary logo',
						{ svg: logo.svg, src: address('logo.svg'), kind: 'mark' as const },
						logo.logo.stylised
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
			: [],
		colors: chosen.colors ? colourEntries(look, why.colors!) : [],
		cssVariables:
			undecided(draft).length < VISUAL.length
				? Object.entries(variables).flatMap(([page, set]) =>
						Object.entries(set).map(([name, value]) => ({ name: `--${name}`, value, page }))
					)
				: [],
		typography: {
			families: [...families.values()],
			styles,
			scale: fonts
				? generated(
						'type-scale',
						'scale',
						{ sizes: SIZES, base: 16, ratio: 1.19, ratioName: 'Tailwind default sizes' },
						'The sizes shadcn/ui components are set in.'
					)
				: null,
			...(fonts ? { stylesheet: fontsHref([look]) } : {})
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
						.map((r) => generated(`radius-${r.label}`, r.label, r, why.roundness))
				: [],
			shadows: chosen.surface
				? (['sm', 'md', 'lg'] as const).flatMap((size) => {
						const value = shadowOf(size);
						return value ? [generated(`shadow-${size}`, size, value, why.surface)] : [];
					})
				: [],
			spacing: [],
			baseUnit: 4
		},
		motion: {
			durations: motion
				? [generated('duration', 'standard', { value: motion.duration, ms: ms(motion.duration), name: motion.title }, why.motion)]
				: [],
			easings: motion
				? [generated('easing', 'standard', { value: motion.easing, name: motion.title }, why.motion)]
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
		assets: { favicon: null, images: [] },
		copy: { headlines: [], buttons: [], body: [] },
		// Each trait is shown with the sample lines of the voice; a different line leads each time.
		voice: (chosen.voice?.traits ?? []).map((trait, i) =>
			generated(`voice-${i + 1}`, 'trait', {
				...trait,
				quotes: lines.map((_, j) => ({ text: lines[(i + j) % lines.length], page: '' }))
			})
		),
		imagery: chosen.imagery
			? generated('imagery', 'imagery', { summary: chosen.imagery.summary, attributes: chosen.imagery.attributes })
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
		const reason = `logo ${n} is chosen but no longer drawn: draw a logo and record it with choose_logo`;
		return { 'logo.svg': reason, 'logo.png': reason, 'logo-animated.svg': reason };
	}
	return logo.animation
		? {}
		: {
				'logo-animated.svg': `no animation of logo ${n} is approved yet: build options with animate_logo and approve one with approve_animation`
			};
}

/** The chosen logo with its files, if there is one. */
export const chosenLogo = async (draft: Draft): Promise<Finished> =>
	draft.chosen.logo === undefined ? undefined : finished(draft.chosen.logo);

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
	'logo.png': { title: 'Logo (PNG)', what: 'The final logo as an image, 1024 pixels wide.', group: 'logo' },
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
	return [...first, ...registryEntries(contextOf(draft, origin, logo, fetch))];
}

/** Thrown for an export that does not exist or cannot be had yet. The message is the reason. */
export class NotAvailable extends Error {}

const sentence = (text: string) => `${text[0].toUpperCase()}${text.slice(1)}.`;

/**
 * One export, ready to send. `fetch` must be the request's own (SvelteKit's), so `brand.html` can
 * ask this server for the page without going out to the network.
 */
export async function exportFile(name: string, origin: string, fetch: typeof globalThis.fetch): Promise<Response> {
	const isFont = name in FONTS;
	const extra = !isFont && !(EXPORTS as readonly string[]).includes(name) ? exporterFor(name) : undefined;
	if (!isFont && !extra && !(EXPORTS as readonly string[]).includes(name))
		throw new NotAvailable(`There is no export called ${name}.`);
	const draft = await loadDraft();
	if (!draft) throw new NotAvailable('No brand has been started yet.');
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
	if (isFont) return json(fontItem(draft, name as FontFile));
	const logo = await chosenLogo(draft);
	const missing = unavailable(draft, logo)[name as ExportName];
	if (missing) throw new NotAvailable(sentence(missing));

	switch (name as ExportName) {
		case 'brand.json':
			return json(brandJson(draft, origin, logo));
		case 'theme.json':
			return json(themeItem(draft, origin));
		case 'theme.css':
			return text(themeCss(draft), 'text/css');
		case 'logo.svg':
			return new Response(logo!.svg, { headers: SVG_HEADERS });
		case 'logo-animated.svg':
			return new Response(logo!.animation!.svg, { headers: SVG_HEADERS });
		case 'logo.png':
			return new Response(Buffer.from(png(logo!.svg, 1024), 'base64'), {
				headers: { 'content-type': 'image/png', 'cache-control': 'no-store' }
			});
		case 'brand.html': {
			// The page without scripts and with its styles inline, built by the /brand/standalone route.
			const page = await fetch('/brand/standalone');
			if (!page.ok)
				throw new NotAvailable(
					`The brand page as one file could not be made: /brand/standalone answered ${page.status}.`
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
