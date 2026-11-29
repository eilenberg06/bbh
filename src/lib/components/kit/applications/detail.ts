/**
 * Whether one of the brand's images is a picture worth building a piece around, or something a
 * website shows that only looks like one: a blurred glow or colour wash behind a section, a thin
 * line diagram on an empty ground, a tiny thumbnail. The Applications pieces then use their
 * layouts without a picture instead of a bad one.
 *
 * The test is simple and runs on a small grey copy of the image (`SAMPLE` pixels wide):
 * - big enough: at least `MIN_LONG` pixels on the long side and `MIN_SHORT` on the short one;
 * - a range of tones: the standard deviation of the grey values is at least `MIN_SPREAD`
 *   (an empty dark ground with a few lines, or a flat fill, has almost none);
 * - real edges: at least `MIN_EDGES` of the pixels differ from a neighbour by `EDGE` or more
 *   (a blur has none, however colourful).
 * Measured on five real brands: photographs and product shots scored 3 to 38 % edges with a spread
 * of 26 and more; glows and washes 0 %, line diagrams on black a spread of 3 to 13.
 */

export const SAMPLE = 128;
export const MIN_LONG = 640;
export const MIN_SHORT = 360;
export const MIN_SPREAD = 15;
export const EDGE = 24;
export const MIN_EDGES = 0.02;

export type Detail = { spread: number; edges: number };

/** Spread and edge share of a grey image (`grey` holds `width * height` values from 0 to 255). */
export function detailOf(grey: ArrayLike<number>, width: number, height: number): Detail {
	const count = width * height;
	if (!count) return { spread: 0, edges: 0 };
	let sum = 0;
	for (let i = 0; i < count; i++) sum += grey[i];
	const mean = sum / count;
	let squares = 0;
	for (let i = 0; i < count; i++) squares += (grey[i] - mean) ** 2;
	let strong = 0;
	let pairs = 0;
	for (let y = 0; y < height - 1; y++)
		for (let x = 0; x < width - 1; x++) {
			const here = grey[y * width + x];
			const step = Math.max(Math.abs(here - grey[y * width + x + 1]), Math.abs(here - grey[(y + 1) * width + x]));
			pairs++;
			if (step >= EDGE) strong++;
		}
	return { spread: Math.sqrt(squares / count), edges: pairs ? strong / pairs : 0 };
}

/** True when an image of this size and detail can carry a piece. */
export function isPicture(size: { width: number; height: number }, detail: Detail): boolean {
	const long = Math.max(size.width, size.height);
	const short = Math.min(size.width, size.height);
	return long >= MIN_LONG && short >= MIN_SHORT && detail.spread >= MIN_SPREAD && detail.edges >= MIN_EDGES;
}
