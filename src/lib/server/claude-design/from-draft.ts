import { createHash } from 'node:crypto';
import { publicReason } from '#lib/exports.ts';
import fs from 'node:fs';
import path from 'node:path';
import { open as openFindings, type Area, type Finding } from '#lib/audit.ts';
import { hex, type Brand, type ColorValue, type Conflict, type Entry, type LogoValue } from '#lib/brand-json.ts';
import { AREAS, CONFIDENT, STRATEGY_FIELDS, type DecisionArea, type Draft, type Origin } from '#lib/brand.ts';
import type { Source } from '#lib/intake.ts';
import { lookOf } from '#lib/theme.ts';
import { audit, auditContext } from '../audit/index.ts';
import { isChromatic, parseColor, toOklch } from '../capture/color.ts';
import { runDir } from '../capture/runs.ts';
import { brandJson, chosenLogo, faceRules, googleFontsHref, safeSvg } from '../export.ts';
import { listSources, sourcePath } from '../intake/sources.ts';
import { checkedSvg } from '../logo.ts';
import type { Curation } from './curation.ts';
import { exportDesignSystem, readUploads, tokensCss, type ExportResult, type TokensJson } from './design-system.ts';
import { tokenName } from './slug.ts';

/**
 * The brand built here, as a Claude Design design system. Both ways in end in the same place: a
 * brand made from an idea, or adopted from its material and repaired, goes through the very
 * exporter a raw capture goes through (`exportDesignSystem`), fed with the `Brand` that
 * `brandJson` gives and a run folder filled with exactly what that exporter reads from a
 * capture's folder: the font files, the logos that are files rather than SVG text, the favicon
 * and the pictures.
 *
 * What a built brand has that a capture has not is put where the exporter already looks: every
 * decision with its reason and origin becomes an answered question (the README's "Decisions"),
 * every open audit finding an open one ("Open questions for the brand team"). Afterwards the few
 * things the capture's format leaves out for a brand like this are added to the written files:
 * the dark theme, the strategy and values, and where the Google faces load from.
 *
 * The folder is `<DATA_DIR>/captures/<id>/` with an id that starts with `brand-`, so the signed
 * links of `capture/files.ts` and their route serve its files as they serve a capture's. It has
 * no `input.json`, so it is never listed as a capture.
 */

/** The folder's id: stable for one brand, new for a brand started again under the same name. */
export function designSystemId(draft: Draft): string {
	const name = tokenName(draft.name).replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '') || 'brand';
	const born = createHash('sha256').update(`${draft.name}\n${draft.createdAt}`).digest('hex').slice(0, 8);
	return `brand-${name.slice(0, 40)}-${born}`;
}

// ---------------------------------------------------------------- the brand, reshaped (no disk)

/** shadcn's colour roles under the names the exporter gives its semantic tokens. */
const ROLE_OF: Record<string, string> = { foreground: 'text', 'muted-foreground': 'muted text', card: 'surface' };

/** What each shadcn role is for, for the usage line of its token. */
const ROLE_USE: Record<string, string> = {
	background: 'Page background.',
	foreground: 'Body text, headings and icons.',
	card: 'Cards and raised surfaces.',
	'card-foreground': 'Text on cards.',
	popover: 'Menus, popovers and dialogs.',
	'popover-foreground': 'Text in menus and popovers.',
	primary: 'The action colour: primary buttons, links and focus.',
	'primary-foreground': 'Text and icons on a primary fill.',
	secondary: 'Secondary buttons and quiet fills.',
	'secondary-foreground': 'Text on a secondary fill.',
	muted: 'Muted fills: table stripes, disabled fields, code blocks.',
	'muted-foreground': 'Secondary text: captions, meta, placeholders.',
	accent: 'Hover and selected fills in menus and lists.',
	'accent-foreground': 'Text on an accent fill.',
	destructive: 'Errors and destructive actions only.',
	border: 'Hairlines, dividers and card borders.',
	input: 'Borders of fields.',
	ring: 'Focus rings.',
	'chart-1': 'First chart series.',
	'chart-2': 'Second chart series.',
	'chart-3': 'Third chart series.',
	'chart-4': 'Fourth chart series.',
	'chart-5': 'Fifth chart series.'
};

