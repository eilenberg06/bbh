import { EXPORT_GROUP_NAMES, EXPORT_GROUPS, type ExportGroup } from '#lib/exports.ts';
import { KIT_PAGES } from '#lib/kit.ts';
import type { Token } from '#lib/brand.ts';
import { measured } from '../../build/tools/design-system.ts';
import type { ColorToken, Font } from '../tokens/model.ts';
import { cssStack, shadowCss } from '../tokens/values.ts';
import type { AiBrand } from './brand.ts';

/**
 * The files for agents, written from one `AiBrand`: `llms.txt` (the llmstxt.org format: an H1, a
 * blockquote, then sections of links), `llms-full.txt` (the whole brand in one Markdown file),
 * `brand-rules.md` (short enough to paste into a CLAUDE.md or AGENTS.md) and `cursor-rules.mdc`
 * (a Cursor project rule: the same rules under Cursor's frontmatter).
 *
 * The reader is a coding agent in somebody else's project that has never seen this brand. So
 * every file holds real values and absolute addresses, and none of them assumes our server's
 * tools or pages beyond the links it gives. They say the same things as `get_design_system` on
 * the MCP server for building, in file form; a rule changed here should change there too.
 */

// ---------- small pieces ----------

const sentence = (text: string) => text.trim().replace(/[.\s]*$/, '.');

const clip = (text: string, max: number) => {
	const one = text.replace(/\s+/g, ' ').trim();
	return one.length > max ? `${one.slice(0, max - 1).trimEnd()}…` : one;
};

/** Text from the brand inside Markdown link text. */
const linkText = (text: string) => text.replace(/[[\]]/g, '');

/** An export that can be had, by file name. */
const ready = (b: AiBrand, file: string) => b.exports.find((entry) => entry.file === file && !entry.unavailable);

const urlOf = (b: AiBrand, file: string) => ready(b, file)?.url;

const colour = (b: AiBrand, token: Token) => b.tokens.colors.find((c) => c.token === token) as ColorToken;

const isFlat = (b: AiBrand) => b.tokens.shadows.every((shadow) => shadow.light.length === 0);

/** Steps whose part of the look is still shadcn's neutral default. */
const pending = (b: AiBrand, step: 'fonts' | 'colors' | 'roundness' | 'surface' | 'motion') =>
	b.tokens.undecided.includes(step) ? ' (not decided yet: a neutral default that will change)' : '';

const about = (b: AiBrand) => b.draft.strategy.positioning || b.draft.strategy.mission || b.draft.idea || '';

/** The opening lines every file starts with: which brand, and whether it is still a draft. */
/** The brand's own mode, said once wherever the status is: a dark-first brand is built dark by default. */
const DARK_FIRST = 'This brand is dark first: its own pages are dark, so build in dark mode (the `.dark` values) unless the person asks for light.';

export function statusLines(b: AiBrand, max = 6): string[] {
	const mode = b.tokens.ownMode === 'dark' ? [DARK_FIRST] : [];
	if (!b.isDraft) return [`Status: complete and published on ${b.published}. These values are the brand's own; follow them exactly.`, ...mode];
	const open = b.open.slice(0, max);
	const more = b.open.length - open.length;
	const state = b.open.length ? 'is not complete yet' : 'is complete but not published yet';
	return [
		`**DRAFT.** The ${b.name} brand ${state}, so values may still change: build with them, and tell the person that the brand is a draft.`,
		...(open.length ? [`Still open: ${open.join('; ')}${more > 0 ? `; and ${more} more` : ''}.`] : []),
		...mode
	];
}

// ---------- the parts every file shares ----------

/** Colour roles in pairs: a background and the text that goes on it. */
const PAIRS: [Token, Token | undefined, string][] = [
	['background', 'foreground', 'The page and its text.'],
	['card', 'card-foreground', 'Cards and panels.'],
	['popover', 'popover-foreground', 'Menus, popovers, tooltips.'],
	['primary', 'primary-foreground', 'The brand colour: the one main action of a view, links, selected states.'],
	['secondary', 'secondary-foreground', 'Secondary buttons, quiet fills.'],
	['muted', 'muted-foreground', 'Quiet backgrounds; muted-foreground is the secondary text colour (captions, hints) on background, card and muted.'],
	['accent', 'accent-foreground', 'Hover and selected rows and menu items.'],
	['destructive', undefined, 'Errors and deleting only; white text on it.'],
	['border', undefined, 'Borders and dividers.'],
	['input', undefined, 'Borders of form fields.'],
	['ring', undefined, 'The focus ring.']
];

