import type { FontFace, FontSystem } from '#lib/brand.ts';
import { FONT_SYSTEMS } from '#lib/presets.ts';
import { familyKey } from './google.ts';

/**
 * The character of a typeface, as far as a name tells it, and the presets closest to a brand's
 * own faces. Used when a face cannot be loaded (the reading then comes with the two nearest
 * presets) and to pick a monospace when the material shows none.
 *
 * Character here is what a person would notice first: serif or sans (or mono, slab, script), how
 * it is built (geometric, grotesque, humanist, rounded, old-style, didone), its width, and whether
 * it is a heavy display face. Moods come from the brand's own words.
 */

export type Kind = 'sans' | 'serif' | 'slab' | 'mono' | 'script';
export type Build = 'geometric' | 'grotesque' | 'humanist' | 'rounded' | 'oldstyle' | 'transitional' | 'didone';
export type Traits = { kind: Kind; build?: Build; condensed?: boolean; display?: boolean };

const table = (entries: [Traits, string[]][]) =>
	new Map(entries.flatMap(([traits, families]) => families.map((family) => [familyKey(family), traits] as const)));

/** Faces whose character the name does not give away: the presets' and common ones of brand sites. */
const KNOWN = table([
	[{ kind: 'sans', build: 'grotesque' }, ['Geist', 'Inter', 'Public Sans', 'Instrument Sans', 'Space Grotesk', 'Overpass', 'Bricolage Grotesque', 'Work Sans', 'Helvetica', 'Helvetica Neue', 'Arial', 'Roboto', 'Neue Haas Grotesk', 'Neue Montreal', 'Söhne', 'Suisse Intl', 'Graphik', 'Aktiv Grotesk', 'GT America', 'Untitled Sans', 'Univers', 'Akzidenz-Grotesk', 'Archivo', 'Hanken Grotesk', 'Schibsted Grotesk', 'Libre Franklin', 'SF Pro', 'San Francisco', 'IBM Plex Sans', 'Manrope', 'Onest', 'Albert Sans']],
	[{ kind: 'sans', build: 'geometric' }, ['Plus Jakarta Sans', 'Sora', 'DM Sans', 'Raleway', 'Figtree', 'Nunito Sans', 'Futura', 'Futura PT', 'Gotham', 'Avenir', 'Avenir Next', 'Proxima Nova', 'Circular', 'Gilroy', 'Montserrat', 'Poppins', 'Outfit', 'Urbanist', 'Jost', 'Lexend', 'Euclid Circular A', 'Euclid Circular B', 'Cera Pro', 'Apercu', 'Brown', 'TT Norms', 'GT Walsheim', 'Product Sans', 'Google Sans', 'Josefin Sans', 'League Spartan', 'Red Hat Display', 'Be Vietnam Pro', 'Syne', 'Unbounded']],
	[{ kind: 'sans', build: 'humanist' }, ['Open Sans', 'Cabin', 'Frutiger', 'Myriad', 'Myriad Pro', 'Gill Sans', 'Segoe UI', 'Calibri', 'FF Meta', 'Whitney', 'Freight Sans', 'Verdana', 'Tahoma', 'Lato', 'Source Sans 3', 'Source Sans Pro', 'Noto Sans', 'Fira Sans', 'PT Sans', 'Karla', 'Mulish', 'Atkinson Hyperlegible', 'Ubuntu', 'Optima', 'Alegreya Sans']],
	[{ kind: 'sans', build: 'rounded' }, ['Nunito', 'Quicksand', 'Varela Round', 'Comfortaa', 'Fredoka', 'VAG Rounded', 'Arial Rounded MT', 'M PLUS Rounded 1c', 'Baloo 2']],
	[{ kind: 'sans', build: 'grotesque', condensed: true }, ['Inter Tight', 'DIN', 'DIN Next', 'DIN Pro', 'Eurostile', 'Trade Gothic', 'Roboto Condensed', 'Barlow Condensed', 'IBM Plex Sans Condensed', 'Fira Sans Condensed', 'Oswald', 'Teko', 'Rajdhani']],
	[{ kind: 'sans', build: 'grotesque', condensed: true, display: true }, ['Anton', 'Bebas Neue', 'Knockout', 'Tungsten', 'Druk', 'Big Shoulders Display', 'Archivo Black', 'Alternate Gothic']],
	[{ kind: 'serif', build: 'transitional', condensed: true }, ['Instrument Serif']],
	[{ kind: 'serif', build: 'didone' }, ['Playfair Display', 'Playfair', 'Bodoni Moda', 'DM Serif Display', 'Abril Fatface', 'Didot', 'Bodoni', 'GT Super', 'Ogg', 'Saol', 'Gloock', 'Prata']],
	[{ kind: 'serif', build: 'oldstyle' }, ['Fraunces', 'Cormorant Garamond', 'Cormorant', 'EB Garamond', 'Garamond', 'Adobe Garamond Pro', 'Crimson Text', 'Crimson Pro', 'Libre Caslon Text', 'Caslon', 'Minion Pro', 'Sabon', 'Bembo', 'Lora', 'Alegreya', 'Vollkorn', 'Spectral', 'Cardo', 'Canela', 'Recoleta', 'Cooper', 'Young Serif', 'Tiempos', 'Lyon', 'Freight Text', 'Freight Display', 'Newsreader', 'Literata']],
	[{ kind: 'serif', build: 'transitional' }, ['Times', 'Times New Roman', 'Georgia', 'Baskerville', 'Libre Baskerville', 'Merriweather', 'Source Serif 4', 'Source Serif Pro', 'Noto Serif', 'PT Serif', 'Charter', 'Publico', 'Mercury', 'IBM Plex Serif', 'Roboto Serif', 'Frank Ruhl Libre', 'Gelasio', 'Domine']],
	[{ kind: 'slab' }, ['Roboto Slab', 'Zilla Slab', 'Arvo', 'Bitter', 'Rockwell', 'Museo Slab', 'Clarendon', 'Archer', 'Sentinel', 'Josefin Slab', 'Rokkitt', 'Alfa Slab One']],
	[{ kind: 'mono' }, ['Geist Mono', 'JetBrains Mono', 'Fira Code', 'IBM Plex Mono', 'Roboto Mono', 'Inconsolata', 'Source Code Pro', 'Space Mono', 'DM Mono', 'Ubuntu Mono', 'Menlo', 'Monaco', 'Consolas', 'SF Mono', 'Courier', 'Courier New', 'Courier Prime', 'Berkeley Mono', 'Operator Mono']],
	[{ kind: 'script', display: true }, ['Pacifico', 'Caveat', 'Dancing Script', 'Lobster', 'Great Vibes', 'Satisfy', 'Permanent Marker', 'Shadows Into Light']]
]);

