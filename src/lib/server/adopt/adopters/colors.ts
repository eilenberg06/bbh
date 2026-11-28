import type { Adopter } from '../index.ts';
import { readColors } from '../colors/reading.ts';

/** The brand's own colours as the colour decision (the reading itself is in `adopt/colors/`). */
export const adopter: Adopter = {
	area: 'colors',
	read: async (evidence) => readColors(evidence)
};