function colourTable(b: AiBrand): string[] {
	const cell = (token: Token, partner: Token | undefined, mode: 'light' | 'dark') =>
		partner ? `\`${colour(b, token)[mode].hex}\` / \`${colour(b, partner)[mode].hex}\`` : `\`${colour(b, token)[mode].hex}\``;
	const charts = (['chart-1', 'chart-2', 'chart-3', 'chart-4', 'chart-5'] as Token[]);
	return [
		'| Role (and the text on it) | Light | Dark | Use for |',
		'|---|---|---|---|',
		...PAIRS.map(
			([token, partner, use]) => `| \`${token}\`${partner ? ` / \`${partner}\`` : ''} | ${cell(token, partner, 'light')} | ${cell(token, partner, 'dark')} | ${use} |`
		),
		`| \`chart-1\` … \`chart-5\` | ${charts.map((t) => `\`${colour(b, t).light.hex}\``).join(' ')} | ${charts.map((t) => `\`${colour(b, t).dark.hex}\``).join(' ')} | Data series only, in this order. |`
	];
}

const FONT_ROLE = { heading: 'Headings', body: 'Text', mono: 'Code' } as const;
const FONT_CLASS = { heading: 'font-heading', body: 'font-sans', mono: 'font-mono' } as const;
const FONT_VAR = { heading: '--font-heading', body: '--font-body', mono: '--font-mono' } as const;

function fontLine(font: Font, local?: string): string {
	const weights = [...font.face.weights].sort((x, y) => x - y).join('/');
	const files = font.files.length ? `; files: ${font.files.map((file) => file.url).join(', ')}` : '';
	return `- ${FONT_ROLE[font.role]}: **${font.face.family}** ${font.role === 'heading' ? font.weight : weights}, \`${FONT_CLASS[font.role]}\` (tokens.css \`var(${FONT_VAR[font.role]})\`): \`font-family: ${cssStack(font.stack)}\`. Loads from ${font.loads}${local ?? files}.`;
}

function scaleLine(b: AiBrand): string {
	return `- Scale (px size/line height weight): ${b.tokens.text
		.map((style) => `${style.name.replace('Heading ', 'h')} ${style.size}/${style.lineHeight} ${style.weight}`)
		.join(', ')}. Headings take the heading face and a slight negative letter spacing (-0.025em at h1).`;
}

function shadowLine(b: AiBrand): string {
	if (isFlat(b)) return `- Surface: ${b.look.surface.title}${pending(b, 'surface')}. Flat: no shadows at all; separate with a ${b.tokens.border.css} border and \`bg-card\`.`;
	const sizes = b.tokens.shadows.map((shadow) => `\`shadow-${shadow.size}\` \`${shadow.light.length ? shadowCss(shadow.light) : shadow.css}\``);
	return `- Surface: ${b.look.surface.title}${pending(b, 'surface')}, ${b.tokens.border.css} borders${b.tokens.border.outline ? ' in the text colour' : ''}. Shadows (light mode): ${sizes.join('; ')}. sm for cards and fields, md for menus, lg for dialogs.`;
}

function shapeLines(b: AiBrand): string[] {
	const { radius, motion } = b.tokens;
	return [
		`- Radius: \`--radius: ${radius.css}\` (${radius.px} px, ${b.look.roundness.title}${pending(b, 'roundness')}). \`rounded-lg\` is the radius; ${radius.steps
			.filter((step) => step.name !== 'lg')
			.map((step) => `\`rounded-${step.name}\` ${step.px} px`)
			.join(', ')}.`,
		shadowLine(b),
		`- Motion: \`${motion.duration}\` \`${motion.easing}\` (${b.look.motion.title}${pending(b, 'motion')}). Tailwind's \`transition-*\` utilities already use it (also \`ease-brand\`); in plain CSS \`var(--duration) var(--easing)\`.${b.look.motion.entrance ? ` What appears as a page opens or scrolls into view takes \`${b.look.motion.entrance.duration}\` \`${b.look.motion.entrance.easing}\`; set that by hand, it has no utility.` : ''} Under \`prefers-reduced-motion: reduce\`: no movement, at most a fade.`
	];
}

