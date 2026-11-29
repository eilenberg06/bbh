import { wcagContrast } from 'culori';
import { STEPS, nextStep, type Draft, type FontFace, type Motion, type OptionStep, type Step } from '#lib/brand.ts';

/** Small helpers the brand pages share: names, sample copy, and how to say a decision in a line. */

export type Mode = 'light' | 'dark';

export const STEP_NAMES: Record<Step | 'logo', string> = {
	values: 'Values',
	fonts: 'Typography',
	colors: 'Colour',
	roundness: 'Roundness',
	surface: 'Surface',
	motion: 'Motion',
	voice: 'Voice',
	imagery: 'Imagery',
	logo: 'Logo'
};

export type StepState = 'decided' | 'open' | 'next' | 'later';

/** Where a step stands: decided, options on the table, the next one up, or further off. */
export function stateOf(draft: Draft, step: Step | 'logo'): StepState {
	if (step !== 'logo') {
		const open = step === 'values' ? draft.candidates.length : draft.options[step]?.length;
		if (open) return 'open';
	}
	if (draft.chosen[step] !== undefined) return 'decided';
	return nextStep(draft) === step ? 'next' : 'later';
}

/** How many of the nine decisions (eight steps and the logo) are made. */
export const decided = (draft: Draft) => [...STEPS, 'logo' as const].filter((step) => draft.chosen[step] !== undefined).length;

const clip = (text: string, max: number) => {
	if (text.length <= max) return text;
	const cut = text.slice(0, max);
	return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), max / 2))}…`;
};

export type Copy = { headline: string; body: string; button: string };

/**
 * Words to set specimens in: the brand's own voice once it is decided, before that its purpose
 * and mission, so nothing is ever shown in placeholder text.
 */
export function copyOf(draft: Draft): Copy {
	const voice = draft.chosen.voice?.samples;
	const { purpose, mission, positioning } = draft.strategy;
	return {
		headline: voice?.headline ?? clip(purpose || draft.idea || draft.name, 72),
		body: voice?.body ?? clip(mission || positioning || draft.idea, 220),
		// Without the brand's own button label: a mark every language reads, unless the brand writes English.
		button: voice?.button ?? (draft.language && !/^en\b/i.test(draft.language) ? '→' : 'Get started')
	};
}

/** The weight headings are set in: semibold if the face has it, otherwise its heaviest. */
export const headingWeight = (face: FontFace) => (face.weights.includes(600) ? 600 : Math.max(...face.weights));

/** One line that says what was decided for a step. */
export function describe(draft: Draft, step: Step): string | undefined {
	const c = draft.chosen;
	switch (step) {
		case 'values':
			return c.values?.map((v) => v.value).join(', ');
		case 'fonts':
			return c.fonts && [...new Set([c.fonts.heading.family, c.fonts.body.family, c.fonts.mono.family])].join(' / ');
		case 'colors':
			return c.colors && `${c.colors.recipe.anchor.toUpperCase()}, ${c.colors.recipe.harmony}, ${c.colors.recipe.neutral} greys`;
		case 'roundness':
			return c.roundness && `${c.roundness.title} (${c.roundness.radius})`;
		case 'surface':
			return c.surface?.title;
		case 'motion':
			return c.motion && `${c.motion.title} (${c.motion.duration})`;
		case 'voice':
			return c.voice?.traits.map((t) => t.trait).join(', ');
		case 'imagery':
			return c.imagery?.summary;
	}
}

/** The control points of a `cubic-bezier(...)` easing, or a straight line if it is something else. */
export function bezier(motion: Motion): [number, number, number, number] {
	const numbers = motion.easing.match(/cubic-bezier\(([^)]+)\)/)?.[1].split(',').map(Number);
	return numbers?.length === 4 && numbers.every(Number.isFinite) ? (numbers as [number, number, number, number]) : [0, 0, 1, 1];
}

export const isOptionStep = (step: Step): step is OptionStep => step !== 'values';


/** The colours an SVG logo is drawn in, as written in it (hex values only), from its `data:` address. */
function logoColors(logo: string): string[] {
	const match = logo.match(/^data:image\/svg\+xml(;base64)?,(.*)$/s);
	if (!match) return [];
	let text = '';
	try {
		text = match[1] ? atob(match[2]) : decodeURIComponent(match[2]);
	} catch {
		return [];
	}
	return [...text.matchAll(/(?:fill|stroke|stop-color|color)\s*[=:]\s*["']?\s*(#[0-9a-f]{6}|#[0-9a-f]{3})\b/gi)].map((m) => m[1]);
}

/**
 * The plate a logo is shown on: the brand's light page, unless the logo is drawn for a dark ground
 * (light lettering, as a dark brand's logo often is), which would vanish on it. Then the dark page.
 * Counts the logo's colours that stand out (3 to 1) from each plate; light wins a tie.
 */
export function logoPlate(logo: string | null, light: string, dark: string): string {
	const colors = logo ? logoColors(logo) : [];
	if (!colors.length) return light;
	const seen = (plate: string) => colors.filter((color) => (wcagContrast(color, plate) ?? 0) >= 3).length;
	return seen(dark) > seen(light) ? dark : light;
}
