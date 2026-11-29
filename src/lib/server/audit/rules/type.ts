import type { Alternative, Finding, FixAction } from '#lib/audit.ts';
import { missingStrategy, type Draft, type FontFace, type FontSystem } from '#lib/brand.ts';
import type { Evidence as Seen } from '#lib/brand-json.ts';
import { FONT_SYSTEMS } from '#lib/presets.ts';
import type { AuditContext, Rule } from '../index.ts';

/**
 * The rules for typography: can every chosen face be loaded where the brand is shown, does the
 * system have what text needs (a bold for the body, a monospace), do heading and body go together,
 * and what the material says about type that the decision has to answer (more typefaces than a
 * system holds, a guideline that disagrees with the site, a site whose sizes follow no scale).
 *
 * The thirteen presets were chosen with the user and are all on Google Fonts, so a preset left as
 * it is gives no finding here: the rules are for faces read from a brand's own material.
 */

type Role = 'heading' | 'body' | 'mono';
const ROLES: Role[] = ['heading', 'body', 'mono'];

/** The broad kind of a typeface, and its build within that kind where it is known. */
type Kind = 'sans' | 'serif' | 'slab' | 'mono' | 'script';
type Build = 'geometric' | 'grotesque' | 'humanist' | 'rounded' | 'condensed' | 'oldstyle' | 'transitional' | 'didone';
type Traits = { kind: Kind; build?: Build; display?: boolean };

/** Folds a family name for comparing: "Helvetica Neue" and "helveticaneue" are the same face. */
const key = (family: string) => family.toLowerCase().replace(/[^a-z0-9]/g, '');

const table = (entries: [Traits, string[]][]) =>
	new Map(entries.flatMap(([traits, families]) => families.map((family) => [key(family), traits] as const)));

/** The faces of the presets. Every one of them is on Google Fonts. */
const PRESET_FACES = table([
	[{ kind: 'sans', build: 'grotesque' }, ['Geist', 'Inter', 'Public Sans', 'Instrument Sans', 'Space Grotesk', 'Overpass', 'Bricolage Grotesque', 'Work Sans']],
	[{ kind: 'sans', build: 'geometric' }, ['Plus Jakarta Sans', 'Sora', 'DM Sans', 'Raleway', 'Figtree', 'Nunito Sans']],
	[{ kind: 'sans', build: 'humanist' }, ['Open Sans', 'Cabin']],
	[{ kind: 'sans', build: 'rounded' }, ['Nunito', 'Quicksand']],
	[{ kind: 'sans', build: 'condensed' }, ['Inter Tight']],
	[{ kind: 'sans', build: 'condensed', display: true }, ['Anton']],
	[{ kind: 'serif', build: 'condensed' }, ['Instrument Serif']],
	[{ kind: 'serif', build: 'didone' }, ['Playfair Display']],
	[{ kind: 'serif', build: 'oldstyle' }, ['Fraunces', 'Cormorant Garamond']],
	[{ kind: 'mono' }, ['Geist Mono', 'JetBrains Mono', 'Fira Code', 'IBM Plex Mono', 'Roboto Mono', 'Inconsolata']]
]);

/**
 * Well-known typefaces that Google Fonts does not serve: they are sold by a foundry or ship with
 * an operating system. A face of this list can only be shown from files the brand is licensed to
 * use, or where it happens to be installed.
 */
