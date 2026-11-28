import type { FontFace, FontSystem } from '#lib/brand.ts';
import { headingWeight } from '#lib/theme.ts';

/**
 * The type scale of a brand, from display to caption. There is no scale in the brand's data yet,
 * so it is derived here from what the theme already fixes: text at 16 px, the components' 14 px
 * (buttons, inputs) and 12 px (badges), and a ratio that suits the heading face. Headings grow
 * with the screen: on a phone the scale steps by a smaller ratio, so a display line still fits.
 */

/** The face a step is set in: the CSS variable of the theme that carries it. */
export type Role = 'heading' | 'body' | 'mono';

export type ScaleStep = {
	/** Short name, used in class names and Tailwind (`text-display`, `.text-h1`). */
	id: string;
	name: string;
	/** What the step is for, in a few words. */
	use: string;
	role: Role;
	/** Size on a wide screen, in px. */
	px: number;
	/** Size on a phone (320 px wide), in px. The same as `px` for steps that do not change. */
	minPx: number;
	/** Unitless line height. */
	lineHeight: number;
	weight: number;
	/** Letter spacing in em; 0 for none. */
	tracking: number;
};

export type Scale = {
	base: number;
	ratio: number;
	/** The ratio on a phone. */
	minRatio: number;
	/** The usual name of the ratio ("major third"). */
	ratioName: string;
	/** Why this ratio, in a sentence about the heading face. */
	reason: string;
	steps: ScaleStep[];
};

const BASE = 16;
/** The screen widths between which fluid steps grow, in px. */
export const FLUID_FROM = 320;
export const FLUID_TO = 1280;

const RATIO_NAMES: Record<string, string> = {
	'1.125': 'major second',
	'1.2': 'minor third',
	'1.25': 'major third',
	'1.333': 'perfect fourth'
};

/** A serif face: its fallback stack ends in a serif and not in a sans. */
export const isSerif = (face: FontFace) => /(^|[\s,])serif\b/.test(face.fallback) && !/sans-serif/.test(face.fallback);

/** The ratio for a font system, with the reason in words. */
export function ratioFor(fonts: FontSystem): { ratio: number; reason: string } {
	const { heading, body } = fonts;
	if (heading.weights.length === 1)
		return {
			ratio: 1.333,
			reason: `${heading.family} comes in one weight, so headings can only stand apart by size: a wide ratio.`
		};
	if (isSerif(heading))
		return {
			ratio: 1.333,
			reason: `${heading.family} is a serif drawn to be seen large, so the scale gives headings room to show it.`
		};
	if (heading.family === body.family)
		return {
			ratio: 1.25,
			reason: `Headings and text share ${heading.family}, so size does most of the work of telling them apart.`
		};
	if (fonts.character === 'bold' || fonts.character === 'friendly')
		return {
			ratio: 1.25,
			reason: `${heading.family} has a voice of its own; a moderate ratio lets it speak without shouting.`
		};
	return {
		ratio: 1.2,
		reason: `${heading.family} is a compact sans for interfaces, so a tight ratio keeps screens dense and calm.`
	};
}

/** The weight of a face nearest to the one asked for (a face may not have a 400 or a 500). */
export function nearestWeight(face: FontFace, wanted: number): number {
	if (!face.weights.length) return wanted;
	return face.weights.reduce((best, weight) => (Math.abs(weight - wanted) < Math.abs(best - wanted) ? weight : best));
}

const round = (value: number, step: number) => Math.round(value / step) * step;
const fixed = (value: number, digits: number) => Number(value.toFixed(digits));

/** Headings tighten as they grow: 1.35 at 20 px down to 1.05 at 64 px and above. */
function headingLeading(px: number): number {
	const t = Math.min(1, Math.max(0, (px - 20) / 44));
	return fixed(round(1.35 - t * 0.3, 0.05), 2);
}

/** Text sits on a 4 px grid, near one and a half lines (a little less for the small steps). */
function textLeading(px: number): number {
	const line = Math.max(round(px * 1.45, 4), Math.ceil((px * 1.25) / 4) * 4);
	return fixed(line / px, 3);
}

/** Large headings are drawn a little tighter; serifs need less of it. */
function headingTracking(px: number, serif: boolean): number {
	const tracking = px >= 40 ? -0.02 : px >= 28 ? -0.01 : 0;
	return serif ? tracking / 2 : tracking;
}

