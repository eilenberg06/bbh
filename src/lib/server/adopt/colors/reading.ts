import { wcagContrast } from 'culori';
import { CONFIDENT, type ColorRecipe, type Palette } from '#lib/brand.ts';
import { derivePalette, seenPalette, type SeenColors } from '../../palette.ts';
import type { Evidence, Reading } from '../index.ts';
import { CHROMATIC, collect, colorDistance, type Disagreement, type Seen } from './seen.ts';

/**
 * Reads the colour decision from what the material shows. Which colour is the brand colour (the
 * guideline's primary, else the fill of the buttons, else the most used tinted colour), which are
 * the page and its text, which are the further brand colours; then the harmony and grey
 * temperature closest to them, so the recipe a page or an export shows describes this brand.
 *
 * The reading (A) keeps the brand's colours as they are and completes what a website never shows.
 * It is decided when it is sure and every text pair reads; otherwise it goes on the table with a
 * repaired version (B), the other colour the material disagrees on, and the palette computed from
 * the brand colour (C).
 */

/** The roles a brand's colours were given, with what each came from (for the reasons). */
export type Mapping = {
	primary: Seen;
	seen: SeenColors;
	accents: Seen[];
	recipe: ColorRecipe;
	/** The light page, the text and the dark surface, as found. */
	page?: Seen;
	ink?: Seen;
	dark?: Seen;
	/** The guideline says one thing and the site does another, about the brand colour. */
	disagreement?: { other: Seen; question: string; declaredWins: boolean };
	/** The next most likely brand colour, when the choice was not clear. */
	runnerUp?: Seen;
	confidence: number;
};

/** Colours this close (OKLab) are the same one as far as a conflict is concerned. */
const SAME = 0.03;
/** A further brand colour must be at least this far from the brand colour and from the others. */
const APART = 0.08;

const isLight = (seen: Seen) => seen.l >= 0.85;
const isDark = (seen: Seen) => seen.l <= 0.4;
const tinted = (seen: Seen) => seen.c >= CHROMATIC;
const angle = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);

/** How much a colour looks like the brand colour by how it is used. Being stated as it counts most. */
function brandScore(seen: Seen): number {
	return (
		(seen.primary ? 100 : 0) +
		(seen.buttons ? 20 + Math.min(seen.buttons, 10) : 0) +
		(seen.roles.includes('primary') ? 8 : 0) +
		(seen.declared ? 4 : 0) +
		Math.min(seen.share, 0.3) * 40 +
		Math.min(seen.elsewhere, 0.5) * 10
	);
}

/** The same without what the brand states: what the site itself does. */
const usedScore = (seen: Seen) => brandScore({ ...seen, primary: false, declared: false });

/** Further brand colours: stated ones first, then by how much of the material they cover. */
const accentScore = (seen: Seen) => (seen.declared ? 2 : 0) + (seen.names.length ? 1 : 0) + seen.share * 20 + seen.text * 40 + seen.elsewhere * 4;

const HARMONY_TURNS: Record<ColorRecipe['harmony'], number[]> = {
	monochrome: [0],
	analogous: [30, 60, -30, -60],
	complementary: [0, 180],
	triadic: [0, 120, 240]
};

/** The harmony whose turns of the wheel sit closest to where the further colours are, the first weighing most. */
export function harmonyOf(primary: Seen, accents: Seen[]): ColorRecipe['harmony'] {
	if (!accents.length) return 'monochrome';
	let best: ColorRecipe['harmony'] = 'monochrome';
	let least = Infinity;
	for (const [harmony, turns] of Object.entries(HARMONY_TURNS) as [ColorRecipe['harmony'], number[]][]) {
		const off = accents.reduce(
			(sum, accent, i) => sum + Math.min(...turns.map((by) => angle(accent.h, primary.h + by))) / (i + 1),
			0
		);
		if (off < least - 1e-9) [best, least] = [harmony, off];
	}
	return best;
}

/** The grey temperature the brand's neutrals lean to: towards cream, towards blue, or its own hue. */
export function neutralOf(neutrals: Seen[], primary: Seen): ColorRecipe['neutral'] {
	const tints = neutrals.filter((seen) => seen.c >= 0.006);
	if (!tints.length) return 'neutral';
	// The average tint, chroma-weighted, as a direction on the wheel.
	const rad = Math.PI / 180;
	const x = tints.reduce((sum, seen) => sum + seen.c * Math.cos(seen.h * rad), 0);
	const y = tints.reduce((sum, seen) => sum + seen.c * Math.sin(seen.h * rad), 0);
	const hue = ((Math.atan2(y, x) / rad) % 360 + 360) % 360;
	const options: [ColorRecipe['neutral'], number][] = [
		['warm', 68],
		['cool', 256],
		['neutral', primary.h]
	];
	return options.sort((a, b) => angle(hue, a[1]) - angle(hue, b[1]))[0][0];
}

