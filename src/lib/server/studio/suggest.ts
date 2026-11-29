import { clampChroma, converter, differenceEuclidean, formatHex, parse } from 'culori';
import type { Brand } from '#lib/brand-json.ts';
import type { ColorRecipe, Draft, FontSystem, Imagery, OptionStep, Voice } from '#lib/brand.ts';
import type { Source } from '#lib/intake.ts';
import { FONT_SYSTEMS, MOTIONS, ROUNDNESS, SURFACES } from '#lib/presets.ts';

/**
 * "Suggest three" in the studio, without a model. For the steps that pick from the fixed sets
 * (fonts, roundness, surface, motion) and for colours (around a brand colour the person picks),
 * this works out which three options to propose and why, from the words the brand already has:
 * the values and their keywords, the personality, and what its own material shows. It only
 * writes the input of a `propose_*` tool; the studio then calls that tool like a model would, so
 * the order rules and every other part of the app see an ordinary proposal.
 *
 * Voice and imagery are written, not picked, so they need the agent; or the person writes one by
 * hand (`written`), which is proposed and picked in one go.
 */

/** A tool call for the studio to make, in the shape `/studio/api/act` takes. */
export type Call = { tool: string; input: Record<string, unknown> };

export type Suggestion = {
	/** The calls to make, in order. */
	calls: Call[];
	/** What the suggestion was based on, in a line for the person. */
	note: string;
};

/** A brand colour seen in the material, offered as a starting point for the colour step. */
export type ColorHint = { hex: string; where: string };

/** What the colour step can start from: colours of the brand's material, and the competitors' colours to keep in view. */
export type ColorHints = {
	anchors: ColorHint[];
	competitors: { name: string; colors: string[] }[];
	/** The colour the brand has decided on, if any. */
	current?: string;
};

// ------------------------------------------------------------------ the brand's words

/** One word the brand uses about itself, and where it said so. */
export type Cue = { word: string; from: string };

const tidy = (text: string) =>
	text
		.toLowerCase()
		.split(/[^a-zÀ-ɏ-]+/)
		.map((word) => word.replace(/^-+|-+$/g, ''))
		.filter((word) => word.length >= 3);

/** The words the brand uses about itself: value names and keywords first, then the personality. */
export function cuesOf(draft: Draft): Cue[] {
	const cues: Cue[] = [];
	const seen = new Set<string>();
	const add = (text: string, from: string) => {
		for (const word of tidy(text))
			if (!seen.has(word)) {
				seen.add(word);
				cues.push({ word, from });
			}
	};
	for (const value of draft.chosen.values ?? []) {
		add(value.value, `the value ${value.value}`);
		for (const keyword of value.keywords) add(keyword, `the value ${value.value}`);
	}
	for (const word of draft.strategy.personality ?? []) add(word, 'the personality');
	return cues;
}

/**
 * Families of words that mean roughly the same for the look of a brand. A cue belongs to a family
 * if it is one of its words or shares a stem with one ("approach" and "approachable").
 */
const FAMILIES: Record<string, string[]> = {
	warm: ['warm', 'human', 'cosy', 'cozy', 'caring', 'heart', 'homely', 'hospitable', 'generous', 'craft', 'handmade', 'artisan', 'natural', 'organic', 'honest', 'down-to-earth', 'earthy'],
	friendly: ['friendly', 'approachable', 'open', 'welcoming', 'kind', 'helpful', 'easy', 'accessible', 'inclusive', 'neighbourly', 'community', 'personal'],
	playful: ['playful', 'fun', 'joy', 'joyful', 'cheerful', 'witty', 'humour', 'humor', 'humoured', 'dry-humoured', 'curious', 'surprising', 'cheeky'],
	calm: ['calm', 'quiet', 'gentle', 'peaceful', 'patient', 'slow', 'unhurried', 'mindful', 'soft', 'balanced', 'considered', 'modest'],
	clear: ['clear', 'simple', 'plain', 'transparent', 'direct', 'understandable', 'unfussy', 'straightforward', 'sensible', 'no-nonsense'],
	precise: ['precise', 'exact', 'accurate', 'rigorous', 'technical', 'engineering', 'systematic', 'documented', 'maintained', 'measured', 'consistent', 'neutral'],
	minimal: ['minimal', 'reduced', 'essential', 'clean', 'focused', 'restrained', 'economical', 'thrifty', 'lean'],
	modern: ['modern', 'contemporary', 'new', 'fresh', 'digital', 'future', 'innovative', 'forward', 'current'],
	confident: ['confident', 'strong', 'ambitious', 'determined', 'decisive', 'assertive', 'self-assured', 'capable', 'competent'],
	bold: ['bold', 'loud', 'daring', 'brave', 'rebellious', 'punchy', 'fearless', 'radical', 'disruptive', 'impactful', 'heavy'],
	sturdy: ['sturdy', 'solid', 'durable', 'robust', 'tough', 'reliable', 'dependable', 'resourceful', 'practical'],
	editorial: ['editorial', 'story', 'storytelling', 'writing', 'journal', 'thoughtful', 'literary', 'knowledge', 'heritage', 'tradition', 'traditional', 'slow'],
	elegant: ['elegant', 'luxury', 'luxurious', 'refined', 'exclusive', 'graceful', 'premium', 'timeless', 'classic', 'sophisticated', 'dramatic'],
	professional: ['professional', 'trust', 'trustworthy', 'serious', 'expert', 'responsible', 'credible'],
	creative: ['creative', 'distinctive', 'original', 'expressive', 'artistic', 'imaginative', 'unique', 'unconventional', 'design-led'],
	lively: ['lively', 'energetic', 'dynamic', 'vibrant', 'active', 'spirited', 'young'],
	efficient: ['efficient', 'fast', 'quick', 'responsive', 'pragmatic', 'productive', 'swift', 'speedy']
};

