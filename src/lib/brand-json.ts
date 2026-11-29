import { formatHex, toGamut } from 'culori';
import type { Competitor, Value } from './brand.ts';

/**
 * The `brand.json` format. It is the data model of the brand onboarding app (`lib/types.ts` on
 * branch `claude/funny-gauss-2ukhyn`), which measures an existing website, copied here so a brand
 * made for a fresh idea ends in the same file and that app's board can show it.
 *
 * Added for generated brands, all optional so a captured brand still fits:
 * - `Source` has `generated`, and an `Entry` may carry `reason` where a captured one has `evidence`.
 * - `Brand.strategy`: the thinking the look was derived from.
 * - `ColorValue.dark`: the same role in the dark theme.
 * - `typography.stylesheet`: where the fonts load from (a captured brand has font files instead).
 */

export type Source = 'declared' | 'observed' | 'both' | 'generated';

export interface Evidence {
	page: string; // page URL
	where: string; // human-readable location, e.g. "button background", "Colors page · Primary blues"
	count?: number; // how often it was seen
	share?: number; // 0..1 share of screen area / text, when meaningful
}

export interface Entry<T> {
	id: string;
	value: T;
	role: string;
	label?: string;
	source: Source;
	confidence: number; // 0..1
	/** Where it was seen. Empty for a generated entry. */
	evidence: Evidence[];
	/** For a generated entry: why this was chosen. */
	reason?: string;
}

export interface ColorValue {
	hex: string;
	/**
	 * Share of observed screen area (0 when declared only). For a generated colour: roughly the
	 * share its roles are meant to take, so a reader that sorts or filters by share still works.
	 */
	share: number;
	name?: string; // declared name, e.g. "Hero blue"
	group?: string; // declared group, e.g. "Primary blues"
	family: string; // hue family: blue, orange, neutral …
	usage: { background: number; text: number; border: number; graphic: number };
	cssVars?: string[];
	/** The same role in the dark theme, as hex. */
	dark?: string;
}

export interface FontFaceFile {
	file: string; // relative path inside the run folder
	weight: string;
	style: string;
}

export interface FontFamilyValue {
	family: string; // as named on the site / guideline
	cssFamily?: string; // family name we register locally for rendering
	weights: number[];
	files: FontFaceFile[];
	usage: string; // "headings", "body & UI" …
	share: number; // share of observed text
	foundry?: string;
}

export interface TextStyleValue {
	family: string;
	cssFamily?: string;
	size: number; // px
	minSize?: number; // px on a phone, where a heading shrinks
	weight: number;
	lineHeight: number | null; // px
	letterSpacing: number; // em
	transform: string;
	color?: string;
	sample: string;
}

export interface ScaleValue {
	sizes: number[];
	base: number;
	ratio: number;
	ratioName: string;
}

export interface ButtonValue {
	text: string;
	background: string | null;
	color: string;
	borderColor: string | null;
	borderWidth: number;
	radius: number;
	paddingX: number;
	paddingY: number;
	height: number;
	family: string;
	cssFamily?: string;
	size: number;
	weight: number;
	letterSpacing: number;
	transform: string;
	shadow: string | null;
}

export interface CardValue {
	background: string | null;
	borderColor: string | null;
	borderWidth: number;
	radius: number;
	shadow: string | null;
	padding: number;
	canvas: string; // the colour behind the card
}

export interface MotionValue {
	value: string; // "300ms" or "cubic-bezier(...)"
	ms?: number;
	name?: string;
	/** What was seen setting it off: the pointer resting on something, the page loading, or a scroll. Only where the capture watched it play. */
	trigger?: 'hover' | 'load' | 'scroll';
	/** On how many elements it was seen playing. */
	plays?: number;
	/** On a duration that was seen playing: the timing function it played with. */
	easing?: string;
}

/** The animation libraries a capture looks for; `Brand.motion.libraries` holds only these names. */
export const MOTION_LIBRARIES = ['gsap', 'ScrollTrigger', 'lottie', 'framer-motion', 'aos', 'anime', 'lenis', 'swiper'];

export interface ImageValue {
	file: string; // relative path in run folder
	src: string;
	alt: string;
	width: number;
	height: number;
}

export interface LogoValue {
	svg?: string;
	file?: string;
	src: string;
	kind: 'wordmark' | 'mark' | 'favicon';
	onDark?: boolean;
	/** The words the site gives the logo picture (`<img alt>`), which often name the brand. */
	alt?: string;
}

export interface QuoteValue {
	text: string;
	page: string;
}

