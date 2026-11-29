import { converter, formatHex, parse, toGamut } from 'culori';
import type { FontFace } from '#lib/brand.ts';
import { cssFamily, headingWeight, themeVars, type Look } from '#lib/theme.ts';

/**
 * The small pieces the compact previews are written with: escaping, colours as hex, a look as a
 * handful of short CSS variables, and the address of the Google Fonts stylesheet. Kept short on
 * purpose: a model that cannot open our pages writes the whole document out again as an artifact,
 * so every byte here is a byte it has to copy.
 */

export type Mode = 'light' | 'dark';

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };

/** Text from the brand (or a model) as it may stand in HTML, in an element or an attribute. */
export const esc = (text: string) => text.replace(/[&<>"]/g, (c) => ESCAPES[c]);

/** A text cut at a word boundary, so a long sentence does not make the document heavy. */
export function clip(text: string, max: number): string {
	const clean = text.replace(/\s+/g, ' ').trim();
	if (clean.length <= max) return clean;
	const cut = clean.slice(0, max);
	return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), max / 2))}…`;
}

const inGamut = toGamut('rgb', 'oklch');
const toRgb = converter('rgb');

/**
 * Any CSS colour as `#rrggbb`, which is shorter than OKLCH and copies safely. Colours the parser
 * does not know (a `var(...)` or `color-mix(...)`) come back unchanged.
 */
export function hex(value: string): string {
	const parsed = parse(value);
	if (!parsed) return value;
	return formatHex(inGamut(parsed));
}

/** A colour as hex with its opacity (0 to 1); undefined if it is not a plain colour. */
export function rgba(value: string): { hex: string; alpha: number } | undefined {
	const parsed = parse(value);
	if (!parsed) return undefined;
	return { hex: formatHex(inGamut(parsed)), alpha: toRgb(parsed)?.alpha ?? 1 };
}

/**
 * The short variable names the previews use, from the shadcn roles. Only the roles a preview
 * shows are written; the rest of a theme would be weight that nothing reads.
 */
const COLOR_VARS: Record<string, string> = {
	background: 'bg',
	foreground: 'fg',
	card: 'cd',
	'card-foreground': 'cf',
	primary: 'pr',
	'primary-foreground': 'pf',
	secondary: 'se',
	'secondary-foreground': 'sf',
	muted: 'mu',
	'muted-foreground': 'mf',
	accent: 'ac',
	'accent-foreground': 'af',
	destructive: 'de',
	border: 'bd',
	input: 'in',
	ring: 'ri',
	'chart-1': 'c1',
	'chart-2': 'c2',
	'chart-3': 'c3',
	'chart-4': 'c4',
	'chart-5': 'c5'
};

/** The roles every specimen needs; the colour step adds the rest of the palette. */
const CORE = ['background', 'foreground', 'card', 'card-foreground', 'primary', 'primary-foreground', 'secondary', 'secondary-foreground', 'muted', 'muted-foreground', 'border', 'input'];
const FULL = Object.keys(COLOR_VARS);

/** A variable reference in a captured or preset value, renamed to the short name. */
const renamed = (value: string) =>
	value.replace(/var\(--([a-z0-9-]+)\)/g, (whole, name: string) => (COLOR_VARS[name] ? `var(--${COLOR_VARS[name]})` : whole));

/**
 * A value read from a brand's material, as it may stand in a `<style>` block: anything that could
 * end the declaration, the rule or the block is not written, and the fallback stands instead.
 */
export const safe = (value: string, fallback: string) => (/^[^<>{};"\\]*$/.test(value) && value.trim() ? value.trim() : fallback);

/** A font stack with the face named first. A face from files is not loaded here, so its fallback shows. */
export const stack = (face: FontFace) =>
	`"${cssFamily(face.family)}",${face.fallback.replace(/[^A-Za-z0-9 ,-]/g, '').replace(/,\s+/g, ',')}`;

/**
 * The variables of one look in one mode, as the body of a CSS rule. `palette` adds every colour
 * role (for the colour step), `motion` the duration and easing, `depth` the largest shadow;
 * otherwise only what the small interface uses.
 */
export function varsOf(look: Look, mode: Mode, { palette = false, motion = false, depth = false } = {}): string {
	const vars = themeVars(look, mode);
	const out: string[] = [];
	for (const role of palette ? FULL : CORE) {
		const value = vars[`--${role}`];
		if (value) out.push(`--${COLOR_VARS[role]}:${safe(hex(value), '#888')}`);
	}
	out.push(
		`--r:${safe(look.roundness.radius, '0.5rem')}`,
		`--bw:${safe(look.surface.borderWidth, '1px')}`,
		`--s1:${safe(renamed(look.surface.shadow.sm), 'none')}`,
		`--s2:${safe(renamed(look.surface.shadow.md), 'none')}`,
		`--fh:${stack(look.fonts.heading)}`,
		`--hw:${headingWeight(look.fonts.heading)}`,
		`--fb:${stack(look.fonts.body)}`,
		`--fm:${stack(look.fonts.mono)}`
	);
	if (depth) out.push(`--s3:${safe(renamed(look.surface.shadow.lg), 'none')}`);
	if (motion) out.push(`--du:${safe(look.motion.duration, '200ms')}`, `--ea:${safe(look.motion.easing, 'ease')}`);
	return out.join(';');
}

/** The weights a preview sets a face in: headings in their weight, text in regular and medium. */
function weightsFor(face: FontFace, role: 'heading' | 'body' | 'mono'): number[] {
	const wanted = role === 'heading' ? [headingWeight(face)] : role === 'body' ? [400, 500] : [400];
	const kept = wanted.filter((weight) => face.weights.includes(weight));
	// Asking Google for a weight the face does not have fails the whole stylesheet.
	return kept.length ? kept : face.weights.slice(0, 1);
}

/**
 * The one Google Fonts stylesheet for every face of the looks that is on Google Fonts, in the
 * weights the preview uses only. Faces from the brand's own files are not loaded: a document that
 * is copied into an artifact cannot rely on this server, so they are named and fall back.
 */
export function fontsLink(looks: Look[]): string {
	const weights = new Map<string, Set<number>>();
	for (const look of looks)
		for (const role of ['heading', 'body', 'mono'] as const) {
			const face = look.fonts[role];
			if ((face.source ?? 'google') !== 'google' || !/^[A-Za-z0-9 ]+$/.test(face.family)) continue;
			const set = weights.get(face.family) ?? new Set<number>();
			for (const weight of weightsFor(face, role)) set.add(weight);
			weights.set(face.family, set);
		}
	if (!weights.size) return '';
	const families = [...weights].map(
		([family, set]) => `family=${family.replaceAll(' ', '+')}:wght@${[...set].sort((a, b) => a - b).join(';')}`
	);
	return `<link rel="stylesheet" href="https://fonts.googleapis.com/css2?${families.join('&amp;')}&amp;display=swap">`;
}
