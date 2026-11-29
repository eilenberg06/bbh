import type { Voice } from '#lib/brand.ts';
import type { Copy } from './corpus.ts';

/**
 * The voice read without a model: what can be counted in the brand's copy (how long its sentences
 * are, whether it says "we" or "you", how it punctuates) turned into traits, and its own lines as
 * the samples. Used when there is no Anthropic key, or when Claude could not be reached. It is a
 * description of habits, not of character, so it is always marked as unsure.
 */

export type PlainVoice = { voice: Voice; note: string };

const words = (text: string) => text.split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word));

/** Sentences of running text and body copy. Headlines and buttons are left out: they are short by nature. */
export function sentences(texts: string[]): string[] {
	return texts
		.flatMap((text) => text.split(/(?<=[.!?…])\s+|\n+/))
		.map((sentence) => sentence.trim())
		.filter((sentence) => words(sentence).length >= 2);
}

/**
 * Words the material forbids itself, from rules like "We never say artisanal" or "Never use
 * 'world-class'". The audit checks that the voice carries them, so both readings keep them.
 */
const SAYING = String.raw`\b(?:never|don't|do not|avoid)\s+(?:ever\s+)?(?:say|says|saying|use|uses|using|write|writes|writing)\s+(?:the words?\s+|words like\s+)?`;
const QUOTED_WORD = new RegExp(SAYING + String.raw`["'“‘]([^"'”’\n]{3,40})["'”’]`, 'giu');
const BARE_WORD = new RegExp(SAYING + String.raw`([\p{L}][\p{L}-]{2,})`, 'giu');
const NOT_A_WORD = new Set(['the', 'our', 'any', 'that', 'this', 'more', 'less', 'too', 'what', 'things', 'words']);

export function forbiddenWords(text: string): string[] {
	const found = new Set<string>();
	for (const match of text.matchAll(QUOTED_WORD)) found.add(match[1].trim().toLowerCase());
	for (const match of text.matchAll(BARE_WORD)) {
		const word = match[1].toLowerCase();
		if (!NOT_A_WORD.has(word)) found.add(word);
	}
	return [...found];
}

/** The trait that carries the forbidden words, if the material has any. */
export const ownWordsTrait = (forbidden: string[]) => ({
	trait: 'Own words',
	description: `Never says ${forbidden.map((word) => `"${word}"`).join(' or ')}, as the brand's own rules say; plain, concrete words instead.`
});

/** Adds the forbidden words to a voice that does not mention them yet. */
export function carryForbidden(traits: Voice['traits'], forbidden: string[]): Voice['traits'] {
	const missing = forbidden.filter((word) => !traits.some((entry) => entry.description.toLowerCase().includes(word)));
	if (!missing.length) return traits;
	if (traits.length < 5) return [...traits, ownWordsTrait(missing)];
	const last = traits[traits.length - 1];
	return [
		...traits.slice(0, -1),
		{ ...last, description: `${last.description.replace(/\s*$/, '')} Never says ${missing.map((word) => `"${word}"`).join(' or ')}.` }
	];
}

const share = (part: number, whole: number) => (whole ? part / whole : 0);

/**
 * Reads the voice from copy and running text. `undefined` with a reason when there is not enough
 * of the brand's own copy for three real sample lines.
 */
