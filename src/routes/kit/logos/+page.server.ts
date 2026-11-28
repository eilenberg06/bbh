import type { Origin } from '#lib/brand.ts';
import type { Measure } from '#lib/components/kit/logos/geometry.ts';
import { board, file } from '#lib/server/board.ts';
import { lookOf } from '#lib/theme.ts';
import { luminance, measure } from './measure.ts';
import type { PageServerLoad } from './$types';

/**
 * What the Logos page needs beyond the kit's layout data: the story of the chosen logo from the
 * board (what it shows, the idea it was drawn from, the approved animation) and its measurements.
 * The logo itself and its exports come from the layout.
 */

export type LogoStory = {
	/** What the drawing shows, as it was asked for. */
	subject: string;
	/** The one-line idea it was drawn from, when it came from the ideas on the board. */
	pitch?: string;
	/** A flat geometric mark designed in the brand's colours, rather than a drawing. */
	stylised: boolean;
	/** The approved animation's movement, in words. */
	motion?: string;
	/** Where it came from, when it was taken from the brand's own material. */
	origin?: Origin;
};

export const load: PageServerLoad = async ({ parent }) => {
	const { draft } = await parent();
	const n = draft?.chosen.logo;
	if (!draft || n === undefined) return { story: null, measure: null, brandTextIsLight: true };

	const look = lookOf(draft);
	const { ideas, logos } = await board();
	const logo = logos.find((entry) => entry.n === n);
	const idea = logo && ideas.find((entry) => entry.subject === logo.subject);
	const approved = logo?.animations.find((animation) => animation.approved && animation.built);
	const origin = draft.origins?.logo;
	const story: LogoStory | null = logo
		? {
				subject: logo.subject,
				...(idea?.pitch ? { pitch: idea.pitch } : {}),
				stylised: logo.stylised,
				...(approved ? { motion: approved.motion } : {}),
				...(origin && origin.from !== 'generated' ? { origin } : {})
			}
		: null;

	const svg = await file(`logo-${n}.svg`).catch(() => undefined);
	const measured: Measure | null =
		(svg &&
			measure(svg, {
				light: look.colors.light.background,
				dark: look.colors.dark.background,
				brand: look.colors.light.primary
			})) ||
		null;

	return {
		story,
		measure: measured,
		/** Whether text on the brand colour is light: then the white one-colour logo belongs on it. */
		brandTextIsLight: (luminance(look.colors.light['primary-foreground']) ?? 1) > 0.4
	};
};