/** The parts each colour plays, or `undefined` if the material shows no colour at all. */
export function mapColors(found: Seen[], disagreements: Disagreement[] = []): Mapping | undefined {
	if (!found.length) return undefined;
	const byBrand = [...found].sort((a, b) => brandScore(b) - brandScore(a));
	const chromatic = byBrand.filter(tinted);

	// The brand colour: tinted if the brand has a tinted colour; a black-and-white brand keeps its black.
	const pool = chromatic.length ? chromatic : byBrand.filter((seen) => seen.primary || seen.buttons > 0 || isDark(seen));
	const primary = pool[0] ?? byBrand[0];

	// The guideline names one colour, the site's buttons use another. The capture's own question
	// about it says it best; without one, the material's statement against the buttons.
	let disagreement: Mapping['disagreement'];
	for (const conflict of disagreements) {
		const declared = colorDistance(conflict.declared, primary.hex) < SAME;
		const observed = colorDistance(conflict.observed, primary.hex) < SAME;
		if (!declared && !observed) continue;
		const other = found.find((seen) => colorDistance(seen.hex, declared ? conflict.observed : conflict.declared) < SAME);
		if (other && other !== primary) {
			disagreement = { other, declaredWins: declared, question: conflict.question };
			break;
		}
	}
	const used = [...chromatic].sort((a, b) => usedScore(b) - usedScore(a))[0];
	if (!disagreement && primary.primary && used && used !== primary && used.buttons > 0)
		disagreement = {
			other: used,
			declaredWins: true,
			question: `The material names ${primary.hex} as the brand colour, but the site's buttons use ${used.hex}.`
		};

	// The page and its text: the light colour most used as background, the dark one most used as text.
	const lights = found.filter((seen) => isLight(seen) && seen !== primary && seen.c < 0.08);
	const darks = found.filter((seen) => isDark(seen) && seen !== primary && seen.c < 0.08);
	const pageScore = (seen: Seen) => seen.background + (seen.roles.includes('page') ? 0.2 : 0) + (seen.roles.includes('background') ? 0.1 : 0);
	const textScore = (seen: Seen) => seen.text + (seen.roles.includes('text') ? 0.01 : 0) + (seen.declared ? 0.001 : 0);
	const lightPage = [...lights].sort((a, b) => pageScore(b) - pageScore(a))[0];
	const darkPage = [...darks].sort((a, b) => pageScore(b) - pageScore(a))[0];
	// A site that is dark itself: its page is the dark mode, and light mode is completed.
	const darkSite = darkPage && pageScore(darkPage) > 0.3 && (!lightPage || pageScore(darkPage) > pageScore(lightPage));
	const usable = (seen: Seen | undefined) => (seen && (pageScore(seen) > 0 || textScore(seen) > 0 || seen.declared || seen.names.length) ? seen : undefined);

	let page: Seen | undefined;
	let ink: Seen | undefined;
	let dark: Seen | undefined;
	let darkText: Seen | undefined;
	if (darkSite) {
		dark = darkPage;
		darkText = [...lights].sort((a, b) => textScore(b) - textScore(a))[0];
		// The dark site's text, if white enough, is the light page; its page, if dark enough, the light text.
		if (darkText && darkText.l >= 0.93) page = darkText;
		if (dark.l <= 0.3) ink = dark;
	} else {
		page = usable(lightPage);
		// The text may be a mid grey that does not read well; it is still the brand's text colour.
		const texts = found.filter((seen) => seen !== primary && seen.c < 0.08 && seen.l < 0.75 && textScore(seen) > 0);
		ink = usable([...texts].sort((a, b) => textScore(b) - textScore(a))[0] ?? [...darks].sort((a, b) => textScore(b) - textScore(a))[0]);
		// The brand's own dark colour carries dark mode: its darkest surface, else its text.
		const surface = darks.filter((seen) => seen.background > 0.01 && seen.l <= 0.3).sort((a, b) => b.background - a.background)[0];
		dark = surface ?? (ink && ink.l <= 0.3 ? ink : undefined);
		if (dark && page && wcagContrast(page.hex, dark.hex) >= 4.5) darkText = page;
	}

	const card = found
		.filter((seen) => seen.roles.includes('card') && isLight(seen) && !darkSite)
		.sort((a, b) => b.background - a.background)[0];
	const soft = lights
		.filter(
			(seen) =>
				seen !== page &&
				seen !== card &&
				seen.c < 0.06 &&
				seen.l >= 0.8 &&
				(!page || (seen.l < page.l - 0.02 && colorDistance(seen.hex, page.hex) >= 0.03)) &&
				(seen.names.length || seen.declared || seen.background > 0.005)
		)
		.sort((a, b) => b.background + (b.names.length ? 0.01 : 0) - (a.background + (a.names.length ? 0.01 : 0)))[0];

	// Further brand colours: the other tinted ones, each clearly apart from the brand colour and from
	// each other. The colour the material disagrees on is another version of the brand colour, not one more.
	const accents: Seen[] = [];
	for (const seen of [...chromatic].sort((a, b) => accentScore(b) - accentScore(a))) {
		if (seen === primary || seen === disagreement?.other || accents.length >= 4) continue;
		if ([primary, ...accents].some((other) => colorDistance(other.hex, seen.hex) < APART)) continue;
		accents.push(seen);
	}

	const neutrals = [...new Set([page, ink, soft, dark])].filter((seen): seen is Seen => seen !== undefined);
	const recipe: ColorRecipe = {
		anchor: primary.hex,
		harmony: tinted(primary) ? harmonyOf(primary, accents) : 'monochrome',
		neutral: neutralOf(neutrals, primary),
		// A brand's own colours are neither a pick close to its category nor one apart from it.
		distance: 'between'
	};
	const seen: SeenColors = {
		onPrimary: primary.buttonText,
		background: page?.hex,
		foreground: ink?.hex,
		card: card?.hex,
		soft: soft?.hex,
		darkBackground: dark?.hex,
		darkForeground: dark ? darkText?.hex : undefined,
		accents: accents.map((accent) => accent.hex)
	};

	// How sure: stated and used on buttons is as sure as it gets; a colour only seen in a picture is a guess.
	const runnerUp = pool.find((other) => other !== primary && colorDistance(other.hex, primary.hex) >= APART);
	let confidence =
		0.45 +
		(primary.primary ? 0.2 : primary.declared ? 0.1 : 0) +
		(primary.buttons ? 0.2 : primary.roles.includes('primary') ? 0.1 : 0) +
		(page ? 0.05 : 0) +
		(ink ? 0.05 : 0) +
		(tinted(primary) ? 0 : -0.1);
	// Two colours with nearly the same claim: the reading may have picked the wrong one.
	if (runnerUp && brandScore(runnerUp) >= brandScore(primary) * 0.8) confidence -= 0.15;
	if (disagreement) confidence = Math.min(confidence, 0.6);
	return {
		primary,
		seen,
		accents,
		recipe,
		page,
		ink,
		dark,
		disagreement,
		runnerUp,
		confidence: Math.round(Math.min(0.95, Math.max(0.2, confidence)) * 100) / 100
	};
}