const stem = (word: string) => word.replace(/(ability|ible|able|ness|ful|ing|ive|ed|ly|s)$/, '');

/** Whether a word belongs to a family. */
function inFamily(word: string, family: string): boolean {
	const words = FAMILIES[family] ?? [family];
	if (words.includes(word) || word === family) return true;
	const own = stem(word);
	return own.length >= 4 && words.some((entry) => stem(entry) === own);
}

/** The cues that belong to any of the families. */
const matching = (cues: Cue[], families: string[]) => cues.filter((cue) => families.some((family) => inFamily(cue.word, family)));

/** The first letter in lower case, to run a note on after a colon. */
const lower = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

const list = (items: string[]) =>
	items.length <= 1 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;

/** "warm and handmade (the value Craft)": the matched words and where the brand said them. */
function answered(cues: Cue[]): string {
	const words = [...new Set(cues.map((cue) => cue.word))].slice(0, 4);
	const from = [...new Set(cues.map((cue) => cue.from))].slice(0, 3);
	return `${list(words)} (${list(from)})`;
}

/** Says, once per suggestion, that there was nothing to go by. */
const NO_WORDS = 'No values or personality are recorded yet, so this is picked for its own character';

// ------------------------------------------------------------------ fonts

/** What the moods and characters of the font presets mean, in the families above. */
const TERM: Record<string, string[]> = {
	modern: ['modern'],
	minimal: ['minimal', 'clear'],
	friendly: ['friendly', 'warm'],
	professional: ['professional', 'precise'],
	confident: ['confident', 'sturdy'],
	neutral: ['precise', 'clear'],
	systematic: ['precise', 'efficient'],
	contemporary: ['modern'],
	refined: ['elegant'],
	'design-led': ['creative'],
	sophisticated: ['elegant'],
	editorial: ['editorial'],
	approachable: ['friendly'],
	warm: ['warm'],
	elegant: ['elegant'],
	dramatic: ['elegant', 'bold'],
	classic: ['elegant', 'editorial'],
	calm: ['calm'],
	clear: ['clear'],
	playful: ['playful'],
	creative: ['creative', 'playful'],
	distinctive: ['creative'],
	bold: ['bold'],
	impactful: ['bold', 'confident'],
	premium: ['elegant']
};

type Scored = { preset: FontSystem; score: number; cues: Cue[]; seen: string[] };

/** How well a font system answers the brand's words, and which faces of it the material already uses. */
function scoreFonts(preset: FontSystem, cues: Cue[], families: string[]): Scored {
	const byMood = matching(cues, preset.moods.flatMap((mood) => TERM[mood] ?? [mood]));
	const byCharacter = matching(cues, TERM[preset.character] ?? [preset.character]);
	const own = [preset.heading.family, preset.body.family].filter((family) => families.includes(family.toLowerCase()));
	const matched = [...new Map([...byMood, ...byCharacter].map((cue) => [cue.word, cue])).values()];
	return { preset, score: byMood.length + byCharacter.length * 0.5 + own.length * 3, cues: matched, seen: [...new Set(own)] };
}