/** The logo files that exist, with what each is for. */
const LOGO_USES: [string, string][] = [
	['logo.svg', 'on light backgrounds'],
	['logo-on-light.svg', 'on light backgrounds, measured against the light background'],
	['logo-on-dark.svg', 'on dark backgrounds and in dark mode, measured against the dark background'],
	['logo-on-primary.svg', 'on a ground of the brand colour'],
	['logo-mono-black.svg', 'one colour, black'],
	['logo-mono-white.svg', 'one colour, white: on photos and on the brand colour'],
	['favicon.svg', 'the browser tab icon'],
	['logo.png', 'a 1024 px picture where SVG cannot go (email)'],
	['logo-animated.svg', 'with its approved animation (plays in <img>)'],
	['logos.zip', 'every version in one archive, with favicons and app icons']
];

function logoLines(b: AiBrand, local?: (file: string) => string | undefined): string[] {
	const found = LOGO_USES.flatMap(([file, use]) => {
		const url = urlOf(b, file);
		const here = local?.(file);
		return url || here ? [`- ${here ? `\`${here}\`` : ''}${here && url ? ' or ' : ''}${url ?? ''}: ${use}.`] : [];
	});
	if (!found.length)
		return [`- No logo file yet. Where a logo goes, set the name "${b.name}" as text in the heading face, and tell the person the logo is still to come. Never draw one.`];
	return [
		...found,
		...(urlOf(b, 'logo-on-dark.svg') && urlOf(b, 'logo.svg') ? ['- Light and dark: `<img src=".../logo.svg" class="dark:hidden">` beside `<img src=".../logo-on-dark.svg" class="hidden dark:block">`.'] : [])
	];
}

function voiceLines(b: AiBrand, samples = true): string[] {
	const voice = b.draft.chosen.voice;
	if (!voice) return ['Not decided yet. Write short and plain, and mark every line of copy as a draft for the person to check.'];
	return [
		...voice.traits.map((trait) => `- **${trait.trait}**: ${sentence(trait.description)}`),
		...(samples
			? [
					`- Headline: "${voice.samples.headline}"`,
					`- Body: "${voice.samples.body}"`,
					`- Button: "${voice.samples.button}"`,
					`- Measured in these: ${measured(voice.samples).join(' ')}`
				]
			: [])
	];
}

function valuesLine(b: AiBrand): string | undefined {
	const values = b.draft.chosen.values ?? [];
	return values.length ? `- Values (words that fit): ${values.map((value) => `${value.value} (${value.keywords.slice(0, 3).join(', ')})`).join('; ')}.` : undefined;
}

/** The rules to build by. Each matches a rule of `get_design_system`. */
export function ruleLines(b: AiBrand, stated = 8): string[] {
	return [
		'- Colour only through the roles above: `bg-primary text-primary-foreground`, `text-muted-foreground`, `border-border`; `var(--primary)` with the shadcn theme, `var(--color-primary)` with tokens.css. Not even the brand\'s own hex goes into your code: use its role.',
		'- Text on a coloured role takes its `-foreground` partner; those pairs are the ones checked for contrast, in light and dark.',
		'- One primary action per view; the rest secondary, outline or ghost. `destructive` only for deleting and errors; `chart-*` only for data.',
		'- Dark mode: the class `dark` on `<html>` switches every role. Look at both.',
		'- Type only in the three faces: heading face for headings, body face for text, mono for code.',
		'- Corners only through `rounded-sm` … `rounded-2xl` (or `var(--radius)`).',
		isFlat(b) ? '- No shadows: this brand is flat.' : '- Depth only through `shadow-sm`, `shadow-md`, `shadow-lg`.',
		'- Durations and easings only the brand\'s (the `transition-*` utilities, or `var(--duration)` and `var(--easing)`).',
		'- Copy in the voice above. Facts about the brand only from these files; where one is missing, leave a marked placeholder and say so.',
		...b.stated.slice(0, stated).map((rule) => `- From the brand's guidelines: ${sentence(rule)}`)
	];
}

export const NEVER = [
	'- a hex, rgb, hsl or oklch value in components, a Tailwind palette colour (`bg-blue-500`, `text-gray-600`) or an arbitrary value (`bg-[#…]`, `rounded-[12px]`, `shadow-[…]`)',
	'- a `px` border radius, a `box-shadow`, a `transition-duration` or a `font-family` of your own',
	'- another typeface, or a weight the face does not have',
	'- the logo redrawn, recoloured, stretched, rotated, cropped, with effects, or crowded; an emoji or icon in its place',
	'- lorem ipsum, or filler such as "Welcome to our platform" or "Unlock the power of"',
	'- white text on a light role, or `muted-foreground` for body text'
];

function setupLines(b: AiBrand, local?: { theme?: string; tokens?: string }): string[] {
	const theme = urlOf(b, 'theme.json');
	const css = urlOf(b, 'theme.css');
	const tokens = urlOf(b, 'tokens.css');
	return [
		...(theme ? [`- shadcn/ui project (has \`components.json\`): \`npx shadcn@latest add ${theme}\`. It installs colours for light and dark, radius, fonts, shadows and motion.`] : []),
		...(css || local?.theme ? [`- Tailwind 4, shadcn-svelte or shadcn-vue: paste ${local?.theme ? `\`${local.theme}\` (beside this file)` : css} into the global stylesheet in place of its \`:root\`, \`.dark\` and \`@theme inline\` blocks; its \`@import url(...)\` line goes first.`] : []),
		...(tokens || local?.tokens ? [`- Anything else (plain CSS, CSS modules, other frameworks): ${local?.tokens ? `copy \`${local.tokens}\` (beside this file) into the project and import it` : `\`curl -fsSLO ${tokens}\` and import it`}, then use \`var(--color-<role>)\`, \`var(--font-heading)\`, \`var(--radius-lg)\`, \`var(--shadow-sm)\`, \`var(--border-width)\`, \`var(--duration)\`, and the type sizes \`var(--text-heading-1)\` … \`var(--text-small)\`. Dark mode on \`.dark\`.`] : []),
		'- Keep no second set of colours beside these. Map colours the project already has onto these roles.'
	];
}

