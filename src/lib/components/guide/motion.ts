import type { TransitionConfig } from 'svelte/transition';

/**
 * How the guide moves from one screen to the next, in the manner of a Typeform: the screen that
 * leaves fades and rises a little, the one that comes fades in from a little below (the other way
 * round when going back). The speed and the curve are the brand's own entrance (else its one
 * duration and curve), read from the CSS variables the look sets, never written here; a screen
 * change is kept short whatever the brand says. With reduced motion nothing moves.
 */

/** A screen change stays quick, so walking many screens does not drag. */
export const MOST_MS = 380;
/** How far a screen travels, in px. */
export const RISE_PX = 20;
/** The pause after an answer, so the bold mark is seen before the next screen comes. */
export const BEAT_MS = 250;

/** A CSS time (`220ms`, `0.3s`) in milliseconds, or `undefined`. */
export function msOf(css: string | undefined): number | undefined {
	const match = css?.trim().match(/^(-?\d*\.?\d+)(ms|s)$/i);
	if (!match) return undefined;
	const value = parseFloat(match[1]) * (match[2].toLowerCase() === 's' ? 1000 : 1);
	return Number.isFinite(value) && value >= 0 ? value : undefined;
}

const NAMED: Record<string, [number, number, number, number]> = {
	linear: [0, 0, 1, 1],
	ease: [0.25, 0.1, 0.25, 1],
	'ease-in': [0.42, 0, 1, 1],
	'ease-out': [0, 0, 0.58, 1],
	'ease-in-out': [0.42, 0, 0.58, 1]
};

/** The control points of a CSS easing: `cubic-bezier(...)` or a named curve. A curve it cannot read is `ease`. */
export function pointsOf(css: string | undefined): [number, number, number, number] {
	const text = css?.trim().toLowerCase() ?? '';
	if (NAMED[text]) return NAMED[text];
	const numbers = text.match(/^cubic-bezier\(([^)]+)\)$/)?.[1].split(',').map(Number);
	if (numbers?.length === 4 && numbers.every(Number.isFinite)) return numbers as [number, number, number, number];
	return NAMED.ease;
}

/** A cubic Bézier easing as a function of time, as CSS draws it (x is time, y is progress). */
export function bezier([x1, y1, x2, y2]: [number, number, number, number]): (t: number) => number {
	const at = (a: number, b: number, s: number) => 3 * a * s * (1 - s) ** 2 + 3 * b * s ** 2 * (1 - s) + s ** 3;
	const slope = (a: number, b: number, s: number) => 3 * a * (1 - s) ** 2 + 6 * (b - a) * s * (1 - s) + 3 * (1 - b) * s ** 2;
	return (t: number) => {
		if (t <= 0) return 0;
		if (t >= 1) return 1;
		let s = t;
		// Newton's method on x, then a few halvings where the slope is too flat to trust.
		for (let i = 0; i < 6; i++) {
			const d = slope(x1, x2, s);
			if (Math.abs(d) < 1e-6) break;
			s = Math.min(1, Math.max(0, s - (at(x1, x2, s) - t) / d));
		}
		let lo = 0;
		let hi = 1;
		for (let i = 0; i < 20 && Math.abs(at(x1, x2, s) - t) > 1e-4; i++) {
			if (at(x1, x2, s) < t) lo = s;
			else hi = s;
			s = (lo + hi) / 2;
		}
		return at(y1, y2, s);
	};
}

export const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** The brand's entrance speed and curve, as the look in scope at `node` has them. */
export function entranceOf(node: Element): { duration: number; easing: (t: number) => number } {
	const style = getComputedStyle(node);
	const read = (name: string) => style.getPropertyValue(name).trim() || undefined;
	const duration = msOf(read('--duration-entrance')) ?? msOf(read('--duration')) ?? 200;
	const easing = pointsOf(read('--easing-entrance') ?? read('--easing'));
	return { duration: Math.min(duration, MOST_MS), easing: bezier(easing) };
}

/**
 * A screen arriving or leaving. `back`: the person went back, so it all runs the other way.
 * Leaving, the screen is made inert at once and its heading loses its id, so the keyboard and a
 * screen reader only ever find the screen that comes.
 */
export function screenMove(node: HTMLElement, { back = false, leaving = false }: { back?: boolean; leaving?: boolean }): TransitionConfig {
	if (leaving) {
		node.inert = true;
		node.setAttribute('aria-hidden', 'true');
		node.querySelector('#guide-title')?.removeAttribute('id');
	}
	if (reduced()) return { duration: 0 };
	const { duration, easing } = entranceOf(node);
	// Coming in from below and leaving upwards; going back, the other way.
	const from = (leaving ? -1 : 1) * (back ? -1 : 1) * RISE_PX;
	return {
		duration,
		easing,
		css: (t) => `opacity: ${t}; transform: translateY(${(1 - t) * from}px)`
	};
}

/** Waits for the beat after an answer, unless motion is reduced. */
export const beat = () => new Promise<void>((resolve) => setTimeout(resolve, reduced() ? 0 : BEAT_MS));
