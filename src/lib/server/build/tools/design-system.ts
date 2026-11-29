import { formatHex, parse } from 'culori';
import { TOKENS, type Draft, type FontFace, type Token } from '#lib/brand.ts';
import { headingWeight, lookOf, themeVars, type Look } from '#lib/theme.ts';
import { loadDraft } from '../../draft.ts';
import { EXPORTS, NotAvailable, exportFile, listExports, undecided } from '../../export.ts';
import { exporterFor } from '../../exports/index.ts';
import { extracts } from '../../intake/sources.ts';
import { brandUrl } from '../../links.ts';
import { object, type Reply, type Tool } from '../../tool.ts';

/**
 * The brand as a coding agent needs it, in answers small enough to keep in its context: the whole
 * design system at a glance (`get_design_system`), the tokens in the format its project uses
 * (`get_tokens`), and the voice for writing copy (`get_voice`). The agent knows nothing about the
 * brand, so every answer carries real values, real class names and real addresses.
 *
 * The helpers at the top are shared with `components.ts` and `assets.ts`.
 */

// ---------- shared ----------

/** Thrown when there is nothing to build with; the message is the whole answer. */
export class NoBrand extends Error {}

/** The brand, or a plain answer for an empty server that says where a brand is made. */
export async function brandFor(origin: string): Promise<Draft> {
	const draft = await loadDraft();
	if (draft) return draft;
	throw new NoBrand(
		[
			'There is no brand on this server yet, so there is no design system to build with.',
			`A brand is made first: in the studio (${brandUrl(origin, '/start')}) or over the brand's MCP address for changing it, which its people copy on the team page (${brandUrl(origin, '/team')}).`,
			'Until then, do not make up brand colours, fonts or a logo: build with neutral defaults and tell the person the brand is still to come.'
		].join(' ')
	);
}

/** Runs a tool body; an empty server is a plain answer, not an error. */
export async function answer(work: () => Promise<string>): Promise<Reply> {
	try {
		return { text: await work() };
	} catch (e) {
		if (e instanceof NoBrand) return { text: e.message };
		throw e;
	}
}

/** The first line of every answer: which brand, and whether it may still change. */
export function statusLine(draft: Draft): string {
	return draft.published
		? `${draft.name} design system (published ${draft.published.at.slice(0, 10)}).`
		: `${draft.name} design system (DRAFT: not published yet, so values may still change; tell the person when you use it).`;
}

/** Whether a tool is offered on this server right now. Looked up late: the registry imports this file. */
export async function offered(name: string): Promise<boolean> {
	const { buildTools } = await import('../index.ts');
	return buildTools.some((tool) => tool.name === name);
}

/** A colour of the theme as hex, for people and tools that do not read OKLCH. */
export const hex = (css: string) => {
	const colour = parse(css);
	return colour ? formatHex(colour) : css;
};

/** An export's text, or why it cannot be had. `missing` means no exporter on this server makes it. */
export type Fetched = { text: string; body: Buffer; type: string; bytes: number } | { missing: true } | { unavailable: string };

/** Asks the export registry for a file, the way `/brand/export/<file>` does. */
export async function fetchExport(name: string, origin: string): Promise<Fetched> {
	if (!(EXPORTS as readonly string[]).includes(name) && !exporterFor(name)) return { missing: true };
	try {
		// A page the export needs (`brand.html`) is asked for in-process by the export itself (`selfFetch`).
		const response = await exportFile(name, origin, globalThis.fetch);
		const body = Buffer.from(await response.arrayBuffer());
		return { text: body.toString('utf8'), body, type: response.headers.get('content-type') ?? '', bytes: body.length };
	} catch (e) {
		if (e instanceof NotAvailable) return { unavailable: e.message };
		throw e;
	}
}

/** The absolute address of an export. */
export const exportUrl = (origin: string, file: string) => brandUrl(origin, `/brand/export/${file}`);

/** Rules the brand's guidelines state, as the website reader writes them into an extract's text. */
export async function guidelineRules(): Promise<string[]> {
	const rules: string[] = [];
	for (const { extract } of await extracts()) {
		const section = extract.text?.match(/# Rules stated in the guidelines\n([\s\S]*?)(?:\n# |$)/)?.[1];
		for (const line of section?.split('\n') ?? []) {
			const rule = line.replace(/^-\s*/, '').trim();
			if (rule && !rules.includes(rule)) rules.push(rule);
		}
	}
	return rules;
}

const shorten = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text);