const COMMERCIAL = table([
	[
		{ kind: 'sans', build: 'grotesque' },
		['Helvetica', 'Helvetica Neue', 'Neue Haas Grotesk', 'Neue Haas Unica', 'Arial', 'Univers', 'Akzidenz-Grotesk', 'Neue Montreal', 'Söhne', 'Sohne', 'Suisse Intl', "Suisse Int'l", 'Graphik', 'Aktiv Grotesk', 'GT America', 'GT Walsheim', 'Founders Grotesk', 'Untitled Sans', 'Basis Grotesque', 'Atlas Grotesk', 'Theinhardt', 'Maison Neue', 'San Francisco', 'SF Pro', 'SF Pro Text', 'SF Pro Display', 'Calibre', 'Haas Grotesk']
	],
	[
		{ kind: 'sans', build: 'geometric' },
		['Futura', 'Futura PT', 'Gotham', 'Avenir', 'Avenir Next', 'Proxima Nova', 'Brandon Grotesque', 'Circular', 'Circular Std', 'Gilroy', 'Sofia Pro', 'Museo Sans', 'Neutraface', 'Euclid Circular A', 'Euclid Circular B', 'Cera Pro', 'Apercu', 'Product Sans', 'Google Sans', 'Brown', 'TT Norms', 'Graphik Wide', 'Campton', 'Recoleta Sans']
	],
	[
		{ kind: 'sans', build: 'humanist' },
		['Frutiger', 'Myriad', 'Myriad Pro', 'Gill Sans', 'Gill Sans MT', 'Segoe UI', 'Calibri', 'FF Meta', 'Meta', 'Whitney', 'Freight Sans', 'Freight Sans Pro', 'Verdana', 'Tahoma', 'Trebuchet MS', 'Optima', 'Syntax', 'Skolar Sans', 'Fira Sans Pro', 'Tisa Sans']
	],
	[{ kind: 'sans', build: 'rounded' }, ['VAG Rounded', 'Arial Rounded MT', 'Gotham Rounded', 'Museo Sans Rounded', 'Avenir Next Rounded']],
	[
		{ kind: 'sans', build: 'condensed' },
		['DIN', 'DIN Next', 'DIN Pro', 'FF DIN', 'DIN 2014', 'Eurostile', 'Trade Gothic', 'Trade Gothic Next', 'Knockout', 'Tungsten', 'Druk', 'Druk Wide', 'Helvetica Neue Condensed', 'Univers Condensed', 'Benton Sans Condensed', 'Alternate Gothic']
	],
	[
		{ kind: 'serif', build: 'oldstyle' },
		['Garamond', 'Adobe Garamond', 'Adobe Garamond Pro', 'Garamond Premier', 'Minion', 'Minion Pro', 'Caslon', 'Adobe Caslon', 'Sabon', 'Bembo', 'Freight Text', 'Freight Display', 'Tiempos', 'Tiempos Text', 'Tiempos Headline', 'Lyon', 'Lyon Text', 'Lyon Display', 'Canela', 'Recoleta', 'Cooper', 'Cooper Black', 'GT Sectra', 'Domaine', 'Domaine Display', 'Portrait', 'Chronicle']
	],
	[{ kind: 'serif', build: 'transitional' }, ['Times', 'Times New Roman', 'Baskerville', 'Mrs Eaves', 'Mercury', 'Georgia', 'Charter', 'Publico', 'Austin', 'Miller', 'Plantin']],
	[{ kind: 'serif', build: 'didone' }, ['Didot', 'Bodoni', 'GT Super', 'Ogg', 'Saol', 'Didot LT', 'Bauer Bodoni']],
	[{ kind: 'slab' }, ['Rockwell', 'Museo Slab', 'Clarendon', 'Archer', 'Sentinel', 'Courier', 'Courier New']],
	[{ kind: 'mono' }, ['Menlo', 'Monaco', 'Consolas', 'SF Mono', 'Operator Mono', 'Berkeley Mono', 'Dank Mono', 'MonoLisa', 'GT America Mono', 'Söhne Mono', 'Lucida Console', 'Andale Mono']]
]);

/**
 * Faces nearly every reader has installed, or that are the reader's own system face. A face of
 * this list may be left to the system: the page looks right without loading anything.
 */
const INSTALLED = new Set(
	[
		'Arial', 'Helvetica', 'Helvetica Neue', 'Georgia', 'Times', 'Times New Roman', 'Verdana', 'Tahoma', 'Trebuchet MS',
		'Courier', 'Courier New', 'Menlo', 'Monaco', 'Consolas', 'Segoe UI', 'San Francisco', 'SF Pro', 'SF Pro Text',
		'SF Pro Display', 'SF Mono', 'system-ui', '-apple-system', 'BlinkMacSystemFont', 'ui-sans-serif', 'ui-serif',
		'ui-monospace', 'ui-rounded', 'sans-serif', 'serif', 'monospace'
	].map(key)
);

/** Families that draw icons, not letters. A site's icon font is not one of its typefaces. */
const ICONS = /awesome|material ?(icons|symbols)|icomoon|glyphicons|dashicons|swiper|slick|eicons|ionicons|feather|remixicon|bootstrap-icons|fontello|^icons?$|icon ?font/i;

/** Generic names and the system's own face, which a site names as a fallback, not as a choice. */
const GENERIC = new Set(['sans-serif', 'serif', 'monospace', 'cursive', 'fantasy', 'system-ui', '-apple-system', 'BlinkMacSystemFont', 'ui-sans-serif', 'ui-serif', 'ui-monospace', 'inherit', 'initial'].map(key));

/** The traits of a face: from the lists above, else read from its name and fallback. */
function traitsOf(face: Pick<FontFace, 'family' | 'fallback'>): Traits {
	const known = PRESET_FACES.get(key(face.family)) ?? COMMERCIAL.get(key(face.family));
	if (known) return known;
	const name = face.family.toLowerCase();
	const fallback = (face.fallback ?? '').toLowerCase();
	const display = /display|poster|headline|black|heavy|fat/.test(name) || undefined;
	if (/mono|code|courier|consol|typewriter/.test(name) || /monospace/.test(fallback)) return { kind: 'mono' };
	if (/script|hand|brush|signature/.test(name) || /cursive/.test(fallback)) return { kind: 'script', display: true };
	if (/slab/.test(name)) return { kind: 'slab', display };
	const build: Build | undefined = /rounded/.test(name)
		? 'rounded'
		: /condensed|compressed|narrow|cond\b/.test(name)
			? 'condensed'
			: /grotesk|grotesque|gothic/.test(name)
				? 'grotesque'
				: /garamond|caslon|jenson/.test(name)
					? 'oldstyle'
					: /didot|bodoni/.test(name)
						? 'didone'
						: undefined;
	const serif =
		/serif|garamond|caslon|didot|bodoni|roman|antiqua|times/.test(name.replace(/sans[ -]?serif/, '')) ||
		(/(^|[\s,])serif/.test(fallback) && !/sans-serif/.test(fallback));
	return { kind: serif ? 'serif' : 'sans', build, display };
}