export interface VoiceTrait {
	trait: string;
	description: string;
	quotes: QuoteValue[];
}

export interface ImageryValue {
	summary: string;
	attributes: string[];
}

export interface SignatureMove {
	title: string;
	description: string;
}

export interface Conflict {
	id: string;
	question: string;
	topic: 'colour' | 'type' | 'logo' | 'shape' | 'other';
	declared?: string;
	observed?: string;
	related: string[]; // entry ids
	evidence: Evidence[];
}

export interface PageRecord {
	url: string;
	title: string;
	kind: 'site' | 'guideline';
	screenshot: string; // relative path
	thumb: string;
}

/** What a generated brand was derived from. Sections not filled in yet are empty. */
export interface StrategyBlock {
	idea: string;
	purpose: string;
	mission: string;
	vision: string;
	audience: string;
	positioning: string;
	competitors: Competitor[];
	personality: string[];
	values: Value[];
}

export interface Brand {
	meta: {
		id: string;
		name: string;
		/** The site that was measured. For a generated brand: its brand page. */
		url: string;
		guidelineUrl?: string;
		createdAt: string;
		durationMs: number;
		pages: PageRecord[];
		/** Who read voice and imagery: a model ('claude' in captures made before Gemini came in), or measurements only. */
		analysis: { by: 'model' | 'claude' | 'heuristics'; model?: string; note?: string };
		/** The mode the brand itself appears in, when it is dark first (its site is dark throughout). Left out: light. */
		ownMode?: 'dark';
	};
	strategy?: StrategyBlock;
	logos: Entry<LogoValue>[];
	colors: Entry<ColorValue>[];
	/** For a generated brand, `page` is where the variable is set: `:root`, `.dark` or `@theme inline`. */
	cssVariables: { name: string; value: string; page: string }[];
	typography: {
		families: Entry<FontFamilyValue>[];
		styles: Entry<TextStyleValue>[];
		scale: Entry<ScaleValue> | null;
		/** A stylesheet that loads the families (Google Fonts), when there are no font files. */
		stylesheet?: string;
	};
	shape: {
		radii: Entry<{ px: number; label: string }>[];
		shadows: Entry<string>[];
		spacing: Entry<{ px: number }>[];
		baseUnit: number | null;
	};
	motion: {
		/**
		 * By role: "hover" (seen playing under the pointer), "micro", "standard" and "expressive"
		 * (declared transitions, by length), "entrance" (animations as the page appears) and "reveal"
		 * (what fades or slides in on scroll).
		 */
		durations: Entry<MotionValue>[];
		easings: Entry<MotionValue>[];
		/** Animation libraries the pages load, from `MOTION_LIBRARIES`. Missing in captures from before the motion watcher. */
		libraries?: string[];
		/** Whether the site has rules for `prefers-reduced-motion`. Missing in captures from before the motion watcher. */
		reducedMotion?: boolean;
	};
	components: {
		buttons: Entry<ButtonValue>[];
		card: Entry<CardValue> | null;
	};
	assets: {
		favicon: string | null;
		images: Entry<ImageValue>[];
	};
	copy: {
		headlines: Entry<string>[];
		buttons: Entry<string>[];
		body: Entry<string>[];
	};
	voice: Entry<VoiceTrait>[];
	imagery: Entry<ImageryValue> | null;
	signatureMoves: Entry<SignatureMove>[];
	/** Usage rules the guideline site states in words ("Never stretch the logo"). Captured brands only. */
	guidelineRules?: { text: string; page: string }[];
	conflicts: Conflict[];
}

/** The notes a capture keeps when no model read voice and imagery. Readers match them exactly. */
export const NOTE_NO_KEY = 'no model key set';
export const NOTE_FAILED = 'the model call failed';
/** The same notes as captures made before Gemini came in wrote them. */
export const OLD_NOTE_NO_KEY = 'ANTHROPIC_API_KEY not set';

/** Whether a model described voice and imagery in this capture (old captures say 'claude'). */
export const readByModel = (analysis: Brand['meta']['analysis']): boolean => analysis.by !== 'heuristics';

const intoSrgb = toGamut('rgb', 'oklch');

/**
 * A CSS colour (the theme's are `oklch(...)`) as `#rrggbb`, for everything that cannot read
 * oklch: this format, and the designer of a logo mark. A colour outside sRGB keeps its hue and
 * lightness and loses chroma. Anything that is not a colour comes back as black.
 */
export function hex(css: string): string {
	const color = intoSrgb(css) as ReturnType<typeof intoSrgb> | undefined; // undefined if it does not parse
	return color ? formatHex(color) : '#000000';
}
