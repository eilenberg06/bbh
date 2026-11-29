import { formatHex, parse } from 'culori';
import { CONFIDENT, STRATEGY_FIELDS, type Draft, type Origin, type Strategy, type Value } from '#lib/brand.ts';
import type { Source } from '#lib/intake.ts';

/**
 * What the kit's Story and Voice pages read out of the brand before they show it: a voice rule cut
 * into what to do and what not to, the words the material says to use or to avoid, a competitor's
 * colours as swatches, where a decision came from, and the texts a person copies away (the story,
 * the values, the brief for writers and models). Pure functions, no model: only what is written
 * down is shown, nothing is made up.
 */

// ---------------------------------------------------------------------------------------------
// Do and don't

/**
 * The words that open a clause telling the writer what not to do, in English and German. "Without"
 * is not among them: "Warm without fuss" says what to do. German "ohne" counts only as "ohne … zu"
 * ("Ohne zu übertreiben"); a clause that cannot be told stays a do.
 */
const NEGATION = String.raw`(?:no|never|not|nor|don['’]t|do not|avoid|nothing|none|stop|skip|nie|niemals|nicht|kein(?:e|en|er|em|es)?|vermeide[tn]?|verzichte[tn]? auf|ohne(?=[^.,;!?]*\bzu\b))`;
const NEGATIVE = new RegExp(String.raw`^${NEGATION}(?![\p{L}])`, 'iu');
/** "and", "but" in the languages above, for a negation joined on without a comma ("und nie …"). */
const JOIN = String.raw`(?:and|but|und|aber|sondern)`;
/** After "and" only a plain ban cuts: "… and nothing more" closes a clause, it is no rule of its own. */
const JOINED = String.raw`(?:never|no|not|nor|don['’]t|do not|avoid|nie|niemals|nicht|kein(?:e|en|er|em|es)?|vermeide[tn]?|verzichte[tn]? auf)`;

const sentence = (text: string) => {
	const trimmed = text.trim().replace(/^[,;:\s]+|[,;:\s]+$/g, '');
	if (!trimmed) return '';
	const capital = trimmed[0].toUpperCase() + trimmed.slice(1);
	return /[.!?…]$/.test(capital) ? capital : `${capital}.`;
};

/**
 * A voice trait's rule ("One dry remark per page, never two.") as what to do and what not to do
 * ("One dry remark per page." / "Never two."). A clause is a don't when it starts with a negation;
 * a negation inside a clause ("Says what a tool cannot do.") is part of what to do.
 */
export function ruleParts(rule: string): { dos: string[]; donts: string[] } {
	const dos: string[] = [];
	const donts: string[] = [];
	for (const part of rule.split(/(?<=[.!?])\s+/)) {
		// Cut at commas, semicolons and dashes only where a negation follows, so a plain list
		// ("short, warm and direct") stays one rule.
		// "... plainly and never uses the word 'artisanal'": a negation joined on by "and" or "but"
		// is a don't of its own too, without a comma before it.
		const pieces = part.split(
			new RegExp(String.raw`\s*(?:[,;]|\s[—–-])\s*(?=(?:${JOIN}\s+)?${NEGATION}(?![\p{L}]))|\s+(?=${JOIN}\s+${JOINED}(?![\p{L}]))`, 'iu')
		);
		for (const piece of pieces) {
			const text = piece.replace(new RegExp(String.raw`^${JOIN}\s+`, 'i'), '');
			// "No exclamation marks, no urgency": a list of things not to do is one don't each.
			if (NEGATIVE.test(text)) {
				for (const item of text.split(/\s*,\s*(?=(?:no|never|nor|nie|niemals|kein(?:e|en|er|em|es)?)(?![\p{L}]))/iu)) {
					const said = sentence(item);
					if (said) donts.push(said);
				}
			} else {
				const said = sentence(text);
				if (said) dos.push(said);
			}
		}
	}
	return { dos, donts };
}

// ---------------------------------------------------------------------------------------------
// Words to use and to avoid