/** The traits of a face: from the table above, else read from its name and fallback stack. */
export function traitsOf(face: Pick<FontFace, 'family'> & { fallback?: string }): Traits {
	const known = KNOWN.get(familyKey(face.family));
	if (known) return known;
	const name = face.family.toLowerCase();
	const fallback = (face.fallback ?? '').toLowerCase();
	const display = /display|poster|headline|black|heavy|fat|ultra/.test(name) || undefined;
	const condensed = /condensed|compressed|narrow|cond\b|tight/.test(name) || undefined;
	if (/mono|code|courier|consol|typewriter/.test(name) || /monospace/.test(fallback)) return { kind: 'mono' };
	if (/script|hand|brush|signature/.test(name) || /cursive/.test(fallback)) return { kind: 'script', display: true };
	if (/slab/.test(name)) return { kind: 'slab', display, condensed };
	const build: Build | undefined = /round/.test(name)
		? 'rounded'
		: /grotesk|grotesque|gothic|neue|haas/.test(name)
			? 'grotesque'
			: /geometric|circular/.test(name)
				? 'geometric'
				: /garamond|caslon|jenson|old ?style/.test(name)
					? 'oldstyle'
					: /didot|bodoni|didone/.test(name)
						? 'didone'
						: undefined;
	const serif =
		/serif|garamond|caslon|didot|bodoni|roman|antiqua|times/.test(name.replace(/sans[ -]?serif/, '')) && !/\bsans\b/.test(name)
			? true
			: /(^|[\s,])serif/.test(fallback) && !/sans-serif/.test(fallback);
	return { kind: serif ? 'serif' : 'sans', build, condensed, display };
}

const SANS = 'ui-sans-serif, system-ui, sans-serif';
const SERIF = 'ui-serif, Georgia, serif';
const MONO = 'ui-monospace, SFMono-Regular, Menlo, monospace';

/** The fallback stack the presets use for a face of this kind. */
export function fallbackOf(traits: Traits): string {
	if (traits.kind === 'mono') return MONO;
	return traits.kind === 'serif' || traits.kind === 'slab' ? SERIF : SANS;
}