// ---------- brand-rules.md ----------

/**
 * The rules as Markdown, without a title: the body of `brand-rules.md`, `cursor-rules.mdc` and the
 * skill. `local` names files that sit beside it (in the skill), so it points at those first.
 */
export function rulesBody(b: AiBrand, local?: { theme?: string; tokens?: string; logo?: (file: string) => string | undefined }): string[] {
	const [heading, body, mono] = b.tokens.fonts;
	const google = b.tokens.googleFonts;
	const imagery = b.draft.chosen.imagery;
	const mcp = [
		`- MCP server for building (same brand, always current): its address is secret, and the brand's team copies it from the team page (${b.urls.team}); then \`claude mcp add --transport http ${b.slug}-brand <that address>\`. Call \`get_design_system\` first, \`get_voice\` before writing copy, \`list_assets\` for logo files${b.checks.code ? ', `check_on_brand` on your files before you finish' : ''}${b.checks.copy ? ', `check_copy` on your copy' : ''}.`
	];
	return [
		...statusLines(b),
		'',
		...(about(b) ? [clip(about(b), 300), ''] : []),
		'Follow these whenever you write UI, styles or text a person reads for this project. Do not guess any colour, font, radius, shadow, duration, logo or line of copy: it is all here.',
		'',
		'## Set up once',
		...setupLines(b, local),
		'',
		`## Colours${pending(b, 'colors')}`,
		'Classes `bg-<role>`, `text-<role>`, `border-<role>`. Hex is for reference: the theme holds the exact OKLCH values.',
		'',
		...colourTable(b),
		'',
		`## Type${pending(b, 'fonts')}`,
		fontLine(heading),
		fontLine(body),
		fontLine(mono),
		...(google ? [`- Outside the theme, load them with \`<link rel="stylesheet" href="${google}">\`.`] : []),
		scaleLine(b),
		'',
		'## Shape, depth, motion',
		...shapeLines(b),
		'',
		'## Logo',
		...logoLines(b, local?.logo),
		'',
		'## Voice',
		...voiceLines(b),
		...[valuesLine(b)].filter((line): line is string => Boolean(line)),
		...(imagery ? ['', '## Imagery', `${sentence(clip(imagery.summary, 260))}${imagery.attributes.length ? ` Marks: ${imagery.attributes.slice(0, 6).join(', ')}.` : ''}`] : []),
		'',
		'## Rules',
		...ruleLines(b),
		'',
		'## Never',
		...NEVER,
		'',
		'## More',
		...mcp,
		`- Everything in one file: ${b.urls.exportBase}llms-full.txt. The brand kit for people: ${b.urls.kit}.`
	];
}