// ---------- the design system ----------

const VISUAL_NAMES = { fonts: 'fonts', colors: 'colours', roundness: 'roundness', surface: 'surface', motion: 'motion' } as const;

/** Roles that share a value in light and dark are listed together, so the table stays short. */
function colourLines(look: Look): string[] {
	const light = themeVars(look, 'light');
	const dark = themeVars(look, 'dark');
	const rows = new Map<string, Token[]>();
	for (const token of TOKENS) {
		const key = `${hex(light[`--${token}`])} / ${hex(dark[`--${token}`])}`;
		rows.set(key, [...(rows.get(key) ?? []), token]);
	}
	return [...rows].map(([values, tokens]) => `${tokens.join(', ')}: ${values}`);
}

/** How a face reaches the page, with a real address. */
function loading(face: FontFace, origin: string): string {
	if (face.source === 'system') return 'installed on the reader’s machine, nothing to load';
	if (face.source === 'files')
		return `font files: ${(face.files ?? []).map((file) => (file.url.startsWith('/') ? brandUrl(origin, file.url) : file.url)).join(', ') || 'none listed'}`;
	return 'Google Fonts';
}

const googleHref = (faces: FontFace[]) => {
	const google = faces.filter((face) => !face.source || face.source === 'google');
	const families = [...new Map(google.map((face) => [face.family, face])).values()].map(
		(face) => `family=${face.family.replaceAll(' ', '+')}:wght@${[...face.weights].sort((a, b) => a - b).join(';')}`
	);
	return families.length ? `https://fonts.googleapis.com/css2?${families.join('&')}&display=swap` : '';
};