/** The character a system of these faces has, in the presets' four words. */
export function characterOf(heading: Traits, headingWeight: number): FontSystem['character'] {
	if (heading.display || (heading.condensed && heading.kind === 'sans') || headingWeight >= 800) return 'bold';
	if (heading.kind === 'serif' || heading.kind === 'slab') return 'premium';
	if (heading.build === 'rounded' || heading.kind === 'script') return 'friendly';
	return 'modern';
}

/** The brand's faces to measure presets against, with how heavy the heading is set. */
export type Wanted = { heading: Pick<FontFace, 'family' | 'fallback'>; body: Pick<FontFace, 'family' | 'fallback'>; headingWeight: number };

const near = (want: Traits, have: Traits) => want.kind === have.kind || (want.kind === 'slab' && have.kind === 'serif');

function faceScore(want: Traits, have: Traits, weight: number): number {
	if (!near(want, have)) return 0;
	let score = want.kind === have.kind ? 3 : 2;
	if (want.build && want.build === have.build) score += 2;
	if (Boolean(want.condensed) === Boolean(have.condensed)) score += 1;
	if (Boolean(want.display) === Boolean(have.display)) score += 0.5;
	return score * weight;
}

/** Words of the brand (its personality, values, keywords) folded for matching moods. */
const words = (texts: string[]) => new Set(texts.flatMap((text) => text.toLowerCase().split(/[^a-z]+/)).filter((word) => word.length > 2));

export type Closest = { preset: FontSystem; score: number; reason: string };

/**
 * The presets in order of closeness to the brand's faces: the heading counts most, then the body;
 * the same family as the brand's own scores highest; a preset whose moods the brand's own words
 * name gets a little more. Ties keep the presets' order.
 */
export function closestPresets(wanted: Wanted, brandWords: string[] = []): Closest[] {
	const heading = traitsOf(wanted.heading);
	const body = traitsOf(wanted.body);
	const vocabulary = words(brandWords);
	return FONT_SYSTEMS.map((preset, order) => {
		const said: string[] = [];
		let score = 0;
		for (const [role, want, traits, weight] of [
			['heading', wanted.heading, heading, 1.5],
			['body', wanted.body, body, 1]
		] as const) {
			const have = preset[role];
			if (familyKey(have.family) === familyKey(want.family)) {
				score += 10 * weight;
				said.push(`keeps ${want.family} for the ${role}`);
				continue;
			}
			const got = faceScore(traits, traitsOf(have), weight);
			score += got;
			said.push(
				got > 0
					? `${have.family} for the ${role} is ${describe(traitsOf(have))} like ${want.family}`
					: `${have.family} for the ${role}, the nearest the set has to ${want.family}`
			);
		}
		if (characterOf(heading, wanted.headingWeight) === preset.character) score += 1;
		const moods = preset.moods.filter((mood) => vocabulary.has(mood));
		score += moods.length * 0.75;
		if (moods.length) said.push(`its mood (${moods.join(', ')}) is in the brand's own words`);
		const reason = `${said.join('; ')}.`;
		return { preset, score, order, reason: reason.charAt(0).toUpperCase() + reason.slice(1) };
	})
		.sort((a, b) => b.score - a.score || a.order - b.order)
		.map(({ preset, score, reason }) => ({ preset, score, reason }));
}

const KIND_NAMES: Record<Kind, string> = { sans: 'sans', serif: 'serif', slab: 'slab serif', mono: 'monospace', script: 'script face' };

/** "a geometric sans", "an old-style serif". */
export function describe(traits: Traits): string {
	const build = traits.build === 'oldstyle' ? 'old-style' : traits.build;
	const words = [traits.condensed && traits.kind !== 'mono' ? 'narrow' : '', build ?? '', KIND_NAMES[traits.kind]].filter(Boolean).join(' ');
	return /^[aeiou]/.test(words) ? `an ${words}` : `a ${words}`;
}

/**
 * Faces on Google Fonts that stand in closely for common licensed ones: drawn on the same model
 * (Fira Sans was drawn from FF Meta's ideas, Tinos is metric-compatible with Times New Roman) or
 * with the same build, proportions and feel. A brand whose own face cannot load is offered these
 * before any preset, because they change the least.
 */
