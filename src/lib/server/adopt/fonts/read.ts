import { CONFIDENT, type FontFace, type FontFile, type FontSystem, type Origin } from '#lib/brand.ts';
import { sourceFileUrl, type Source } from '#lib/intake.ts';
import type { Evidence, Reading } from '../index.ts';
import { characterOf, closestPresets, fallbackOf, traitsOf, type Closest } from './character.ts';
import { familyKey, googleFamily, nearestWeight } from './google.ts';

/**
 * Reads the brand's own typefaces from what the sources saw: the families the capture of the
 * website measured (their share of the text, which ones set the headings, the font files the site
 * served), the fonts a PDF names and the font files that were uploaded. The result is a
 * `FontSystem` with `id: 'captured'`, whose faces each say where they load from:
 *
 * - `google`: Google Fonts serves the family (`google.ts`), with the weights the brand uses that
 *   Google has. This is preferred even when the site served its own copy: it loads everywhere the
 *   brand is shown, in every weight, without depending on the site's licence or files.
 * - `files`: not on Google, but the material carried the font files. They are kept in a source's
 *   folder and named by their address in this app, `/sources/<id>/<file>`, stored without the
 *   brand prefix: whoever renders them puts the address through `at()` (pages) or `brandUrl()`
 *   (exports), as `fontFaceCss` in `theme.ts` lets them.
 * - `system`: neither. It shows only where it is installed, so the reading comes with the two
 *   presets closest in character and nothing is decided until the person picks.
 *
 * Nothing here touches the disk itself: `FontFiles` does, so the reading can be tested.
 */

/** What the reading needs from the disk. */
export type FontFiles = {
	/** Whether a source's folder holds this file (a path inside the folder, with slashes). */
	has(sourceId: string, file: string): boolean;
	/** Copies a file of the capture into the source's folder under the same path. False if it cannot. */
	copyFromCapture(captureDir: string, file: string, sourceId: string): boolean;
};

type Role = 'heading' | 'body' | 'mono';

/** A font file as the material had it, before it is known where it is served from. */
type SeenFile = { sourceId: string; file: string; weight: string; style: string; captureDir?: string };

/** One family, gathered from everywhere it was seen. */
type Candidate = {
	key: string;
	family: string;
	/** Share of the site's text, where the capture measured it. */
	share?: number;
	heading: number;
	body: number;
	mono: boolean;
	weights: Set<number>;
	headingWeights: Set<number>;
	files: SeenFile[];
	sources: Source[];
	confidence: number;
	declared: boolean;
	/** Seen in a PDF or an uploaded file only, not on the site. */
	fromFiles: boolean;
};

/** Families that draw icons, not letters. A site's icon font is not one of its typefaces. */
const ICONS = /awesome|material ?(icons|symbols)|icomoon|glyphicons|dashicons|swiper|slick|eicons|ionicons|feather|remixicon|bootstrap-icons|fontello|^icons?$|icon ?font/i;

/** Generic names and the system's own face, which a site names as a fallback, not as a choice. */
const GENERIC = new Set(
	['sans-serif', 'serif', 'monospace', 'cursive', 'fantasy', 'system-ui', '-apple-system', 'BlinkMacSystemFont', 'ui-sans-serif', 'ui-serif', 'ui-monospace', 'ui-rounded', 'inherit', 'initial', 'emoji', 'math'].map(familyKey)
);

/** Shares below this are a stray label or a fallback that showed for a moment. */
const STRAY = 0.02;

const STYLE_WEIGHTS: [RegExp, number][] = [
	[/hairline|thin/i, 100],
	[/extra ?light|ultra ?light/i, 200],
	[/light/i, 300],
	[/semi ?bold|demi ?bold/i, 600],
	[/extra ?bold|ultra ?bold/i, 800],
	[/black|heavy/i, 900],
	[/medium/i, 500],
	[/bold/i, 700]
];

