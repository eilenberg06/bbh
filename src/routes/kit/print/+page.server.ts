import { colourSheet } from '#lib/components/kit/colors/sheet.ts';
import type { Measure } from '#lib/components/kit/logos/geometry.ts';
import { board, file } from '#lib/server/board.ts';
import { lookOf } from '#lib/theme.ts';
import { luminance, measure } from '../logos/measure.ts';
import { CHAPTERS, pagesFrom, scaleFrom } from './chapters.ts';
import type { PageServerLoad } from './$types';

/**
 * What the printed kit needs beyond the kit's layout data: the colour sheet, the chosen logo's
 * story and measurements (as the Colours and Logos pages work them out), and, on the second pass
 * of a render, the page each chapter starts on, so the contents can name it, and the scale it is
 * printed at.
 */
export const load: PageServerLoad = async ({ parent, url }) => {
	const { draft, sources } = await parent();
	const pages = pagesFrom(url.searchParams.get('pages'), CHAPTERS.length);
	const scale = scaleFrom(url.searchParams.get('scale'));
	if (!draft) return { sheet: null, story: null, measure: null, brandTextIsLight: true, pages, scale };

	const look = lookOf(draft);
	const n = draft.chosen.logo;
	let story: { subject: string; pitch?: string; stylised: boolean; motion?: string } | null = null;
	let measured: Measure | null = null;
	if (n !== undefined) {
		const { ideas, logos } = await board();
		const logo = logos.find((entry) => entry.n === n);
		const idea = logo && ideas.find((entry) => entry.subject === logo.subject);
		const approved = logo?.animations.find((animation) => animation.approved && animation.built);
		if (logo)
			story = {
				subject: logo.subject,
				...(idea?.pitch ? { pitch: idea.pitch } : {}),
				stylised: logo.stylised,
				...(approved ? { motion: approved.motion } : {})
			};
		const svg = await file(`logo-${n}.svg`).catch(() => undefined);
		measured =
			(svg &&
				measure(svg, {
					light: look.colors.light.background,
					dark: look.colors.dark.background,
					brand: look.colors.light.primary
				})) ||
			null;
	}

	return {
		sheet: colourSheet(draft, sources) ?? null,
		story,
		measure: measured,
		brandTextIsLight: (luminance(look.colors.light['primary-foreground']) ?? 1) > 0.4,
		pages,
		scale
	};
};
