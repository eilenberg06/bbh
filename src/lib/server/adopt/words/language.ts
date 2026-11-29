/**
 * The language a brand's own words are in, from its copy alone: a count of the commonest small
 * words of English, German, French, Spanish, Italian and Dutch. No model is needed, and a page of
 * copy settles it; a short or mixed text is left as English, the pages' own language.
 */

const STOP_WORDS: Record<string, string[]> = {
	en: ['the', 'and', 'of', 'to', 'is', 'in', 'for', 'with', 'you', 'your', 'we', 'our', 'are', 'it', 'that', 'on', 'from', 'by', 'this', 'be'],
	de: ['der', 'die', 'das', 'und', 'ist', 'nicht', 'mit', 'sie', 'wir', 'ein', 'eine', 'für', 'auf', 'den', 'dem', 'zu', 'von', 'ihr', 'unsere', 'auch', 'sich', 'im'],
	fr: ['le', 'la', 'les', 'et', 'est', 'des', 'une', 'pour', 'avec', 'vous', 'nous', 'dans', 'sur', 'pas', 'que', 'qui', 'du', 'au', 'votre', 'notre'],
	es: ['el', 'los', 'las', 'y', 'es', 'una', 'para', 'con', 'por', 'que', 'del', 'su', 'nuestro', 'nuestra', 'tu', 'más', 'como', 'se', 'lo', 'al'],
	it: ['il', 'gli', 'e', 'è', 'una', 'per', 'con', 'che', 'del', 'della', 'nostro', 'nostra', 'sono', 'non', 'più', 'come', 'alla', 'nel', 'dei', 'tua'],
	nl: ['de', 'het', 'een', 'en', 'is', 'van', 'voor', 'met', 'niet', 'wij', 'onze', 'jouw', 'je', 'ook', 'zijn', 'naar', 'bij', 'dat', 'op', 'uw']
};

const SETS = Object.fromEntries(Object.entries(STOP_WORDS).map(([tag, words]) => [tag, new Set(words)]));

/** A language tag (`de`), or `en` when the words do not clearly say another language. */
export function languageOf(text: string): string {
	const words = text.toLowerCase().match(/\p{L}+/gu) ?? [];
	const counts = Object.fromEntries(Object.keys(SETS).map((tag) => [tag, 0]));
	for (const word of words) for (const tag of Object.keys(SETS)) if (SETS[tag].has(word)) counts[tag]++;
	const [best, count] = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
	// Enough small words, and clearly more than English has: brand names and a stray English line do not tip it.
	if (best === 'en' || count < 12 || count < counts.en * 1.5) return 'en';
	return best;
}

const NAMES: Record<string, string> = { en: 'English', de: 'German', fr: 'French', es: 'Spanish', it: 'Italian', nl: 'Dutch' };

/** The language's name in English, for the model: "German". */
export const languageName = (tag: string) => NAMES[tag.split('-')[0].toLowerCase()] ?? tag;