/** What a colour is called: the brand's own name for it if it has one. */
const named = (seen: Seen) => (seen.names[0] ? `${seen.names[0]} ${seen.hex}` : seen.hex);

/** Where a colour was seen, what the brand states and its buttons before how much screen it covers. */
const whereOf = (seen: Seen, count: number) =>
	list([...seen.where].sort((a, b) => Number(/^\d/.test(a)) - Number(/^\d/.test(b))).slice(0, count));

const list = (items: string[]) =>
	items.length <= 1 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;

const failing = (palette: Palette) =>
	palette.checks.filter((check) => !check.pass).map((check) => `${check.text} on ${check.on} in ${check.mode} mode (${check.ratio} to 1)`);

/** A few sentences on what the reading kept, for the person. */
function describe(mapping: Mapping): string {
	const { primary, page, ink, dark, accents } = mapping;
	const where = whereOf(primary, 3);
	const sentences = [`Keeps ${named(primary)} as the brand colour${where ? ` (${where})` : ''}.`];
	if (page && ink) sentences.push(`The page is ${named(page)} with ${named(ink)} text.`);
	else if (page) sentences.push(`The page is ${named(page)}.`);
	else if (ink) sentences.push(`The text is ${named(ink)}.`);
	const further = list(accents.map(named));
	if (accents.length) sentences.push(`${further.charAt(0).toUpperCase()}${further.slice(1)} ${accents.length === 1 ? 'is the further colour' : 'are the further colours'}.`);
	sentences.push(
		dark && mapping.seen.darkBackground
			? `Dark mode is built on the brand's own ${named(dark)}${mapping.seen.darkForeground && page ? ` with ${named(page)} text` : ''}.`
			: 'Dark mode, which the material does not show, is completed from the brand colour.'
	);
	return sentences.join(' ');
}

