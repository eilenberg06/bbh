import type { Draft, Voice } from '#lib/brand.ts';
import { languageOf, rules as wordAuditRules, sentencesOf, uses, wordRules, wordsOf } from '../../audit/rules/words.ts';

/**
 * Measures copy a coding agent wrote against the brand's voice, without a model: the voice's own
 * traits (the same checks the audit runs on the voice's samples, from `audit/rules/words.ts`:
 * a calm voice has no exclamation marks, a modest one no hype, ...), words the voice or the
 * brand's guidelines rule out, sentence length against the samples, and what the samples never
 * do (exclamation marks, emoji, "we"). Each problem names the trait or rule it breaks.
 */

export type CopyKind = 'headline' | 'body' | 'button' | 'any';

export type CopyIssue = { severity: 'must' | 'should' | 'could'; text: string };

const quoted = (text: string, max = 80) => `"${text.length > max ? `${text.slice(0, max - 1)}…` : text}"`;

const PLACEHOLDER = /lorem ipsum|dolor sit amet|welcome to our (?:platform|website|site)|your (?:tagline|company|headline|text) here|\[(?:company|brand|name|product)(?: name)?\]|\bacme\b|\bTODO\b|\bTBD\b/i;

/** Words that fill a sentence without saying anything; what models write when they know nothing of the brand. English only. */
const EMPTY = /\b(?:seamless(?:ly)?|unlock(?:s|ing)?|empower(?:s|ing)?|elevate(?:s|d)?|leverag(?:e|es|ing)|cutting[- ]edge|game[- ]chang\w*|revolution(?:ary|i[sz]\w*)|excited to (?:announce|share|introduce)|next[- ]level|world[- ]class|best[- ]in[- ]class|synerg\w*|supercharg\w*|state[- ]of[- ]the[- ]art|unparalleled|one[- ]stop[- ]shop)\b/gi;

const EMOJI = /\p{Extended_Pictographic}/u;

/** Limits by kind of line, as the voice's samples are asked for (`propose_voice`), with a little room. */
const LIMITS: Record<Exclude<CopyKind, 'any' | 'body'>, number> = { headline: 12, button: 4 };

/** The checks the audit runs on the voice's samples, run on this copy instead. */
function traitBreaks(draft: Draft, voice: Voice, text: string): CopyIssue[] {
	const rule = wordAuditRules.find((entry) => entry.id === 'voice-samples');
	if (!rule) return [];
	const context = {
		draft: { ...draft, chosen: { ...draft.chosen, voice: { traits: voice.traits ?? [], samples: { headline: '', body: text, button: '' } } } },
		sources: [],
		extracts: []
	};
	let findings;
	try {
		findings = rule.check(context);
	} catch {
		return [];
	}
	if (findings instanceof Promise) return [];
	const issues: CopyIssue[] = [];
	for (const finding of findings) {
		if (finding.id.startsWith('voice-samples:breaks-')) {
			const trait = finding.title.match(/"([^"]+)"/)?.[1] ?? 'the voice';
			const broken = finding.detail.match(/but its samples have (.+)\.$/)?.[1];
			const asks = finding.detail.match(/^The voice is (.+?) \(/)?.[1];
			issues.push({
				severity: 'should',
				text: broken && asks ? `Breaks the trait "${trait}" (${asks}): it has ${broken}.` : `Breaks the trait "${trait}": ${finding.detail}`
			});
		} else if (finding.id.startsWith('voice-samples:uses-')) {
			issues.push({ severity: 'must', text: `${finding.title.replace(/^The samples say/, 'Says')}: ${finding.detail}` });
		}
	}
	return issues;
}

const average = (lines: string[]) => {
	const sentences = lines.flatMap((line) => sentencesOf(line));
	return sentences.length ? Math.round(sentences.reduce((sum, sentence) => sum + wordsOf(sentence).length, 0) / sentences.length) : 0;
};

const sentenceCase = (line: string) => {
	const words = wordsOf(line);
	return words.length > 1 && words.slice(1).every((word) => word[0] === word[0].toLowerCase() || word === word.toUpperCase());
};

const titleCase = (line: string) => {
	const words = wordsOf(line).filter((word) => word.length > 2);
	return words.length > 1 && words.every((word) => word[0] === word[0].toUpperCase() && word !== word.toUpperCase());
};

