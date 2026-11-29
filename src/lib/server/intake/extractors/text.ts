import type { Extractor } from '../extract.ts';
import { MAX_TEXT } from '../extract.ts';
import { sourceBytes } from '../sources.ts';
import { decodeText } from '../text-file.ts';

/**
 * A pasted text or an uploaded text file: the words themselves are the extract. What they say
 * about the strategy and the voice is read later, when the brand is adopted from its sources.
 */

/** Hex colours named in a text ("our blue is #1d4ed8") are worth keeping. */
const HEX = /#(?:[0-9a-f]{6}|[0-9a-f]{3})\b/gi;

/** Words near a hex value that say it is a colour, in English and German. */
const COLOUR_WORDS = /colou?r|farbe|hex|rgb|pantone|cmyk|ral\b/i;

/**
 * A six-digit value is a colour. A three-digit one made only of digits ("order #100", "Nr. #250")
 * is more often a number, so it counts only with a word nearby that says it is a colour.
 */
export function isColour(hex: string, text: string, at: number): boolean {
	if (hex.length === 7 || /[a-f]/i.test(hex)) return true;
	return COLOUR_WORDS.test(text.slice(Math.max(0, at - 40), at + hex.length + 20));
}

export const extractor: Extractor = {
	kinds: ['text'],
	async read(source) {
		const whole = (source.text ?? decodeText(await sourceBytes(source), source.name).text).trim();
		if (!whole) throw new Error('The text is empty.');
		const text = whole.slice(0, MAX_TEXT);
		const words = whole.split(/\s+/).length;
		const named = [...whole.matchAll(HEX)].filter((match) => isColour(match[0], whole, match.index ?? 0)).map((match) => match[0].toLowerCase());
		const colors = [...new Set(named)].map((hex) => ({
			hex: hex.length === 4 ? `#${[...hex.slice(1)].map((c) => c + c).join('')}` : hex,
			share: 0,
			where: 'named in the text'
		}));
		return {
			summary: `${words} words of text${colors.length ? `, naming ${colors.length} colour${colors.length === 1 ? '' : 's'}` : ''}.`,
			text,
			...(colors.length ? { colors } : {}),
			notes: whole.length > MAX_TEXT ? [`Only the first ${MAX_TEXT} characters are kept.`] : []
		};
	}
};