const none = (shadow: string) => /^(none|0 0 #0000)$/.test(shadow.trim());

/** The rules that follow from the decisions, plus what the brand's own guidelines say. */
function rulesOf(draft: Draft, look: Look, stated: string[], check: boolean): string[] {
	const flat = none(look.surface.shadow.md);
	return [
		'Colours only through the roles above (bg-primary, text-muted-foreground, border-border; var(--primary) in plain CSS). No hex, rgb or oklch values of your own, no Tailwind palette colours (bg-blue-500), no arbitrary values (bg-[#123456]).',
		'Text on a coloured role uses its -foreground partner (bg-primary text-primary-foreground). One primary action per view; the rest secondary, outline or ghost; destructive only for deleting.',
		'Dark mode: the class "dark" on <html> switches every role. Check both.',
		'Corners only through rounded-sm/md/lg/xl (from --radius), never a px radius.',
		flat
			? 'No shadows: this brand is flat. Separate with border and bg-card, not shadow.'
			: 'Depth only through shadow-sm, shadow-md, shadow-lg, never a box-shadow of your own.',
		'Type only in the three faces: font-heading for headings, font-sans for text, font-mono for code. No other font, no font-family of your own.',
		`Motion: transition-* utilities already take the brand’s duration and easing; do not set durations of your own.${look.motion.entrance ? ' What appears as a page opens or scrolls into view uses var(--duration-entrance) with var(--easing-entrance).' : ''} Honour prefers-reduced-motion.`,
		'The logo only as the files from list_assets, never redrawn, recoloured or stretched.',
		`Copy in the brand’s voice: call get_voice before writing any text a person reads${check ? '; check it with check_copy' : ''}. No lorem ipsum.`,
		...(check ? ['Before you finish, run check_on_brand on every file you changed and fix what it reports.'] : []),
		...stated.slice(0, 8).map((rule) => `From the brand’s guidelines: ${rule}`)
	];
}

/** The whole design system in one answer of about 1,500 tokens. Exported for the tests. */
export function designSystemText(draft: Draft, origin: string, stated: string[], tools: { check: boolean; copy: boolean }): string {
	const look = lookOf(draft);
	const open = undecided(draft);
	const placeholder = (step: keyof typeof VISUAL_NAMES) => (open.includes(step) ? ' (not decided yet: shadcn default, may change)' : '');
	const { heading, body, mono } = look.fonts;
	const about = draft.strategy.positioning || draft.strategy.mission || draft.idea;
	const voice = draft.chosen.voice;
	const pair = look.colors.checks.find((check) => check.mode === 'light' && check.text === 'primary-foreground');
	const href = googleHref([heading, body, mono]);
	const flat = none(look.surface.shadow.md);

	return [
		statusLine(draft),
		about ? shorten(about, 280) : '',
		`Brand kit (for people): ${brandUrl(origin, '/kit')}`,
		'',
		'## Set up (shadcn/ui on Tailwind 4)',
		`npx shadcn@latest add ${exportUrl(origin, 'theme.json')}`,
		`Not on shadcn: paste ${exportUrl(origin, 'theme.css')} into the global CSS (its @import must be the first line). Other formats (Tailwind 3, SCSS, JSON tokens, Swift, Kotlin): get_tokens.`,
		'',
		`## Colours${placeholder('colors')}`,
		'Role: light / dark. Classes bg-<role>, text-<role>, border-<role>; CSS var(--<role>). Hex is the nearest sRGB; the theme holds the exact OKLCH.',
		...colourLines(look),
		`${open.includes('colors') ? 'No brand colour is decided yet: primary is a neutral placeholder' : `primary is the brand colour (${hex(look.colors.light.primary)})${pair ? `; primary-foreground on it measures ${pair.ratio}:1` : ''}`}. muted-foreground is for secondary text. chart-1..5 are for data only. sidebar-* follow card, primary and accent.`,
		'',
		`## Type${placeholder('fonts')}`,
		`Headings: ${heading.family} ${headingWeight(heading)} (font-heading; h1-h6 get it from the theme), ${loading(heading, origin)}`,
		`Text: ${body.family} ${body.weights.join('/')} (font-sans, the default), ${loading(body, origin)}`,
		`Code: ${mono.family} (font-mono), ${loading(mono, origin)}`,
		href ? `The shadcn theme installs the fonts; elsewhere load ${href}` : '',
		'',
		'## Shape, depth, motion',
		`Radius ${look.roundness.radius} (${look.roundness.title}${placeholder('roundness')}): rounded-lg = var(--radius); rounded-sm/md are smaller, rounded-xl/2xl larger.`,
		// Pill buttons beside small-cornered cards are a brand's own; the theme carries them as a variable of their own.
		...(look.roundness.buttonRadius
			? [`Buttons have corners of their own: --radius-button (${look.roundness.buttonRadius}${parseFloat(look.roundness.buttonRadius) >= 999 ? ', pills' : ''}). Give every button rounded-[var(--radius-button)]; cards and inputs keep the scale above.`]
			: []),
		...(look.colors.ownMode === 'dark'
			? ['The brand appears dark: its own pages open in dark mode. Put the class "dark" on <html> by default and offer light as the alternative.']
			: []),
		`Surface: ${look.surface.title}${placeholder('surface')}, ${look.surface.borderWidth} borders${look.surface.outline ? ' in the text colour' : ''}, ${flat ? 'no shadows (shadow-* are empty)' : `shadow-sm ${look.surface.shadow.sm}; shadow-md ${look.surface.shadow.md}`}.`,
		`Motion: ${look.motion.duration} ${look.motion.easing} (${look.motion.title}${placeholder('motion')}); the default of every transition-* utility, ease-brand, var(--duration) and var(--easing).${look.motion.entrance ? ` Entrances (what appears on load or on scroll): ${look.motion.entrance.duration} ${look.motion.entrance.easing}, as var(--duration-entrance) with var(--easing-entrance).` : ''}`,
		'',
		'## Voice',
		voice
			? `${voice.traits.map((trait) => `${trait.trait} (${trait.description.replace(/\.$/, '')})`).join('; ')}. Sample headline: "${voice.samples.headline}" Button: "${voice.samples.button}". Full rules and samples: get_voice.`
			: 'Not decided yet. Write plainly and mark copy as a draft for the person; get_voice says what is known.',
		draft.chosen.imagery ? `Imagery: ${shorten(draft.chosen.imagery.summary, 220)}` : '',
		'',
		'## Rules',
		...rulesOf(draft, look, stated, tools.check).map((rule) => `- ${rule}`),
		'',
		`Next: list_components for ready-made ${draft.name} blocks, list_assets for the logo and pictures, get_voice before writing copy${tools.check ? ', check_on_brand on your work' : ''}${tools.copy ? ', check_copy on your copy' : ''}.`
	]
		.reduce<string[]>((kept, line) => (line === '' && (kept.at(-1) ?? '') === '' ? kept : [...kept, line]), [])
		.join('\n')
		.trim();
}

// ---------- tokens ----------

/**
 * The formats a coding agent may ask for, and the export file each comes from. A file is made by
 * the export registry; `fallback` is a file that holds the same tokens when that one is not there.
 */
type FormatInfo = { file: string; what: string; fallback?: string };

export const FORMATS: Record<string, FormatInfo> = {
	css: { file: 'tokens.css', what: 'plain CSS custom properties', fallback: 'theme.css' },
	scss: { file: 'tokens.scss', what: 'SCSS variables' },
	'shadcn-css': { file: 'theme.css', what: 'the shadcn/ui theme as CSS for globals.css (Tailwind 4)' },
	'shadcn-registry': { file: 'theme.json', what: 'the shadcn/ui theme as a registry item, for npx shadcn add' },
	tailwind4: { file: 'tailwind.css', what: 'a Tailwind 4 @theme block', fallback: 'theme.css' },
	tailwind3: { file: 'tailwind.config.js', what: 'a Tailwind 3 preset' },
	json: { file: 'tokens.json', what: 'W3C design tokens (DTCG), light and dark' },
	'tokens-studio': { file: 'tokens.studio.json', what: 'Tokens Studio for Figma' },
	swift: { file: 'Brand.swift', what: 'SwiftUI colours, fonts and radii' },
	kotlin: { file: 'Brand.kt', what: 'Jetpack Compose colours, fonts and radii' },
	'android-xml': { file: 'colors.xml', what: 'Android colour resources' },
	'brand-json': { file: 'brand.json', what: 'the whole brand as data' }
};

/** Longer than this, a file is given as an address to download instead of inline. */
const INLINE = 24_000;

const fence = (file: string) => {
	const ext = file.split('.').pop() ?? '';
	return ({ js: 'js', json: 'json', css: 'css', scss: 'scss', swift: 'swift', kt: 'kotlin', xml: 'xml' } as Record<string, string>)[ext] ?? '';
};

/** A file as an answer: inline when it is small enough, otherwise where to download it. */
export function fileAnswer(file: string, origin: string, text: string, bytes: number): string {
	const url = exportUrl(origin, file);
	if (text.length > INLINE)
		return `${file} is ${Math.round(bytes / 1024)} KB, too long to show here. Download it into the project: curl -fsSL ${url} -o ${file}`;
	return `${file} (${url}):\n\`\`\`${fence(file)}\n${text.trimEnd()}\n\`\`\``;
}

async function tokens(format: string, origin: string): Promise<string> {
	const draft = await brandFor(origin);
	const { file, what, fallback } = FORMATS[format];
	const got = await fetchExport(file, origin);
	if ('text' in got) return [statusLine(draft), `Tokens as ${what}.`, fileAnswer(file, origin, got.text, got.bytes)].join('\n');

	const why = 'missing' in got ? `${file} is not made on this server (that export is not installed here).` : got.unavailable;
	if (fallback) {
		const other = await fetchExport(fallback, origin);
		if ('text' in other)
			return [
				statusLine(draft),
				`${why} The same tokens are in ${fallback}, the shadcn/ui theme as CSS custom properties with a Tailwind 4 @theme block:`,
				fileAnswer(fallback, origin, other.text, other.bytes)
			].join('\n');
	}
	const available = new Set((await listExports(draft, origin)).filter((entry) => !entry.unavailable).map((entry) => entry.file));
	const ready = Object.entries(FORMATS)
		.filter(([name, entry]) => name !== format && available.has(entry.file))
		.map(([name]) => name);
	return [statusLine(draft), why, `Formats available now: ${ready.join(', ') || 'none'}.`].join('\n');
}

// ---------- voice ----------

const sentences = (text: string) => text.split(/(?<=[.!?])\s+/).filter((part) => part.trim());
const words = (text: string) => text.split(/\s+/).filter(Boolean).length;

/** What the samples do, measured, so copy can match them without a model. Exported for the tests. */
export function measured(samples: { headline: string; body: string; button: string }): string[] {
	const all = [samples.headline, samples.body, samples.button].join(' ');
	const parts = sentences(samples.body);
	const average = parts.length ? Math.round(parts.reduce((sum, part) => sum + words(part), 0) / parts.length) : 0;
	const lines = [
		`Headline ${words(samples.headline)} words, button ${words(samples.button)} words, body sentences about ${average} words on average.`
	];
	lines.push(all.includes('!') ? 'The samples use exclamation marks.' : 'No exclamation marks in the samples.');
	const we = /\b(we|our|us)\b/i.test(all);
	const you = /\b(you|your)\b/i.test(all);
	lines.push(
		we && you ? 'Speaks as "we" to "you".' : we ? 'Speaks as "we".' : you ? 'Speaks to "you", without "we".' : 'Neither "we" nor "you": plain statements.'
	);
	if (/^[A-Z][^A-Z]*$/.test(samples.button.trim())) lines.push('Buttons in sentence case.');
	return lines;
}

/** Everything known about how the brand writes. Exported for the tests. */
export function voiceText(draft: Draft, stated: string[], copy: boolean): string {
	const voice = draft.chosen.voice;
	const { personality, audience } = draft.strategy;
	const values = draft.chosen.values ?? [];
	const lines = [statusLine(draft)];
	if (!voice) {
		lines.push(
			'The tone of voice is not decided yet. Write short and plain, and mark every line of copy as a draft for the person to check.'
		);
	} else {
		lines.push('', '## Traits (each is a rule to write by)', ...voice.traits.map((trait) => `- ${trait.trait}: ${trait.description}`));
		lines.push(
			'',
			'## Samples (match their length and manner)',
			`Headline: "${voice.samples.headline}"`,
			`Body: "${voice.samples.body}"`,
			`Button: "${voice.samples.button}"`,
			'',
			'## Measured in the samples',
			...measured(voice.samples).map((line) => `- ${line}`)
		);
	}
	if (audience) lines.push('', `## Who reads it\n${shorten(audience, 300)}`);
	if (personality?.length) lines.push('', `Personality: ${personality.join(', ')}.`);
	if (values.length)
		lines.push('', '## Values (words that fit)', ...values.map((value) => `- ${value.value}: ${value.keywords.join(', ')}`));
	if (stated.length) lines.push('', '## From the brand’s guidelines', ...stated.slice(0, 12).map((rule) => `- ${rule}`));
	lines.push(
		'',
		`Use real copy in this voice, never lorem ipsum; for a page about the brand itself, take facts from get_design_system, never invent them${copy ? '. Check your copy with check_copy before you finish' : ''}.`
	);
	return lines.join('\n');
}

// ---------- the tools ----------

export const tools: Tool[] = [
	{
		name: 'get_design_system',
		description:
			"The brand's design system in one compact answer: what the brand is, how to install its theme, every colour role in light and dark with its class name, the typefaces, radius, surface, motion, the voice in short, and the rules to build by. Call it first, once per task, before you write any UI, and keep it: everything else here goes into detail. It changes nothing. It says DRAFT while the brand is not published; then tell the person that what you build may need to follow later changes. Next: install the theme as it says, then list_components, list_assets and get_voice.",
		input_schema: object({}),
		run: (_input, { origin }) =>
			answer(async () =>
				designSystemText(await brandFor(origin), origin, await guidelineRules(), {
					check: await offered('check_on_brand'),
					copy: await offered('check_copy')
				})
			)
	},
	{
		name: 'get_tokens',
		description: `The brand's design tokens as a file in the format your project uses, made by this server's exports: ${Object.entries(
			FORMATS
		)
			.map(([name, { what }]) => `${name} (${what})`)
			.join(', ')}. Call it when the project is not a shadcn/ui project (for which get_design_system already gives the install command), or when you need the tokens in another language. Small files come back whole, ready to save; large ones as an address to download. A format this server does not make is answered with the formats it does.`,
		input_schema: object({ format: { type: 'string', enum: Object.keys(FORMATS), description: 'The format the project needs.' } }),
		run: ({ format }: { format: string }, { origin }) =>
			answer(async () => {
				if (!Object.hasOwn(FORMATS, format)) throw new Error(`There is no format "${format}". Formats: ${Object.keys(FORMATS).join(', ')}.`);
				return tokens(format, origin);
			})
	},
	{
		name: 'get_voice',
		description:
			"How the brand writes: its voice traits as rules, sample lines (headline, body, button) with what they measure, who reads it, the values as words that fit, and any rules from the brand's own guidelines. Call it before you write any text a person will read (headings, buttons, empty states, errors, emails), and write in that voice instead of placeholder text. It changes nothing.",
		input_schema: object({}),
		run: (_input, { origin }) =>
			answer(async () => voiceText(await brandFor(origin), await guidelineRules(), await offered('check_copy')))
	}
];