/**
 * Three font systems: the one that answers the brand's words best, then the best of a different
 * character, then the best of a third, so the three differ at a glance. The current decision is
 * left out when there is enough to choose from, since "change" asks for something else.
 */
export function suggestFonts(draft: Draft, seenFamilies: string[] = []): Suggestion {
	const cues = cuesOf(draft);
	const families = seenFamilies.map((family) => family.toLowerCase());
	const current = draft.chosen.fonts?.id;
	const scored = FONT_SYSTEMS.filter((preset) => preset.id !== current)
		.map((preset) => scoreFonts(preset, cues, families))
		// Stable: equal scores keep the order of the set.
		.sort((a, b) => b.score - a.score);
	const picked: Scored[] = [];
	for (const entry of scored) {
		if (picked.length === 3) break;
		// A system whose faces the brand already uses is always welcome; otherwise one per character.
		if (!entry.seen.length && picked.some((other) => other.preset.character === entry.preset.character)) continue;
		picked.push(entry);
	}
	for (const entry of scored) if (picked.length < 3 && !picked.includes(entry)) picked.push(entry);

	const options = picked.map(({ preset, cues: hit, seen }, i) => {
		const faces = preset.heading.family === preset.body.family ? preset.heading.family : `${preset.heading.family} over ${preset.body.family}`;
		const parts: string[] = [];
		if (seen.length) parts.push(`${list(seen)} ${seen.length === 1 ? 'is' : 'are'} already in your material.`);
		// The same words for every option would say nothing about the choice: after A, a system that
		// answers no new word is told by how it differs.
		const lead = picked[0].cues.map((cue) => cue.word);
		const fresh = hit.filter((cue) => !lead.includes(cue.word));
		if (hit.length && i > 0 && !fresh.length)
			parts.push(`${faces}: ${preset.moods.join(', ')}, the same words in a ${preset.character} hand: ${lower(preset.note)}`);
		else if (hit.length) parts.push(`${faces}: ${preset.moods.join(', ')}, which answers ${answered(i > 0 ? fresh : hit)}.`);
		else if (seen.length) parts.push(`${faces}: ${lower(preset.note)}`);
		else if (!cues.length) parts.push(`${NO_WORDS}: ${faces}, ${lower(preset.note)}`);
		else parts.push(`${faces}, a ${preset.character} contrast to the others to compare with: ${lower(preset.note)}`);
		return { label: 'ABC'[i], id: preset.id, reason: parts.join(' ') };
	});
	return {
		calls: [{ tool: 'propose_fonts', input: { options } }],
		note: cues.length
			? `Matched the moods of the thirteen font systems against ${cues.length} words of the brand, one per character.`
			: 'There are no values or personality to match against yet, so these are three different characters.'
	};
}

// ------------------------------------------------------------------ roundness

const SOFT = ['friendly', 'playful', 'warm', 'calm'];
const HARD = ['precise', 'professional', 'minimal', 'editorial', 'sturdy', 'elegant'];

/** The radius of a roundness step in px. */
const radiusPx = (radius: string) => parseFloat(radius) * (radius.trim().endsWith('px') ? 1 : 16) || 0;

/** The roundness the brand already shows: its decision, or what adoption read and put on the table. */
function shownRoundness(draft: Draft): number | undefined {
	const chosen = draft.chosen.roundness;
	if (chosen) return radiusPx(chosen.radius);
	const read = draft.options.roundness?.find((option) => option.origin?.from === 'captured');
	return read ? radiusPx(read.value.radius) : undefined;
}

/**
 * Three radius steps: the one the words lean to (or the one nearest what the brand shows), and
 * two more that are as far apart as five steps allow, because neighbouring steps look alike.
 */