export function brandRulesMd(b: AiBrand): string {
	return `${[`# ${b.name} brand rules${b.isDraft ? ' (DRAFT)' : ''}`, '', ...rulesBody(b)].join('\n')}\n`;
}

// ---------- cursor-rules.mdc ----------

/** A line for YAML frontmatter without quotes: no ": ", no " #", nothing that starts a YAML token. */
export const yamlLine = (text: string) =>
	text
		.replace(/\s+/g, ' ')
		.replace(/:(\s)/g, ' -$1')
		.replace(/\s#/g, ' ')
		.replace(/[<>]/g, '')
		.replace(/^[\s\-?:,[\]{}#&*!|>'"%@`]+/, '')
		.trim();

/** The file kinds a UI rule matters for, as Cursor's comma-separated globs (no braces: Cursor splits at commas). */
const GLOBS = ['tsx', 'jsx', 'ts', 'js', 'html', 'css', 'scss', 'svelte', 'vue', 'astro', 'mdx'].map((ext) => `**/*.${ext}`).join(',');

export function cursorRulesMdc(b: AiBrand): string {
	const description = yamlLine(
		`${b.isDraft ? 'DRAFT brand. ' : ''}${b.name} brand rules for UI code, styles and copy - colour roles, typefaces, radius, shadows, motion, logo files and voice`
	);
	return `${[
		'---',
		`description: ${description}`,
		`globs: ${GLOBS}`,
		'alwaysApply: false',
		'---',
		'',
		`# ${b.name} brand rules${b.isDraft ? ' (DRAFT)' : ''}`,
		'',
		`Keep this file in \`.cursor/rules/\` (for example as \`${b.slug}-brand.mdc\`). Cursor attaches it when a UI file is in context, and may pull it in for copy.`,
		'',
		...rulesBody(b)
	].join('\n')}\n`;
}

// ---------- llms.txt ----------

/** Files that are worth a link but can be skipped when context is short (llms.txt's "Optional"). */
const OPTIONAL = /^(fonts\/|tokens\.(dark|resolver|studio)\.json$|Brand\.(swift|kt)$|colors(-night)?\.xml$|tokens\.scss$|tailwind\.config\.js$|brand\.html$|logo\.png$)/;

const AI_FILES: Record<string, string> = {
	'brand-rules.md': 'The rules to build by, short enough to paste into a CLAUDE.md or AGENTS.md.',
	'llms-full.txt': 'Everything about the brand in one Markdown file: values, every token, voice, rules, files.',
	'cursor-rules.mdc': 'The same rules as a Cursor project rule, for `.cursor/rules/`.',
	'brand-skill.zip': 'A Claude skill folder: SKILL.md with the rules, plus the tokens and the logo.'
};

export function llmsTxt(b: AiBrand): string {
	const primary = colour(b, 'primary');
	const [heading, body] = b.tokens.fonts;
	const link = (title: string, url: string, what: string) => `- [${linkText(title)}](${url}): ${what}`;
	const available = b.exports.filter((entry) => !entry.unavailable && entry.group !== 'ai');
	const sections: string[] = [];
	for (const group of EXPORT_GROUPS as readonly ExportGroup[]) {
		const entries = available.filter((entry) => entry.group === group && !OPTIONAL.test(entry.file));
		if (!entries.length) continue;
		sections.push('', `## ${EXPORT_GROUP_NAMES[group]}`, '', ...entries.map((entry) => link(entry.title, entry.url, entry.what)));
	}
	const optional = available.filter((entry) => OPTIONAL.test(entry.file));
	const kit = KIT_PAGES.filter((page) => page.id !== 'overview' && page.id !== 'ai' && page.id !== 'downloads');
	return `${[
		`# ${b.name}${b.isDraft ? ' (draft)' : ''}`,
		'',
		`> The ${b.name} design system for agents that build with it: rules, tokens, components, logo and voice.${about(b) ? ` ${clip(about(b), 240)}` : ''}`,
		'',
		...statusLines(b, 4),
		'',
		`Key values: brand colour \`primary\` ${primary.light.hex} (dark mode ${primary.dark.hex}); headings in ${heading.face.family}, text in ${body.face.family}; radius ${b.tokens.radius.css}; motion ${b.tokens.motion.duration} ${b.tokens.motion.easing}${isFlat(b) ? '; flat, no shadows' : ''}. Build only with the colour roles and these values, never with colours or fonts of your own. Read brand-rules.md before writing UI.`,
		'',
		'## Build with the brand',
		'',
		...Object.entries(AI_FILES).map(([file, what]) => link(file, `${b.urls.exportBase}${file}`, what)),
		link('MCP server for building', b.urls.team, `Read-only MCP server (Streamable HTTP) with the design system, tokens, components, assets and voice${b.checks.code ? ', and a check of your code against the brand' : ''}. Its address is secret: the brand's team copies it from the team page, then \`claude mcp add --transport http ${b.slug}-brand <that address>\``),
		...sections,
		'',
		'## Brand kit',
		'',
		link('Brand kit', b.urls.kit, 'The whole brand as a website, for people.'),
		...kit.map((page) => link(page.title, `${b.urls.kit}${page.path.slice('/kit'.length)}`, page.what)),
		...(optional.length ? ['', '## Optional', '', ...optional.map((entry) => link(entry.title, entry.url, entry.what))] : [])
	].join('\n')}\n`;
}

// ---------- llms-full.txt ----------

function strategyLines(b: AiBrand): string[] {
	const s = b.draft.strategy;
	const field = (title: string, text?: string) => (text?.trim() ? [`**${title}.** ${text.trim()}`, ''] : []);
	const lines = [
		...field('Purpose', s.purpose),
		...field('Mission', s.mission),
		...field('Vision', s.vision),
		...field('Audience', s.audience),
		...field('Positioning', s.positioning),
		...(s.personality?.length ? [`**Personality.** ${s.personality.join(', ')}.`, ''] : [])
	];
	if (s.competitors?.length)
		lines.push('**Competitors** (the brand should not look like them):', ...s.competitors.map((c) => `- ${c.name}${c.colors ? ` (${c.colors})` : ''}${c.note ? `: ${c.note}` : ''}`), '');
	if (!lines.length) lines.push(b.draft.idea ? `The idea: ${b.draft.idea}` : 'No strategy is written down yet.', '');
	return lines;
}

function valueTable(b: AiBrand): string[] {
	const values = b.draft.chosen.values ?? [];
	if (!values.length) return ['Not decided yet.'];
	return ['| Value | What it means | Words |', '|---|---|---|', ...values.map((v) => `| ${v.value} | ${v.meaning.replace(/\|/g, '/')} | ${v.keywords.join(', ')} |`)];
}

function fullColourTable(b: AiBrand): string[] {
	return [
		'| Role | Light | Dark | What it is for |',
		'|---|---|---|---|',
		...b.tokens.colors.map((c) => `| \`${c.token}\` | \`${c.light.hex8}\` \`${c.light.css}\` | \`${c.dark.hex8}\` \`${c.dark.css}\` | ${c.description} |`)
	];
}