const clip = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text);
const firstSentence = (text: string) => text.split(/(?<=[.!?])\s/)[0] ?? text;
const host = (url: string) => url.replace(/^https?:\/\//, '').replace(/\/$/, '');

/** Where an entry came from, in a few words. */
function provenanceOf(entry: Entry<unknown>): string {
	if (entry.source === 'generated') return 'Worked out for this brand.';
	const seen = entry.evidence.find((e) => e.where);
	const how = entry.source === 'declared' ? 'Stated' : entry.source === 'both' ? 'Stated and seen' : 'Seen';
	return `${how}${seen ? `: ${seen.where}${seen.page ? ` (${host(seen.page)})` : ''}` : ' in the brand\'s material'}.`;
}

function colourUsage(entry: Entry<ColorValue>): string {
	const roles = (entry.value.cssVars ?? [`--${entry.role}`]).map((name) => name.replace(/^--/, ''));
	const uses = [...new Set(roles.map((role) => ROLE_USE[role]).filter(Boolean))].join(' ');
	return clip(
		`${uses} Sets ${roles.map((role) => `--${role}`).join(', ')} in the shadcn/ui theme${entry.value.dark ? `; ${entry.value.dark} in the dark theme` : ''}. ${provenanceOf(entry)}`,
		1000
	);
}

const AREA_TOPIC: Partial<Record<Area, Conflict['topic']>> = {
	fonts: 'type',
	colors: 'colour',
	logo: 'logo',
	roundness: 'shape',
	surface: 'shape',
	motion: 'shape'
};

const AREA_NAME: Record<DecisionArea, string> = {
	strategy: 'Strategy',
	values: 'Values',
	fonts: 'Fonts',
	colors: 'Colours',
	roundness: 'Roundness',
	surface: 'Surface',
	motion: 'Motion',
	voice: 'Voice',
	imagery: 'Imagery',
	logo: 'Logo'
};

/** Where a decision came from, as the README's bold answer. */
function originText(origin: Origin | undefined, sources: Source[], stale: boolean): string {
	const names = (origin?.sources ?? []).map((id) => sources.find((source) => source.id === id)?.name).filter(Boolean);
	const said =
		origin?.from === 'captured'
			? `Adopted from the brand's material${names.length ? ` (${names.join(', ')})` : ''}, ${Math.round(origin.confidence * 100)}% sure${origin.confidence < CONFIDENT ? ', not yet confirmed by the person' : ''}.`
			: origin?.from === 'person'
				? 'Stated by the person.'
				: 'Proposed here and picked by the person.';
	return stale ? `${said} Marked for a second look: an earlier decision changed after it.` : said;
}

/** What was decided in one area, in a line, or nothing if it is not decided. */
function decidedLine(draft: Draft, area: DecisionArea, logoSubject?: string): string | undefined {
	const { chosen, strategy } = draft;
	switch (area) {
		case 'strategy': {
			const filled = STRATEGY_FIELDS.filter((field) => (strategy[field]?.length ?? 0) > 0);
			if (!filled.length) return undefined;
			const lead = strategy.positioning || strategy.purpose;
			return `${filled.length} of ${STRATEGY_FIELDS.length} sections written (${filled.join(', ')})${lead ? `. ${firstSentence(lead)}` : '.'}`;
		}
		case 'values':
			return chosen.values?.length ? `${chosen.values.map((value) => value.value).join(', ')}.` : undefined;
		case 'fonts':
			return chosen.fonts
				? `${chosen.fonts.heading.family} for headings, ${chosen.fonts.body.family} for body and UI, ${chosen.fonts.mono.family} for code.`
				: undefined;
		case 'colors':
			return chosen.colors
				? `${hex(chosen.colors.light.primary)} as the brand colour on ${hex(chosen.colors.light.background)}, ${hex(chosen.colors.light.foreground)} text.`
				: undefined;
		case 'roundness':
			return chosen.roundness ? `${chosen.roundness.title}, radius ${chosen.roundness.radius}.` : undefined;
		case 'surface':
			return chosen.surface ? `${chosen.surface.title}, ${chosen.surface.borderWidth} borders.` : undefined;
		case 'motion':
			return chosen.motion ? `${chosen.motion.title}: ${chosen.motion.duration}, ${chosen.motion.easing}.` : undefined;
		case 'voice':
			return chosen.voice ? `${chosen.voice.traits.map((trait) => trait.trait).join(', ')}.` : undefined;
		case 'imagery':
			return chosen.imagery ? `${firstSentence(chosen.imagery.summary)}` : undefined;
		case 'logo':
			return chosen.logo !== undefined ? `logo ${chosen.logo}${logoSubject ? `, ${logoSubject}` : ''}.` : undefined;
	}
}

/** Each decision as an answered question: what was decided and why, answered by where it came from. */
export function decisionsOf(draft: Draft, sources: Source[], logoSubject?: string): { conflicts: Conflict[]; answers: Record<string, string> } {
	const conflicts: Conflict[] = [];
	const answers: Record<string, string> = {};
	for (const area of AREAS) {
		const line = decidedLine(draft, area, logoSubject);
		if (!line) continue;
		const why = area !== 'strategy' && area !== 'values' && area !== 'logo' ? publicReason(draft.reasons[area]?.reason) || undefined : undefined;
		const id = `decision-${area}`;
		conflicts.push({
			id,
			question: clip(`${AREA_NAME[area]}: ${line}${why ? ` Why: ${why}` : ''}`, 700),
			topic: AREA_TOPIC[area] ?? 'other',
			related: [],
			evidence: []
		});
		answers[id] = originText(draft.origins?.[area], sources, (draft.stale as string[]).includes(area));
	}
	return { conflicts, answers };
}

/** Each open finding of the audit as an open question for the brand team. */
export function questionsOf(findings: Finding[]): Conflict[] {
	return openFindings(findings, 'nice').map((finding) => {
		const ways = (finding.alternatives ?? []).map((alternative) => `${alternative.label}. ${alternative.title}`);
		return {
			id: `finding-${tokenName(finding.id)}`.slice(0, 80),
			question: clip(
				`${finding.title} (${finding.severity === 'blocker' ? 'blocks the design system' : finding.severity === 'should' ? 'worth fixing' : 'a remark'}). ${finding.detail}${ways.length ? ` Ways out: ${ways.join('; ')}.` : ''}`,
				700
			),
			topic: AREA_TOPIC[finding.area] ?? 'other',
			related: [],
			evidence: (finding.evidence ?? []).map((where) => ({ page: '', where }))
		};
	});
}

/** A shadow that draws nothing: no offset and no blur, or a transparent colour. */
const INVISIBLE = /^(none|0 0 (#0000|transparent)|(0(px)? ){2,4}(#0000|transparent|rgba\(0, ?0, ?0, ?0\)))$/i;

/** Tailwind's spacing steps, which every shadcn/ui component is laid out on. */
const SPACING = [4, 8, 12, 16, 24, 32, 48, 64];

/**
 * The `Brand` of `brandJson`, reshaped for the exporter, and the curation that goes with it.
 * Pure: the files are handled by `exportBrandDesignSystem`.
 */
export function designBrand(
	brand: Brand,
	draft: Draft,
	findings: Finding[],
	sources: Source[],
	guidelineRules: Brand['guidelineRules'] = []
): { brand: Brand; curation: Curation } {
	const usage: Record<string, string> = {};
	const colors = brand.colors.map((entry) => {
		usage[entry.id] = colourUsage(entry);
		return { ...entry, role: ROLE_OF[entry.role] ?? entry.role };
	});
	// The exporter calls a face with the role `display` the display face; a built brand's is the heading face.
	const families = brand.typography.families.map((entry) => (entry.role === 'heading' ? { ...entry, role: 'display' } : entry));
	const spacing = brand.shape.spacing.length
		? brand.shape.spacing
		: SPACING.map((px): Entry<{ px: number }> => ({
				id: `space-${px}`,
				value: { px },
				role: 'spacing',
				source: 'generated',
				confidence: 1,
				evidence: [],
				reason: "Tailwind's spacing steps, which shadcn/ui components are laid out on."
			}));
	for (const step of spacing)
		if (step.source === 'generated') usage[step.id] = `${step.value.px}px: Tailwind's step ${step.value.px / 4}, which shadcn/ui components are laid out on.`;
	// A flat surface's shadow is a shadow of nothing; the brand book should say there are none.
	const shadows = brand.shape.shadows.filter((shadow) => !INVISIBLE.test(shadow.value.trim()));
	// Corners and shadows keep the names the theme gives them, so the two read alike.
	const rename: Record<string, string> = {};
	for (const radius of brand.shape.radii) {
		rename[radius.id] = `radius-${radius.value.label}`;
		usage[radius.id] = clip(`The ${radius.value.label} corner of the theme (rounded-${radius.value.label}): ${radius.value.px}px. ${provenanceOf(radius)}`, 1000);
	}
	for (const shadow of shadows) {
		rename[shadow.id] = `shadow-${shadow.role}`;
		usage[shadow.id] = clip(`The ${shadow.role} elevation of the theme (shadow-${shadow.role}). ${provenanceOf(shadow)}`, 1000);
	}
	const logoEntry = brand.logos.find((entry) => entry.id === 'logo');
	const decisions = decisionsOf(draft, sources, logoEntry?.label);
	const sample = draft.chosen.voice?.samples.headline;
	const lead = draft.strategy.positioning || draft.strategy.purpose || draft.idea;
	// A logo's label names its file in the design system: the brand's name, not how it was found.
	const logos = brand.logos.map((entry) =>
		entry.id === 'logo' ? { ...entry, label: `${draft.name} logo` } : entry.id === 'logo-animated' ? { ...entry, label: `${draft.name} logo animated` } : entry
	);
	return {
		brand: {
			...brand,
			logos,
			colors,
			typography: { ...brand.typography, families },
			shape: { ...brand.shape, shadows, spacing, baseUnit: brand.shape.baseUnit ?? 4 },
			guidelineRules: [...(brand.guidelineRules ?? []), ...guidelineRules],
			conflicts: [...decisions.conflicts, ...questionsOf(findings)]
		},
		curation: {
			// Every colour of a built brand is a role of its theme, so none is left out as a stray.
			palette: 'all',
			usage,
			rename,
			answers: decisions.answers,
			...(sample || lead ? { tagline: clip(sample || firstSentence(lead), 140) } : {})
		}
	};
}

// ---------------------------------------------------------------- the run folder

/** Font files of Google faces, fetched once per address and kept beside the export. */
const GOOGLE_CACHE = 'google-fonts';
/** Google Fonts answers with WOFF2 only to a browser it knows. */
const BROWSER = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';

type GoogleFile = { family: string; url: string; weight: string; style: string };

/** The Latin files of a Google Fonts stylesheet, one per family, style and file (a variable face is one file for all its weights). */
export function latinFiles(css: string): GoogleFile[] {
	const byFile = new Map<string, { family: string; url: string; style: string; weights: number[] }>();
	for (const [, comment, body] of css.matchAll(/\/\*\s*([^*]+?)\s*\*\/\s*@font-face\s*\{([^}]*)\}/g)) {
		if (comment !== 'latin') continue;
		const family = body.match(/font-family:\s*'([^']+)'/)?.[1];
		const url = body.match(/url\((https:\/\/fonts\.gstatic\.com\/[^)\s]+\.woff2)\)/)?.[1];
		const style = body.match(/font-style:\s*(\w+)/)?.[1] ?? 'normal';
		const weights = (body.match(/font-weight:\s*([\d ]+);/)?.[1] ?? '400').trim().split(/\s+/).map(Number);
		if (!family || !url) continue;
		const key = `${family}|${style}|${url}`;
		const known = byFile.get(key);
		if (known) known.weights.push(...weights);
		else byFile.set(key, { family, url, style, weights });
	}
	return [...byFile.values()].map(({ family, url, style, weights }) => {
		const low = Math.min(...weights);
		const high = Math.max(...weights);
		return { family, url, style, weight: low === high ? String(low) : `${low} ${high}` };
	});
}