export function suggestRoundness(draft: Draft): Suggestion {
	const cues = cuesOf(draft);
	const soft = matching(cues, SOFT);
	const hard = matching(cues, HARD);
	const character = draft.chosen.fonts?.character;
	const lean = soft.length - hard.length + (character === 'friendly' ? 1 : character === 'premium' ? -0.5 : 0);
	const shown = shownRoundness(draft);
	const target =
		shown !== undefined
			? ROUNDNESS.reduce((best, preset, i) => (Math.abs(radiusPx(preset.radius) - shown) < Math.abs(radiusPx(ROUNDNESS[best].radius) - shown) ? i : best), 0)
			: Math.min(4, Math.max(0, 2 + Math.round(Math.max(-2, Math.min(2, lean)))));

	// The two others: the pair that keeps the three furthest apart (the smallest gap first, then the span), the nearer to the target on a tie.
	let best: [number, number] = [0, 4];
	let bestScore = -Infinity;
	for (let a = 0; a < ROUNDNESS.length; a++)
		for (let b = a + 1; b < ROUNDNESS.length; b++) {
			if (a === target || b === target) continue;
			const three = [target, a, b].sort((x, y) => x - y);
			const gap = Math.min(three[1] - three[0], three[2] - three[1]);
			const score = gap * 10 + (three[2] - three[0]) - (Math.abs(a - target) + Math.abs(b - target)) * 0.1;
			if (score > bestScore) [best, bestScore] = [[a, b], score];
		}

	const why = (i: number) => {
		const preset = ROUNDNESS[i];
		const towards = radiusPx(preset.radius) > radiusPx(ROUNDNESS[target].radius) ? soft : hard;
		if (i === target) {
			if (shown !== undefined) return `The step nearest the ${Math.round(shown)} px corners your brand already shows. ${preset.note}`;
			const hit = lean > 0 ? soft : lean < 0 ? hard : [];
			return hit.length ? `${preset.note} It answers ${answered(hit)}.` : cues.length ? `${preset.note} The brand's words lean neither way, so the middle holds.` : `${NO_WORDS}. ${preset.note}`;
		}
		return towards.length
			? `${preset.note} Worth seeing if ${answered(towards)} should lead.`
			: `${preset.note} Far enough from A to tell apart at a glance.`;
	};
	const options = [target, ...best].map((i, n) => ({ label: 'ABC'[n], id: ROUNDNESS[i].id, reason: why(i) }));
	return {
		calls: [{ tool: 'propose_roundness', input: { options } }],
		note: shown !== undefined ? 'Started from the corners the brand already shows.' : 'Weighed the soft and the strict words of the brand.'
	};
}

// ------------------------------------------------------------------ surface and motion

/** Which families speak for each preset of a set where every preset is proposed and only the order is a choice. */
const SURFACE_FAMILIES: Record<string, string[]> = {
	flat: ['precise', 'minimal', 'clear', 'calm', 'professional'],
	soft: ['warm', 'friendly', 'elegant', 'calm'],
	bold: ['bold', 'playful', 'creative', 'confident', 'sturdy']
};

const MOTION_FAMILIES: Record<string, string[]> = {
	calm: ['calm', 'elegant', 'editorial', 'warm'],
	brisk: ['efficient', 'precise', 'clear', 'professional', 'sturdy'],
	expressive: ['playful', 'lively', 'creative', 'bold']
};

/** All three presets, the one the words speak for most as A. */
function ranked(
	tool: string,
	presets: { id: string; note: string }[],
	families: Record<string, string[]>,
	cues: Cue[],
	fallback: string,
	shown?: string
): Suggestion {
	const scored = presets
		.map((preset, i) => ({ preset, i, hit: matching(cues, families[preset.id] ?? []) }))
		.map((entry) => ({ ...entry, score: entry.hit.length + (entry.preset.id === shown ? 2 : 0) + (entry.preset.id === fallback ? 0.1 : 0) }))
		.sort((a, b) => b.score - a.score || a.i - b.i);
	const options = scored.map(({ preset, hit }, n) => ({
		label: 'ABC'[n],
		id: preset.id,
		reason:
			preset.id === shown
				? `Nearest to what your brand shows today. ${preset.note}`
				: hit.length
					? `${preset.note} It answers ${answered(hit)}.`
					: cues.length
						? `${preset.note} Nothing in the brand's words asks for it, so it is here to compare.`
						: `${NO_WORDS}. ${preset.note}`
	}));
	return { calls: [{ tool, input: { options } }], note: 'All three styles, the one the brand\'s words speak for most as A.' };
}

