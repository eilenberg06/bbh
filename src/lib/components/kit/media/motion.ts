import type { Motion } from '#lib/brand.ts';

/**
 * The brand's motion as numbers other tools take: the duration in milliseconds, the easing as
 * four control points, a spring that feels the same, and the code to paste into CSS, Tailwind,
 * JavaScript, SwiftUI and Compose. For the kit's Motion page; no page code in here.
 */

export type Points = [number, number, number, number];

/** What the entrance speed is for, said the same on the Motion page, in print and in the guidelines. */
export const ENTRANCE_NOTE = 'What appears as a page opens, or as it scrolls into view, takes this long. Everything that answers a hover or a click keeps the one duration above.';

/** The CSS keywords that are cubic curves, as their control points (from the CSS easing spec). */
const KEYWORDS: Record<string, Points> = {
	linear: [0, 0, 1, 1],
	ease: [0.25, 0.1, 0.25, 1],
	'ease-in': [0.42, 0, 1, 1],
	'ease-out': [0, 0, 0.58, 1],
	'ease-in-out': [0.42, 0, 0.58, 1]
};

/**
 * The easing's control points, or undefined for an easing that is no cubic curve (`steps()`,
 * `linear(...)` with stops): those cannot be drawn or turned into a spring honestly.
 */
export function pointsOf(easing: string): Points | undefined {
	const text = easing.trim().toLowerCase();
	if (text in KEYWORDS) return KEYWORDS[text];
	const inner = text.match(/^cubic-bezier\(([^)]*)\)$/)?.[1];
	if (!inner) return undefined;
	const numbers = inner.split(',').map((part) => Number(part.trim()));
	if (numbers.length !== 4 || !numbers.every(Number.isFinite)) return undefined;
	// The x values are time and must stay within 0 and 1, or the curve is not a function of time.
	if (numbers[0] < 0 || numbers[0] > 1 || numbers[2] < 0 || numbers[2] > 1) return undefined;
	return numbers as Points;
}

/** The duration in milliseconds: "150ms", "0.3s", or a bare number of milliseconds. Undefined if unreadable. */
export function durationMs(duration: string): number | undefined {
	const match = duration.trim().toLowerCase().match(/^(\d*\.?\d+)\s*(ms|s)?$/);
	if (!match) return undefined;
	const value = Number(match[1]) * (match[2] === 's' ? 1000 : 1);
	return Number.isFinite(value) && value >= 0 ? value : undefined;
}

const cubic = (a: number, b: number, t: number) => 3 * a * (1 - t) ** 2 * t + 3 * b * (1 - t) * t ** 2 + t ** 3;

/** The progress (0 at the start, 1 at the end, more for an overshoot) at a moment `x` from 0 to 1. */
export function progressAt([x1, y1, x2, y2]: Points, x: number): number {
	if (x <= 0) return 0;
	if (x >= 1) return 1;
	// x(t) rises monotonically for x1, x2 in [0, 1], so halving the interval always finds t.
	let low = 0;
	let high = 1;
	for (let i = 0; i < 40; i++) {
		const mid = (low + high) / 2;
		if (cubic(x1, x2, mid) < x) low = mid;
		else high = mid;
	}
	return cubic(y1, y2, (low + high) / 2);
}

/** How far the curve goes past its end (0.1 is ten per cent) and below its start. */
export function overshootOf(points: Points): { over: number; under: number } {
	let max = 1;
	let min = 0;
	for (let i = 1; i < 200; i++) {
		const y = progressAt(points, i / 200);
		max = Math.max(max, y);
		min = Math.min(min, y);
	}
	return { over: max - 1, under: -min };
}

export type Spring = {
	/** 1 settles without passing the end; below 1 it swings past once and back. */
	dampingRatio: number;
	/** For a mass of 1. */
	stiffness: number;
	damping: number;
	/** SwiftUI's `response`: the period of the undamped swing, in seconds. */
	response: number;
	/** SwiftUI's and Framer Motion's `bounce`: 0 for none, towards 1 for a lot. */
	bounce: number;
};

const round = (value: number, places: number) => Number(value.toFixed(places));

/**
 * A spring that settles in about the same time and swings past the end by about as much as the
 * curve does. A curve and a spring never move exactly alike, so this is a close match to start
 * from, not a conversion.
 */