const KIND_NAMES: Record<Kind, string> = { sans: 'sans', serif: 'serif', slab: 'slab serif', mono: 'monospace', script: 'script' };

const article = (words: string) => (/^[aeiou]/.test(words) ? `an ${words}` : `a ${words}`);

const describe = ({ kind, build }: Traits) =>
	kind === 'mono' ? 'a monospace' : kind === 'script' ? 'a script face' : article(`${build ? `${build} ` : ''}${KIND_NAMES[kind]}`);

const isPreset = (system: FontSystem) =>
	FONT_SYSTEMS.some(
		(preset) =>
			preset.id === system.id && ROLES.every((role) => key(preset[role].family) === key(system[role]?.family ?? ''))
	);

/** Where a face loads from. Left out, it is Google Fonts. */
const sourceOf = (face: FontFace) => face.source ?? 'google';

/** Why a face cannot be shown as chosen, or `undefined` if it can. */
function unloadable(face: FontFace): string | undefined {
	const source = sourceOf(face);
	if (source === 'google')
		return COMMERCIAL.has(key(face.family)) && !INSTALLED.has(key(face.family))
			? `it is marked as a Google font, but Google Fonts does not serve ${face.family}; it is a commercial typeface`
			: undefined;
	if (source === 'files') {
		const files = (face.files ?? []).filter((file) => file.url?.trim());
		return files.length ? undefined : 'it is marked to load from font files, but no file is on record';
	}
	if (INSTALLED.has(key(face.family))) return undefined;
	return COMMERCIAL.has(key(face.family))
		? `it is not on Google Fonts and no font files are on record, so it shows only where ${face.family} is installed (it is a commercial typeface: the brand needs a licence and the files)`
		: 'it is not on Google Fonts and no font files are on record, so it shows only where it happens to be installed';
}

/** The numeric weights a CSS `font-weight` of a file covers: "400", "bold", or a range "100 900". */
function weightRange(weight: string): [number, number] | undefined {
	const words = weight.trim().toLowerCase().split(/\s+/);
	const number = (word: string) => (word === 'normal' ? 400 : word === 'bold' ? 700 : Number(word));
	const [low, high = low] = words.map(number);
	return Number.isFinite(low) && Number.isFinite(high) ? [Math.min(low, high), Math.max(low, high)] : undefined;
}

/** The weights a face really has: its upright files for a file face, else the weights it lists. */
function weightsOf(face: FontFace): { weights: number[]; ranges: [number, number][] } {
	if (sourceOf(face) !== 'files' || !face.files?.length) return { weights: face.weights, ranges: [] };
	const ranges = face.files
		.filter((file) => !/italic|oblique/i.test(file.style ?? ''))
		.map((file) => weightRange(file.weight ?? '400'))
		.filter((range): range is [number, number] => range !== undefined);
	return { weights: face.weights, ranges };
}

const covers = (ranges: [number, number][], weight: number) => ranges.some(([low, high]) => weight >= low && weight <= high);

/** The heaviest weight a face can set, from its files where it has them. */
function heaviest(face: FontFace): number {
	const { weights, ranges } = weightsOf(face);
	return ranges.length ? Math.max(...ranges.map(([, high]) => high)) : Math.max(0, ...weights);
}

const list = (items: string[]) =>
	items.length <= 1 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;

