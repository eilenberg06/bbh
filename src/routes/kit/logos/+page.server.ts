import type { Origin } from '#lib/brand.ts';
import { GROUNDS, READS_WELL, type Ground, type Measure } from '#lib/components/kit/logos/geometry.ts';
import { availableFile, candidatesFor, place, type Placement } from '#lib/components/kit/logos/versions.ts';
import { board, file } from '#lib/server/board.ts';
import { selfFetch } from '#lib/server/links.ts';
import { lookOf } from '#lib/theme.ts';
import { luminance, measure } from './measure.ts';
import type { PageServerLoad } from './$types';

/**
 * What the Logos page needs beyond the kit's layout data: the story of the chosen logo from the
 * board (what it shows, the idea it was drawn from, the approved animation), its measurements, and
 * for each ground the version that reads there. The logo itself and its exports come from the layout.
 *
 * Every version of the pack is measured on every ground, so the page puts on each ground a file
 * that is seen there (a white logo on the light ground is not), and says so when none is.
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

/** The versions whose colours differ from the logo's, measured as well. */
const VERSIONS = ['logo-on-light.svg', 'logo-on-dark.svg', 'logo-on-primary.svg', 'logo-mono-black.svg', 'logo-mono-white.svg'];

export const load: PageServerLoad = async ({ parent }) => {
	const { draft, exports } = await parent();
	const n = draft?.chosen.logo;
	if (!draft || n === undefined) return { story: null, measure: null, brandTextIsLight: true, placements: null };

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

	const grounds: Record<Ground, string> = {
		light: look.colors.light.background,
		dark: look.colors.dark.background,
		brand: look.colors.light.primary
	};
	const svg = await file(`logo-${n}.svg`).catch(() => undefined);
	const measured: Measure | null = (svg && measure(svg, grounds)) || null;

	// The pack's versions, measured the same way. One that cannot be had is left out of the choice.
	const reads: Record<string, Record<Ground, number> | undefined> = { 'logo.svg': measured?.reads };
	const strong: Record<string, Record<Ground, number> | undefined> = { 'logo.svg': measured?.strong };
	await Promise.all(
		VERSIONS.map(async (name) => {
			const entry = availableFile(exports, name);
			if (!entry) return;
			const response = await selfFetch(entry.href).catch(() => undefined);
			if (!response?.ok) return;
			const result = measure(await response.text(), grounds);
			reads[name] = result?.reads;
			strong[name] = result?.strong;
		})
	);

	const brandTextIsLight = (luminance(look.colors.light['primary-foreground']) ?? 1) > 0.4;
	const placements = Object.fromEntries(
		GROUNDS.map((ground) => [ground, place(ground, candidatesFor(ground, brandTextIsLight), reads, READS_WELL, strong)])
	) as Record<Ground, Placement>;

	return {
		story,
		measure: measured,
		/** Whether text on the brand colour is light: then the white one-colour logo belongs on it. */
		brandTextIsLight,
		/** For each ground, the version that reads there (or, where none does, the logo on a ground where it does). */
		placements
	};
};