async function fetchOk(url: string, accept: string): Promise<Response> {
	const response = await fetch(url, { headers: { 'user-agent': BROWSER, accept }, signal: AbortSignal.timeout(15_000) });
	if (!response.ok) throw new Error(`${new URL(url).host} answered ${response.status}`);
	return response;
}

/** The Google faces' files in the run folder, by family; a family that could not be fetched is missing, with a note why. */
async function googleFaces(href: string | undefined, dir: string, notes: string[]): Promise<Map<string, { file: string; weight: string; style: string }[]>> {
	const out = new Map<string, { file: string; weight: string; style: string }[]>();
	if (!href) return out;
	let files: GoogleFile[];
	try {
		files = latinFiles(await (await fetchOk(href, 'text/css')).text());
	} catch (e) {
		notes.push(`The Google faces could not be fetched (${(e as Error).message}); they are named in type.families only, and Claude Design shows them in a fallback face until their .woff2 files are added.`);
		return out;
	}
	fs.mkdirSync(path.join(dir, GOOGLE_CACHE), { recursive: true });
	for (const file of files) {
		const rel = `${GOOGLE_CACHE}/${createHash('sha256').update(file.url).digest('hex').slice(0, 16)}.woff2`;
		const abs = path.join(dir, rel);
		try {
			if (!fs.existsSync(abs)) fs.writeFileSync(abs, Buffer.from(await (await fetchOk(file.url, 'font/woff2')).arrayBuffer()));
		} catch (e) {
			notes.push(`${file.family} ${file.weight} could not be fetched from Google Fonts (${(e as Error).message}).`);
			continue;
		}
		out.set(file.family, [...(out.get(file.family) ?? []), { file: rel, weight: file.weight, style: file.style }]);
	}
	return out;
}