function note(mapping: Mapping): string {
	const { primary, page, ink, accents } = mapping;
	return [
		`brand colour ${primary.hex} (${whereOf(primary, 3) || 'seen in the material'})`,
		page && `page ${page.hex}`,
		ink && `text ${ink.hex}`,
		accents.length && `further colours ${accents.map((accent) => accent.hex).join(', ')}`,
		`read as ${mapping.recipe.harmony}, ${mapping.recipe.neutral} greys`
	]
		.filter(Boolean)
		.join('; ');
}

/** The colour reading of the material, or `undefined` if it shows no colour. */
export function readColors(evidence: Evidence): Reading<'colors'> | undefined {
	const { seen: found, disagreements, site } = collect(evidence);
	const mapping = mapColors(found, disagreements);
	if (!mapping) return undefined;
	const { primary, recipe } = mapping;

	const faithful = seenPalette(recipe, mapping.seen);
	const unreadable = failing(faithful);
	const sources = [...new Set([primary, mapping.page, mapping.ink, ...mapping.accents].flatMap((seen) => seen?.sources ?? []))];
	const sure = mapping.confidence >= CONFIDENT && !unreadable.length && !mapping.disagreement;

	const alternatives: NonNullable<Reading<'colors'>['alternatives']> = [];
	if (!sure) {
		if (unreadable.length) {
			const repaired = seenPalette(recipe, mapping.seen, { repair: true });
			alternatives.push({
				title: 'Repaired for contrast',
				reason: `The brand's colours with the pairs that do not read moved until they do: ${list(repaired.adjusted.slice(0, 4))}`,
				value: repaired
			});
		}
		const other = mapping.disagreement?.other ?? (mapping.confidence < CONFIDENT ? mapping.runnerUp : undefined);
		if (other) {
			// A runner-up swaps places with the reading's pick, which becomes a further colour; a
			// disagreement is two versions of one colour, so the other version simply replaces it.
			const accents = [...(mapping.disagreement ? [] : [primary]), ...mapping.accents].filter((accent) => accent !== other && tinted(accent));
			const otherRecipe: ColorRecipe = { ...recipe, anchor: other.hex, harmony: tinted(other) ? harmonyOf(other, accents) : 'monochrome' };
			alternatives.push({
				title: mapping.disagreement ? (mapping.disagreement.declaredWins ? 'As on the site' : 'As the brand names it') : `With ${other.names[0] ?? other.hex}`,
				reason: mapping.disagreement
					? `${mapping.disagreement.question} This keeps ${named(other)} as the brand colour instead.`
					: `${named(other)} as the brand colour, the next most likely one (${whereOf(other, 2) || 'seen in the material'}).`,
				value: seenPalette(otherRecipe, { ...mapping.seen, onPrimary: other.buttonText, accents: accents.map((accent) => accent.hex) })
			});
		}
		alternatives.push({
			title: `Computed from ${primary.names[0] ?? primary.hex}`,
			reason: `The whole palette worked out from ${named(primary)} with ${/^[aeiou]/.test(recipe.harmony) ? 'an' : 'a'} ${recipe.harmony} harmony and ${recipe.neutral} greys, the way a new brand's colours are made: the brand colour stays, page, text and surfaces are the system's own.`,
			value: derivePalette(recipe)
		});
	}

	const problems = [
		unreadable.length ? `Below 4.5 to 1 as the brand uses them: ${list(unreadable)}.` : '',
		mapping.disagreement ? mapping.disagreement.question : ''
	].filter(Boolean);
	return {
		area: 'colors',
		value: faithful,
		title: mapping.disagreement?.declaredWins ? 'As the brand names it' : site ? `As on ${site}` : 'As in the material',
		reason: [describe(mapping), ...problems].join(' '),
		origin: { from: 'captured', sources, confidence: mapping.confidence, note: note(mapping) },
		...(alternatives.length ? { alternatives: alternatives.slice(0, 2) } : {})
	};
}
