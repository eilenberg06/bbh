import type { Adopter } from '../index.ts';
import { readColors } from '../colors/reading.ts';

/**
 * The brand's own colours as the colour decision (the reading itself is in `adopt/colors/`).
 *
 * Of the alternatives, those that are still the brand's colours (repaired for contrast, or the
 * other version of a colour the material names twice) carry the reading's origin, so picking one
 * records the decision as captured. Only the palette computed from the brand colour is ours.
 */
export const adopter: Adopter = {
	area: 'colors',
	read: async (evidence) => {
		const reading = readColors(evidence);
		if (!reading?.alternatives) return reading;
		return {
			...reading,
			alternatives: reading.alternatives.map((alternative) =>
				alternative.title.startsWith('Computed from')
					? alternative
					: { ...alternative, origin: { ...reading.origin, note: `${alternative.title}: ${reading.origin.note ?? reading.title}` } }
			)
		};
	}
};