/** A file of a source, from its `<source id>/<path>` as `brand.json` names it. */
function sourceFile(ref: string): string | undefined {
	const [id, ...rest] = ref.split('/');
	if (!id || !rest.length) return undefined;
	try {
		const file = sourcePath(id, ...rest);
		return fs.existsSync(file) ? file : undefined;
	} catch {
		return undefined;
	}
}

/** Copies a file into the folder the exporter reads (`files/`) and answers its path there. */
function place(dir: string, rel: string, from: string): string {
	const target = path.join(dir, 'files', rel);
	fs.mkdirSync(path.dirname(target), { recursive: true });
	fs.copyFileSync(from, target);
	return `files/${rel}`;
}

const checked = (svg: string, what: string): { svg?: string; error?: string } => {
	try {
		const svgChecked = checkedSvg(svg, what, { rasters: true });
		// The stricter export check too: this SVG leaves the server for another product.
		return safeSvg(svgChecked) ? { svg: svgChecked } : { error: `The ${what} contained scripts or external references` };
	} catch (e) {
		return { error: (e as Error).message };
	}
};

/**
 * Fills the run folder with what the exporter reads and points the brand's entries at it: font
 * files (the brand's own, or the Google faces' Latin files), logos as checked SVG text or as files,
 * the favicon, the pictures. Whatever cannot be had is left out with a note.
 */
