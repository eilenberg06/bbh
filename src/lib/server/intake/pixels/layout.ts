/**
 * What kind of logo a picture is, from where its ink lies: a mark (one compact shape), a wordmark
 * (a row of letters) or both (a mark beside or above a name). It looks for the empty space that
 * separates a mark from the name, wider than the space between letters. A guess, said as one in
 * the summary; the person can correct it.
 */

export type Layout = 'mark' | 'wordmark' | 'both';

export type Box = { x: number; y: number; width: number; height: number };

/** The box around every set pixel of the mask, or undefined if none is set. */
export function inkBox(mask: Uint8Array, width: number, height: number): Box | undefined {
	let [x0, y0, x1, y1] = [width, height, -1, -1];
	for (let y = 0; y < height; y++)
		for (let x = 0; x < width; x++)
			if (mask[y * width + x]) {
				if (x < x0) x0 = x;
				if (x > x1) x1 = x;
				if (y < y0) y0 = y;
				if (y > y1) y1 = y;
			}
	return x1 < 0 ? undefined : { x: x0, y: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 };
}

/**
 * Runs of ink along one axis inside the box, split where at least `gap` empty lines lie between
 * them. Each run comes back as the box of the ink inside it.
 */
function groups(mask: Uint8Array, width: number, box: Box, axis: 'x' | 'y', gap: number): Box[] {
	const length = axis === 'x' ? box.width : box.height;
	const across = axis === 'x' ? box.height : box.width;
	const has = (i: number) => {
		for (let j = 0; j < across; j++) {
			const [x, y] = axis === 'x' ? [box.x + i, box.y + j] : [box.x + j, box.y + i];
			if (mask[y * width + x]) return true;
		}
		return false;
	};
	const runs: [number, number][] = [];
	let start = -1;
	let empty = 0;
	for (let i = 0; i < length; i++) {
		if (has(i)) {
			if (start < 0) start = i;
			else if (empty >= gap) {
				runs.push([start, i - empty - 1]);
				start = i;
			}
			empty = 0;
		} else if (start >= 0) empty++;
	}
	if (start >= 0) runs.push([start, length - empty - 1]);
	return runs.map(([from, to]) => {
		const part: Box =
			axis === 'x'
				? { x: box.x + from, y: box.y, width: to - from + 1, height: box.height }
				: { x: box.x, y: box.y + from, width: box.width, height: to - from + 1 };
		// Every run holds ink, so its own box exists.
		const inner = inkBox(crop(mask, width, part), part.width, part.height)!;
		return { ...inner, x: part.x + inner.x, y: part.y + inner.y };
	});
}

function crop(mask: Uint8Array, width: number, box: Box): Uint8Array {
	const out = new Uint8Array(box.width * box.height);
	for (let y = 0; y < box.height; y++) out.set(mask.subarray((box.y + y) * width + box.x, (box.y + y) * width + box.x + box.width), y * box.width);
	return out;
}

/** Separate shapes in the box (8-connected), counted up to `limit`. */
function pieces(mask: Uint8Array, width: number, box: Box, limit = 50): number {
	const seen = new Uint8Array(mask.length);
	let count = 0;
	const stack: number[] = [];
	for (let y = box.y; y < box.y + box.height; y++)
		for (let x = box.x; x < box.x + box.width; x++) {
			const start = y * width + x;
			if (!mask[start] || seen[start]) continue;
			if (++count >= limit) return count;
			seen[start] = 1;
			stack.push(start);
			while (stack.length) {
				const p = stack.pop()!;
				const [px, py] = [p % width, Math.floor(p / width)];
				for (let dy = -1; dy <= 1; dy++)
					for (let dx = -1; dx <= 1; dx++) {
						const [nx, ny] = [px + dx, py + dy];
						if (nx < box.x || ny < box.y || nx >= box.x + box.width || ny >= box.y + box.height) continue;
						const n = ny * width + nx;
						if (mask[n] && !seen[n]) {
							seen[n] = 1;
							stack.push(n);
						}
					}
			}
		}
	return count;
}

const aspect = (box: Box) => box.width / box.height;
const compact = (box: Box) => aspect(box) >= 0.55 && aspect(box) <= 1.8;

/**
 * The layout of the ink in `mask` (one byte per pixel, set where the artwork is). `hasText` is
 * true when the file sets live text, which is a name for certain. Undefined when there is no ink.
 */
export function logoLayout(mask: Uint8Array, width: number, height: number, hasText = false): Layout | undefined {
	const box = inkBox(mask, width, height);
	if (!box) return undefined;

	// A mark beside the name: a compact shape at one end, as tall as the whole logo, with a gap
	// wider than letter spacing, and the rest lower than the mark (the name's letters).
	const side = groups(mask, width, box, 'x', Math.max(2, Math.round(box.height * 0.12)));
	if (side.length >= 2) {
		for (const [mark, rest] of [
			[side[0], side.slice(1)],
			[side[side.length - 1], side.slice(0, -1)]
		] as const) {
			const restWidth = rest[rest.length - 1].x + rest[rest.length - 1].width - rest[0].x;
			const restHeight = Math.max(...rest.map((part) => part.height));
			if (compact(mark) && mark.height >= box.height * 0.9 && restHeight <= mark.height * 0.85 && restWidth >= mark.height * 1.2) return 'both';
		}
	}

	// A mark above the name: a compact shape on top, a wide line of letters under it.
	const stack = groups(mask, width, box, 'y', Math.max(2, Math.round(box.width * 0.05)));
	if (stack.length >= 2) {
		const [mark, ...rest] = stack;
		const below = rest.reduce((all, part) => ({ ...all, height: part.y + part.height - all.y, width: Math.max(all.width, part.width) }), { ...rest[0] });
		if (compact(mark) && aspect(below) >= 2.5 && mark.height >= below.height) return 'both';
	}

	const ratio = aspect(box);
	if (ratio >= 2) return 'wordmark';
	if (ratio <= 1.5 && !hasText) return 'mark';
	if (hasText) return ratio > 1.5 ? 'wordmark' : 'both';
	return pieces(mask, width, box) >= 4 ? 'wordmark' : 'mark';
}
