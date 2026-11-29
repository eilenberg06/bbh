import type { Alternative, Area, Finding } from '#lib/audit.ts';
import { STRATEGY_FIELDS, type Strategy, type Value, type Voice } from '#lib/brand.ts';
import type { Brand, Conflict } from '#lib/brand-json.ts';
import { SOURCE_NAMES } from '#lib/intake.ts';
import type { AuditContext, Rule } from '../index.ts';

/**
 * The rules about words: the strategy, the values, the voice, the brand's name, and what the
 * brand's own guidelines say about its language. They read text only and never call a model, so
 * everything here is a plain test: a word count, a list of words, a pattern.
 *
 * Brands write in any language (German is common here). Word lists exist for English and German,
 * a few for French and Spanish; where a rule needs a list and the text is in a language it has no
 * list for, it says nothing rather than guess. Counting words, sentences and exclamation marks
 * works for every language that puts spaces between words; for scripts that do not (Chinese,
 * Japanese, Thai) only what needs no counting of words is judged.
 *
 * Empty strategy sections and undecided steps are reported by `decisions.ts`, not here.
 */

// ---------------------------------------------------------------- text helpers

/** Scripts written without spaces between words: counting words means nothing there. */
const UNSPACED = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u;

const unspaced = (text: string) => UNSPACED.test(text);

/** The words of a text: runs of letters and digits, apostrophes and hyphens inside a word kept. */
export const wordsOf = (text: string): string[] => text.match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu) ?? [];

/** Sentences, split after ., ! ? and … (and on line breaks). Empty pieces dropped. */
export const sentencesOf = (text: string): string[] =>
	text
		.split(/(?<=[.!?…])\s+|\n+/u)
		.map((part) => part.trim())
		.filter((part) => wordsOf(part).length);

/** Lower case, accents kept apart (ü is not u), punctuation and spacing gone: for "is it the same text". */
const fold = (text: string) =>
	text
		.normalize('NFC')
		.toLocaleLowerCase()
		.replace(/[^\p{L}\p{N}]+/gu, ' ')
		.trim();

/** For "is it the same name": also & = and = und = et, umlauts as their two-letter spelling, no spaces. */
const nameKey = (name: string) =>
	fold(
		name
			.replace(/&/g, ' and ')
			.replace(/ä/gi, 'ae')
			.replace(/ö/gi, 'oe')
			.replace(/ü/gi, 'ue')
			.replace(/ß/g, 'ss')
	)
		.replace(/\b(?:and|und|et|y|en)\b/g, 'and')
		.replace(/\s+/g, '');

/** A piece for a finding id: lower case letters and digits joined by hyphens, short. */
const slug = (text: string) => fold(text).replace(/\s+/g, '-').slice(0, 40) || 'x';

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Whether the text uses the word or phrase. Matches whole words only (any script), case-blind;
 * a longer word may carry a short ending (German and French inflect: "artisanale", "handgemachte").
 */
export function uses(text: string, term: string): boolean {
	const words = wordsOf(term);
	if (!words.length) return false;
	const body = words.map(escape).join('[\\s\\p{P}]+');
	const ending = term.length >= 5 ? '\\p{L}{0,3}' : '';
	return new RegExp(`(?<![\\p{L}\\p{N}])${body}${ending}(?![\\p{L}\\p{N}])`, 'iu').test(text);
}

const quoted = (text: string, max = 120) => `"${text.length > max ? `${text.slice(0, max - 1)}…` : text}"`;

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

const list = (items: string[]) =>
	items.length <= 1 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;

// ---------------------------------------------------------------- languages

/** Short function words that tell the languages apart. A text is only called one language with clear evidence. */
const FUNCTION_WORDS: Record<string, Set<string>> = {
	en: new Set('the a an and or of to in on for with is are was we our you your it this that not no be by at from as'.split(' ')),
	de: new Set('der die das und oder ein eine einen nicht ist sind wir unser unsere sie ihr du dein mit für auf zu von im den dem des auch es bei aus wie nur'.split(' ')),
	fr: new Set('le la les et ou un une des est sont nous notre vous votre avec pour dans sur du au ne pas ce qui que'.split(' ')),
	es: new Set('el la los las y o un una es son nosotros nuestro nuestra usted con para en por del al no lo que'.split(' ')),
	nl: new Set('de het een en of is zijn wij we ons onze jij je u met voor op te van niet ook dat die'.split(' '))
};

export type Language = keyof typeof FUNCTION_WORDS;

/** The language of a text, if its function words say so clearly; `undefined` otherwise. */
export function languageOf(text: string): Language | undefined {
	const words = wordsOf(text.toLocaleLowerCase());
	if (words.length < 3) return undefined;
	const scores = Object.entries(FUNCTION_WORDS)
		.map(([language, set]) => ({ language, hits: words.filter((word) => set.has(word)).length }))
		.sort((a, b) => b.hits - a.hits);
	const [first, second] = scores;
	if (first.hits < 2 || first.hits < second.hits * 1.5) return undefined;
	return first.language;
}

// ---------------------------------------------------------------- strategy

/** Texts that only hold a place: a section that says one of these says nothing. */
const PLACEHOLDERS = new Set(
	[
		'tbd', 'tba', 'todo', 'to do', 'n a', 'na', 'none', 'unknown', 'later', 'xxx', 'x', 'lorem ipsum',
		'folgt', 'kommt noch', 'offen', 'unbekannt', 'keine angabe', 'k a', 'ka', 'tbc', 'à définir', 'a definir',
		'inconnu', 'desconocido', 'por definir', 'pendiente'
	].map(fold)
);

const isPlaceholder = (text: string) => !wordsOf(text).length || PLACEHOLDERS.has(fold(text));

/** The text sections of the strategy, which are sentences (competitors and personality are lists). */
const TEXT_SECTIONS = STRATEGY_FIELDS.filter(
	(field): field is 'purpose' | 'mission' | 'vision' | 'audience' | 'positioning' => field !== 'competitors' && field !== 'personality'
);

/**
 * Whether a section is too short to mean anything: a placeholder, or under four words (in a
 * language written without spaces: under eight characters).
 */
function thinness(text: string): 'empty' | 'short' | undefined {
	if (isPlaceholder(text)) return 'empty';
	if (unspaced(text)) return text.replace(/\s+/g, '').length < 8 ? 'short' : undefined;
	return wordsOf(text).length < 4 ? 'short' : undefined;
}

/** How much two texts share, 0 to 1: the share of the shorter one's words that are also in the other. */
function overlap(a: string, b: string): number {
	const wa = new Set(wordsOf(fold(a)));
	const wb = new Set(wordsOf(fold(b)));
	if (!wa.size || !wb.size) return 0;
	const [small, large] = wa.size <= wb.size ? [wa, wb] : [wb, wa];
	let shared = 0;
	for (const word of small) if (large.has(word)) shared++;
	return shared / small.size;
}