async function fillRunFolder(brand: Brand, draft: Draft, dir: string, origin: string, notes: string[]): Promise<Brand> {
	fs.rmSync(path.join(dir, 'files'), { recursive: true, force: true });
	fs.mkdirSync(path.join(dir, 'files'), { recursive: true });
	const look = lookOf(draft);

	// Fonts. brand.json names the brand's own files by the address the theme loads them from.
	const rules = faceRules(look, origin);
	const google = await googleFaces(googleFontsHref(look), dir, notes);
	const families = brand.typography.families.map((entry) => {
		const files = entry.value.files.flatMap((file) => {
			const rule = rules.find((r) => r.url === file.file);
			if (rule?.path && rule.file) return [{ ...file, file: place(dir, rule.file, rule.path) }];
			notes.push(`A font file of ${entry.value.family} (${file.weight}) is not on this server (${file.file}); add it to the design system by hand.`);
			return [];
		});
		const fromGoogle = !entry.value.files.length ? google.get(entry.value.family) ?? [] : [];
		if (!entry.value.files.length && !fromGoogle.length && entry.value.foundry !== 'Google Fonts')
			notes.push(`${entry.value.family} has no font files (it is set from the reader's system); Claude Design shows it in a fallback face.`);
		return { ...entry, value: { ...entry.value, files: [...files, ...fromGoogle] } };
	});

	// Logos: the chosen one carries its SVG; the others found in the sources are files.
	const chosenSvg = brand.logos.find((entry) => entry.id === 'logo')?.value.svg;
	let favicon: string | null = null;
	const logos: Entry<LogoValue>[] = [];
	for (const entry of brand.logos) {
		if (entry.value.svg) {
			const result = checked(entry.value.svg, entry.role);
			if (result.svg) logos.push({ ...entry, value: { ...entry.value, svg: result.svg } });
			else notes.push(`The ${entry.role} was left out: ${result.error}.`);
			continue;
		}
		const ref = entry.value.file;
		const from = ref ? sourceFile(ref) : undefined;
		if (!ref || !from) continue;
		const isFavicon = brand.assets.favicon === entry.value.src;
		if (/\.svg$/i.test(ref)) {
			const result = checked(fs.readFileSync(from, 'utf8'), entry.role);
			if (!result.svg) {
				notes.push(`The ${entry.role} was left out: ${result.error}.`);
				continue;
			}
			// The adopted logo is already in as the primary logo.
			if (result.svg.trim() === chosenSvg?.trim()) continue;
			if (isFavicon) {
				const target = path.join(dir, 'files', 'favicon.svg');
				fs.writeFileSync(target, result.svg);
				favicon = 'files/favicon.svg';
				continue;
			}
			logos.push({ ...entry, value: { ...entry.value, svg: result.svg } });
			continue;
		}
		const placed = place(dir, `sources/${ref}`, from);
		if (isFavicon) favicon = placed;
		else logos.push({ ...entry, value: { ...entry.value, file: placed } });
	}

	const images = brand.assets.images.flatMap((entry) => {
		const from = sourceFile(entry.value.file);
		return from ? [{ ...entry, value: { ...entry.value, file: place(dir, `sources/${entry.value.file}`, from) } }] : [];
	});

	return { ...brand, logos, typography: { ...brand.typography, families }, assets: { favicon, images } };
}