export function plainVoice(copy: Copy, texts: string[], allWords: string): PlainVoice | { missing: string } {
	const running = sentences([...copy.body, ...texts]);
	const headlineLines = copy.headlines.filter((line) => words(line).length >= 3 && words(line).length <= 12);
	const headline = headlineLines[0] ?? running.find((sentence) => words(sentence).length <= 10);
	const body =
		copy.body.find((line) => words(line).length >= 12 && words(line).length <= 60) ??
		(running.length >= 2 ? running.slice(0, 3).join(' ') : undefined);
	const button = copy.buttons.find((line) => words(line).length >= 1 && words(line).length <= 4);
	const lacking = [!headline && 'headline', !body && 'paragraph of body text', !button && 'button label'].filter(Boolean);
	if (lacking.length || !headline || !body || !button)
		return {
			missing: `Without Claude the voice is read from the brand's own copy, and the material has no ${lacking.join(', no ')} to take as a sample.`
		};

	const all = [...copy.headlines, ...copy.body, ...copy.buttons, ...texts].join('\n');
	const counted = running.length ? running : sentences(copy.headlines);
	const average = counted.reduce((sum, sentence) => sum + words(sentence).length, 0) / Math.max(1, counted.length);
	const lower = ` ${all.toLowerCase()} `;
	const count = (pattern: RegExp) => (lower.match(pattern) ?? []).length;
	const we = count(/\b(we|we're|we've|our|ours|us)\b/g);
	const you = count(/\b(you|you're|your|yours)\b/g);
	const exclamations = count(/!/g);
	const questions = count(/\?/g);
	const lineCount = copy.headlines.length + copy.body.length + texts.length;
	const withNumbers = [...copy.headlines, ...copy.body].filter((line) => /\d/.test(line)).length;
	const stoppedHeadlines = copy.headlines.filter((line) => /[.]$/.test(line.trim())).length;

	const traits: Voice['traits'] = [];
	const rounded = Math.round(average);
	if (average <= 10)
		traits.push({ trait: 'Short', description: `Sentences of about ${rounded} words: one thing at a time, then a full stop. Never padded to sound important.` });
	else if (average <= 18)
		traits.push({ trait: 'Measured', description: `Sentences of about ${rounded} words: room for a reason, never a run-on.` });
	else
		traits.push({ trait: 'Explanatory', description: `Long sentences of about ${rounded} words that take the time to explain. Never so long that the point is lost.` });

	if (we > you * 1.5 && we >= 2)
		traits.push({ trait: 'Personal', description: 'Speaks as "we", the people behind the brand, about what they do. Never the faceless "the company".' });
	else if (you > we * 1.5 && you >= 2)
		traits.push({ trait: 'Addressed', description: 'Talks to the reader as "you" and puts them first. Never about the brand for its own sake.' });
	else if (we + you >= 2)
		traits.push({ trait: 'Conversational', description: 'Says "we" and "you" in turn, like two people talking. Never a lecture.' });
	else traits.push({ trait: 'Impersonal', description: 'Describes the product and the facts without "we" or "you". Never chatty.' });

	if (exclamations === 0)
		traits.push({
			trait: 'Calm',
			description: `No exclamation marks${stoppedHeadlines ? '; even headlines end with a full stop' : ''}. Never shouts to make a point.`
		});
	else if (share(exclamations, lineCount) > 0.2)
		traits.push({ trait: 'Lively', description: 'Exclamation marks and energy. Never so many that nothing stands out.' });
	else traits.push({ trait: 'Even', description: 'An exclamation mark now and then, not more. Never breathless.' });

	if (share(withNumbers, copy.headlines.length + copy.body.length) >= 0.2)
		traits.push({ trait: 'Concrete', description: 'Gives numbers and facts (hours, amounts, places) instead of adjectives. Never vague praise.' });
	if (questions >= 2 && share(questions, lineCount) > 0.1)
		traits.push({ trait: 'Curious', description: 'Asks the reader questions. Never more than one at a time.' });

	const forbidden = forbiddenWords(allWords);
	const final = carryForbidden(traits.slice(0, forbidden.length ? 4 : 5), forbidden);
	return {
		voice: { traits: final, samples: { headline, body, button } },
		note: `Counted in ${counted.length} sentences and ${copy.buttons.length} buttons of the brand's own copy: about ${rounded} words a sentence, "we" ${we} times and "you" ${you} times, ${exclamations} exclamation marks. The samples are the brand's own lines.`
	};
}