export function springOf(points: Points, ms: number): Spring {
	const seconds = Math.max(ms, 1) / 1000;
	const { over } = overshootOf(points);
	// Overshoot of an underdamped spring: exp(-ζπ / sqrt(1 - ζ²)), solved for ζ.
	const ratio = over > 0.001 ? Math.min(1, -Math.log(over) / Math.sqrt(Math.PI ** 2 + Math.log(over) ** 2)) : 1;
	// Time to settle within 2 per cent: about 4 / (ζω) when it swings, about 5.8 / ω when it does not.
	const omega = (ratio < 1 ? 4 / ratio : 5.83) / seconds;
	return {
		dampingRatio: round(ratio, 2),
		stiffness: round(omega ** 2, 0),
		damping: round(2 * ratio * omega, 1),
		response: round((2 * Math.PI) / omega, 3),
		bounce: round(1 - ratio, 2)
	};
}

export type Snippet = { id: string; label: string; note: string; code: string };

const n = (value: number) => String(round(value, 3));
const f = (value: number) => `${n(value)}f`;

/**
 * The motion written out for each tool a team is likely to use. A motion whose easing is not a
 * curve gets only the snippets that can carry it as it is (CSS and the Web Animations API).
 */
export function snippetsOf(motion: Motion): Snippet[] {
	const ms = durationMs(motion.duration) ?? 150;
	const seconds = n(ms / 1000);
	const points = pointsOf(motion.easing);
	const easing = motion.easing.trim();
	const out: Snippet[] = [
		{
			id: 'css',
			label: 'CSS',
			note: 'As variables, and a transition that uses them.',
			code: `:root {\n\t--duration: ${motion.duration};\n\t--easing: ${easing};\n}\n\n.button {\n\ttransition: background-color var(--duration) var(--easing),\n\t\ttranslate var(--duration) var(--easing);\n}`
		},
		{
			id: 'tailwind',
			label: 'Tailwind 4',
			note: 'Every transition utility then runs at the brand’s speed and curve.',
			code: `@theme {\n\t--default-transition-duration: ${motion.duration};\n\t--default-transition-timing-function: ${easing};\n\t--ease-brand: ${easing};\n}\n\n<!-- or for one element -->\n<div class="transition duration-[${ms}ms] ease-[${easing.replaceAll(' ', '')}]">`
		},
		{
			id: 'js',
			label: 'JavaScript',
			note: 'The Web Animations API, in any browser.',
			code: `element.animate(\n\t[{ opacity: 0, translate: '0 12px' }, { opacity: 1, translate: '0 0' }],\n\t{ duration: ${ms}, easing: '${easing}', fill: 'both' }\n);`
		}
	];
	if (!points) return out;
	const [x1, y1, x2, y2] = points;
	const spring = springOf(points, ms);
	out.push(
		{
			id: 'bezier',
			label: 'Cubic Bézier',
			note: 'The four control points, for Figma, After Effects, Lottie or Rive.',
			code: `${n(x1)}, ${n(y1)}, ${n(x2)}, ${n(y2)}\nDuration ${ms} ms`
		},
		{
			id: 'framer',
			label: 'Motion (Framer)',
			note: 'The same curve, or a spring that feels close to it.',
			code: `// the curve\ntransition={{ duration: ${seconds}, ease: [${n(x1)}, ${n(y1)}, ${n(x2)}, ${n(y2)}] }}\n\n// as a spring\ntransition={{ type: 'spring', stiffness: ${spring.stiffness}, damping: ${spring.damping}, mass: 1 }}`
		},
		{
			id: 'swift',
			label: 'SwiftUI',
			note: 'The curve, or a spring with the same settle and swing.',
			code: `.animation(.timingCurve(${n(x1)}, ${n(y1)}, ${n(x2)}, ${n(y2)}, duration: ${seconds}), value: state)\n\n// as a spring\n.animation(.spring(response: ${spring.response}, dampingFraction: ${spring.dampingRatio}), value: state)`
		},
		{
			id: 'compose',
			label: 'Jetpack Compose',
			note: 'A tween on the curve, or a spring.',
			code: `tween(durationMillis = ${Math.round(ms)}, easing = CubicBezierEasing(${f(x1)}, ${f(y1)}, ${f(x2)}, ${f(y2)}))\n\n// as a spring\nspring(dampingRatio = ${f(spring.dampingRatio)}, stiffness = ${f(spring.stiffness)})`
		}
	);
	return out;
}

/** The rule that honours a reader who asked their system for less motion. */
export const REDUCED_CSS = `@media (prefers-reduced-motion: reduce) {\n\t*,\n\t*::before,\n\t*::after {\n\t\t/* Things still change, but fade in place instead of moving. */\n\t\ttranslate: none !important;\n\t\tscale: none !important;\n\t\tanimation-duration: 0.01ms !important;\n\t\tanimation-iteration-count: 1 !important;\n\t\ttransition-property: opacity, color, background-color, border-color !important;\n\t}\n}`;