/** Checks copy against the voice and the guidelines' rules. Never throws: odd input gives no issues. */
export function checkCopy(text: string, draft: Draft, stated: string[], kind: CopyKind = 'any'): CopyIssue[] {
	const issues: CopyIssue[] = [];
	const copy = text.trim();
	if (!copy) return issues;
	const voice = draft.chosen.voice;
	const language = languageOf(copy);

	const placeholder = copy.match(PLACEHOLDER)?.[0];
	if (placeholder) issues.push({ severity: 'must', text: `${quoted(placeholder)} is placeholder text: write real copy in the brand's voice (get_voice), with facts from get_design_system.` });

	// Words that fell out on the way (names that stood in links or variables): ", , and" or a line ending on "and".
	const gap = copy.split(/\n+/).find((line) => /,\s*,|,\s*(and|or|und|oder)\s*[,.]|\b(and|or|und|oder)\s*$/i.test(line.trim()));
	if (gap) issues.push({ severity: 'must', text: `An item of a list is missing (${quoted(gap.trim(), 60)}): write the list out in full.` });

	// What the brand's own guidelines rule out.
	let exclamationRuled = false;
	for (const line of stated)
		for (const rule of wordRules(line)) {
			if (rule.kind === 'word' && uses(copy, rule.term))
				issues.push({ severity: 'must', text: `Says "${rule.term}", which the brand's guidelines rule out: ${quoted(rule.sentence, 120)}` });
			if (rule.kind === 'exclamation' && /[!¡]/.test(copy) && !exclamationRuled) {
				exclamationRuled = true;
				issues.push({ severity: 'must', text: `Has exclamation marks, which the brand's guidelines rule out: ${quoted(rule.sentence, 120)}` });
			}
		}

	if (voice) {
		const fromTraits = traitBreaks(draft, voice, copy).filter((issue) => !(exclamationRuled && /exclamation/.test(issue.text)));
		issues.push(...fromTraits);
		const samples = [voice.samples?.headline, voice.samples?.body, voice.samples?.button].filter((line): line is string => Boolean(line?.trim()));
		const all = samples.join(' ');

		// What the samples never do.
		if (/[!¡]/.test(copy) && !/[!¡]/.test(all) && !exclamationRuled && !fromTraits.some((issue) => /exclamation/.test(issue.text)))
			issues.push({ severity: 'should', text: `Has ${(copy.match(/[!¡]/g) ?? []).length} exclamation mark(s); the voice's samples never use one: end on a full stop.` });
		if (EMOJI.test(copy) && !EMOJI.test(all) && !fromTraits.some((issue) => /emoji/.test(issue.text)))
			issues.push({ severity: 'could', text: 'Has emoji; the voice\'s samples have none: leave them out.' });
		if (language === 'en' && languageOf(all) !== 'de') {
			const we = (line: string) => /\b(we|our|us|we're|we've)\b/i.test(line);
			const you = (line: string) => /\b(you|your|you're)\b/i.test(line);
			if (we(copy) && !we(all) && you(all)) issues.push({ severity: 'could', text: 'Speaks as "we"; the voice\'s samples speak to "you" without "we": turn it towards the reader.' });
		}

		// Length, against the samples.
		const usual = average(voice.samples?.body ? [voice.samples.body] : samples);
		const limit = Math.max(25, usual * 2);
		for (const sentence of sentencesOf(copy)) {
			const count = wordsOf(sentence).length;
			if (count > limit) issues.push({ severity: 'should', text: `A sentence of ${count} words (${quoted(sentence, 60)}); the voice's sentences run about ${usual || 'a dozen'} words: split it.` });
		}
		if (kind === 'button' && voice.samples?.button && sentenceCase(voice.samples.button) && titleCase(copy))
			issues.push({ severity: 'could', text: `The button is in Title Case; the voice writes buttons in sentence case (${quoted(voice.samples.button)}).` });
	}

	if (kind === 'headline' || kind === 'button') {
		// Several labels or headlines sent at once come one to a line; each is measured on its own.
		for (const line of copy.split(/\r?\n/).map((entry) => entry.trim()).filter(Boolean)) {
			const count = wordsOf(line).length;
			if (count > LIMITS[kind])
				issues.push({ severity: 'should', text: `A ${kind} of ${count} words (${quoted(line, 60)}); keep it to ${kind === 'button' ? 'one to three' : 'under ten'}.` });
		}
	}

	if (language === 'en') {
		const empty = [...new Set([...copy.matchAll(EMPTY)].map((match) => match[0].toLowerCase()))].filter((word) => !(voice && uses([voice.samples?.headline, voice.samples?.body].join(' '), word)));
		if (empty.length) issues.push({ severity: 'could', text: `${empty.map((word) => `"${word}"`).join(', ')} ${empty.length === 1 ? 'says' : 'say'} nothing about this brand: say what it actually does, in its own words.` });
	}

	const order = { must: 0, should: 1, could: 2 };
	return [...new Map(issues.map((issue) => [issue.text, issue])).values()].sort((a, b) => order[a.severity] - order[b.severity]);
}

/** The answer: most important first, or a plain "nothing off". */
export function copyReport(issues: CopyIssue[], voiceDecided: boolean): string {
	const note = voiceDecided ? '' : ' The tone of voice is not decided yet, so only placeholders, the guidelines\' rules and empty words were checked.';
	if (!issues.length) return `Nothing off voice found.${note}`;
	return [
		`${issues.length} ${issues.length === 1 ? 'thing is' : 'things are'} off voice, most important first:${note}`,
		...issues.map((issue, i) => `${i + 1}. [${issue.severity}] ${issue.text}`),
		'Rewrite these lines and run check_copy again.'
	].join('\n');
}