/** Two sections that say the same thing: the same text, or one almost wholly inside the other. */
function sameSections(strategy: Partial<Strategy>): [string, string][] {
	const pairs: [string, string][] = [];
	const filled = TEXT_SECTIONS.filter((field) => strategy[field] && !isPlaceholder(strategy[field]!));
	for (let i = 0; i < filled.length; i++)
		for (let j = i + 1; j < filled.length; j++) {
			const a = strategy[filled[i]]!;
			const b = strategy[filled[j]]!;
			if (fold(a) === fold(b)) pairs.push([filled[i], filled[j]]);
			else if (!unspaced(a + b) && Math.min(wordsOf(a).length, wordsOf(b).length) >= 4 && overlap(a, b) >= 0.9)
				pairs.push([filled[i], filled[j]]);
		}
	return pairs;
}

// ---------------------------------------------------------------- values

/**
 * Values every company claims, in the languages we have lists for. Such a value is fine when its
 * meaning makes it specific to the brand; the rule looks at the meaning before it says anything.
 */
const GENERIC_VALUES = new Set(
	[
		// English
		'quality', 'high quality', 'innovation', 'innovative', 'integrity', 'excellence', 'trust', 'trustworthy', 'passion',
		'passionate', 'customer focus', 'customer first', 'customer centric', 'customer centricity', 'customer orientation',
		'teamwork', 'team spirit', 'collaboration', 'respect', 'sustainability', 'sustainable', 'transparency', 'transparent',
		'reliability', 'reliable', 'commitment', 'accountability', 'responsibility', 'professionalism', 'professional',
		'honesty', 'honest', 'excellence', 'agility', 'agile', 'empowerment', 'leadership', 'creativity', 'creative',
		'diversity', 'growth', 'success', 'value', 'values', 'service', 'efficiency', 'flexibility', 'dedication',
		// German
		'qualität', 'hohe qualität', 'innovation', 'innovativ', 'integrität', 'exzellenz', 'vertrauen', 'leidenschaft',
		'kundenorientierung', 'kundenfokus', 'kundennähe', 'teamwork', 'teamgeist', 'zusammenarbeit', 'respekt',
		'nachhaltigkeit', 'nachhaltig', 'transparenz', 'zuverlässigkeit', 'zuverlässig', 'verantwortung', 'engagement',
		'professionalität', 'ehrlichkeit', 'kreativität', 'vielfalt', 'wachstum', 'erfolg', 'effizienz', 'flexibilität',
		'kompetenz', 'service', 'sicherheit',
		// French and Spanish, the most common ones
		'qualité', 'confiance', 'intégrité', 'passion', 'respect', 'durabilité', 'calidad', 'innovación', 'confianza',
		'integridad', 'excelencia', 'pasión', 'respeto', 'transparencia', 'sostenibilidad', 'compromiso'
	].map(fold)
);

/** Words that fill a sentence about a value without saying anything particular, in English and German. */
const FILLER = new Set(
	[
		// English
		'we', 'us', 'our', 'ours', 'you', 'your', 'everything', 'every', 'everyone', 'all', 'always', 'do', 'does', 'doing',
		'deliver', 'delivering', 'provide', 'providing', 'offer', 'strive', 'striving', 'committed', 'commitment', 'highest',
		'high', 'best', 'top', 'great', 'excellent', 'standards', 'standard', 'quality', 'customers', 'customer', 'clients',
		'client', 'priority', 'value', 'values', 'believe', 'mean', 'means', 'what', 'way', 'make', 'sure', 'ensure', 'very',
		'most', 'important', 'focus', 'core', 'heart', 'matter', 'matters', 'things', 'thing', 'work', 'business', 'company',
		'people', 'world', 'class', 'service', 'services', 'products', 'product', 'solutions', 'solution', 'stand', 'stands',
		'aim', 'goal', 'key', 'essential', 'continuous', 'continuously', 'constantly', 'new', 'better', 'together',
		// German
		'wir', 'uns', 'unser', 'unsere', 'unseren', 'unserem', 'unserer', 'ihr', 'ihre', 'ihnen', 'alles', 'allem', 'alle',
		'immer', 'stets', 'tun', 'machen', 'liefern', 'bieten', 'legen', 'höchsten', 'höchste', 'hohe', 'hohen', 'beste',
		'besten', 'wert', 'werte', 'kunden', 'kundinnen', 'qualität', 'standards', 'standard', 'priorität', 'steht', 'stehen',
		'mittelpunkt', 'glauben', 'bedeutet', 'heißt', 'wichtig', 'wichtigste', 'fokus', 'kern', 'herz', 'arbeit', 'unternehmen',
		'menschen', 'leistung', 'lösungen', 'produkte', 'dienstleistungen', 'ziel', 'jeden', 'jeder', 'jedes', 'tag',
		'kontinuierlich', 'ständig', 'neu', 'besser', 'gemeinsam', 'sorgen', 'dafür', 'sehr'
	].map(fold)
);

/**
 * Whether a value's meaning says something particular to the brand: at least two words that are
 * neither function words nor filler nor the value itself (a number counts). `undefined` if the
 * meaning is in a language we have no filler list for: the rule stays silent then.
 */
export function specificMeaning(value: Value): boolean | undefined {
	const meaning = value.meaning ?? '';
	if (!wordsOf(meaning).length) return false;
	if (unspaced(meaning)) return undefined;
	const language = languageOf(meaning);
	if (language && language !== 'en' && language !== 'de') return undefined;
	if (!language && wordsOf(meaning).length >= 4) return undefined;
	const own = new Set(wordsOf(fold(value.value)));
	const stop = new Set([...FUNCTION_WORDS.en, ...FUNCTION_WORDS.de]);
	const distinct = wordsOf(fold(meaning)).filter(
		(word) => /\d/.test(word) || (!stop.has(word) && !FILLER.has(word) && !own.has(word) && word.length > 2)
	);
	return new Set(distinct).size >= 2;
}

const isGeneric = (value: Value) => GENERIC_VALUES.has(fold(value.value));

// ---------------------------------------------------------------- voice

type VoiceCheck = {
	/** For the finding id. */
	id: string;
	/** Which traits ask for it: matched against the trait's name and its description. */
	cue: RegExp;
	/** What breaks it in the samples, as lines a person can see; empty if nothing does. `undefined`: cannot judge this language. */
	broken(samples: string, language: Language | undefined): string[] | undefined;
	/** What the trait asks for, to finish "The voice is … but". */
	asks: string;
};

const EMOJI = /\p{Extended_Pictographic}/gu;