/** The scale for a font system. */
export function typeScale(fonts: FontSystem): Scale {
	const { ratio, reason } = ratioFor(fonts);
	// On a phone the steps are closer: 60% of the way from 1 to the full ratio (1.333 becomes 1.2).
	const minRatio = fixed(1 + (ratio - 1) * 0.6, 3);
	const serif = isSerif(fonts.heading);
	const hw = headingWeight(fonts.heading);

	const heading = (id: string, name: string, use: string, power: number): ScaleStep => {
		const px = Math.round(BASE * ratio ** power);
		return {
			id,
			name,
			use,
			role: 'heading',
			px,
			minPx: Math.min(px, Math.round(BASE * minRatio ** power)),
			lineHeight: headingLeading(px),
			weight: hw,
			tracking: headingTracking(px, serif)
		};
	};
	const text = (id: string, name: string, use: string, px: number, role: Role, weight: number, tracking = 0): ScaleStep => ({
		id,
		name,
		use,
		role,
		px,
		minPx: px,
		lineHeight: role === 'mono' ? fixed(round(px * 1.6, 2) / px, 3) : textLeading(px),
		weight,
		tracking
	});

	return {
		base: BASE,
		ratio,
		minRatio,
		ratioName: RATIO_NAMES[String(ratio)] ?? `ratio ${ratio}`,
		reason,
		steps: [
			heading('display', 'Display', 'One line that opens a page or a campaign', 5),
			heading('h1', 'Heading 1', 'The title of a page', 4),
			heading('h2', 'Heading 2', 'Sections of a page', 3),
			heading('h3', 'Heading 3', 'Cards, dialogs, groups', 2),
			heading('h4', 'Heading 4', 'Small headings and labels of lists', 1),
			text('lead', 'Lead', 'The paragraph under a title', Math.round(BASE * ratio), 'body', nearestWeight(fonts.body, 400)),
			text('body', 'Body', 'Running text', BASE, 'body', nearestWeight(fonts.body, 400)),
			text('small', 'Small', 'Buttons, inputs, menus: what the components set', 14, 'body', nearestWeight(fonts.body, 500)),
			text('caption', 'Caption', 'Badges, notes, captions', 12, 'body', nearestWeight(fonts.body, 500), 0.01),
			text('code', 'Code', 'Code and values to copy', 14, 'mono', nearestWeight(fonts.mono, 400))
		]
	};
}

const rem = (px: number) => `${fixed(px / BASE, 4)}rem`;

/** The font size of a step as CSS: a fixed size, or a `clamp()` that grows from phone to wide screen. */
export function fontSize(step: ScaleStep): string {
	if (step.minPx >= step.px) return rem(step.px);
	const slope = (step.px - step.minPx) / (FLUID_TO - FLUID_FROM);
	const intercept = step.minPx - slope * FLUID_FROM;
	return `clamp(${rem(step.minPx)}, ${rem(intercept)} + ${fixed(slope * 100, 3)}vw, ${rem(step.px)})`;
}

export const FAMILY_VAR: Record<Role, string> = {
	heading: 'var(--font-heading)',
	body: 'var(--font-sans)',
	mono: 'var(--font-mono)'
};

/** The declarations of a step, as `[property, value]` pairs: the page sets them, the copies print them. */
export function declarations(step: ScaleStep): [string, string][] {
	const list: [string, string][] = [
		['font-family', FAMILY_VAR[step.role]],
		['font-size', fontSize(step)],
		['font-weight', String(step.weight)],
		['line-height', String(step.lineHeight)]
	];
	if (step.tracking) list.push(['letter-spacing', `${step.tracking}em`]);
	return list;
}

/** A step as an inline style, to set a sample in it. */
export const styleOfStep = (step: ScaleStep) => declarations(step).map(([property, value]) => `${property}:${value}`).join(';');

/** A step as a CSS rule, to copy. */
export function stepCss(step: ScaleStep, fonts?: FontSystem): string {
	const face = fonts ? (step.role === 'heading' ? fonts.heading : step.role === 'mono' ? fonts.mono : fonts.body) : undefined;
	const size = step.minPx < step.px ? `${step.minPx} to ${step.px} px` : `${step.px} px`;
	const head = `/* ${step.name}: ${size}${face ? `, ${face.family} ${step.weight}` : ''} */`;
	return [head, `.text-${step.id} {`, ...declarations(step).map(([p, v]) => `\t${p}: ${v};`), '}'].join('\n');
}

/** The whole scale as plain CSS: one class per step. */
export function scaleCss(scale: Scale, fonts?: FontSystem): string {
	const head = `/* Type scale: base ${scale.base} px, ratio ${scale.ratio} (${scale.ratioName}), ${scale.minRatio} on phones. Uses the theme's --font-heading, --font-sans and --font-mono. */`;
	return [head, ...scale.steps.map((step) => stepCss(step, fonts))].join('\n\n');
}

/**
 * The scale for Tailwind 4: `text-display`, `text-h1` and so on, each with its line height,
 * spacing and weight. A text size cannot carry a family, so headings add `font-heading`.
 */
export function scaleTailwind(scale: Scale): string {
	const lines = scale.steps.flatMap((step) => {
		const out = [
			`\t--text-${step.id}: ${fontSize(step)};`,
			`\t--text-${step.id}--line-height: ${step.lineHeight};`,
			`\t--text-${step.id}--font-weight: ${step.weight};`
		];
		if (step.tracking) out.push(`\t--text-${step.id}--letter-spacing: ${step.tracking}em;`);
		return out;
	});
	return [
		`/* Type scale for Tailwind 4. Set headings as "font-heading text-h1", code as "font-mono text-code". */`,
		'@theme {',
		...lines,
		'}'
	].join('\n');
}