/** A page address without the scheme and the trailing slash, as a person reads it. */
const page = (url: string) => url.replace(/^https?:\/\//, '').replace(/\/$/, '');

const evidenceLine = (seen: Seen) => `${page(seen.page)}, ${seen.where}${seen.count ? ` (${seen.count})` : ''}`;

/** Where a family was seen in the material: the capture's evidence and the extracts that list it. */
function seenWhere({ captured, extracts }: AuditContext, family: string): string[] {
	const lines: string[] = [];
	for (const entry of captured?.typography.families ?? [])
		if (key(entry.value.family) === key(family)) lines.push(...entry.evidence.slice(0, 3).map(evidenceLine));
	for (const { source, extract } of extracts)
		for (const font of extract.fonts ?? []) if (key(clean(font.family)) === key(family)) lines.push(`${source.name}, ${font.where}`);
	return [...new Set(lines)].slice(0, 5);
}

/** Whether `propose_fonts` takes a call now: it checks the order for a brand made from an idea. */
const canPropose = (draft: Draft) => draft.path === 'existing' || (!missingStrategy(draft).length && draft.chosen.values !== undefined);

const KEEP: Record<Role, number> = { heading: 5, body: 4, mono: 2 };

/**
 * The presets closest to a system whose faces in `replace` have to go: a preset scores for
 * keeping the faces that stay, and for each face it replaces with one of the same kind and build.
 */
export function closestPresets(system: FontSystem, replace: Role[]): { preset: FontSystem; reason: string }[] {
	const kept = ROLES.filter((role) => !replace.includes(role) && system[role]?.family);
	const scored = FONT_SYSTEMS.map((preset, order) => {
		let score = 0;
		const said: string[] = [];
		for (const role of kept) {
			const family = system[role].family;
			if (key(preset[role].family) === key(family)) {
				// The heading carries the brand's look most, the monospace least.
				score += KEEP[role];
				said.push(`keeps ${family} for the ${role}`);
			} else if (ROLES.some((other) => key(preset[other].family) === key(family))) score += 1;
		}
		for (const role of replace) {
			const want = traitsOf(system[role]);
			const have = traitsOf(preset[role]);
			const near = want.kind === have.kind || (want.kind === 'slab' && have.kind === 'serif');
			if (near) score += want.kind === have.kind ? 3 : 2;
			if (near && want.build && want.build === have.build) score += 2;
			if (want.display && have.display) score += 1;
			if (role === 'heading' && heaviest(system.heading) >= 800 && preset.character === 'bold') score += 1;
			if (role !== 'mono')
				said.push(
					near
						? `${preset[role].family} for the ${role} is ${describe(have)} like ${system[role].family}`
						: `${preset[role].family} for the ${role}, the nearest the set has to ${system[role].family}`
				);
		}
		if (system.character && preset.character === system.character) score += 1;
		return { preset, score, order, said };
	});
	return scored
		.sort((a, b) => b.score - a.score || a.order - b.order)
		.slice(0, 3)
		.map(({ preset, said }) => ({
			preset,
			reason: `${said.length ? `${said.join('; ')}.` : `${preset.note}`} All three faces are on Google Fonts, so they load everywhere the brand is shown.`.replace(
				/^./,
				(first) => first.toUpperCase()
			)
		}));
}

/** The way out that puts the closest presets on the table, or nothing if the tool would refuse now. */
function presetsAlternative(draft: Draft, system: FontSystem, replace: Role[], label: string): Alternative | undefined {
	if (!canPropose(draft)) return undefined;
	const closest = closestPresets(system, replace);
	const action: FixAction = {
		tool: 'propose_fonts',
		input: {
			options: closest.map(({ preset, reason }, i) => ({ label: 'ABC'[i], id: preset.id, reason }))
		}
	};
	return {
		label,
		title: 'The closest presets',
		note: `Puts three font systems from the set on the table, nearest first: ${closest
			.map(({ preset }) => `${preset.heading.family} / ${preset.body.family}`)
			.join('; ')}. Nothing is decided until the person picks one.`,
		action
	};
}

/** Options already on the table whose faces all load, as ways out through `choose`. */
function loadableOptions(draft: Draft): Alternative[] {
	return (draft.options.fonts ?? [])
		.filter((option) => ROLES.every((role) => option.value[role] && !unloadable(option.value[role])))
		.map((option) => ({
			label: option.label,
			title: option.title,
			note: `Already on the table: ${ROLES.map((role) => option.value[role].family).join(' / ')}. ${option.reason}`,
			action: { tool: 'choose', input: { step: 'fonts', label: option.label } }
		}));
}

/** Relabels alternatives A, B, C in order. */
const lettered = (alternatives: (Alternative | undefined)[]) =>
	alternatives
		.filter((alternative): alternative is Alternative => Boolean(alternative))
		.slice(0, 3)
		.map((alternative, i) => ({ ...alternative, label: 'ABC'[i] }));

/** A family name as a PDF or a file names it, without subset prefix and style words. */
function clean(family: string): string {
	return family
		.replace(/^[A-Z]{6}\+/, '')
		.replace(/[-_ ]?(Regular|Bold|Italic|Light|Medium|Semi ?Bold|Demi ?Bold|Extra ?Bold|Ultra ?Bold|Black|Heavy|Thin|Hairline|Extra ?Light|Ultra ?Light|Book|Roman|Oblique|Variable|VF|MT|PS)\b/gi, '')
		.replace(/[-_]+$/, '')
		.trim();
}

/** Shares below this are a stray label or a fallback that showed for a moment, not a typeface of the brand. */
const STRAY = 0.02;

const finding = (fields: Omit<Finding, 'rule' | 'area'> & { rule: string }): Finding => ({ area: 'fonts', ...fields });

/**
 * A capture question that counts typefaces our reading split apart: "4 typefaces render
 * (FuturaRS20_EL_Light, FuturaRS20_EL_Bold, FuturaRS20_el_light, FuturaRS20_el_bold)" is one face
 * named by its files. Such a question is about our parsing, not the brand, and is not asked.
 */
function splitByUs(question: string): boolean {
	const listed = question.match(/(\d+)\s+typefaces?[^(]*\(([^)]+)\)/i);
	if (!listed) return false;
	const names = listed[2].split(',').map((name) => name.trim()).filter(Boolean);
	const faces = new Set(names.map((name) => key(clean(name))));
	return names.length > 1 && faces.size < names.length && faces.size <= 3;
}

/** The family a file of a face was seen under in the material ("FuturaRS20_EL_Bold"), by its address. */
function fileFamily({ extracts }: AuditContext, url: string): string | undefined {
	for (const { extract } of extracts)
		for (const font of extract.fonts ?? []) if (font.file && url.endsWith(font.file)) return font.family;
	return undefined;
}

/** What a family name says its weight is: "Bold" 700, "Light" 300. */
function namedWeight(family: string): number | undefined {
	const name = family.toLowerCase().replace(/[^a-z]/g, ' ');
	const words: [RegExp, number][] = [
		[/\b(?:hairline|thin)\b/, 100],
		[/\b(?:extra ?light|ultra ?light|el)\b/, 200],
		[/\blight\b/, 300],
		[/\b(?:regular|book|normal|roman)\b/, 400],
		[/\bmedium\b/, 500],
		[/\b(?:semi ?bold|demi ?bold)\b/, 600],
		[/\b(?:extra ?bold|ultra ?bold)\b/, 800],
		[/\b(?:black|heavy)\b/, 900],
		[/\bbold\b/, 700]
	];
	// The last word that names a weight wins: "FuturaRS20 EL Bold" is the bold of the EL family.
	let found: { at: number; weight: number } | undefined;
	for (const [pattern, weight] of words) {
		const at = name.search(new RegExp(`${pattern.source}(?!.*${pattern.source})`));
		if (at >= 0 && (!found || at > found.at)) found = { at, weight };
	}
	return found?.weight;
}

export const rules: Rule[] = [
	{
		id: 'type-loading',
		area: 'fonts',
		check({ draft, ...rest }) {
			const system = draft.chosen.fonts;
			if (!system) return [];
			const context = { draft, ...rest };
			// One finding per family, so a face used for heading and body is named once.
			const byFamily = new Map<string, { face: FontFace; roles: Role[]; why: string }>();
			for (const role of ROLES) {
				const face = system[role];
				if (!face?.family) continue;
				const why = unloadable(face);
				if (!why) continue;
				const entry = byFamily.get(key(face.family));
				if (entry) entry.roles.push(role);
				else byFamily.set(key(face.family), { face, roles: [role], why });
			}
			const findings: Finding[] = [];
			for (const [id, { face, roles, why }] of byFamily) {
				const text = roles.some((role) => role !== 'mono');
				const commercial = COMMERCIAL.has(id);
				findings.push(
					finding({
						id: `type-loading:${id}`,
						rule: 'type-loading',
						kind: 'wrong',
						// A missing monospace falls back to the reader's own, which is fine for code; headings and text are the brand.
						severity: text ? 'blocker' : 'should',
						title: `${face.family} cannot be loaded`,
						detail: `${face.family} sets the ${list(roles)}, but ${why}. Everywhere else (the kit, the exports, the components) it is replaced by ${face.fallback || 'the browser default'}, so the brand would not look like itself.`,
						evidence: seenWhere(context, face.family),
						fix: commercial
							? `Add the brand's licensed font files with add_source (WOFF2, TTF or OTF) and call adopt_brand again, or put three presets on the table with propose_fonts and let the person pick.`
							: 'Add the font files with add_source and call adopt_brand again, or put three presets on the table with propose_fonts and let the person pick.',
						todo: commercial ? `Upload the font files of ${face.family} the brand is licensed to use, or pick one of three similar free typefaces.` : `Upload the font files of ${face.family}, or pick one of three similar free typefaces.`,
						alternatives: lettered([
							...loadableOptions(draft),
							presetsAlternative(draft, system, roles, 'A'),
							{
								label: 'B',
								title: 'Bring the font files',
								note: `If the brand holds a web licence for ${face.family}, upload its files (WOFF2, TTF or OTF) with add_source and adopt again: the face stays and loads from this server.`
							}
						])
					})
				);
			}
			// A commercial face that does load, from the files of the brand's site: the site's licence may not reach this far.
			for (const role of ROLES) {
				const face = system[role];
				if (!face?.family || sourceOf(face) !== 'files' || unloadable(face) || !COMMERCIAL.has(key(face.family))) continue;
				if (findings.some((entry) => entry.id === `type-licence:${key(face.family)}`)) continue;
				findings.push(
					finding({
						id: `type-licence:${key(face.family)}`,
						rule: 'type-loading',
						kind: 'unclear',
						severity: 'nice',
						title: `${face.family} is a commercial typeface: check the licence`,
						detail: `${face.family} loads from the brand's own font files. A web licence for the brand's site does not always cover a brand kit, downloads, apps or documents made with it.`,
						evidence: seenWhere(context, face.family),
						fix: 'Ask the person whether the licence covers these uses. If it does, accept this finding with accept_finding; if not, put three presets on the table with propose_fonts.',
						todo: `Check that the licence for ${face.family} covers the brand kit, downloads, apps and documents; if not, pick one of three similar free typefaces.`,
					})
				);
			}
			return findings;
		}
	},
	{
		id: 'type-weights',
		area: 'fonts',
		check(context) {
			const { draft } = context;
			const system = draft.chosen.fonts;
			if (!system || isPreset(system)) return [];
			const findings: Finding[] = [];
			// A file registered at a weight its own name contradicts: the bold file as the regular one
			// sets every running text in bold. Said once per face.
			const told = new Set<string>();
			for (const role of ROLES) {
				const face = system[role];
				if (!face?.family || sourceOf(face) !== 'files' || told.has(key(face.family))) continue;
				const wrong = (face.files ?? []).flatMap((file) => {
					if (/italic|oblique/i.test(file.style ?? '')) return [];
					const family = fileFamily(context, file.url);
					const said = family && namedWeight(family);
					const range = weightRange(file.weight ?? '400');
					if (!family || !said || !range || range[0] !== range[1] || Math.abs(said - range[0]) < 200) return [];
					return [{ family, said, registered: range[0] }];
				});
				if (!wrong.length) continue;
				told.add(key(face.family));
				const roles = ROLES.filter((other) => key(system[other]?.family ?? '') === key(face.family));
				findings.push(
					finding({
						id: `type-weights:${key(face.family)}-misregistered`,
						rule: 'type-weights',
						kind: 'wrong',
						severity: roles.some((other) => other !== 'mono') ? 'should' : 'nice',
						title: `A file of ${face.family} is registered at the wrong weight`,
						detail: `${wrong.map((entry) => `The file of ${entry.family} (by its name weight ${entry.said}) is registered as weight ${entry.registered}`).join('; ')}. Wherever the ${list(roles)} ask for weight ${wrong[0].registered}, that file is drawn, so the text comes out ${wrong[0].said > wrong[0].registered ? 'bolder' : 'lighter'} than on the site.`,
						evidence: seenWhere(context, face.family),
						fix: `Read the fonts again once their weights are known (adopt_brand with redo ["fonts"]), or add the right files of ${face.family} with add_source and adopt again.`,
						todo: `Have the typography read again so each file of ${face.family} sits at its own weight, or upload the right files.`,
						alternatives: [
							{
								label: 'A',
								title: 'Read the fonts again',
								note: 'Adopts the typography afresh from the material, so each file is registered at the weight it has.',
								action: { tool: 'adopt_brand', input: { redo: ['fonts'] } }
							}
						]
					})
				);
			}
			const { body, heading } = system;
			// A face whose files are registered at the wrong weights has its weights told above; its "one weight" is our reading.
			if (body?.family && !unloadable(body) && !told.has(key(body.family))) {
				const heaviestBody = heaviest(body);
				const { weights, ranges } = weightsOf(body);
				const lightest = ranges.length ? Math.min(...ranges.map(([low]) => low)) : Math.min(...weights);
				const single = heaviestBody === lightest;
				const sameAsHeading = key(body.family) === key(heading?.family ?? '');
				if (heaviestBody < 600)
					findings.push(
						finding({
							id: 'type-weights:body-bold',
							rule: 'type-weights',
							kind: 'wrong',
							severity: 'should',
							title:
								sameAsHeading && single
									? `The heading face ${body.family}, with one weight, also sets the body text`
									: `The body face ${body.family} has no bold`,
							detail: `${body.family} is there in ${body.weights.length ? `weight ${list(body.weights.map(String))}` : 'one weight'} only${sameAsHeading ? ', and it sets both the headings and the running text' : ''}. Bold words, buttons and labels need a weight of 600 or more; without one the browser thickens the letters itself, which looks smeared.`,
							fix:
								sourceOf(body) === 'files'
									? `Add the bold file of ${body.family} with add_source and call adopt_brand again, or put three presets on the table with propose_fonts.`
									: 'Put three presets on the table with propose_fonts and let the person pick; each has a body face with 400 to 700.',
						todo:
							sourceOf(body) === 'files'
								? `Upload the bold file of ${body.family}, or pick one of three typefaces that come with a bold.`
								: 'Pick one of three typefaces that come with a bold.',
							alternatives: lettered([
								presetsAlternative(draft, system, sameAsHeading ? ['heading', 'body'] : ['body'], 'A'),
								sourceOf(body) === 'files'
									? {
											label: 'B',
											title: 'Bring the bold file',
											note: `Upload ${body.family} Bold (or the variable file) with add_source and adopt again; the face stays.`
										}
									: undefined
							])
						})
					);
			}
			// A file face whose files do not cover every weight it claims: those weights are faked too.
			for (const role of ROLES) {
				const face = system[role];
				if (!face?.family || sourceOf(face) !== 'files' || unloadable(face)) continue;
				const { ranges } = weightsOf(face);
				const faked = face.weights.filter((weight) => !covers(ranges, weight));
				if (!ranges.length || !faked.length) continue;
				findings.push(
					finding({
						id: `type-weights:${role}-files`,
						rule: 'type-weights',
						kind: 'wrong',
						severity: 'should',
						title: `${face.family} has no file for weight ${list(faked.map(String))}`,
						detail: `The ${role} face lists weight ${list(face.weights.map(String))}, but its files cover ${list(ranges.map(([low, high]) => (low === high ? `${low}` : `${low} to ${high}`)))}. The browser fakes the rest.`,
						fix: `Add the missing files of ${face.family} with add_source and call adopt_brand again, or use only the weights there are.`,
						todo: `Upload the missing files of ${face.family}, or use only the weights there are.`,
					})
				);
			}
			return findings;
		}
	},
	{
		id: 'type-mono',
		area: 'fonts',
		check({ draft }) {
			const system = draft.chosen.fonts;
			if (!system || isPreset(system)) return [];
			const mono = system.mono;
			if (!mono?.family?.trim())
				return [
					finding({
						id: 'type-mono',
						rule: 'type-mono',
						kind: 'missing',
						severity: 'should',
						title: 'The font system has no monospace',
						detail: 'Code, numbers in tables and keys in the components need a face whose letters are all the same width. Without one they fall back to whatever the reader has installed.',
						fix: 'Put three presets on the table with propose_fonts; each brings a monospace that fits its heading and body.',
						todo: 'Pick one of three font systems that each bring a monospace for code and numbers.',
						alternatives: lettered([presetsAlternative(draft, system, ['mono'], 'A')])
					})
				];
			if (traitsOf(mono).kind !== 'mono')
				return [
					finding({
						id: 'type-mono',
						rule: 'type-mono',
						kind: 'unclear',
						severity: 'nice',
						title: `${mono.family} may not be a monospace`,
						detail: `${mono.family} is set for code, but neither its name nor its fallback (${mono.fallback || 'none'}) says its letters are all the same width. Code and tables would not line up.`,
						fix: 'Check the face. If it is not monospaced, put three presets on the table with propose_fonts.',
						todo: `Check whether ${mono.family} has letters of one width; if not, pick a font system with a real monospace.`,
						alternatives: lettered([presetsAlternative(draft, system, ['mono'], 'A')])
					})
				];
			return [];
		}
	},
	{
		id: 'type-pairing',
		area: 'fonts',
		check({ draft }) {
			const system = draft.chosen.fonts;
			if (!system || isPreset(system) || !system.heading?.family || !system.body?.family) return [];
			const { heading, body } = system;
			if (key(heading.family) === key(body.family)) return [];
			const h = traitsOf(heading);
			const b = traitsOf(body);
			const findings: Finding[] = [];
			if (b.kind === 'script' || b.display || b.kind === 'mono')
				findings.push(
					finding({
						id: 'type-pairing:body-display',
						rule: 'type-pairing',
						kind: 'wrong',
						severity: 'should',
						title: `${body.family} is made for ${b.kind === 'mono' ? 'code' : 'headlines'}, not for running text`,
						detail: `The body face sets paragraphs, labels and forms. ${body.family} is ${b.kind === 'script' ? 'a script face' : b.kind === 'mono' ? 'a monospace' : 'a display face'}, tiring to read for more than a line.`,
						fix: 'Put three presets on the table with propose_fonts that keep the heading face where the set has it.',
						todo: 'Pick a font system with a face made for running text.',
						alternatives: lettered([presetsAlternative(draft, system, ['body'], 'A')])
					})
				);
			else if (h.kind === b.kind) {
				// Two different serifs (or two scripts) fight; two sans faces of the same build look like a mistake.
				const twoSerifs = h.kind === 'serif' || h.kind === 'slab';
				const lookalike = h.kind === 'sans' && h.build !== undefined && h.build === b.build && !h.display;
				if (twoSerifs || lookalike)
					findings.push(
						finding({
							id: 'type-pairing:alike',
							rule: 'type-pairing',
							kind: 'unclear',
							severity: 'nice',
							title: twoSerifs
								? `Two different serifs: ${heading.family} and ${body.family}`
								: `${heading.family} and ${body.family} are hard to tell apart`,
							detail: twoSerifs
								? `Both faces are serifs with their own details; side by side they compete instead of taking turns. A pairing works best with one serif and one sans, or one family for both.`
								: `Both are ${describe(h)}. Next to each other the headings do not stand out from the text, and the difference reads as a mistake rather than a choice.`,
							fix: 'Show the person the pair set together. To keep it, accept this finding with accept_finding; otherwise put three presets on the table with propose_fonts.',
							todo: 'Look at the two faces set together: keep the pair, or pick a font system whose faces take turns.',
							alternatives: lettered([presetsAlternative(draft, system, ['body'], 'A')])
						})
					);
			}
			return findings;
		}
	},
	{
		id: 'type-families',
		area: 'fonts',
		check(context) {
			const { captured, extracts, draft } = context;
			// Every typeface the material uses, by folded name, with its share of the text where it is known.
			const seen = new Map<string, { family: string; share?: number }>();
			const note = (family: string, share?: number) => {
				const name = clean(family);
				if (!name || ICONS.test(name) || GENERIC.has(key(name))) return;
				if (share !== undefined && share < STRAY) return;
				const now = seen.get(key(name));
				const most = share === undefined ? now?.share : Math.max(share, now?.share ?? 0);
				seen.set(key(name), { family: now?.family ?? name, share: most });
			};
			for (const entry of captured?.typography.families ?? []) note(entry.value.family, entry.value.share);
			for (const { extract } of extracts) for (const font of extract.fonts ?? []) note(font.family);
			if (seen.size <= 3) return [];
			const families = [...seen.values()].sort((a, b) => (b.share ?? 0) - (a.share ?? 0));
			const chosen = draft.chosen.fonts;
			const inSystem = new Set(chosen ? ROLES.map((role) => key(chosen[role]?.family ?? '')) : []);
			const left = families.filter((entry) => !inSystem.has(key(entry.family)));
			// Decided, and every face that sets a tenth of the text or more is in it: the rest were incidental, worth a remark only.
			const settled = chosen !== undefined && families.every((entry) => (entry.share ?? 0) < 0.1 || inSystem.has(key(entry.family)));
			const named = (entry: { family: string; share?: number }) =>
				entry.share ? `${entry.family} (${Math.round(entry.share * 100)}% of the text)` : entry.family;
			return [
				finding({
					id: 'type-families',
					rule: 'type-families',
					kind: 'unclear',
					severity: settled ? 'nice' : 'should',
					title: `The material uses ${families.length} typefaces; a font system holds three`,
					detail: `Seen: ${list(families.map(named))}. A system has one heading, one body and one monospace face${chosen ? `; ${list(left.map((entry) => entry.family))} ${left.length === 1 ? 'is' : 'are'} not in the chosen one` : ''}. Which carry the brand, and which were a campaign, a form or a leftover?`,
					evidence: families.flatMap((entry) => seenWhere(context, entry.family).slice(0, 1)),
					fix: chosen
						? 'Ask the person whether the faces left out matter. If not, accept this finding with accept_finding; if one should replace a chosen face, add its files with add_source and call adopt_brand again.'
						: 'Ask the person which faces carry the brand, then decide the fonts (adopt_brand reads the most used ones, or propose_fonts for presets).',
					todo: chosen
						? 'Say whether the typefaces left out of the system matter; if one should replace a chosen face, upload its files.'
						: 'Say which typefaces carry the brand, then decide the typography.'
				})
			];
		}
	},
	{
		id: 'type-conflicts',
		area: 'fonts',
		check({ captured, draft }) {
			const chosen = draft.chosen.fonts;
			const families = chosen ? ROLES.map((role) => chosen[role]?.family ?? '').filter(Boolean) : [];
			return (captured?.conflicts ?? [])
				.filter((conflict) => conflict.topic === 'type' && !splitByUs(conflict.question))
				.map((conflict) => {
					const declared = conflict.declared ?? '';
					// The decision already follows the guideline: the question is answered, only worth confirming.
					const follows = families.some((family) => declared.toLowerCase().includes(family.toLowerCase()));
					return finding({
						id: `type-conflicts:${conflict.id}`,
						rule: 'type-conflicts',
						kind: 'unclear',
						severity: follows ? 'nice' : 'should',
						title: conflict.question,
						detail: [
							conflict.declared ? `The guideline says: ${conflict.declared}.` : '',
							conflict.observed ? `The site shows: ${conflict.observed}.` : '',
							follows ? 'The chosen fonts follow the guideline.' : 'Guideline values win unless the brand team says otherwise.'
						]
							.filter(Boolean)
							.join(' '),
						evidence: conflict.evidence.map(evidenceLine).slice(0, 5),
						fix: follows
							? 'Confirm with the person that the guideline is right, then accept this finding with accept_finding.'
							: 'Ask the person (or the brand team) which is right. Then decide the fonts accordingly: adopt_brand again after adding the right files with add_source, or propose_fonts for presets; or accept this finding with accept_finding.',
						todo: follows
							? 'Confirm that the guideline is right; the typography already follows it.'
							: 'Say which is right, the guideline or the site, and decide the typography to match.'
					});
				});
		}
	},
	{
		id: 'type-scale',
		area: 'fonts',
		check({ captured }) {
			const scale = captured?.typography.scale;
			if (!scale) return [];
			const { base, ratio } = scale.value;
			const sizes = [...new Set(scale.value.sizes.filter((size) => size > 0))].sort((a, b) => a - b);
			if (sizes.length < 4 || !(base > 0) || !(ratio > 1)) return [];
			// Sizes a pixel or two apart do the same job, and sizes far from every step of the ratio are off the scale.
			const crowded: string[] = [];
			for (let i = 1; i < sizes.length; i++)
				if (sizes[i] / sizes[i - 1] < 1.07) crowded.push(`${sizes[i - 1]} and ${sizes[i]} px`);
			const off = sizes.filter((size) => {
				const step = Math.round(Math.log(size / base) / Math.log(ratio));
				return Math.abs(size / (base * ratio ** step) - 1) > 0.08;
			});
			if (crowded.length < 2 && off.length < 3) return [];
			return [
				finding({
					id: 'type-scale',
					rule: 'type-scale',
					kind: 'unclear',
					severity: 'nice',
					title: `The site's ${sizes.length} text sizes follow no clear scale`,
					detail: [
						`Measured: ${sizes.join(', ')} px; the nearest scale is ${base} px times ${ratio.toFixed(2)} (${scale.value.ratioName}).`,
						crowded.length ? `Nearly the same: ${list(crowded)}.` : '',
						off.length ? `Off that scale: ${off.join(', ')} px.` : '',
						'The kit sets type in its own regular steps, so some sizes of the site will change.'
					]
						.filter(Boolean)
						.join(' '),
					evidence: scale.evidence.map(evidenceLine).slice(0, 4),
					fix: 'Nothing to set: show the person the kit\'s typography page next to the site. If the steps look right, accept this finding with accept_finding.',
					todo: 'Look at the kit\'s type sizes next to the site; if the steps look right, keep them.',
				})
			];
		}
	}
];
