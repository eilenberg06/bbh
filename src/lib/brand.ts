/**
 * A brand being built for a fresh idea: the strategy, what has been proposed and what has been
 * decided. Shared by the server (tools, exports) and the pages; nothing here touches the server.
 */

/** The decisions, in the order they are made. The logo comes last and has its own tools. */
export const STEPS = ['values', 'fonts', 'colors', 'roundness', 'surface', 'motion', 'voice', 'imagery'] as const;
export type Step = (typeof STEPS)[number];

/** The steps where the person picks one of three options (values are picked from a longer list). */
export type OptionStep = Exclude<Step, 'values'>;

export type Value = { value: string; meaning: string; keywords: string[] };

export type Competitor = { name: string; colors: string; note: string };

export type Strategy = {
	purpose: string;
	mission: string;
	vision: string;
	audience: string;
	positioning: string;
	competitors: Competitor[];
	personality: string[];
};

export type FontFace = { family: string; weights: number[]; fallback: string };

/** A preset font system: heading, body and mono faces that work together. All on Google Fonts. */
export type FontSystem = {
	id: string;
	character: 'modern' | 'premium' | 'friendly' | 'bold';
	heading: FontFace;
	body: FontFace;
	mono: FontFace;
	moods: string[];
	note: string;
};

/** The colour roles of a shadcn/ui theme, as CSS variable names without the leading dashes. */
export const TOKENS = [
	'background',
	'foreground',
	'card',
	'card-foreground',
	'popover',
	'popover-foreground',
	'primary',
	'primary-foreground',
	'secondary',
	'secondary-foreground',
	'muted',
	'muted-foreground',
	'accent',
	'accent-foreground',
	'destructive',
	'border',
	'input',
	'ring',
	'chart-1',
	'chart-2',
	'chart-3',
	'chart-4',
	'chart-5'
] as const;
export type Token = (typeof TOKENS)[number];

/** One CSS colour per role, written as `oklch(L C H)`. */
export type Tokens = Record<Token, string>;

/** The few decisions a colour option is made of; the server works out the tokens from them. */
export type ColorRecipe = {
	/** The brand colour, as a hex value. */
	anchor: string;
	harmony: 'monochrome' | 'analogous' | 'complementary' | 'triadic';
	neutral: 'warm' | 'neutral' | 'cool';
	/** How far the palette sits from what is usual in the category. */
	distance: 'close' | 'between' | 'apart';
};

export type ContrastCheck = { mode: 'light' | 'dark'; text: Token; on: Token; ratio: number; pass: boolean };

export type Palette = {
	recipe: ColorRecipe;
	light: Tokens;
	dark: Tokens;
	/** Text and background pairs, measured against WCAG AA (4.5 to 1). */
	checks: ContrastCheck[];
	/** What the server changed to make the pairs pass, in plain words. Empty if nothing. */
	adjusted: string[];
};

export type Roundness = { id: string; title: string; note: string; radius: string };

export type Surface = {
	id: string;
	title: string;
	note: string;
	borderWidth: string;
	/** Borders take the text colour instead of the quiet border grey. */
	outline?: boolean;
	/** Box shadows for small, medium and large elevation. */
	shadow: { sm: string; md: string; lg: string };
};

export type Motion = { id: string; title: string; note: string; duration: string; easing: string };

export type Voice = {
	traits: { trait: string; description: string }[];
	samples: { headline: string; body: string; button: string };
};

export type Imagery = { summary: string; attributes: string[] };

export type StepValue = {
	fonts: FontSystem;
	colors: Palette;
	roundness: Roundness;
	surface: Surface;
	motion: Motion;
	voice: Voice;
	imagery: Imagery;
};

export type Label = 'A' | 'B' | 'C';

/** One of the three options of a step: what it is, why it fits, and the thing itself. */
export type Option<S extends OptionStep = OptionStep> = {
	label: Label;
	title: string;
	reason: string;
	value: StepValue[S];
};

export type Draft = {
	name: string;
	idea: string;
	/** What the person brought along (notes, deck, images), summarised by the caller. */
	material: string;
	createdAt: string;
	strategy: Partial<Strategy>;
	/** Values proposed and not yet approved. Emptied when the values are set. */
	candidates: Value[];
	/** Open proposals. A step's options are deleted when one of them is chosen. */
	options: { [S in OptionStep]?: Option<S>[] };
	chosen: { values?: Value[]; logo?: number } & { [S in OptionStep]?: StepValue[S] };
	/** What each chosen option was called and why it was proposed. */
	reasons: { [S in OptionStep]?: { title: string; reason: string } };
	/** Steps decided before an earlier step was changed; worth a second look. */
	stale: Step[];
};

export const STRATEGY_FIELDS = [
	'purpose',
	'mission',
	'vision',
	'audience',
	'positioning',
	'competitors',
	'personality'
] as const satisfies readonly (keyof Strategy)[];

/** The strategy sections that are still empty. */
export function missingStrategy(draft: Draft): (keyof Strategy)[] {
	return STRATEGY_FIELDS.filter((field) => {
		const value = draft.strategy[field];
		return value === undefined || value.length === 0;
	});
}

/** What comes next: a strategy gap, a step without a decision, the logo, or nothing. */
export function nextStep(draft: Draft): 'strategy' | Step | 'logo' | 'done' {
	if (missingStrategy(draft).length) return 'strategy';
	for (const step of STEPS) if (draft.chosen[step] === undefined) return step;
	return draft.chosen.logo === undefined ? 'logo' : 'done';
}
