/**
 * The look a brand's pages wear while it is still being worked out: what is decided, then what was
 * read from the brand's own material and not yet adopted (the studio state's `preview`), then the
 * neutral defaults. Safe in the browser.
 */
import type { Draft } from './brand.ts';
import { DEFAULT_LOOK, type Look } from './theme.ts';

/** The parts of a brand that a page can wear, in the builder's order. */
export const VISUAL_STEPS = ['fonts', 'colors', 'roundness', 'surface', 'motion'] as const;
export type VisualStep = (typeof VISUAL_STEPS)[number];

/** True while at least one visual step has no decision, so a preview still has something to add. */
export const visualOpen = (draft?: Draft | null) => VISUAL_STEPS.some((step) => draft?.chosen[step] === undefined);

/**
 * Per visual step: the decision wins, else the preview's reading, else the default. Without a
 * preview this is `lookOf(draft)`.
 */
export function lookSoFar(draft?: Draft | null, preview?: Partial<Look> | null): Look {
	const look: Look = { ...DEFAULT_LOOK };
	for (const step of VISUAL_STEPS) {
		const value = draft?.chosen[step] ?? preview?.[step];
		if (value) Object.assign(look, { [step]: value });
	}
	return look;
}