const HYPE: Partial<Record<Language, RegExp>> = {
	en: /\b(?:best|ultimate|revolutionary|revolutionise|revolutionize|world[- ]class|unbeatable|amazing|incredible|game[- ]chang\w*|unrivalled|unparalleled|number one|#1|best-in-class|cutting[- ]edge|insane(?:ly)?)\b/giu,
	de: /(?<![\p{L}])(?:beste[nrs]?|revolutionär\p{L}*|einzigartig\p{L}*|unschlagbar\p{L}*|weltklasse|sensationell\p{L}*|unglaublich\p{L}*|grandios\p{L}*|nummer eins|spitzen\p{L}*)(?![\p{L}])/giu
};

const URGENCY: Partial<Record<Language, RegExp>> = {
	en: /\b(?:hurry|act now|buy now|order now|don['’]t miss|limited time|last chance|today only|while stocks last|now!|right now|asap)\b/giu,
	de: /(?<![\p{L}])(?:nur heute|schnell zugreifen|jetzt zugreifen|jetzt sofort|nicht verpassen|letzte chance|beeil\p{L}*|solange der vorrat reicht|sofort!)(?![\p{L}])/giu
};

const matches = (text: string, pattern: RegExp) => [...new Set([...text.matchAll(pattern)].map((match) => match[0]))];

const VOICE_CHECKS: VoiceCheck[] = [
	{
		id: 'exclamation',
		cue: /\b(?:calm|unhurried|quiet|gentle|composed|measured|understated|sober|restrained)\b|exclamation|ruhig|gelassen|unaufgeregt|leise|nüchtern|besonnen|ausrufezeichen|calme|posé|tranquilo|sereno/iu,
		asks: 'calm, without exclamation marks',
		broken: (samples) => {
			const count = (samples.match(/[!¡]/g) ?? []).length;
			return count ? [`${plural(count, 'exclamation mark')}`] : [];
		}
	},
	{
		id: 'short',
		cue: /\b(?:short|concise|brief|terse|succinct|crisp|to the point)\b|kurz|knapp|prägnant|bündig|court|concis|breve|conciso/iu,
		asks: 'short',
		broken: (samples) => {
			if (unspaced(samples)) return undefined;
			const long = sentencesOf(samples).filter((sentence) => wordsOf(sentence).length > 20);
			return long.map((sentence) => `a sentence of ${wordsOf(sentence).length} words: ${quoted(sentence, 80)}`);
		}
	},
	{
		id: 'emoji',
		cue: /emoji|\b(?:plain|sober|no[- ]frills)\b|schlicht|nüchtern|sobre/iu,
		asks: 'plain, without emoji',
		broken: (samples) => {
			const found = matches(samples, EMOJI);
			return found.length ? [`emoji ${found.join(' ')}`] : [];
		}
	},
	{
		id: 'modest',
		cue: /\b(?:modest|understated|humble|unpretentious|no hype|superlative\w*|down[- ]to[- ]earth)\b|bescheiden|zurückhaltend|bodenständig|unaufgeregt|superlativ|keine übertreibung|modeste|humilde/iu,
		asks: 'modest, without hype',
		broken: (samples, language) => {
			const pattern = language && HYPE[language];
			if (!pattern) return undefined;
			return matches(samples, pattern).map((word) => quoted(word));
		}
	},
	{
		id: 'urgency',
		cue: /\b(?:unhurried|no urgency|patient|relaxed|no pressure|no rush)\b|kein druck|ohne druck|keine eile|geduldig|entspannt|sans urgence|sin prisa/iu,
		asks: 'unhurried, without pressure to act',
		broken: (samples, language) => {
			const pattern = language && URGENCY[language];
			if (!pattern) return undefined;
			return matches(samples, pattern).map((word) => quoted(word));
		}
	},
	{
		id: 'formal',
		cue: /\b(?:formal|polite|courteous)\b|förmlich|siezt|siezen|per sie|höflich|distanziert/iu,
		asks: 'formal (Sie, not du)',
		broken: (samples, language) => {
			if (language !== 'de') return undefined;
			return matches(samples, /(?<![\p{L}])(?:du|dich|dir|dein|deine|deinen|deinem|deiner|deines)(?![\p{L}])/giu).map((word) => quoted(word));
		}
	},
	{
		id: 'informal',
		cue: /\b(?:informal|casual|familiar)\b|duzt|duzen|per du|locker|lässig/iu,
		asks: 'informal (du, not Sie)',
		broken: (samples, language) => {
			if (language !== 'de') return undefined;
			// "Sie" in the middle of a sentence, capitalised, is the formal you ("sie" is she or they).
			return matches(samples, /(?<=[\p{L},;]\s+)(?:Sie|Ihnen|Ihr|Ihre|Ihren|Ihrem|Ihrer)(?![\p{L}])/gu).map((word) => quoted(word));
		}
	}
];

/** The three sample lines as one text, each line closed so sentences do not run into each other. */
const sampleText = (voice: Voice) =>
	[voice.samples?.headline, voice.samples?.body, voice.samples?.button]
		.map((line) => (line ?? '').trim())
		.filter(Boolean)
		.map((line) => (/[.!?…]$/.test(line) ? line : `${line}.`))
		.join('\n');

/** Limits for the sample lines, as the propose_voice tool asks for them, with a little room. */
const SAMPLE_LIMITS = {
	headline: { words: 12, chars: 90, says: 'under ten words' },
	body: { words: 70, chars: 450, sentences: 4, says: 'two or three sentences' },
	button: { words: 4, chars: 30, says: 'one to three words' }
} as const;

type SampleName = keyof typeof SAMPLE_LIMITS;

/** What is too long about one sample line, or nothing. */
function tooLong(name: SampleName, line: string): string | undefined {
	const limit = SAMPLE_LIMITS[name];
	const chars = line.length;
	if (unspaced(line)) return chars > limit.chars / 2 ? `${chars} characters` : undefined;
	const words = wordsOf(line).length;
	if (words > limit.words) return `${words} words`;
	if (chars > limit.chars) return `${chars} characters`;
	if ('sentences' in limit) {
		const sentences = sentencesOf(line).length;
		if (sentences > limit.sentences) return `${sentences} sentences`;
	}
	return undefined;
}

// ---------------------------------------------------------------- guideline rules about words

/** A rule a guideline states about the brand's language: a word never to use, or no exclamation marks. */
export type WordRule = { kind: 'word'; term: string; sentence: string } | { kind: 'exclamation'; sentence: string };

/** Words that say "not" in a guideline sentence, in the languages we know; a quoted word beside one is a word to avoid. */
const NEGATION =
	/(?<![\p{L}])(?:never|don['’]t|do not|avoid|no|not|without|banned|forbidden|nie|niemals|nicht|kein|keine|keinesfalls|vermeiden|vermeide|vermeidet|verzichten|tabu|verboten|jamais|éviter|évitez|pas|nunca|evitar|evita|evite|nooit|vermijd|vermijden|niet|evitare)(?![\p{L}])/iu;

/** After a quoted word: "… sagen wir nie", "… is off-limits", "… ist tabu". */
const BANNED_AFTER =
	/^\s*(?:(?:sagen|schreiben|verwenden|benutzen)\s+wir\s+(?:nie(?:mals)?|nicht)|(?:is|are)\s+(?:banned|off[- ]limits|forbidden|a no[- ]go)|(?:ist|sind)\s+(?:tabu|verboten|ein\s+no[- ]go)|gibt\s+es\s+(?:bei\s+uns\s+)?nicht)/iu;

const QUOTES =/[“"„«»‚‘]([^“”"„«»‚‘’]{1,40})[”"“»«‘’]|(?<![\p{L}])'([^']{1,40})'(?![\p{L}])/gu;

/** Patterns for an unquoted word to avoid, each with the word in group 1. English and German only. */
const UNQUOTED: RegExp[] = [
	// We never say artisanal. Don't call us a startup. Never use the word "cheap".
	/(?:^|[\s,;:])(?:we\s+|you\s+)?(?:never|don['’]t|do\s+not|won['’]t|must\s+not|should\s+never|shall\s+not)\s+(?:ever\s+)?(?:say|write|call\s+(?:ourselves|us|it|them)|describe\s+(?:ourselves|us|it)\s+as|use\s+the\s+(?:words?|terms?|phrases?|expressions?))\s+(.+)$/iu,
	// Wir sagen nie handgemacht. Wir nennen uns niemals Start-up. Wir verwenden nie das Wort günstig.
	/(?:^|[\s,;:])(?:wir\s+)?(?:sagen|schreiben|nennen\s+uns|bezeichnen\s+uns)\s+(?:nie(?:mals)?|nicht|keinesfalls)\s+(?:als\s+)?(.+)$/iu,
	/(?:^|[\s,;:])(?:wir\s+)?(?:verwenden|benutzen|nutzen|gebrauchen)\s+(?:nie(?:mals)?|nicht|keinesfalls)\s+(?:das\s+Wort|den\s+Begriff|die\s+Wörter|die\s+Begriffe|die\s+Formulierung)\s+(.+)$/iu,
	// Sag nie "super". Schreibt niemals Kunde.
	/(?:^|[\s,;:])(?:sag|sagt|schreib|schreibt)\s+(?:nie(?:mals)?|nicht)\s+(.+)$/iu
];

/** "Words to avoid: cheap, deal, artisanal." in English and German. */
const LISTED =
	/(?:words?\s+(?:to|we)\s+(?:avoid|never\s+use)|avoid\s+(?:the\s+)?words?|never\s+say|banned\s+words?|no[- ]go(?:s|\s+words?)?|wörter,?\s+die\s+wir\s+(?:nie(?:mals)?|nicht)\s+(?:sagen|verwenden|benutzen)|tabuwörter|tabu|vermeiden|nicht\s+sagen|nie\s+sagen)\s*:\s*(.+)$/iu;

const ARTICLES = /^(?:the|a|an|das|der|die|den|ein|eine|einen|le|la|les|un|une|el|los|las|uno|una)\s+/iu;

/** A captured phrase cut to the word or words it names: up to the first punctuation, no article, at most four words. */
function terms(captured: string): string[] {
	const head = captured.split(/[.;:!?()\n]|\s[-–—]\s/u)[0] ?? '';
	return head
		.split(/,|\s+(?:or|and|nor|oder|und|noch|ou|et|o|y)\s+/iu)
		.map((part) => part.replace(/^[\s"'“”„«»‚‘’]+|[\s"'“”„«»‚‘’]+$/gu, '').replace(ARTICLES, '').trim())
		.filter((part) => {
			const words = wordsOf(part);
			if (!words.length || words.length > 4) return false;
			// "We never say no." is a motto, not a word to avoid.
			const stop = new Set([...FUNCTION_WORDS.en, ...FUNCTION_WORDS.de, 'never', 'nie', 'anything', 'something', 'etwas', 'nichts']);
			return words.some((word) => !stop.has(word.toLocaleLowerCase()));
		});
}

/** The rules about words a text states: "We never say artisanal", „Wir sagen nie ‚handgemacht‘“, "No exclamation marks". */
export function wordRules(text: string): WordRule[] {
	const found: WordRule[] = [];
	for (const sentence of sentencesOf(text)) {
		const seenHere = new Set<string>();
		const add = (term: string) => {
			const key = fold(term);
			if (seenHere.has(key)) return;
			seenHere.add(key);
			found.push({ kind: 'word', term, sentence });
		};
		if (/exclamation\s+(?:marks?|points?)|ausrufezeichen|points?\s+d['’]exclamation|signos?\s+de\s+exclamación/iu.test(sentence) && NEGATION.test(sentence))
			found.push({ kind: 'exclamation', sentence });
		const listed = sentence.match(LISTED);
		if (listed) for (const term of terms(listed[1])) add(term);
		// A quoted word is one to avoid only when the "not" stands right before it or the sentence
		// bans it after it: `Our "Country loaf" has no additives` names a loaf, it bans nothing.
		for (const match of sentence.matchAll(QUOTES)) {
			const at = match.index ?? 0;
			const before = sentence.slice(Math.max(0, at - 50), at);
			const after = sentence.slice(at + match[0].length, at + match[0].length + 40);
			if (NEGATION.test(before) || BANNED_AFTER.test(after)) for (const term of terms(match[1] ?? match[2] ?? '')) add(term);
		}
		// Unquoted, only when the rest of the sentence is the word itself: "We never say artisanal."
		// ("We never say no to a challenge" is a motto.)
		for (const pattern of UNQUOTED) {
			const match = sentence.match(pattern);
			const rest = match?.[1].replace(/[.!?…]+$/u, '').trim() ?? '';
			if (match && wordsOf(rest).length <= 3 && !/[,;:]/.test(rest)) for (const term of terms(rest)) add(term);
		}
	}
	return found;
}

/** Every text the brand's material holds, with where it came from, for reading rules out of it. */
function materialTexts({ draft, extracts, captured }: AuditContext): { where: string; text: string }[] {
	const texts: { where: string; text: string }[] = [];
	for (const rule of captured?.guidelineRules ?? []) texts.push({ where: `guideline, ${rule.page}`, text: rule.text });
	for (const { source, extract } of extracts) {
		const where = `${SOURCE_NAMES[source.kind]} ${source.name}`;
		if (extract.text) texts.push({ where, text: extract.text });
		for (const line of extract.copy?.body ?? []) texts.push({ where, text: line });
	}
	for (const entry of captured?.copy.body ?? []) texts.push({ where: entry.evidence[0]?.page ?? 'the captured site', text: entry.value });
	if (draft.material) texts.push({ where: 'the material summary', text: draft.material });
	return texts;
}

// ---------------------------------------------------------------- the brand's name

/** A name as one place writes it. */
type NameSeen = { name: string; where: string; capture?: boolean };

const decode = (text: string) =>
	text
		.replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(parseInt(code, 16)))
		.replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
		.replace(/&quot;/g, '"')
		.replace(/&apos;|&#39;/g, "'")
		.replace(/&lt;/g, '<')
		.replace(/&gt;/g, '>')
		.replace(/&amp;/g, '&');

/** Parts of page titles that most pages share: "Lumen & Rye" in "About: Lumen & Rye" and "Lumen & Rye: slow bread". */
function titleName(brand: Brand): string | undefined {
	const pages = new Map<string, string>();
	// The guideline site has titles of its own ("telli Brand Hub"); they say what the guideline is called, not the brand.
	for (const page of brand.meta.pages ?? []) if (page.title && (page as { kind?: string }).kind !== 'guideline') pages.set(page.url, page.title);
	if (pages.size < 2) return undefined;
	const count = new Map<string, { text: string; n: number }>();
	for (const title of pages.values())
		for (const part of new Set(title.split(/\s*[|–—·•]\s*|:\s+|\s+-\s+/u).map((piece) => piece.trim()).filter(Boolean))) {
			const key = fold(part);
			const entry = count.get(key) ?? { text: part, n: 0 };
			entry.n++;
			count.set(key, entry);
		}
	const best = [...count.values()].sort((a, b) => b.n - a.n)[0];
	return best && best.n >= 2 && best.n >= pages.size / 2 ? best.text : undefined;
}

/** Every place that says what the brand is called, apart from the brand itself. */
function namesSeen({ extracts, captured }: AuditContext, captureTitle?: string): NameSeen[] {
	const seen: NameSeen[] = [];
	for (const { source, extract } of extracts)
		if (extract.facts?.name?.trim()) seen.push({ name: extract.facts.name.trim(), where: `${SOURCE_NAMES[source.kind]} ${source.name}` });
	if (captured) {
		const host = (() => {
			try {
				return new URL(captured.meta.url).host;
			} catch {
				return captured.meta.url;
			}
		})();
		const name = (captureTitle ?? captured.meta.name)?.trim();
		if (name) seen.push({ name, where: `the capture of ${host}`, capture: true });
		const label = captured.logos[0]?.value.svg?.match(/aria-label="([^"]+)"/)?.[1];
		if (label) seen.push({ name: decode(label).replace(/\s+logo$/i, '').trim(), where: `the logo's label on ${host}` });
		const title = titleName(captured);
		if (title) seen.push({ name: title, where: `the page titles of ${host}` });
	}
	return seen;
}

/** Lines the brand uses as slogans: taglines read from the sources and the captured headlines. */
function slogans({ extracts, captured }: AuditContext): string[] {
	return [
		...extracts.flatMap(({ extract }) => [extract.facts?.tagline ?? '', ...(extract.copy?.headlines ?? [])]),
		...(captured?.copy.headlines ?? []).map((entry) => entry.value)
	].filter(Boolean);
}

/**
 * Whether a name reads like a tagline or a sentence rather than a name. Points for each sign: it
 * is one of the brand's slogans (2), it ends like a sentence (2), five or more words (1, seven or
 * more 2), a comma followed by a small letter (1), three or more words in small letters (1). Two
 * points or more is a tagline. "Zeit für Brot" and "Smith, Jones & Partners" stay names.
 */
export function looksLikeTagline(name: string, known: string[] = []): boolean {
	const text = name.trim();
	const words = wordsOf(text);
	if (!words.length) return false;
	let points = 0;
	if (known.some((line) => fold(line) === fold(text)) && words.length >= 2) points += 2;
	if (words.length >= 2 && /[.!?…]$/u.test(text) && !/\b(?:co|inc|ltd|corp|bros|st)\.$/iu.test(text)) points += 2;
	if (words.length >= 7) points += 2;
	else if (words.length >= 5) points += 1;
	if (/,\s*\p{Ll}/u.test(text)) points += 1;
	if (words.filter((word) => /^\p{Ll}/u.test(word)).length >= 3) points += 1;
	return points >= 2;
}

// ---------------------------------------------------------------- the capture's answers

/** The captured site's id and what the person already answered there (`curate_capture`): those questions are settled. */
type Curated = { captureId?: string; title?: string; answers: Record<string, string> };

async function curated(context: AuditContext): Promise<Curated> {
	const captureId =
		context.sources.find((source) => source.kind === 'website' && source.captureId && source.captureId === context.captured?.meta.id)
			?.captureId ?? context.captured?.meta.id;
	if (!captureId) return { answers: {} };
	try {
		// Loaded when needed: the run folder lives under the server's data folder.
		const [{ runDir }, { readCuration }] = await Promise.all([import('../../capture/runs.ts'), import('../../claude-design/curation.ts')]);
		const curation = readCuration(runDir(captureId));
		return { captureId, title: curation.title, answers: curation.answers ?? {} };
	} catch {
		return { captureId, answers: {} };
	}
}

/** Conflict topics other rule files judge: colours (`colors.ts`) and type (`type.ts`). */
const JUDGED_ELSEWHERE = new Set<Conflict['topic']>(['colour', 'type']);

/** A capture question's topic as a person names it, for a title. */
const TOPIC_WORDS: Record<Conflict['topic'], string> = { colour: 'colour', type: 'typefaces', logo: 'logo', shape: 'corners', other: 'other' };

const CONFLICT_AREA: Record<Conflict['topic'], Area> = {
	colour: 'colors',
	type: 'fonts',
	logo: 'logo',
	shape: 'roundness',
	other: 'sources'
};

// ---------------------------------------------------------------- the rules

const finding = (fields: Omit<Finding, 'rule'> & { rule?: string }): Finding => ({ rule: fields.id.split(':')[0], ...fields });

export const rules: Rule[] = [
	{
		id: 'strategy-thin',
		area: 'strategy',
		check({ draft }) {
			const findings: Finding[] = [];
			for (const field of TEXT_SECTIONS) {
				const text = draft.strategy[field];
				if (text === undefined || text.length === 0) continue; // empty: strategy-missing says so
				const thin = thinness(text);
				if (!thin) continue;
				findings.push(
					finding({
						id: `strategy-thin:${field}`,
						area: 'strategy',
						kind: thin === 'empty' ? 'missing' : 'unclear',
						severity: thin === 'empty' ? 'blocker' : 'should',
						title: thin === 'empty' ? `The ${field} only holds a place` : `The ${field} is too short to mean anything`,
						detail: `It says ${quoted(text)}. ${thin === 'empty' ? 'That is a placeholder, not an answer.' : 'A section the later steps argue from needs a sentence that only this brand could say.'}`,
						fix: `Write the ${field} as one or two plain sentences from the material or with the person, and record it with set_strategy.`,
						todo: `Write the ${field} as one or two plain sentences that only this brand could say.`,
					})
				);
			}
			const personality = (draft.strategy.personality ?? []).filter((word) => !isPlaceholder(word));
			if (draft.strategy.personality?.length && personality.length < 3)
				findings.push(
					finding({
						id: 'strategy-thin:personality',
						area: 'strategy',
						kind: 'unclear',
						severity: 'should',
						title: `The personality has ${plural(personality.length, 'word')}`,
						detail: `It says ${personality.length ? list(personality.map((word) => quoted(word))) : 'nothing but placeholders'}. Three to five adjectives give the voice and the look something to follow.`,
						fix: 'Add adjectives for the brand as if it were a person, and record the whole list with set_strategy (personality).',
						todo: 'Add adjectives for the brand as if it were a person: three to five in all.',
					})
				);
			if (draft.strategy.competitors?.length === 1)
				findings.push(
					finding({
						id: 'strategy-thin:competitors',
						area: 'strategy',
						kind: 'unclear',
						severity: 'nice',
						title: 'Only one competitor is named',
						detail: `${draft.strategy.competitors[0].name} is the only alternative on record. With two to five, the colours can be placed against the category rather than against one company.`,
						fix: 'Ask the person who else their customers compare them with, and record the whole list with set_strategy (competitors).',
						todo: 'Name who else your customers compare you with: two to five in all.',
					})
				);
			return findings;
		}
	},
	{
		id: 'strategy-same',
		area: 'strategy',
		check({ draft }) {
			return sameSections(draft.strategy).map(([a, b]) =>
				finding({
					id: `strategy-same:${a}-${b}`,
					area: 'strategy',
					kind: 'unclear',
					severity: 'should',
					title: `The ${a} and the ${b} say the same`,
					detail: `${a}: ${quoted(draft.strategy[a as keyof Strategy] as string)}. ${b}: ${quoted(draft.strategy[b as keyof Strategy] as string)}. Each section answers its own question (why, what, where to, for whom, against whom).`,
					fix: `Rewrite one of them for its own question and record it with set_strategy (${b}).`,
					todo: `Rewrite the ${b} so it answers its own question.`,
				})
			);
		}
	},
	{
		id: 'competitors-colors',
		area: 'strategy',
		check({ draft }) {
			const competitors = draft.strategy.competitors ?? [];
			const blank = competitors.filter((entry) => !entry.colors?.trim() || !wordsOf(entry.colors).length);
			const unknown = competitors.filter((entry) => !blank.includes(entry) && isPlaceholder(entry.colors));
			if (!blank.length && !unknown.length) return [];
			const names = [...blank, ...unknown].map((entry) => entry.name);
			return [
				finding({
					id: 'competitors-colors',
					area: 'strategy',
					kind: 'missing',
					severity: blank.length ? 'should' : 'nice',
					title: `${plural(names.length, 'competitor')} without colours`,
					detail: `No colours on record for ${list(names)}${unknown.length ? ` (${list(unknown.map((entry) => entry.name))}: ${quoted(unknown[0].colors)})` : ''}. The colour step places the brand close to its category or apart from it, and it can only do that against colours it knows.`,
					fix: 'Look the colours up on their websites or ask the person, and record the whole list again with set_strategy (competitors), colours in words with hex values.',
					todo: 'Add the main colours of each competitor, in words and with hex values if you know them.',
				})
			];
		}
	},
	{
		id: 'values-generic',
		area: 'values',
		check({ draft }) {
			const chosen = draft.chosen.values;
			const values = chosen ?? draft.candidates;
			const vague = values.filter((value) => isGeneric(value) && specificMeaning(value) === false);
			return vague.map((value) =>
				finding({
					id: `values-generic:${slug(value.value)}`,
					area: 'values',
					kind: 'unclear',
					severity: chosen ? 'should' : 'nice',
					title: `"${value.value}" is a value every company claims`,
					detail: `${value.meaning ? `Its meaning, ${quoted(value.meaning)}, could be said by anyone.` : 'It has no meaning written down.'} A value only guides the later steps if it says what it means for this brand in particular.`,
					fix: chosen
						? `Ask the person what "${value.value}" means here, in a sentence only this brand could say (or replace it), and record all values again with set_values.`
						: `Sharpen its meaning or leave it out before the person approves the values with set_values.`,
					todo: chosen
						? `Say what "${value.value}" means for this brand, in a sentence only it could say, or replace it.`
						: `Sharpen what "${value.value}" means, or leave it out, before picking the values.`
				})
			);
		}
	},
	{
		id: 'values-count',
		area: 'values',
		check({ draft }) {
			const chosen = draft.chosen.values;
			if (chosen) {
				if (chosen.length >= 5 && chosen.length <= 6) return [];
				const many = chosen.length > 6;
				const alternatives: Alternative[] | undefined = many
					? [
							{
								label: 'A',
								title: `Keep the first six: ${list(chosen.slice(0, 6).map((value) => value.value))}`,
								note: `Leaves out ${list(chosen.slice(6).map((value) => value.value))}.`,
								action: { tool: 'set_values', input: { values: chosen.slice(0, 6) } }
							}
						]
					: undefined;
				return [
					finding({
						id: 'values-count',
						area: 'values',
						kind: many ? 'wrong' : 'missing',
						severity: 'should',
						title: `The brand has ${plural(chosen.length, 'value')}, not five or six`,
						detail: many
							? `${list(chosen.map((value) => value.value))}. More than six cannot all guide a decision; the later steps pick from their keywords.`
							: `${list(chosen.map((value) => value.value))}. With fewer than five the fonts, colours and voice have little to be argued from.`,
						fix: many
							? 'Ask the person which five or six matter most and record them with set_values.'
							: 'Ask the person what else the brand stands for (propose_values puts candidates on the table) and record five or six with set_values.',
						todo: many ? 'Pick the five or six values that matter most.' : 'Say what else the brand stands for, until there are five or six values.',
						alternatives
					})
				];
			}
			if (draft.candidates.length && draft.candidates.length < 5)
				return [
					finding({
						id: 'values-count',
						area: 'values',
						kind: 'missing',
						severity: 'should',
						title: `Only ${plural(draft.candidates.length, 'candidate value')} to pick from`,
						detail: `On the table: ${list(draft.candidates.map((value) => value.value))}. The brand keeps five or six, so these are too few to choose from.`,
						fix: 'Put eight to ten candidates on the table with propose_values (keep the ones the material states), then record five or six with set_values.',
						todo: 'Ask for eight to ten candidate values, then pick five or six.',
					})
				];
			return [];
		}
	},
	{
		id: 'voice-samples',
		area: 'voice',
		check({ draft }) {
			const voice = draft.chosen.voice;
			if (!voice) return [];
			const findings: Finding[] = [];
			const samples = voice.samples ?? { headline: '', body: '', button: '' };
			const missing = (Object.keys(SAMPLE_LIMITS) as SampleName[]).filter((name) => !samples[name]?.trim());
			if (missing.length)
				findings.push(
					finding({
						id: 'voice-samples:missing',
						area: 'voice',
						kind: 'missing',
						severity: 'should',
						title: `The voice has no sample ${list(missing)}`,
						detail: 'The samples show the voice at work (the kit sets them as a real headline, paragraph and button); a voice without them is a description nobody has tried.',
						fix: 'Propose the voice again with propose_voice, with all three samples written in it, and record the pick with choose.',
						todo: 'Ask for the voice again with a sample headline, paragraph and button written in it.',
					})
				);
			// Samples read from the material are the brand's own lines: if they break a trait read from the
			// same material, the reading of the trait is what is off, and their length is the brand's own.
			const ownWords = draft.origins?.voice?.from === 'captured';
			for (const name of Object.keys(SAMPLE_LIMITS) as SampleName[]) {
				const line = samples[name]?.trim();
				if (!line || ownWords) continue;
				const long = tooLong(name, line);
				if (long)
					findings.push(
						finding({
							id: `voice-samples:long-${name}`,
							area: 'voice',
							kind: 'wrong',
							severity: 'should',
							title: `The sample ${name} is too long`,
							detail: `${quoted(line)} has ${long}; a ${name} should be ${SAMPLE_LIMITS[name].says}.`,
							fix: 'Propose the voice again with propose_voice with a shorter sample, and record the pick with choose.',
							todo: `Ask for the voice again with a shorter sample ${name}.`,
						})
					);
			}
			const text = sampleText(voice);
			if (!text) return findings;
			const language = languageOf(text);
			for (const check of ownWords ? [] : VOICE_CHECKS) {
				const traits = (voice.traits ?? []).filter((entry) => check.cue.test(`${entry.trait} ${entry.description}`));
				if (!traits.length) continue;
				const broken = check.broken(text, language);
				if (!broken?.length) continue;
				findings.push(
					finding({
						id: `voice-samples:breaks-${check.id}`,
						area: 'voice',
						kind: 'wrong',
						severity: 'should',
						title: `The samples break the voice's own trait "${traits[0].trait}"`,
						detail: `The voice is ${check.asks} (${traits.map((entry) => `${entry.trait}: ${quoted(entry.description, 80)}`).join('; ')}), but its samples have ${list(broken)}.`,
						evidence: [`headline ${quoted(samples.headline ?? '')}`, `body ${quoted(samples.body ?? '')}`, `button ${quoted(samples.button ?? '')}`],
						fix: 'Propose the voice again with propose_voice, with samples written as the traits say, and record the pick with choose.',
						todo: 'Ask for the voice again with samples written the way its traits say.',
					})
				);
			}
			// A trait that names its own forbidden word: "Never says 'cheap'".
			for (const entry of voice.traits ?? [])
				for (const rule of wordRules(entry.description))
					if (rule.kind === 'word' && uses(text, rule.term))
						findings.push(
							finding({
								id: `voice-samples:uses-${slug(rule.term)}`,
								area: 'voice',
								kind: 'wrong',
								severity: 'should',
								title: `The samples say "${rule.term}", which the voice rules out`,
								detail: `The trait "${entry.trait}" says ${quoted(entry.description)}.`,
								fix: 'Propose the voice again with propose_voice, with samples that keep the rule, and record the pick with choose.',
								todo: `Ask for the voice again with samples that do not say "${rule.term}".`,
							})
						);
			return findings;
		}
	},
	{
		id: 'brand-name',
		area: 'strategy',
		async check(context) {
			const { draft } = context;
			const name = draft.name?.trim() ?? '';
			const known = slogans(context);
			const curation = await curated(context);
			const seen = namesSeen(context, curation.title);
			const findings: Finding[] = [];
			const others = [...new Map(seen.map((entry) => [entry.name, entry])).values()];
			if (name && looksLikeTagline(name, known)) {
				const names = others.filter((entry) => !looksLikeTagline(entry.name, known) && fold(entry.name) !== fold(name));
				const candidates = [...new Map(names.map((entry) => [nameKey(entry.name), entry])).values()];
				findings.push(
					finding({
						id: 'brand-name:tagline',
						area: 'strategy',
						kind: 'wrong',
						severity: 'blocker',
						title: `The brand's name, "${name}", reads like a tagline`,
						detail: `${candidates.length ? `The material calls the brand ${list(candidates.map((entry) => `"${entry.name}" (${entry.where})`))}.` : 'No other name was found in the material.'} The name is set on the logo, the kit and every export, so it has to be the name itself.`,
						fix: 'Ask the person how the name is written, then correct it with rename_brand; the decisions stay as they are.',
						todo: 'Say how the name is written, and correct it; the decisions stay as they are.',
						alternatives: candidates.slice(0, 3).map((entry, i) => ({
							label: 'ABC'[i],
							title: `Call it "${entry.name}"`,
							note: `As ${entry.where} writes it.`,
							action: { tool: 'rename_brand', input: { name: entry.name } }
						}))
					})
				);
				return findings;
			}
			if (!name) return findings;
			for (const entry of others) {
				if (entry.name === name) continue;
				const same = nameKey(entry.name) === nameKey(name);
				const tagline = !same && looksLikeTagline(entry.name, known);
				const longer = !same && !tagline && (nameKey(entry.name).includes(nameKey(name)) || nameKey(name).includes(nameKey(entry.name)));
				const id = `brand-name:${slug(entry.name)}`;
				const fixCapture: Alternative | undefined =
					entry.capture && curation.captureId
						? {
								label: 'A',
								title: `Name the capture "${name}"`,
								note: `The capture's design-system export then carries the brand's name instead of ${quoted(entry.name)}.`,
								action: { tool: 'curate_capture', input: { id: curation.captureId, title: name } }
							}
						: undefined;
				if (tagline)
					findings.push(
						finding({
							id,
							area: 'strategy',
							kind: 'wrong',
							severity: 'should',
							title: `${entry.where[0].toUpperCase()}${entry.where.slice(1)} calls the brand "${entry.name}", which reads like a tagline`,
							detail: `The brand is called "${name}". ${quoted(entry.name)} is one of its slogans or reads like one${entry.capture ? ', most likely the page title taken for the name' : ''}; anything built from that source would carry it as the name.`,
							evidence: [entry.where],
							fix: entry.capture
								? `Record the right name for the capture with curate_capture (title "${name}"), or accept this finding if nothing is exported from the capture.`
								: 'Nothing in the brand needs to change. Accept this finding once the person confirms the name.',
							todo: `Confirm that the brand is called "${name}".`,
							alternatives: fixCapture ? [fixCapture] : undefined
						})
					);
				else if (same || longer)
					findings.push(
						finding({
							id,
							area: 'strategy',
							kind: 'unclear',
							severity: fold(entry.name).replace(/\s/g, '') === fold(name).replace(/\s/g, '') || longer ? 'nice' : 'should',
							title: `The name is written "${entry.name}" in ${entry.where}`,
							detail: longer
								? `The brand is called "${name}"; ${quoted(entry.name)} is a longer form (a legal name or a name with its category). Worth knowing which one goes on the logo and in the kit.`
								: `The brand is called "${name}". The two are the same name written differently; a design system writes its name one way.`,
							evidence: [entry.where],
							fix: `Ask the person which spelling is right. If it is "${name}", accept this finding; if not, the brand's name has to be corrected (start_brand with replace, after the person confirms).`,
							todo: `Say which spelling is right; if it is "${name}", keep it.`,
							alternatives: fixCapture ? [fixCapture] : undefined
						})
					);
				else
					findings.push(
						finding({
							id,
							area: 'strategy',
							kind: 'unclear',
							severity: 'should',
							title: `${entry.where[0].toUpperCase()}${entry.where.slice(1)} names the brand "${entry.name}"`,
							detail: `The brand is called "${name}". Either the source is about something else (a parent company, a product, a former name) or one of the two is wrong.`,
							evidence: [entry.where],
							fix: `Ask the person. If the source is not about this brand, remove it (remove_source); if "${entry.name}" is right, the brand's name has to be corrected.`,
							todo: `Say whether ${entry.where} is about this brand; if not, remove it, and if "${entry.name}" is the right name, correct the brand's name.`,
							alternatives: fixCapture ? [fixCapture] : undefined
						})
					);
			}
			return findings;
		}
	},
	{
		id: 'capture-conflicts',
		area: 'sources',
		async check(context) {
			const conflicts = (context.captured?.conflicts ?? []).filter((conflict) => !JUDGED_ELSEWHERE.has(conflict.topic));
			if (!conflicts.length) return [];
			const { captureId, answers } = await curated(context);
			// A capture without a guideline site has only the site to compare with itself (Klarna's four radii).
			const guided =
				(context.captured?.meta.pages ?? []).some((page) => (page as { kind?: string }).kind === 'guideline') ||
				context.sources.some((source) => source.kind === 'website' && Boolean(source.guidelineUrl));
			return conflicts
				.filter((conflict) => !answers[conflict.id]?.trim())
				.map((conflict) => {
					const alternatives: Alternative[] = [];
					const answer = (text: string) => (captureId ? { tool: 'curate_capture', input: { id: captureId, answers: { [conflict.id]: text } } } : undefined);
					if (conflict.declared)
						alternatives.push({
							label: 'A',
							title: `Follow the guidelines: ${conflict.declared}`,
							note: 'The guidelines are what the brand team wrote down; the site drifted from them.',
							action: answer(`Follow the guidelines: ${conflict.declared}`.slice(0, 500))
						});
					if (conflict.observed)
						alternatives.push({
							label: alternatives.length ? 'B' : 'A',
							title: `Follow the site: ${conflict.observed}`,
							note: 'The site is what customers see today; the guidelines are out of date.',
							action: answer(`Follow the site: ${conflict.observed}`.slice(0, 500))
						});
					return finding({
						id: `capture-conflicts:${slug(conflict.id)}`,
						area: CONFLICT_AREA[conflict.topic],
						kind: 'unclear',
						severity: 'should',
						title: conflict.question.length > 100 ? `${guided ? 'The site and its guidelines disagree' : 'The site disagrees with itself'} (${TOPIC_WORDS[conflict.topic]})` : conflict.question,
						detail: [
							conflict.question,
							conflict.declared ? `Guidelines: ${conflict.declared}.` : '',
							conflict.observed ? `Site: ${conflict.observed}.` : ''
						]
							.filter(Boolean)
							.join(' '),
						evidence: conflict.evidence.map((evidence) => `${evidence.page}, ${evidence.where}`),
						fix: `Ask the person which is right and record the answer with curate_capture (answers, question ${conflict.id}); then decide the step to match.`,
						todo: 'Say which is right, the guidelines or the site, and decide the step to match.',
						alternatives: alternatives.length ? alternatives : undefined
					});
				});
		}
	},
	{
		id: 'guideline-words',
		area: 'voice',
		check(context) {
			const { draft } = context;
			const rulesFound = new Map<string, { rule: WordRule; where: string[] }>();
			for (const { where, text } of materialTexts(context))
				for (const rule of wordRules(text)) {
					const key = rule.kind === 'word' ? `word:${fold(rule.term)}` : 'exclamation';
					const entry = rulesFound.get(key) ?? { rule, where: [] };
					if (!entry.where.includes(where)) entry.where.push(where);
					rulesFound.set(key, entry);
				}
			if (!rulesFound.size) return [];
			const chosen = draft.chosen.voice;
			const voices: { voice: Voice; name: string }[] = chosen
				? [{ voice: chosen, name: 'the voice' }]
				: (draft.options.voice ?? []).map((option) => ({ voice: option.value, name: `option ${option.label}` }));
			const findings: Finding[] = [];
			for (const { rule, where } of rulesFound.values()) {
				const what = rule.kind === 'word' ? `never to say "${rule.term}"` : 'not to use exclamation marks';
				const id = `guideline-words:${rule.kind === 'word' ? slug(rule.term) : 'exclamation'}`;
				const evidence = where.map((place) => `${place}: ${quoted(rule.sentence)}`);
				const carries = (voice: Voice) =>
					(voice.traits ?? []).some((entry) => {
						const text = `${entry.trait} ${entry.description}`;
						return rule.kind === 'word' ? uses(text, rule.term) : /exclamation|ausrufezeichen/iu.test(text);
					});
				const breaks = (voice: Voice) => {
					const text = sampleText(voice);
					return rule.kind === 'word' ? uses(text, rule.term) : /[!¡]/.test(text);
				};
				if (!voices.length) {
					findings.push(
						finding({
							id,
							area: 'voice',
							kind: 'missing',
							severity: 'nice',
							title: `The guidelines say ${what}`,
							detail: `${quoted(rule.sentence)} The voice is not decided yet; when it is proposed, one of its traits should carry this rule.`,
							evidence,
							fix: 'When proposing the voice with propose_voice, write the rule into a trait of every option.',
							todo: 'When the voice is proposed, make sure each option carries this rule.',
						})
					);
					continue;
				}
				const broken = voices.filter(({ voice }) => breaks(voice));
				const uncarried = voices.filter(({ voice }) => !carries(voice));
				if (broken.length)
					findings.push(
						finding({
							id,
							area: 'voice',
							kind: 'wrong',
							severity: 'should',
							title: `The guidelines say ${what}, and ${chosen ? 'the voice samples do' : `the samples of ${list(broken.map((entry) => entry.name))} do`}`,
							detail: `${quoted(rule.sentence)} ${chosen ? 'The voice' : list(broken.map((entry) => entry.name))} ${rule.kind === 'word' ? `uses "${rule.term}"` : 'uses exclamation marks'} in its samples.`,
							evidence,
							fix: 'Propose the voice again with propose_voice, with the rule written into a trait and samples that keep it, and record the pick with choose.',
							todo: 'Ask for the voice again with this rule in its traits and samples that keep it.',
						})
					);
				else if (uncarried.length)
					findings.push(
						finding({
							id,
							area: 'voice',
							kind: 'missing',
							severity: chosen ? 'should' : 'nice',
							title: `The guidelines say ${what}; ${chosen ? 'the voice does not carry it' : `${list(uncarried.map((entry) => entry.name))} ${uncarried.length === 1 ? 'does' : 'do'} not carry it`}`,
							detail: `${quoted(rule.sentence)} No trait of ${chosen ? 'the voice' : list(uncarried.map((entry) => entry.name))} says so, so writers and models working from the voice will not know it.`,
							evidence,
							fix: chosen
								? 'Propose the voice again with propose_voice, with a trait that states the rule (for example "Plain: says bread, never artisanal"), and record the pick with choose; or accept this finding if the rule is no longer wanted.'
								: 'Before choosing, propose the voice again with propose_voice and write the rule into a trait of every option.',
							todo: chosen
								? 'Add this rule to the voice, or say that it is no longer wanted.'
								: 'Before picking a voice, have this rule written into each option.'
						})
					);
			}
			return findings;
		}
	}
];