// ---------------------------------------------------------------- after the export

/** The section the capture's brand book has no place for: what the brand stands on. */
function foundationSection(draft: Draft): string {
	const { strategy, chosen } = draft;
	const lines: string[] = [];
	const said = (label: string, text?: string) => text?.trim() && lines.push(`- **${label}.** ${text.trim()}`);
	said('Idea', draft.idea);
	said('Purpose', strategy.purpose);
	said('Mission', strategy.mission);
	said('Vision', strategy.vision);
	said('Audience', strategy.audience);
	said('Positioning', strategy.positioning);
	if (strategy.personality?.length) said('Personality', strategy.personality.join(', '));
	if (strategy.competitors?.length)
		said('Competitors', strategy.competitors.map((c) => `${c.name}${c.colors ? ` (${c.colors})` : ''}${c.note ? `: ${c.note}` : ''}`).join('; '));
	const values = chosen.values?.length
		? `\n\nValues:\n\n${chosen.values.map((value) => `- **${value.value}.** ${value.meaning}${value.keywords.length ? ` (${value.keywords.join(', ')})` : ''}`).join('\n')}`
		: '';
	return lines.length || values ? `## Brand foundation\n\nEverything below is argued from this; check new work against it.\n\n${lines.join('\n')}${values}\n\n` : '';
}