function contrastLines(b: AiBrand): string[] {
	const checks = b.look.colors.checks;
	if (!checks.length) return [];
	return [
		'',
		'Measured contrast of the text pairs (WCAG AA needs 4.5:1):',
		'',
		...checks.map((check) => `- ${check.mode}: \`${check.text}\` on \`${check.on}\` ${check.ratio}:1${check.pass ? '' : ' (below AA: do not use for body text)'}`)
	];
}

const fence = (lang: string, text: string) => [`\`\`\`${lang}`, text.trimEnd(), '```'];

/** The whole brand as one file. `files` holds the text of the token files to append, when they exist. */
export function llmsFullTxt(b: AiBrand, files: { theme?: string; tokens?: string }): string {
	const [heading, body, mono] = b.tokens.fonts;
	const imagery = b.draft.chosen.imagery;
	const about = b.tokens.about;
	// Only what can be had now: an agent fetches what a file names, and a 404 would be its first answer.
	const exports = b.exports.filter((entry) => entry.group !== 'ai' && !entry.unavailable);
	return `${[
		`# ${b.name} design system${b.isDraft ? ' (DRAFT)' : ''}`,
		'',
		`> Everything an agent needs to build on the ${b.name} brand, in one file: what the brand is, every token with its role, the typefaces, shape, motion, logo files, voice, rules, and the files to install.`,
		'',
		...statusLines(b, 20),
		'',
		'## The brand',
		'',
		...strategyLines(b),
		'### Values',
		'',
		...valueTable(b),
		'',
		'## Set up',
		'',
		...setupLines(b),
		'',
		'## Colours',
		'',
		sentence(about.colors),
		'Every role in light and dark, as hex (sRGB) and as the exact OKLCH value of the theme. Classes `bg-<role>`, `text-<role>`, `border-<role>`; `var(--<role>)` with the shadcn theme, `var(--color-<role>)` with tokens.css.',
		'',
		...fullColourTable(b),
		...contrastLines(b),
		'',
		'In short:',
		'',
		...colourTable(b),
		'',
		'## Typography',
		'',
		sentence(about.fonts),
		'',
		fontLine(heading),
		fontLine(body),
		fontLine(mono),
		...(b.tokens.googleFonts ? [`- Google Fonts stylesheet: ${b.tokens.googleFonts}`] : []),
		...(b.tokens.fontFaceCss ? ['', 'The brand serves its own faces; outside the theme load them with:', '', ...fence('css', b.tokens.fontFaceCss)] : []),
		'',
		'| Style | Size | Line height | Letter spacing | Weight | Face |',
		'|---|---|---|---|---|---|',
		...b.tokens.text.map((style) => `| ${style.name} | ${style.size}px (${style.size / 16}rem) | ${style.lineHeight} | ${style.letterSpacingEm}em | ${style.weight} | ${style.role} |`),
		'',
		'## Shape, depth, motion',
		'',
		...shapeLines(b),
		'',
		`Roundness: ${about.roundness}`,
		`Surface: ${about.surface}`,
		`Motion: ${about.motion}`,
		...(isFlat(b)
			? []
			: ['', 'Shadows in dark mode:', '', ...b.tokens.shadows.map((shadow) => `- \`shadow-${shadow.size}\`: \`${shadow.dark.length ? shadowCss(shadow.dark) : shadow.css}\``)]),
		'',
		'## Logo',
		'',
		...(b.logoSubject ? [`The logo shows: ${sentence(b.logoSubject)}`, ''] : []),
		...logoLines(b),
		'- Use the files as they are, with room around them; never redraw, recolour, stretch or crowd the logo.',
		'',
		'## Voice',
		'',
		...voiceLines(b),
		...[valuesLine(b)].filter((line): line is string => Boolean(line)),
		...(b.draft.strategy.audience ? [`- Who reads it: ${clip(b.draft.strategy.audience, 300)}`] : []),
		...(imagery ? ['', '## Imagery', '', sentence(imagery.summary), '', ...imagery.attributes.map((attribute) => `- ${attribute}`)] : []),
		'',
		'## Rules',
		'',
		...ruleLines(b, 30),
		'',
		'## Never',
		'',
		...NEVER,
		'',
		'## Files',
		'',
		...exports.map((entry) => `- [${linkText(entry.title)}](${entry.url}): ${entry.what}${entry.install ? ` Install: \`${entry.install.replace('{url}', entry.url)}\`` : ''}`),
		...Object.entries(AI_FILES).map(([file, what]) => `- [${file}](${b.urls.exportBase}${file}): ${what}`),
		`- MCP server for building: its address is secret; the brand's team copies it from the [team page](${b.urls.team}), then \`claude mcp add --transport http ${b.slug}-brand <that address>\``,
		`- [Brand kit](${b.urls.kit}): the brand as a website, for people.`,
		...(files.theme ? ['', '## theme.css (shadcn/ui on Tailwind 4)', '', ...fence('css', files.theme)] : []),
		...(files.tokens ? ['', '## tokens.css (plain CSS custom properties)', '', ...fence('css', files.tokens)] : [])
	].join('\n')}\n`;
}
