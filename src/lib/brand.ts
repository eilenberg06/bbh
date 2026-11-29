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

/** A font file of a face that is not on Google Fonts: an address this server (or the brand's site) serves it from. */
export type FontFile = { url: string; weight: string; style: string; format?: string };

export type FontFace = {
	family: string;
	weights: number[];
	fallback: string;
	/**
	 * Where the face loads from. Left out, it is on Google Fonts (every preset is). `files` is a
	 * face captured from an existing brand, served from `files`; `system` is installed on the
	 * reader's machine and needs no loading.
	 */
	source?: 'google' | 'files' | 'system';
	files?: FontFile[];
};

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
	/**
	 * The mode the brand itself appears in, where its material shows that (a site that is dark
	 * throughout). Pages open in this mode when the address names none. Left out: light.
	 */
	ownMode?: 'light' | 'dark';
	/**
	 * What the person said the colours of an existing brand are for (`set_colors`): which one leads,
	 * which are accents, and which two shades are meant to be one. Changes no colour; the audit
	 * reads it as the answer to its questions about them.
	 */
	roles?: { lead?: string; accents: string[]; merged: { from: string; into: string }[] };
};

export type Roundness = {
	id: string;
	title: string;
	note: string;
	radius: string;
	/**
	 * The radius of buttons where it differs from everything else, as a CSS length: `9999px` for
	 * pill buttons beside cards with small corners. Left out: buttons take `radius`.
	 */
	buttonRadius?: string;
};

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

export type Motion = {
	id: string;
	title: string;
	note: string;
	duration: string;
	easing: string;
	/**
	 * How things appear (as the page opens, or on scroll) where a brand's own site was seen doing
	 * that at a speed of its own. Only an adopted brand has one; the presets leave it out, and
	 * everything then appears at `duration`.
	 */
	entrance?: { duration: string; easing: string };
};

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
	/** Set on an option read from the brand's own material; it becomes the decision's origin if picked. */
	origin?: Origin;
};

/** Everything of a brand that gets decided: the strategy, the eight steps and the logo. */
export const AREAS = ['strategy', ...STEPS, 'logo'] as const;
export type DecisionArea = (typeof AREAS)[number];

/**
 * Where a decision came from. `captured`: read from the brand's own material (website, PDF,
 * assets). `generated`: proposed for this brand and picked by the person. `person`: stated by the
 * person directly. A decision without an origin was generated (every brand made before origins
 * existed).
 */
export type Origin = {
	from: 'captured' | 'generated' | 'person';
	/** Ids of the sources it was read from. Empty unless captured. */
	sources: string[];
	/** 0 to 1: how sure the reading is. Below `CONFIDENT` the audit asks the person to confirm. */
	confidence: number;
	/** What exactly was seen, in a line a person can check: "Inter on 92% of the text of telli.com". */
	note?: string;
};

/** From this confidence on, a captured decision stands without the person confirming it. */
export const CONFIDENT = 0.7;

/**
 * Who did something only a person may do (the sign-off, accepting a finding), and how: in the
 * studio, signed in as `account`; over MCP, where the person's word is passed on by the model; or
 * by a call that did not say. `how` is the same in words, for showing.
 */
export type Signature = { by: 'person' | 'mcp' | 'unknown'; account?: string; how: string; at: string };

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
	/**
	 * How the brand began: from material that exists (`existing`) or from an idea alone (`fresh`).
	 * Left out on brands made before there were two ways in; those are fresh.
	 */
	path?: 'existing' | 'fresh';
	/**
	 * The language the brand's own words are written in, as a language tag (`de`, `en-GB`). Pages set
	 * it on the brand's words so they are read aloud rightly, and sample copy follows it. Left out:
	 * English.
	 */
	language?: string;
	/** Where each decision came from. A decision that is not listed was generated. */
	origins?: { [A in DecisionArea]?: Origin };
	/** Audit findings the person has looked at and accepts as they are, by finding id. */
	accepted?: string[];
	/** Who accepted each of those findings, by finding id. */
	acceptedBy?: Record<string, Signature>;
	/** Set when the person released the finished design system; `at` is an ISO date, `signed` who gave the sign-off. */
	published?: { at: string; signed?: Signature };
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
