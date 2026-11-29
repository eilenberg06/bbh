import type { Draft } from '#lib/brand.ts';
import type { Copy } from '#lib/components/brand/kit.ts';

/**
 * The words and the logo the kit's blocks are set in, gathered once. It follows `contentOf` in
 * `server/exports/react/content.ts`, so a block on the kit says what the same block says in the
 * React export. A block only gets the name and the copy for sure; the rest of the brand (values,
 * strategy, logo) comes when the page has it, and a part the brand does not have yet is empty,
 * so the block leaves it out instead of making something up.
 */

export type BlockValue = { value: string; meaning: string; keywords: string[] };

/** The logo as addresses for `<img>` only: the logo itself, and a version drawn for dark grounds. */
export type BlockLogo = { light: string; dark?: string };

export type BlockContent = {
	name: string;
	headline: string;
	body: string;
	action: string;
	purpose: string;
	mission: string;
	vision: string;
	/** Up to three values as a short line ("Serviced · Sturdy · Unfussy"); empty without values. */
	eyebrow: string;
	values: BlockValue[];
	personality: string[];
	logo: BlockLogo | null;
};

export const clip = (text: string, max: number) => {
	const clean = text.trim();
	if (clean.length <= max) return clean;
	const cut = clean.slice(0, max);
	return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), max / 2)).replace(/[\s,;:.]+$/, '')}…`;
};

export function blockContent(
	name: string,
	copy: Copy,
	draft?: Draft | null,
	logo?: { light?: string | null; dark?: string | null } | null
): BlockContent {
	const strategy: Draft['strategy'] = draft?.strategy ?? {};
	const values = (draft?.chosen.values ?? []).map(({ value, meaning, keywords }) => ({ value, meaning, keywords }));
	return {
		name,
		headline: copy.headline,
		body: copy.body,
		action: copy.button,
		purpose: clip(strategy.purpose ?? '', 160),
		mission: clip(strategy.mission ?? '', 220),
		vision: clip(strategy.vision ?? '', 200),
		eyebrow: values
			.slice(0, 3)
			.map((v) => v.value)
			.join(' · '),
		values,
		personality: strategy.personality ?? [],
		logo: logo?.light ? { light: logo.light, ...(logo.dark && logo.dark !== logo.light ? { dark: logo.dark } : {}) } : null
	};
}

/**
 * For the links and buttons of a block: on the kit they lead nowhere rather than to pages that
 * do not exist, and a form shows what it would do instead of sending anything.
 */
export const nowhere = (event: Event) => event.preventDefault();
/** The address of such a link: `#`, which `nowhere` keeps from jumping to the top. */
export const NOWHERE = '#';

/** The heading level a block's own title takes, so it fits the outline of the page it sits on. */
export type Level = 2 | 3 | 4 | 5;
export const tag = (level: Level, step = 0) => `h${Math.min(level + step, 6)}`;

// ---------- figures for the statistics block ----------

export type Figure = {
	/** The number as digits ("13", "30", "98%"). */
	figure: string;
	/** The word it counts ("minutes"), if the sentence says one. */
	unit: string;
	/** The sentence it was found in, so the figure is never without what it means. */
	label: string;
};

const WORDS: Record<string, number> = {
	two: 2,
	three: 3,
	four: 4,
	five: 5,
	six: 6,
	seven: 7,
	eight: 8,
	nine: 9,
	ten: 10,
	eleven: 11,
	twelve: 12,
	thirteen: 13,
	fourteen: 14,
	fifteen: 15,
	sixteen: 16,
	seventeen: 17,
	eighteen: 18,
	nineteen: 19,
	twenty: 20,
	thirty: 30,
	forty: 40,
	fifty: 50,
	sixty: 60,
	seventy: 70,
	eighty: 80,
	ninety: 90,
	hundred: 100,
	thousand: 1000
};

/** Words after a number that are not what it counts. */
const NOT_UNITS = new Set(['and', 'or', 'to', 'of', 'the', 'a', 'an', 'in', 'on', 'at', 'for', 'by', 'is', 'are', 'was', 'with', 'from', 'than', 'that', 'per']);

// "One" is left out on purpose: it is far more often a pronoun ("the one", "no one") than a count.
const NUMBER = new RegExp(`(?<![\\w.,])(\\d+(?:[.,]\\d+)?\\s?%?|${Object.keys(WORDS).join('|')})(?![\\w])(?:[\\s-]+([A-Za-z][a-z]+))?`, 'gi');

const sentencesOf = (text: string) =>
	text
		.split(/(?<=[.!?])\s+/)
		.map((sentence) => sentence.trim())
		.filter(Boolean);

/**
 * The numbers the brand's own words state, each with the sentence that gives it meaning: what a
 * statistics block can show without inventing a single figure. The texts are searched in the
 * order given, one figure per sentence, at most `max`.
 */
export function figuresIn(texts: string[], max = 4): Figure[] {
	const found: Figure[] = [];
	const seen = new Set<string>();
	for (const sentence of texts.flatMap(sentencesOf)) {
		if (found.length >= max) break;
		const key = sentence.toLowerCase();
		if (seen.has(key)) continue;
		for (const match of sentence.matchAll(NUMBER)) {
			const raw = match[1].trim();
			const word = WORDS[raw.toLowerCase()];
			const figure = word !== undefined ? String(word) : raw.replace(/\s/g, '');
			const next = match[2]?.toLowerCase();
			const unit = next && !NOT_UNITS.has(next) && !figure.endsWith('%') ? next : '';
			seen.add(key);
			// The same fact said twice (a headline clipped from the paragraph) is one figure.
			if (found.some((f) => f.figure === figure && f.unit === unit)) break;
			found.push({ figure, unit, label: clip(sentence, 110) });
			break;
		}
	}
	return found;
}

/** The texts a statistics block looks for figures in, most specific first. */
export const figureTexts = (content: BlockContent) => [
	content.body,
	content.headline,
	...content.values.map((v) => v.meaning),
	content.mission,
	content.purpose,
	content.vision
];