/**
 * The cover's accent block takes the most colourful token away from the primary's hue. In a
 * shadcn theme that is often the error red, which is no colour of the brand: the block then takes
 * the brand's own next colour (accent text, a chart colour) by the cover's own rule.
 */
export function coverAccent(tokens: { name: string; value: string | Record<string, string> }[]): string | undefined {
	const colour = (name: string) => {
		const value = tokens.find((token) => token.name === name)?.value;
		return typeof value === 'string' ? parseColor(value) : null;
	};
	const primary = colour('primary');
	const hueGap = (a: number, b: number) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b));
	return tokens
		.filter((token) => token.name !== 'destructive' && typeof token.value === 'string' && !token.value.startsWith('{'))
		.map((token) => ({ name: token.name, c: colour(token.name)! }))
		.filter(({ c }) => c && isChromatic(c) && toOklch(c).L < 0.85 && (!primary || hueGap(toOklch(c).H, toOklch(primary).H) > 40))
		.sort((a, b) => toOklch(b.c).C - toOklch(a.c).C)[0]?.name;
}

/** The README, tokens and index as the exporter wrote them, with what a built brand adds. */
function complete(result: ExportResult, brand: Brand, draft: Draft): void {
	const project = path.join(result.root, 'project');

	const tokensFile = path.join(project, 'tokens.json');
	const tokens = JSON.parse(fs.readFileSync(tokensFile, 'utf8')) as TokensJson;

	const coverFile = path.join(project, 'components', 'Cover', 'preview.html');
	const cover = fs.existsSync(coverFile) ? fs.readFileSync(coverFile, 'utf8') : '';
	if (cover.includes('var(--destructive)')) {
		const instead = coverAccent(tokens.color.tokens);
		if (instead) fs.writeFileSync(coverFile, cover.replaceAll('var(--destructive)', `var(--${instead})`).replace(/· destructive /, `· ${instead} `));
	}

	// The dark theme: every colour token that is a role of the theme gets its dark value.
	const darkOf = new Map(brand.colors.flatMap((entry) => (entry.value.dark ? [[hex(entry.value.hex), entry.value.dark] as const] : [])));
	let themed = 0;
	for (const token of tokens.color.tokens) {
		if (typeof token.value !== 'string' || token.value.startsWith('{')) continue;
		const dark = darkOf.get(token.value);
		if (!dark) continue;
		token.value = { light: token.value, dark };
		themed++;
	}
	if (themed) {
		tokens.color.themes = [{ id: 'light', name: 'Light' }, { id: 'dark', name: 'Dark' }];
		tokens.meta = { ...tokens.meta, source: 'brand-studio', path: draft.path ?? 'fresh' };
		fs.writeFileSync(tokensFile, `${JSON.stringify(tokens, null, 2)}\n`);
		fs.writeFileSync(path.join(project, 'tokens.css'), tokensCss(result.title, tokens));
	}

	// The brand book: the foundation first, the dark theme, and where the Google faces load from.
	const readmeFile = path.join(project, 'README.md');
	let readme = fs.readFileSync(readmeFile, 'utf8');
	readme = readme.replace('## Content fundamentals', `${foundationSection(draft)}## Content fundamentals`);
	if (themed)
		readme = readme.replace(
			'### Type',
			`### Dark mode\n\n- Every colour token has a \`dark\` value (\`[data-theme="dark"]\` in \`tokens.css\`): the same roles, worked out so text keeps its contrast. Switch the theme, never single colours.\n\n### Type`
		);
	readme = readme.replace(/ \(no font files captured\)/g, brand.typography.stylesheet ? ' (on Google Fonts; no files here)' : ' (no font files here)');
	if (draft.path !== 'existing') readme = readme.replace(/^.*'s system as published at .*$/m, `${draft.name}: ${draft.idea}`);
	fs.writeFileSync(readmeFile, readme);

	// The index is written last, as the exporter does.
	const indexFile = path.join(project, 'design-system.json');
	const index = JSON.parse(fs.readFileSync(indexFile, 'utf8')) as { lastChange?: { note: string } };
	if (index.lastChange && draft.path !== 'existing') index.lastChange.note = `built for a fresh idea in the brand studio at ${host(brand.meta.url)}`;
	fs.writeFileSync(indexFile, `${JSON.stringify(index, null, 2)}\n`);
}

/** The exporter's warnings, in the words that fit a built brand. */
const fitting = (warnings: string[]) =>
	warnings.filter((warning) => !/^No font files were captured for /.test(warning) && !/^Left out .* Include it with curate_brand/.test(warning));

// ---------------------------------------------------------------- the whole export

export type BrandExport = {
	/** The run folder's id, for the signed links. */
	id: string;
	result: ExportResult;
	/** What could not be carried over, and the exporter's warnings, in plain words. */
	notes: string[];
	published: boolean;
	/** How many findings still block the design system. */
	blocking: number;
};

/**
 * Writes the brand as it stands as a Claude Design design system into its run folder. `person`
 * is what the person or the calling agent said (title, tagline, by, extra rules); it wins over
 * what is worked out here.
 */
export async function exportBrandDesignSystem(opts: {
	draft: Draft;
	origin: string;
	person?: Curation;
	existingIndex?: Record<string, unknown> | null;
	now?: Date;
}): Promise<BrandExport> {
	const { draft, origin } = opts;
	const id = designSystemId(draft);
	const dir = runDir(id);
	fs.mkdirSync(dir, { recursive: true });
	const sources = await listSources();
	const logo = await chosenLogo(draft);
	const context = await auditContext(draft);
	const findings = await audit(draft);
	const shaped = designBrand(brandJson(draft, origin, logo, sources), draft, findings, sources, context.captured?.guidelineRules);
	const notes: string[] = [];
	const brand = await fillRunFolder(shaped.brand, draft, dir, origin, notes);
	// What the person said wins; a field they left empty must not wipe out what is worked out here.
	const person = Object.fromEntries(Object.entries(opts.person ?? {}).filter(([, value]) => value !== undefined)) as Curation;
	const curation: Curation = {
		...shaped.curation,
		...person,
		rename: { ...shaped.curation.rename, ...person.rename },
		usage: { ...shaped.curation.usage, ...person.usage },
		answers: { ...shaped.curation.answers, ...person.answers }
	};
	const outDir = path.join(dir, 'design-system');
	const result = exportDesignSystem({ brand, runDir: dir, outDir, curation, uploads: readUploads(outDir), existingIndex: opts.existingIndex, now: opts.now });
	complete(result, brand, draft);
	return { id, result, notes: [...notes, ...fitting(result.warnings)], published: !!draft.published, blocking: openFindings(findings).length };
}