/** A word the material says to use or to avoid, with the sentence that says so and where it is. */
export type Term = { word: string; instead?: string; quote: string; from: string };

export type WordLists = { use: Term[]; avoid: Term[] };

/** A text of the brand's material, and what to call where it came from. */
export type Material = { text: string; from: string };

/** The texts the material consists of: what the person brought along, and every read source's words. */
export function materialTexts(draft: Draft | null, sources: Source[]): Material[] {
	const texts: Material[] = [];
	if (draft?.material) texts.push({ text: draft.material, from: 'the material brought along' });
	for (const source of sources) {
		const text = source.extract?.text ?? source.text;
		if (text) texts.push({ text, from: source.name });
	}
	return texts;
}

const QUOTES = /^[\s"'“”‘’«»„]+|[\s"'“”‘’«»„.,;:!?)]+$/g;

/** "artisanal", "crafted" or "hand-made" as the three words they are. Longer pieces are sentences, not words. */
function terms(list: string): string[] {
	return list
		// "cheap, not even once": what follows a negation is a remark, not another word.
		.replace(/\s*,?\s*\b(?:not|never|ever|even|unless|except|because|since)\b.*$/i, '')
		.split(/\s*(?:,|;|\/|\bor\b|\band\b|\bnor\b)\s*/i)
		.map((piece) => piece.replace(QUOTES, '').trim())
		.filter((piece) => piece.length > 1 && piece.split(/\s+/).length <= 3 && !/^(?:it|that|this|them|anything|something|everything|things)\b/i.test(piece));
}

const VERB = String.raw`(?:say|says|write|writes|use the words?|call (?:it|us|ourselves|our \w+|the \w+))`;
const PATTERNS: { re: RegExp; kind: 'avoid' | 'use' | 'pair' }[] = [
	// "Say loaf, not product." / "say neighbours instead of customers"
	{ re: new RegExp(String.raw`\b${VERB}\s+(.+?)\s*(?:,\s*not|,?\s+instead of|,?\s+rather than|,?\s+never)\s+(.+)$`, 'i'), kind: 'pair' },
	// "We never say artisanal." / "Don't write 'cheap'." / "Never use the word premium."
	{ re: new RegExp(String.raw`\b(?:never|don['’]t|do not|we don['’]t|no one should|avoid saying)\s+(?:ever\s+)?${VERB}\s+(.+)$`, 'i'), kind: 'avoid' },
	// "Avoid the word 'premium'." / "Avoid words like synergy and disrupt."
	{ re: /\bavoid (?:the words?|words like|terms like|phrases like)\s+(.+)$/i, kind: 'avoid' },
	// "Banned words: artisanal, crafted."
	{ re: /\b(?:(?:banned|forbidden)(?: words)?|words to avoid|never use)\s*:\s*(.+)$/i, kind: 'avoid' },
	// "We always say loaf." / "Call it the counter." / "Words we use: neighbours, regulars."
	{ re: new RegExp(String.raw`\b(?:we always|always|we prefer to|we like to)\s+${VERB}\s+(.+)$`, 'i'), kind: 'use' },
	{ re: /\b(?:words (?:we|to) use|our words)\s*:\s*(.+)$/i, kind: 'use' }
];

/**
 * The words the material tells writers to use or to avoid, with the sentence it says so in. Only
 * stated rules count ("We never say artisanal."); the brand's copy itself is not mined for words.
 */
export function wordLists(texts: Material[]): WordLists {
	const use: Term[] = [];
	const avoid: Term[] = [];
	const seen = new Set<string>();
	const add = (list: Term[], term: Term) => {
		const key = `${list === use ? 'u' : 'a'}:${term.word.toLowerCase()}`;
		if (seen.has(key)) return;
		seen.add(key);
		list.push(term);
	};
	for (const { text, from } of texts)
		for (const raw of text.split(/(?<=[.!?])\s+|\n+/)) {
			const quote = raw.trim();
			if (!quote || quote.length > 240) continue;
			for (const { re, kind } of PATTERNS) {
				const match = quote.match(re);
				if (!match) continue;
				if (kind === 'pair') {
					// "We never say cheap, not even once" is a word to avoid, not a pair.
					if (/\b(?:never|not|don['’]t|no one should)\s+(?:\w+\s+)?$/i.test(quote.slice(0, match.index))) continue;
					const good = terms(match[1]);
					const bad = terms(match[2]);
					if (!good.length || !bad.length) continue;
					for (const word of good) add(use, { word, instead: bad.join(', '), quote, from });
					for (const word of bad) add(avoid, { word, instead: good.join(', '), quote, from });
				} else {
					const found = terms(match[1]);
					if (!found.length) continue;
					for (const word of found) add(kind === 'use' ? use : avoid, { word, quote, from });
				}
				break;
			}
		}
	return { use, avoid };
}

// ---------------------------------------------------------------------------------------------
// Competitors

/** One colour a competitor is known by: the words as written, and a swatch where they name a colour. */
export type NamedColor = { label: string; hex?: string };

/**
 * "signal red, white" as two colours with swatches. A hex value is taken as it is; otherwise the
 * last word that is a CSS colour name gives the swatch ("signal red" is drawn red). Words that name
 * no colour keep their label and get no swatch.
 */
/**
 * Words whose CSS colour is not what a person means by them: CSS "brown" is a dark red and "gold"
 * a lemon yellow (and CSS "darkgrey" is lighter than "grey"), so a competitor "in brown and gold" would be drawn red and yellow.
 */
const SPOKEN: Record<string, string> = { brown: '#7a4a2a', gold: '#c9a227', golden: '#c9a227', beige: '#d9c7a7', cream: '#f3ead6', rust: '#a9472b', bronze: '#a0703a', copper: '#b4643c', mustard: '#d4a72c', petrol: '#1f5f6b', mint: '#9fd8bf', burgundy: '#7c1d2e', sand: '#d8c4a0', darkgrey: '#4b4b4b', darkgray: '#4b4b4b' };

export function competitorColors(text: string): NamedColor[] {
	return text
		.split(/\s*(?:,|;|\/|\+|&|\band\b|\bwith\b)\s*/i)
		.map((label) => label.trim())
		.filter(Boolean)
		.map((label) => {
			const hex = label.match(/#(?:[0-9a-f]{3}){1,2}\b/i)?.[0];
			if (hex) return { label, hex: formatHex(parse(hex)) };
			const words = label.toLowerCase().split(/\s+/).reverse();
			for (const [i, word] of words.entries()) {
				// "dark grey", "light blue": the pair first, then the word alone.
				const pair = words[i + 1] ? `${words[i + 1]}${word}` : '';
				for (const name of [pair, word]) {
					if (!name || name === 'transparent' || name === 'currentcolor') continue;
					if (SPOKEN[name]) return { label, hex: SPOKEN[name] };
					const color = parse(name);
					if (color) return { label, hex: formatHex(color) };
				}
			}
			return { label };
		});
}

// ---------------------------------------------------------------------------------------------
// Where a decision came from

/**
 * Where a decision came from, in a line ("Read from About us (leaflet), fairly sure"), or nothing
 * for a generated one. For the public (`team` false) only where: how sure the reading was and what
 * it left open are the team's to settle ("worth confirming" is no line for a partner).
 */
export function whereFrom(origin: Origin | undefined, sources: Source[], team = true): string | undefined {
	if (!origin || origin.from === 'generated') return undefined;
	if (origin.from === 'person') return origin.note && team ? `Stated by the team: ${origin.note}` : 'Stated by the team.';
	const names = origin.sources.map((id) => sources.find((source) => source.id === id)?.name).filter(Boolean);
	if (!team) return names.length ? `Read from ${names.join(', ')}.` : 'Read from the brand’s own material.';
	const sure = origin.confidence >= 0.85 ? 'stated outright' : origin.confidence >= 0.7 ? 'fairly sure' : 'read between the lines, worth confirming';
	const where = names.length ? `Read from ${names.join(', ')}` : 'Read from the brand’s material';
	return `${where} (${sure}).${origin.note ? ` ${sentence(origin.note)}` : ''}`;
}

/**
 * A decision read from the brand's material, in one line for a kit page. The public reads only
 * where it came from: the reading's note talks about the model and the material, and once the
 * brand is signed off the person has confirmed it. The team gets the note, and while the brand is
 * a draft a reading below `CONFIDENT` is marked for a look.
 */
export function capturedLine(names: string[], origin: Pick<Origin, 'note' | 'confidence'>, viewer: { team: boolean; published: boolean }): string {
	const where = `Read from ${names.length ? names.join(', ') : 'the brand’s own material'}`;
	if (!viewer.team) return `${where}.`;
	const note = origin.note ? `: ${origin.note.trim().replace(/[.\s]+$/, '')}.` : '.';
	const unsure = !viewer.published && origin.confidence < CONFIDENT ? ' Not certain yet; worth a look in the studio.' : '';
	return `${where}${note}${unsure}`;
}

/** A decision the team stated, in one line: the public does not read the team's note. */
export const personLine = (note: string | undefined, team: boolean) => (note && team ? `Set by the brand team: ${note.trim()}` : 'Set by the brand team.');

// ---------------------------------------------------------------------------------------------
// Texts to take away

export const STRATEGY_NAMES: Record<keyof Strategy, string> = {
	purpose: 'Purpose',
	mission: 'Mission',
	vision: 'Vision',
	audience: 'Audience',
	positioning: 'Positioning',
	competitors: 'Competitors',
	personality: 'Personality'
};

/** The strategy sections that have an answer. */
export const answered = (strategy: Partial<Strategy>) =>
	STRATEGY_FIELDS.filter((field) => {
		const value = strategy[field];
		return value !== undefined && value.length > 0;
	});

/** The values as a Markdown table, to paste into a document. */
export function valuesText(values: Value[]): string {
	const cell = (text: string) => text.replace(/\|/g, '\\|').replace(/\s+/g, ' ').trim();
	return [
		'| Value | What it means | Keywords |',
		'|---|---|---|',
		...values.map((v) => `| ${cell(v.value)} | ${cell(v.meaning)} | ${cell(v.keywords.join(', '))} |`)
	].join('\n');
}

/**
 * Whether a text compares the brand with its competitors: it names one of them, or speaks of
 * competitors or rivals. Such texts (an option's reason, "apart from Afterpay's mint") are for the
 * team; a public brand page reads as the brand's own, not as a comparison.
 */
export function comparesWithCompetitors(text: string | undefined, draft: Pick<Draft, 'strategy'>): boolean {
	if (!text) return false;
	const lower = text.toLowerCase();
	if (/\b(?:competitors?|competition|rivals?)\b/.test(lower)) return true;
	return (draft.strategy.competitors ?? []).some(({ name }) => {
		const plain = name.trim().toLowerCase();
		return plain.length > 2 && lower.includes(plain);
	});
}

/**
 * An option's reason as a kit page shows it. The reason was written to the person choosing among
 * three options, so sentences that compare with the others ("more self-assured than option A")
 * are dropped: the others are gone. For the public (`team` false) a reason that speaks to the
 * person ("your") or compares with competitors is left out whole; it was never meant for partners.
 */
export function kitReason(text: string | undefined, draft: Pick<Draft, 'strategy'>, team: boolean): string {
	if (!text) return '';
	const kept = text
		.split(/(?<=[.!?])\s+/)
		.filter((part) => !/\b(?:options?|proposals?)\s+[ABC]\b|\b[ABC]\s+(?:and|or)\s+[ABC]\b|\b(?:the other|other) (?:two|options?)\b/i.test(part))
		.join(' ')
		.trim();
	if (team) return kept;
	// Written to the person ("your", "dir") or as the assistant ("my recommendation", "meine Empfehlung").
	const spoken = /\b(?:you|your|yours|yourself|du|dir|dich|dein\w*|euch|euer|eure\w*|ich|mein\w*|my)\b/i.test(kept) || /\bI\b/.test(kept);
	if (spoken || comparesWithCompetitors(kept, draft)) return '';
	return kept;
}

/**
 * The story as Markdown: every section that is written, and the values. `publicView` leaves out
 * the comparison with competitors, as the public Story page does.
 */
export function storyText(draft: Draft, publicView = false): string {
	const s = draft.strategy;
	const lines = [`# ${draft.name}: story`, ''];
	for (const field of ['purpose', 'mission', 'vision', 'audience', 'positioning'] as const)
		if (s[field]) lines.push(`## ${STRATEGY_NAMES[field]}`, '', s[field], '');
	if (s.competitors?.length && !publicView) {
		lines.push('## Competitors', '');
		for (const c of s.competitors) lines.push(`- **${c.name}**${c.colors ? ` (${c.colors})` : ''}${c.note ? `: ${c.note}` : ''}`);
		lines.push('');
	}
	if (s.personality?.length) lines.push('## Personality', '', s.personality.join(', '), '');
	if (draft.chosen.values?.length) lines.push('## Values', '', valuesText(draft.chosen.values), '');
	return lines.join('\n').trim() + '\n';
}

/**
 * A brief for anyone who writes for the brand, a person or a model: who it speaks to, the voice as
 * rules, the words, the values it stands on, and the three sample lines to match. Only what is
 * decided goes in; a part that is not decided is left out, not filled in.
 */
export function voiceBrief(draft: Draft, words: WordLists): string {
	const s = draft.strategy;
	const voice = draft.chosen.voice;
	const lines = [`# Writing for ${draft.name}`, ''];
	lines.push(`You are writing as ${draft.name}. Follow this brief for every line: headlines, body copy, buttons, messages, posts.`, '');
	const about = s.positioning || s.mission || draft.idea;
	if (about) lines.push('## What the brand is', '', about, '');
	if (s.audience) lines.push('## Who reads it', '', s.audience, '');
	if (s.personality?.length) lines.push('## Personality', '', s.personality.join(', '), '');
	if (voice?.traits.length) {
		lines.push('## Voice', '');
		for (const { trait, description } of voice.traits) {
			const { dos, donts } = ruleParts(description);
			lines.push(`- **${trait}.** ${[...dos, ...donts].join(' ')}`);
		}
		lines.push('');
	}
	if (words.use.length || words.avoid.length) {
		lines.push('## Words', '');
		const plain = (terms: Term[]) => terms.filter((t) => !t.instead).map((t) => t.word);
		if (plain(words.use).length) lines.push(`- Use: ${plain(words.use).join(', ')}`);
		for (const t of words.use.filter((t) => t.instead)) lines.push(`- Say ${t.word}, not ${t.instead}`);
		if (plain(words.avoid).length) lines.push(`- Never use: ${plain(words.avoid).join(', ')}`);
		lines.push('');
	}
	if (draft.chosen.values?.length) {
		lines.push('## Values to write from', '');
		for (const v of draft.chosen.values) lines.push(`- **${v.value}**: ${v.meaning}`);
		lines.push('');
	}
	if (voice) {
		lines.push(
			'## Lines that sound right',
			'',
			`- Headline: ${voice.samples.headline}`,
			`- Paragraph: ${voice.samples.body}`,
			`- Button: ${voice.samples.button}`,
			''
		);
		lines.push('Match their length, rhythm and tone. Do not copy them word for word.', '');
	}
	return lines.join('\n').trim() + '\n';
}

/**
 * The brand's name as the start of a file name: "Bäckerei Groß & Söhne" is "baeckerei-gross-soehne",
 * not "b-ckerei-gro-s-hne". German letters are spelt out, other accents dropped.
 */
export function fileSlug(name: string): string {
	const spelt = name
		.toLowerCase()
		.replace(/ä/g, 'ae')
		.replace(/ö/g, 'oe')
		.replace(/ü/g, 'ue')
		.replace(/ß/g, 'ss')
		.normalize('NFKD')
		.replace(/[\u0300-\u036f]/g, '');
	return spelt.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'brand';
}

/** The number of words in a line, for the notes under the samples. */
export const wordCount = (text: string) => text.trim().split(/\s+/).filter(Boolean).length;