/** A PostScript name's style part ("SemiBoldItalic" in "Fraunces-SemiBoldItalic"). */
const STYLE_PART = /^(regular|bold|italic|light|medium|semi|demi|extra|ultra|black|heavy|thin|hairline|book|roman|oblique|it)+$/i;

/**
 * A family name as a stylesheet, a PDF or a file names it, made plain: no subset prefix
 * ("ABCDEF+"), no quotes, no style part ("Fraunces-SemiBold"), no "Variable", words apart
 * ("BrandSans" becomes "Brand Sans"), and only characters that are safe in CSS. Empty if nothing
 * is left.
 */
export function cleanFamily(raw: string): string {
	let name = raw.trim().replace(/^["']+|["']+$/g, '').replace(/^[A-Z]{6}\+/, '');
	const parts = name.match(/^(.+?)[-_]([A-Za-z]+)$/);
	if (parts && STYLE_PART.test(parts[2])) name = parts[1];
	name = name.replace(/[\s-]+(variable|vf|var)$/i, '').replace(/[-_]+/g, ' ');
	if (!/\s/.test(name)) name = name.replace(/([a-z])([A-Z])/g, '$1 $2');
	return name
		.replace(/[^\p{L}\p{N} &'.]/gu, '')
		.replace(/\s+/g, ' ')
		.trim()
		.slice(0, 64);
}

/** The weight a PDF or file name says ("SemiBold" is 600), if it says one. */
function weightInName(raw: string): number | undefined {
	for (const [pattern, weight] of STYLE_WEIGHTS) if (pattern.test(raw)) return weight;
	return /regular|book|roman/i.test(raw) ? 400 : undefined;
}

/** The numeric weights a CSS `font-weight` covers: "400", "bold", or a range "100 900". */
function weightRange(weight: string): [number, number] | undefined {
	const number = (word: string) => (word === 'normal' ? 400 : word === 'bold' ? 700 : Number(word));
	const [low, high = low] = weight.trim().toLowerCase().split(/\s+/).map(number);
	if (!Number.isFinite(low) || !Number.isFinite(high) || low < 1 || high > 1000) return undefined;
	return [Math.min(low, high), Math.max(low, high)];
}

const FORMATS: Record<string, string> = { woff2: 'woff2', woff: 'woff', ttf: 'truetype', otf: 'opentype' };

const formatOf = (file: string) => FORMATS[file.toLowerCase().match(/\.([a-z0-9]+)$/)?.[1] ?? ''];

const percent = (share: number) => `${Math.round(share * 100) || '<1'}%`;
const list = (items: string[]) => (items.length <= 1 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`);
const weightsText = (weights: number[]) => `${weights.length === 1 ? 'weight' : 'weights'} ${list(weights.map(String))}`;
const round = (n: number) => Number(n.toFixed(2));
const clamp = (n: number, low: number, high: number) => Math.min(high, Math.max(low, n));

const HEADING_STYLE = /heading [1-3]|^h[1-3]\b|display|title|hero/i;
const BODY_STYLE = /^body|paragraph|lead|text/i;

/** Gathers every family the material shows, by folded name. */
function gatherCandidates(evidence: Evidence): Candidate[] {
	const byKey = new Map<string, Candidate>();
	const add = (raw: string, source: Source): Candidate | undefined => {
		const family = cleanFamily(raw);
		if (!family || ICONS.test(family) || GENERIC.has(familyKey(family))) return undefined;
		const google = googleFamily(family);
		const key = familyKey(google?.family ?? family);
		let candidate = byKey.get(key);
		if (!candidate) {
			candidate = {
				key,
				family: google?.family ?? family,
				heading: 0,
				body: 0,
				mono: false,
				weights: new Set(),
				headingWeights: new Set(),
				files: [],
				sources: [],
				confidence: 0,
				declared: false,
				fromFiles: true
			};
			byKey.set(key, candidate);
		}
		if (!candidate.sources.some((entry) => entry.id === source.id)) candidate.sources.push(source);
		return candidate;
	};

	const captured = evidence.captured;
	if (captured) {
		const { brand, source, dir } = captured;
		for (const entry of brand.typography.families) {
			const value = entry.value;
			if (value.share > 0 && value.share < STRAY && entry.source === 'observed') continue;
			const candidate = add(value.family, source);
			if (!candidate) continue;
			candidate.fromFiles = false;
			candidate.share = Math.max(candidate.share ?? 0, value.share);
			candidate.confidence = Math.max(candidate.confidence, entry.confidence);
			const declared = entry.source === 'declared' || entry.source === 'both';
			candidate.declared ||= declared;
			const headings = entry.role === 'display' || /head|display|title/i.test(value.usage);
			const mono = /mono|code/i.test(value.usage) || traitsOf({ family: candidate.family }).kind === 'mono';
			// Guideline values win: a face the guideline names for a role takes it.
			if (mono) candidate.mono = true;
			else if (headings) candidate.heading += declared ? 1000 : 5;
			else candidate.body += (declared ? 1000 : 0) + value.share * 100;
			for (const weight of value.weights) if (weight > 0) candidate.weights.add(weight);
			for (const file of value.files) candidate.files.push({ sourceId: source.id, file: file.file, weight: file.weight, style: file.style, captureDir: dir });
		}
		// Which faces really set the headings and the running text, from the measured text styles.
		for (const entry of brand.typography.styles) {
			const candidate = byKey.get(familyKey(googleFamily(cleanFamily(entry.value.family))?.family ?? cleanFamily(entry.value.family)));
			if (!candidate || candidate.mono) continue;
			const count = entry.evidence.reduce((sum, seen) => sum + (seen.count ?? 1), 0) || 1;
			if (HEADING_STYLE.test(entry.role)) {
				candidate.heading += count;
				if (entry.value.weight > 0) candidate.headingWeights.add(entry.value.weight);
			} else if (BODY_STYLE.test(entry.role)) candidate.body += count;
			if (entry.value.weight > 0) candidate.weights.add(entry.value.weight);
		}
	}

	for (const { source, extract } of evidence.extracts) {
		// The captured website is read from its brand.json above; its extract lists the same faces.
		if (source.id === captured?.source.id) continue;
		for (const font of extract.fonts ?? []) {
			const candidate = add(font.family, source);
			if (!candidate) continue;
			const named = weightInName(font.family);
			const weights = font.weights.length ? font.weights : named ? [named] : [];
			for (const weight of weights) if (weight > 0) candidate.weights.add(weight);
			candidate.confidence = Math.max(candidate.confidence, source.kind === 'font' ? 0.75 : 0.6);
			if (font.role === 'mono' || traitsOf({ family: candidate.family }).kind === 'mono') candidate.mono = true;
			else if (font.role === 'heading') {
				candidate.heading += 3;
				for (const weight of weights) candidate.headingWeights.add(weight);
			} else candidate.body += font.role === 'body' ? 3 : 1;
			if (font.file) {
				const italic = /italic|oblique/i.test(`${font.family} ${font.file}`);
				const weight = weights.length > 1 ? `${Math.min(...weights)} ${Math.max(...weights)}` : String(weights[0] ?? 400);
				candidate.files.push({ sourceId: source.id, file: font.file, weight, style: italic ? 'italic' : 'normal' });
			}
		}
	}
	return [...byKey.values()];
}

/** Picks the face for each role: the strongest claim wins, one family may set both. */
function pick(candidates: Candidate[]): { heading: Candidate; body: Candidate; mono?: Candidate } | undefined {
	const texts = candidates.filter((candidate) => !candidate.mono);
	if (!texts.length) return undefined;
	const by = (score: (candidate: Candidate) => number) => [...texts].sort((a, b) => score(b) - score(a) || (b.share ?? 0) - (a.share ?? 0))[0];
	const body = by((candidate) => candidate.body);
	const strongestHeading = by((candidate) => candidate.heading);
	const heading = strongestHeading.heading > 0 ? strongestHeading : body;
	const mono = candidates.filter((candidate) => candidate.mono).sort((a, b) => (b.share ?? 0) - (a.share ?? 0) || b.files.length - a.files.length)[0];
	return { heading, body, mono };
}

/** The weights a role is set in, from what was measured; empty if nothing was. */
function measured(candidate: Candidate, role: Role, alsoBody: boolean): number[] {
	const all = [...candidate.weights];
	const own = role === 'heading' && !alsoBody && candidate.headingWeights.size ? [...candidate.headingWeights] : all;
	return [...new Set(own)].sort((a, b) => a - b);
}

type Built = { face: FontFace; how: 'google' | 'files' | 'system'; files: number };

/** Where the face loads from, with its weights and files. */
function buildFace(candidate: Candidate, role: Role, alsoBody: boolean, disk: FontFiles): Built {
	const traits = traitsOf({ family: candidate.family });
	const fallback = fallbackOf(traits);
	const seen = measured(candidate, role, alsoBody);
	const google = googleFamily(candidate.family);
	if (google) {
		const wanted = new Set(seen.map((weight) => nearestWeight(weight, google.weights)));
		// Body text needs its regular, medium, semibold and bold (the components use them); Google has them for free.
		if (role === 'body' || alsoBody) for (const weight of [400, 500, 600, 700]) if (google.weights.includes(weight)) wanted.add(weight);
		if (role === 'mono') for (const weight of [400, 500]) if (google.weights.includes(weight)) wanted.add(weight);
		if (!wanted.size) wanted.add(nearestWeight(role === 'heading' ? 600 : 400, google.weights));
		return { face: { family: google.family, weights: [...wanted].sort((a, b) => a - b), fallback, source: 'google' }, how: 'google', files: 0 };
	}

	// Not on Google: the files the material carried, served from a source's folder.
	const served = new Map<string, { url: string; weights: [number, number][]; style: string; format?: string }>();
	for (const file of candidate.files) {
		if (!formatOf(file.file)) continue;
		// The website reader copies the capture's files into the source's folder; copy only what it has not.
		const ok = disk.has(file.sourceId, file.file) || (file.captureDir !== undefined && disk.copyFromCapture(file.captureDir, file.file, file.sourceId));
		if (!ok) continue;
		const range = weightRange(file.weight || '400');
		if (!range) continue;
		const style = /italic|oblique/i.test(file.style) ? 'italic' : 'normal';
		const url = sourceFileUrl(file.sourceId, file.file);
		const id = `${url} ${style}`;
		const entry = served.get(id) ?? { url, weights: [], style, format: formatOf(file.file) };
		entry.weights.push(range);
		served.set(id, entry);
	}
	if (served.size) {
		// The same file named for several weights is one variable file (or one the site stretches): one rule, one range.
		const files: FontFile[] = [...served.values()].map(({ url, weights, style, format }) => {
			const low = Math.min(...weights.map(([from]) => from));
			const high = Math.max(...weights.map(([, to]) => to));
			return { url, weight: low === high ? String(low) : `${low} ${high}`, style, ...(format ? { format } : {}) };
		});
		const upright = files.filter((file) => file.style === 'normal').map((file) => weightRange(file.weight)!);
		const covered = (weight: number) => upright.some(([low, high]) => weight >= low && weight <= high);
		const weights = new Set(seen.filter(covered));
		for (const [low, high] of upright) if (low === high || !weights.size) weights.add(low === high ? low : nearestWeight(400, [low, high]));
		const sorted = [...weights].sort((a, b) => a - b);
		return { face: { family: candidate.family, weights: sorted.length ? sorted : [400], fallback, source: 'files', files }, how: 'files', files: files.length };
	}
	return { face: { family: candidate.family, weights: seen.length ? seen : [400], fallback, source: 'system' }, how: 'system', files: 0 };
}

/** The brand's own words, for matching the presets' moods. */
function brandWords(evidence: Evidence): string[] {
	const { draft } = evidence;
	return [
		...(draft.strategy.personality ?? []),
		...(draft.chosen.values ?? draft.candidates ?? []).flatMap((value) => [value.value, ...value.keywords])
	];
}

const roleWords = (heading: Candidate, body: Candidate) =>
	heading === body ? `${heading.family} sets everything, headings and text` : `${heading.family} sets the headings and ${body.family} the running text`;

/** The two presets closest to the brand's faces, as alternatives. */
function presetAlternatives(closest: Closest[]): NonNullable<Reading<'fonts'>['alternatives']> {
	return closest.slice(0, 2).map(({ preset, reason }) => ({
		title: `${preset.heading.family} and ${preset.body.family}`,
		reason: `The preset "${preset.id}": ${reason} All its faces are on Google Fonts, so they load wherever the brand is shown.`,
		value: preset
	}));
}

/** Reads the fonts area; `undefined` if the material shows no typeface. */
export function readFonts(evidence: Evidence, disk: FontFiles): Reading<'fonts'> | undefined {
	const candidates = gatherCandidates(evidence);
	const picked = pick(candidates);
	if (!picked) return undefined;
	const { heading, body } = picked;
	const same = heading === body;
	const site = evidence.captured?.source.name;

	const builtHeading = buildFace(heading, 'heading', same, disk);
	const builtBody = same ? builtHeading : buildFace(body, 'body', false, disk);
	const headingWeight = Math.max(...builtHeading.face.weights);
	const closest = closestPresets({ heading: builtHeading.face, body: builtBody.face, headingWeight }, brandWords(evidence));

	let mono: FontFace;
	let monoLine: string;
	if (picked.mono) {
		const built = buildFace(picked.mono, 'mono', false, disk);
		mono = built.face;
		monoLine =
			built.how === 'system'
				? `${mono.family} sets code; it is not on Google Fonts and no file of it was found, so code shows in the reader's own monospace where it is not installed.`
				: `${mono.family} sets code.`;
	} else {
		const from = closest[0].preset;
		mono = { ...from.mono };
		monoLine = `No monospace was seen, so ${mono.family} comes from the closest preset (${from.heading.family} and ${from.body.family}).`;
	}

	// How sure: the capture's own confidence, less when the roles or the guideline leave doubt.
	let confidence = same ? heading.confidence : Math.min(heading.confidence, body.confidence);
	if (!evidence.captured || (heading.fromFiles && body.fromFiles)) confidence = Math.min(confidence, heading.sources.some((source) => source.kind === 'font') ? 0.65 : 0.6);
	const rivals = candidates.filter((candidate) => !candidate.mono && candidate !== heading && candidate !== body && (candidate.share ?? 0) >= 0.1);
	if (rivals.length) confidence *= 0.8;
	const conflicts = (evidence.captured?.brand.conflicts ?? []).filter((conflict) => conflict.topic === 'type');
	const settledBy = (text: string) => [heading, body].every((candidate) => text.toLowerCase().includes(candidate.family.toLowerCase()));
	const open = conflicts.filter((conflict) => !settledBy(conflict.declared ?? ''));
	if (open.length) confidence *= 0.75;
	if (heading.declared && body.declared) confidence += 0.05;
	confidence = round(clamp(confidence, 0.2, 0.95));

	const value: FontSystem = {
		id: 'captured',
		character: characterOf(traitsOf(builtHeading.face), headingWeight),
		heading: builtHeading.face,
		body: builtBody.face,
		mono,
		moods: [],
		note: `Measured: ${same ? `${heading.family} for everything` : `${heading.family} for headings, ${body.family} for text`}${body.share ? ` (${percent(body.share)} of the text)` : ''}.`
	};

	// What was seen, then where each face loads from.
	const shareOf = (candidate: Candidate) => (candidate.share ? `${percent(candidate.share)} of the text, ` : '');
	const seenLine = same
		? `${site ? `On ${site}, ` : ''}${roleWords(heading, body)} (${shareOf(heading)}${weightsText(builtHeading.face.weights)}).`
		: `${site ? `On ${site}, ` : ''}${roleWords(heading, body)} (${heading.family}: ${shareOf(heading)}${weightsText(measured(heading, 'heading', false).length ? measured(heading, 'heading', false) : builtHeading.face.weights)}; ${body.family}: ${shareOf(body)}${weightsText(measured(body, 'body', false).length ? measured(body, 'body', false) : builtBody.face.weights)}).`;
	const built = same ? [builtHeading] : [builtHeading, builtBody];
	const names = (how: Built['how']) => built.filter((entry) => entry.how === how).map((entry) => entry.face.family);
	const fromWhere = (face: FontFace) => {
		const ids = new Set((face.files ?? []).map((file) => decodeURIComponent(file.url.split('/')[2] ?? '')));
		return evidence.sources.filter((source) => ids.has(source.id)).map((source) => source.name);
	};
	const loading = [
		names('google').length
			? `${list(names('google'))} ${names('google').length === 1 ? 'is' : 'are'} on Google Fonts, so ${names('google').length === 1 ? 'it loads' : 'they load'} from there wherever the brand is shown, in the weights listed.`
			: '',
		names('files').length
			? `${list(names('files'))} ${names('files').length === 1 ? 'is' : 'are'} not on Google Fonts; ${names('files').length === 1 ? 'it loads' : 'they load'} from the brand's own font files (${built
					.filter((entry) => entry.how === 'files')
					.map((entry) => `${entry.face.family}: ${entry.files === 1 ? 'one file' : `${entry.files} files`}, kept with ${list(fromWhere(entry.face)) || 'the source'}`)
					.join('; ')}). Check that the brand's licence covers ${names('files').length === 1 ? 'its' : 'their'} use beyond the website.`
			: '',
		names('system').length
			? `${list(names('system'))} ${names('system').length === 1 ? 'is' : 'are'} not on Google Fonts and no font file was found, so ${names('system').length === 1 ? 'it shows' : 'they show'} only where installed; the two presets closest in character are on the table too. Uploading the font files (add_source) and adopting again keeps the brand's own faces.`
			: ''
	];
	const others = candidates.filter((candidate) => !candidate.mono && candidate !== heading && candidate !== body && candidate !== picked.mono);
	const reason = [
		seenLine,
		...loading,
		monoLine,
		others.length
			? `Also seen, not in the system: ${list(others.slice(0, 4).map((candidate) => `${candidate.family}${candidate.share ? ` (${percent(candidate.share)})` : ''}`))}.`
			: '',
		open.length ? `The guideline and the site disagree about type: ${open.map((conflict) => conflict.question).join(' ')}` : ''
	]
		.filter(Boolean)
		.join(' ');

	const unloadable = built.some((entry) => entry.how === 'system');
	const alternatives = unloadable || confidence < CONFIDENT ? presetAlternatives(closest) : [];
	const sources = [...new Map([...heading.sources, ...body.sources, ...(picked.mono?.sources ?? [])].map((source) => [source.id, source])).values()];
	const origin: Origin = {
		from: 'captured',
		sources: sources.map((source) => source.id),
		confidence,
		note: `${same ? `${heading.family} for everything` : `${heading.family} for headings, ${body.family} for text`}${body.share ? ` (${percent(body.share)} of the text)` : ''} ${site ? `on ${site}` : `in ${list(sources.map((source) => source.name))}`}`
	};
	return {
		area: 'fonts',
		value,
		title: site ? `As on ${site}` : `From ${list(sources.map((source) => source.name).slice(0, 2))}`,
		reason,
		origin,
		...(alternatives.length ? { alternatives } : {})
	};
}

