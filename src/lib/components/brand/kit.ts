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
		button: voice?.button ?? 'Get started'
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

/** The files the brand can be taken away as, under /brand/export/. */
export const EXPORTS = [
	{ file: 'brand.json', what: 'Everything that is decided, strategy included, as data.' },
	{ file: 'theme.json', what: 'The theme as a shadcn/ui registry item: colours, radius, fonts.' },
	{ file: 'theme.css', what: 'The same theme as CSS variables, to paste into a stylesheet.' },
	{ file: 'logo.svg', what: 'The logo as a vector file.' },
	{ file: 'logo.png', what: 'The logo as an image.' },
	{ file: 'brand.html', what: 'This page as one file that works on its own. Print it for a PDF.' }
] as const;