const STAND_INS: [string, string[]][] = [
	['Inter', ['Helvetica', 'Helvetica Neue', 'Neue Haas Grotesk', 'Neue Haas Unica', 'Arial', 'Akzidenz-Grotesk', 'Univers', 'Aktiv Grotesk', 'Suisse Intl', 'Söhne', 'Graphik', 'Neue Montreal', 'SF Pro', 'SF Pro Text', 'SF Pro Display', 'San Francisco', 'Untitled Sans', 'GT America', 'Haas Grotesk']],
	['Jost', ['Futura', 'Futura PT', 'Futura Std']],
	['Montserrat', ['Gotham', 'Proxima Nova', 'Gotham Rounded']],
	['Nunito Sans', ['Avenir', 'Avenir Next', 'Avenir LT Std']],
	['DM Sans', ['Circular', 'Circular Std', 'Gilroy', 'Euclid Circular A', 'Euclid Circular B', 'Cera Pro', 'Brown', 'TT Norms', 'TT Norms Pro', 'GT Walsheim', 'Product Sans', 'Google Sans', 'Apercu']],
	['Fira Sans', ['FF Meta', 'Meta', 'Meta Pro', 'FF Meta Pro']],
	['Source Sans 3', ['Frutiger', 'Myriad', 'Myriad Pro', 'Whitney', 'Freight Sans']],
	['Lato', ['Gill Sans', 'Gill Sans MT']],
	['Open Sans', ['Segoe UI', 'Calibri', 'Verdana', 'Tahoma']],
	['Barlow', ['DIN', 'DIN Next', 'DIN Pro', 'DIN 2014', 'FF DIN']],
	['Anton', ['Knockout', 'Tungsten', 'Druk', 'Alternate Gothic', 'Impact']],
	['EB Garamond', ['Garamond', 'Adobe Garamond Pro', 'Sabon', 'Bembo']],
	['Crimson Pro', ['Minion Pro', 'Minion']],
	['Libre Caslon Text', ['Caslon', 'Adobe Caslon Pro', 'Big Caslon']],
	['Tinos', ['Times', 'Times New Roman']],
	['Gelasio', ['Georgia']],
	['Libre Baskerville', ['Baskerville']],
	['Bodoni Moda', ['Didot', 'Bodoni', 'Bodoni 72']],
	['Playfair Display', ['Canela', 'GT Super', 'Ogg', 'Saol']],
	['Newsreader', ['Tiempos', 'Tiempos Text', 'Tiempos Headline', 'Lyon', 'Lyon Text', 'Publico', 'Freight Text', 'Freight Display']],
	['Source Serif 4', ['Mercury', 'Charter']],
	['Fraunces', ['Recoleta', 'Cooper', 'Cooper Black']],
	['Roboto Slab', ['Rockwell', 'Clarendon', 'Archer', 'Sentinel', 'Museo Slab']],
	['Nunito', ['VAG Rounded', 'Arial Rounded MT', 'Arial Rounded MT Bold']],
	['JetBrains Mono', ['Menlo', 'Monaco', 'Consolas', 'SF Mono', 'Berkeley Mono', 'Operator Mono']],
	['Courier Prime', ['Courier', 'Courier New']]
];
const STAND_IN = new Map(STAND_INS.flatMap(([google, faces]) => faces.map((face) => [familyKey(face), google] as const)));

/** The Google face for a build, when the name is not in the table. */
function byTraits(traits: Traits): string {
	if (traits.kind === 'mono') return 'JetBrains Mono';
	if (traits.kind === 'script') return 'Caveat';
	if (traits.kind === 'slab') return 'Roboto Slab';
	if (traits.kind === 'serif')
		return traits.build === 'didone' ? 'Bodoni Moda' : traits.build === 'oldstyle' ? 'EB Garamond' : 'Source Serif 4';
	if (traits.display && traits.condensed) return 'Anton';
	if (traits.condensed) return 'Barlow Condensed';
	const builds: Record<string, string> = { geometric: 'DM Sans', humanist: 'Source Sans 3', rounded: 'Nunito' };
	return builds[traits.build ?? ''] ?? 'Inter';
}

/**
 * The Google Fonts face closest to one that cannot load, and whether it is a known stand-in for
 * that very face (`known`) or only one of the same build.
 */
export function standInFor(face: Pick<FontFace, 'family'> & { fallback?: string }): { family: string; known: boolean } {
	const known = STAND_IN.get(familyKey(face.family));
	return known ? { family: known, known: true } : { family: byTraits(traitsOf(face)), known: false };
}