/** The surface preset closest to a measured surface: thick lines are bold, any shadow is soft, else flat. */
function nearestSurface(draft: Draft): string | undefined {
	const surface = draft.chosen.surface ?? draft.options.surface?.find((option) => option.origin?.from === 'captured')?.value;
	if (!surface || SURFACES.some((preset) => preset.id === surface.id)) return undefined;
	if (parseFloat(surface.borderWidth) >= 2) return 'bold';
	return Object.values(surface.shadow).some((shadow) => shadow !== 'none' && !/^0 0 #0000$/.test(shadow.trim())) ? 'soft' : 'flat';
}

/** The motion preset closest in duration to a measured motion. */
function nearestMotion(draft: Draft): string | undefined {
	const motion = draft.chosen.motion ?? draft.options.motion?.find((option) => option.origin?.from === 'captured')?.value;
	if (!motion || MOTIONS.some((preset) => preset.id === motion.id)) return undefined;
	const ms = parseFloat(motion.duration) * (/\ds$/.test(motion.duration.trim()) ? 1000 : 1);
	if (!Number.isFinite(ms)) return undefined;
	return MOTIONS.reduce((best, preset) => (Math.abs(parseFloat(preset.duration) - ms) < Math.abs(parseFloat(best.duration) - ms) ? preset : best)).id;
}

export const suggestSurface = (draft: Draft): Suggestion =>
	ranked('propose_surface', SURFACES, SURFACE_FAMILIES, cuesOf(draft), 'soft', nearestSurface(draft));

export const suggestMotion = (draft: Draft): Suggestion =>
	ranked('propose_motion', MOTIONS, MOTION_FAMILIES, cuesOf(draft), 'brisk', nearestMotion(draft));

// ------------------------------------------------------------------ colours

const toOklch = converter('oklch');
const toLab = converter('oklab');
const distance = differenceEuclidean('oklab');

/** Below this chroma a colour is a grey and has no hue to speak of (as in `palette.ts`). */
const GREY = 0.02;

const HUES: [number, string][] = [
	[20, 'red'],
	[45, 'rust'],
	[70, 'orange'],
	[95, 'amber'],
	[115, 'olive'],
	[145, 'green'],
	[175, 'teal'],
	[210, 'cyan'],
	[250, 'blue'],
	[285, 'indigo'],
	[320, 'violet'],
	[350, 'magenta']
];

/** A plain word for the hue of a colour. */
export function hueName(hex: string): string {
	const color = toOklch(parse(hex));
	if (!color || (color.c ?? 0) < GREY) {
		const l = color?.l ?? 0.5;
		return l > 0.9 ? 'white' : l < 0.25 ? 'black' : 'grey';
	}
	const h = color.h ?? 0;
	// Bright colours around this hue are yellow to the eye; dark ones olive or amber.
	if (h >= 85 && h <= 125 && color.l >= 0.8) return 'yellow';
	return HUES.reduce((best, entry) => (hueGap(entry[0], h) < hueGap(best[0], h) ? entry : best))[1];
}

const hueGap = (a: number, b: number) => {
	const d = Math.abs(a - b) % 360;
	return d > 180 ? 360 - d : d;
};

/** The colour as an upper-case hex value, or `undefined` if it is none. */
export function hexOf(value: string): string | undefined {
	const color = parse(value.trim());
	return color ? formatHex(color).toUpperCase() : undefined;
}

/** The colours a competitor line names: hex values and colour words ("signal red, white" gives red and white). */
export function colorsIn(text: string): string[] {
	const found: string[] = [];
	for (const match of text.match(/#[0-9a-f]{6}\b|#[0-9a-f]{3}\b/gi) ?? []) found.push(match.toUpperCase());
	const words = text.toLowerCase().replace(/#[0-9a-f]+/gi, ' ').split(/[^a-z]+/).filter(Boolean);
	for (let i = 0; i < words.length; i++) {
		const pair = i + 1 < words.length ? hexOf(words[i] + words[i + 1]) : undefined;
		if (pair && words[i] !== words[i + 1]) {
			found.push(pair);
			i++;
			continue;
		}
		const one = hexOf(words[i]);
		if (one) found.push(one);
	}
	return [...new Set(found.map((hex) => hex.toUpperCase()))];
}

/** The hue of a colour in degrees, or `undefined` for a grey. */
function hueOf(hex: string): number | undefined {
	const color = toOklch(parse(hex));
	return color && (color.c ?? 0) >= 0.04 ? (color.h ?? 0) : undefined;
}

/** The anchor turned around the hue circle by `by` degrees, lightness and strength kept, inside sRGB. */
function turned(hex: string, by: number): string {
	const color = toOklch(parse(hex))!;
	const moved = clampChroma({ mode: 'oklch', l: color.l, c: color.c ?? 0, h: ((color.h ?? 0) + by + 360) % 360 }, 'oklch');
	return formatHex(moved).toUpperCase();
}

const HARMONY: [ColorRecipe['harmony'], string[]][] = [
	['triadic', ['playful', 'creative']],
	['complementary', ['bold', 'lively', 'confident']],
	['monochrome', ['calm', 'minimal', 'elegant', 'precise']]
];

/** The grey temperature the brand's background or words ask for. */
function neutralOf(cues: Cue[], background?: string): { neutral: ColorRecipe['neutral']; why: string } {
	const bg = background ? toOklch(parse(background)) : undefined;
	if (bg && (bg.c ?? 0) > 0.008) {
		const h = bg.h ?? 0;
		if (h >= 30 && h <= 120) return { neutral: 'warm', why: `warm greys, like the ${background!.toUpperCase()} background of your material` };
		if (h >= 180 && h <= 290) return { neutral: 'cool', why: `cool greys, like the ${background!.toUpperCase()} background of your material` };
	}
	const warm = matching(cues, ['warm', 'friendly', 'editorial']);
	const cool = matching(cues, ['precise', 'modern', 'professional', 'efficient']);
	if (warm.length > cool.length) return { neutral: 'warm', why: `warm greys for ${answered(warm)}` };
	if (cool.length > warm.length) return { neutral: 'cool', why: `cool greys for ${answered(cool)}` };
	return { neutral: 'neutral', why: 'greys with a faint tint of the brand colour' };
}

/**
 * Three palettes around the brand colour the person picked: that colour itself, a neighbour on
 * the hue circle and a counterpoint. `propose_colors` needs one close to the category, one
 * between and one apart, so they are placed by how far their hue lies from the competitors'
 * colours in the strategy; without any, by how far they move from the colour picked. A grey has
 * no hue to turn, so its three options differ in the temperature of the greys instead.
 */
export function suggestColors(draft: Draft, anchor: string, background?: string): Suggestion {
	const hex = hexOf(anchor);
	if (!hex) throw new Error(`"${anchor}" is not a colour. Give a hex value such as #2F6FED.`);
	const cues = cuesOf(draft);
	const { neutral, why } = neutralOf(cues, background);
	const harmonyHit = HARMONY.map(([harmony, families]) => ({ harmony, hit: matching(cues, families) })).sort((a, b) => b.hit.length - a.hit.length)[0];
	const harmony: ColorRecipe['harmony'] = harmonyHit.hit.length ? harmonyHit.harmony : 'analogous';
	const harmonyWhy = harmonyHit.hit.length ? `${harmony} for ${answered(harmonyHit.hit)}` : `${harmony}, a little variety without noise`;
	const name = hueName(hex);

	const color = toOklch(parse(hex))!;
	if ((color.c ?? 0) < GREY) {
		const temps: ColorRecipe['neutral'][] = ['neutral', 'warm', 'cool'];
		const options = temps.map((temp, i) => ({
			label: 'ABC'[i],
			title: `${temp === 'neutral' ? 'Pure' : temp[0].toUpperCase() + temp.slice(1)} ${name}`,
			reason: `Your ${name} ${hex} has no hue, so the whole theme is greyscale; this one has ${temp === 'neutral' ? 'untinted' : temp} greys. A greyscale brand sits ${['close to', 'between', 'apart from'][i]} the category by its greys alone.`,
			anchor: hex,
			harmony: 'monochrome',
			neutral: temp,
			distance: (['close', 'between', 'apart'] as const)[i]
		}));
		return {
			calls: [{ tool: 'propose_colors', input: { options } }],
			note: `${hex} is a ${name}: a greyscale theme. Pick a colour with some hue for a brand colour that carries.`
		};
	}

	const candidates = [
		{ anchor: hex, title: `Your ${name}`, move: 0, harmony, what: `${hex} as you picked it, ${harmonyWhy}` },
		{ anchor: turned(hex, 35), title: '', move: 35, harmony: 'analogous' as const, what: 'a neighbour of your colour, the same strength turned a little round the hue circle, analogous' },
		{ anchor: turned(hex, 160), title: '', move: 160, harmony: 'complementary' as const, what: 'a counterpoint to your colour from the far side of the hue circle, with your colour kept in the charts as its complement' }
	].map((entry) => ({ ...entry, title: entry.title || `${hueName(entry.anchor)[0].toUpperCase()}${hueName(entry.anchor).slice(1)} ${entry.move === 35 ? 'neighbour' : 'counterpoint'}` }));

	const rivals = (draft.strategy.competitors ?? []).flatMap((competitor) =>
		colorsIn(competitor.colors)
			.map((rival) => ({ name: competitor.name, hex: rival, hue: hueOf(rival) }))
			.filter((rival): rival is { name: string; hex: string; hue: number } => rival.hue !== undefined)
	);
	const placed = candidates.map((entry) => {
		if (!rivals.length) return { ...entry, gap: entry.move, nearest: undefined };
		const hue = hueOf(entry.anchor) ?? 0;
		const nearest = rivals.reduce((best, rival) => (hueGap(rival.hue, hue) < hueGap(best.hue, hue) ? rival : best));
		return { ...entry, gap: hueGap(nearest.hue, hue), nearest };
	});
	const order = [...placed].sort((a, b) => a.gap - b.gap);
	const DISTANCES = ['close', 'between', 'apart'] as const;
	const PLACE = { close: 'close to the category', between: 'between', apart: 'apart from the category' };

	const options = placed.map((entry, i) => {
		const place = DISTANCES[order.indexOf(entry)];
		const against = entry.nearest
			? `Its hue is ${Math.round(entry.gap)}° from ${entry.nearest.name} (${entry.nearest.hex}), the nearest competitor colour: ${PLACE[place]}.`
			: `No competitor colours are recorded, so it is placed by how far it moves from your colour: ${PLACE[place]}.`;
		return {
			label: 'ABC'[i],
			title: entry.title,
			reason: `${entry.what[0].toUpperCase()}${entry.what.slice(1)}, with ${why}. ${against}`,
			anchor: entry.anchor,
			harmony: entry.harmony,
			neutral,
			distance: place
		};
	});
	return {
		calls: [{ tool: 'propose_colors', input: { options } }],
		note: rivals.length
			? `Placed against ${new Set(rivals.map((rival) => rival.name)).size} competitors' colours from the strategy.`
			: 'The strategy names no competitor colours, so the three are placed by how far they move from your colour.'
	};
}

/** Colours a little apart in OKLab are the same colour seen twice. */
const SAME = 0.05;

/**
 * Where the colour step can start: the chromatic colours of the brand's material (most used
 * first; backgrounds and text greys left out), the competitors' colours, and the decision so far.
 */
export function colorHints(draft: Draft, sources: Source[], captured?: { brand: Brand; source: Source }): ColorHints {
	const found: (ColorHint & { weight: number })[] = [];
	for (const entry of captured?.brand.colors ?? []) {
		if (['background', 'surface', 'text', 'border', 'muted'].includes(entry.role)) continue;
		const hex = hexOf(entry.value.hex);
		if (hex) found.push({ hex, where: `${entry.role} on ${captured!.source.name}`, weight: 2 + entry.value.share });
	}
	for (const source of sources)
		for (const seen of source.extract?.colors ?? []) {
			const hex = hexOf(seen.hex);
			if (hex) found.push({ hex, where: `${seen.name ? `${seen.name}, ` : ''}${seen.where} in ${source.name}`, weight: 1 + seen.share });
		}
	const anchors: ColorHint[] = [];
	for (const hint of found.sort((a, b) => b.weight - a.weight)) {
		const color = toOklch(parse(hint.hex));
		if (!color || (color.c ?? 0) < 0.04) continue;
		if (anchors.some((other) => distance(toLab(parse(other.hex))!, toLab(parse(hint.hex))!) < SAME)) continue;
		anchors.push({ hex: hint.hex, where: hint.where });
		if (anchors.length === 6) break;
	}
	return {
		anchors,
		competitors: (draft.strategy.competitors ?? [])
			.map((competitor) => ({ name: competitor.name, colors: colorsIn(competitor.colors) }))
			.filter((competitor) => competitor.colors.length),
		current: draft.chosen.colors?.recipe.anchor ? hexOf(draft.chosen.colors.recipe.anchor) : undefined
	};
}

/** The background of the brand's own material, for the grey temperature. */
export function backgroundOf(captured?: { brand: Brand }): string | undefined {
	return captured?.brand.colors.find((entry) => entry.role === 'background')?.value.hex;
}

// ------------------------------------------------------------------ written by hand

/** Kept the same as `OWN_REASON` in `components/studio/steps/describe.ts`, which shows such a decision as the person's own. */
const OWN_REASON = 'Written by the person in the studio.';

/**
 * A voice or an imagery style the person wrote. The propose tools take exactly three options, so
 * it goes on the table as all three and is picked as A straight away: what the person wrote is
 * the decision, and the other two are gone with the pick.
 */
export function written(step: 'voice' | 'imagery', value: Voice | Imagery, title?: string): Suggestion {
	const name = title?.trim() || (step === 'voice' ? 'Our own voice' : 'Our own imagery');
	const options = ['A', 'B', 'C'].map((label) => ({ label, title: name, reason: OWN_REASON, ...value }));
	return {
		calls: [
			{ tool: `propose_${step}`, input: { options } },
			{ tool: 'choose', input: { step, label: 'A' } }
		],
		note: `Recorded what you wrote as the ${step === 'voice' ? 'voice' : 'imagery'}.`
	};
}

/**
 * Marks a decision the person wrote as theirs (`from: 'person'`), so the kit, `brand.json` and the
 * Claude Design export say "stated by the team" and not "proposed". The propose tools cannot carry
 * an origin, so this runs after `written`'s calls; it only marks a decision that is still the one
 * written (its reason is `OWN_REASON`), and says whether it did.
 */
export function markOwn(draft: Draft, step: 'voice' | 'imagery'): boolean {
	if (draft.chosen[step] === undefined || draft.reasons[step]?.reason !== OWN_REASON) return false;
	draft.origins = { ...draft.origins, [step]: { from: 'person', sources: [], confidence: 1, note: 'Written in the studio.' } };
	return true;
}

// ------------------------------------------------------------------ brands in another language

/** Whether the brand's words are in a language other than English (`draft.language`; left out is English). */
export const foreign = (draft: Draft) => Boolean(draft.language?.trim()) && !/^en\b/i.test(draft.language!.trim());

/**
 * The draft to suggest from for a brand in another language. The word families above are English,
 * so a German value matches only where a word happens to be the same in both languages: the
 * suggestion goes by the options' own characters instead (and still by what the material shows).
 */
export function wordless(draft: Draft): Draft {
	return { ...draft, chosen: { ...draft.chosen, values: undefined }, strategy: { ...draft.strategy, personality: undefined } };
}

const hasShadow = (shadow: string) => shadow.trim() !== 'none' && !/^0 0 #0000$/.test(shadow.trim());

/**
 * A suggestion for a brand in another language, told in neutral facts only: the titles and reasons
 * end up in its kit and PDF, where English sentences ("Short and direct. It answers …") do not
 * belong. Each option keeps a plain description of itself (faces, radius, line and shadow,
 * duration and curve, colour) and claims nothing about the brand's values.
 */
export function plain(suggestion: Suggestion): Suggestion {
	const calls = suggestion.calls.map((call) => {
		const options = (call.input.options as Record<string, unknown>[] | undefined)?.map((option) => {
			const id = String(option.id ?? '');
			switch (call.tool) {
				case 'propose_fonts': {
					const preset = FONT_SYSTEMS.find((entry) => entry.id === id)!;
					const faces = [...new Set([preset.heading.family, preset.body.family, preset.mono.family])];
					return { ...option, title: faces.slice(0, 2).join(' / '), reason: faces.join(' · ') };
				}
				case 'propose_roundness': {
					const preset = ROUNDNESS.find((entry) => entry.id === id)!;
					return { ...option, title: preset.radius, reason: `${preset.radius} · ${Math.round(radiusPx(preset.radius))} px` };
				}
				case 'propose_surface': {
					const preset = SURFACES.find((entry) => entry.id === id)!;
					const shadow = hasShadow(preset.shadow.md);
					return { ...option, title: `${preset.borderWidth}${shadow ? ' + shadow' : ''}`, reason: `border ${preset.borderWidth}; box-shadow ${shadow ? preset.shadow.md : 'none'}` };
				}
				case 'propose_motion': {
					const preset = MOTIONS.find((entry) => entry.id === id)!;
					return { ...option, title: preset.duration, reason: `${preset.duration} · ${preset.easing}` };
				}
				case 'propose_colors': {
					const anchor = String(option.anchor);
					return { ...option, title: anchor, reason: `${anchor} · ${hueOf(anchor) === undefined ? '—' : `${Math.round(hueOf(anchor)!)}°`}` };
				}
				default:
					return option;
			}
		});
		return options ? { ...call, input: { ...call.input, options } } : call;
	});
	return { calls, note: suggestion.note };
}

/** The steps "Suggest three" works for without a model. */
export const SUGGESTIBLE = ['fonts', 'colors', 'roundness', 'surface', 'motion'] as const satisfies readonly OptionStep[];
export type Suggestible = (typeof SUGGESTIBLE)[number];
