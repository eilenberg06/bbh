import type { Extractor } from '../extract.ts';
import { MAX_TEXT } from '../extract.ts';
import { sourceBytes } from '../sources.ts';

/**
 * A pasted text or an uploaded text file: the words themselves are the extract. What they say
 * about the strategy and the voice is read later, when the brand is adopted from its sources.
 */

/** Hex colours named in a text ("our blue is #1d4ed8") are worth keeping. */
const HEX = /#(?:[0-9a-f]{6}|[0-9a-f]{3})\b/gi;

export const extractor: Extractor = {
	kinds: ['text'],
	async read(source) {
		const whole = (source.text ?? (await sourceBytes(source)).toString('utf8')).trim();
		if (!whole) throw new Error('The text is empty.');
		const text = whole.slice(0, MAX_TEXT);
		const words = whole.split(/\s+/).length;
		const colors = [...new Set((whole.match(HEX) ?? []).map((hex) => hex.toLowerCase()))].map((hex) => ({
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
