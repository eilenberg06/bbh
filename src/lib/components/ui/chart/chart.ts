/**
 * The arithmetic behind the hand-made charts (bar, line, donut): the scale of the value axis, the
 * colour, fill pattern, marker and dash of each series, the donut's arcs, and the words a screen
 * reader hears. No drawing happens here, so it can be tested on its own.
 *
 * Every series has a colour from `--chart-1` to `--chart-5` *and* a second sign that is not
 * colour (a fill pattern for bars and slices, a marker shape and a dash for lines), so someone
 * who cannot tell the colours apart can still tell the series apart.
 */

/** One row of a bar or line chart: the category under `x`, and a number under each series' key. */
export type Datum = Record<string, string | number>;

/** One series of a bar or line chart: the key of its numbers in each row, and its name. */
export type ChartSeries = { key: string; label: string };

/** One slice of a donut chart. */
export type Slice = { label: string; value: number };

/** How a value is written out. */
export type Format = (value: number) => string;

export const plain: Format = (value) => new Intl.NumberFormat('en').format(value);

/** The number of chart colours a theme has (`--chart-1` to `--chart-5`). After that they repeat. */
export const CHART_COLOURS = 5;

/** The colour of the series at this index, as a CSS value that follows the theme and its mode. */
export const colourOf = (index: number) => `var(--chart-${(index % CHART_COLOURS) + 1})`;

/** The fill patterns, in series order. Their names are what the legend and its tests speak of. */
export const PATTERNS = ['solid', 'stripes', 'dots', 'crosshatch', 'bars'] as const;
export type Pattern = (typeof PATTERNS)[number];
export const patternOf = (index: number): Pattern => PATTERNS[index % PATTERNS.length];

/** The marker shapes of a line chart, in series order. */
export const MARKERS = ['circle', 'square', 'triangle', 'diamond', 'cross'] as const;
export type Marker = (typeof MARKERS)[number];
export const markerOf = (index: number): Marker => MARKERS[index % MARKERS.length];

/** The dash of each line, in series order (`stroke-dasharray`; none is a solid line). */
const DASHES = [undefined, '7 4', '2 3', '10 3 2 3', '4 2'];
export const dashOf = (index: number) => DASHES[index % DASHES.length];

/**
 * A marker as an SVG path centred on (x, y), about `r` from the centre, so each shape looks about
 * as large as the others.
 */
export function markerPath(marker: Marker, x: number, y: number, r: number): string {
	const n = (value: number) => Math.round(value * 100) / 100;
	switch (marker) {
		case 'circle':
			return `M${n(x - r)},${n(y)}a${n(r)},${n(r)} 0 1,0 ${n(2 * r)},0a${n(r)},${n(r)} 0 1,0 ${n(-2 * r)},0Z`;
		case 'square': {
			const s = r * 0.9;
			return `M${n(x - s)},${n(y - s)}h${n(2 * s)}v${n(2 * s)}h${n(-2 * s)}Z`;
		}
		case 'triangle': {
			const s = r * 1.25;
			return `M${n(x)},${n(y - s)}L${n(x + s * 0.95)},${n(y + s * 0.7)}L${n(x - s * 0.95)},${n(y + s * 0.7)}Z`;
		}
		case 'diamond': {
			const s = r * 1.25;
			return `M${n(x)},${n(y - s)}L${n(x + s)},${n(y)}L${n(x)},${n(y + s)}L${n(x - s)},${n(y)}Z`;
		}
		case 'cross': {
			const a = r * 1.1;
			const b = r * 0.38;
			return `M${n(x - b)},${n(y - a)}h${n(2 * b)}v${n(a - b)}h${n(a - b)}v${n(2 * b)}h${n(b - a)}v${n(a - b)}h${n(-2 * b)}v${n(b - a)}h${n(b - a)}v${n(-2 * b)}h${n(a - b)}Z`;
		}
	}
}

/**
 * A value axis from 0 to a round number at or above `max`, in about `count` round steps (1, 2,
 * 2.5 or 5 times a power of ten). A chart of nothing but zeros still gets an axis from 0 to 1.
 */
export function niceScale(max: number, count = 4): { top: number; ticks: number[] } {
	if (!Number.isFinite(max) || max <= 0) return { top: 1, ticks: [0, 0.5, 1] };
	const raw = max / count;
	const magnitude = 10 ** Math.floor(Math.log10(raw));
	const norm = raw / magnitude;
	const step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10) * magnitude;
	const top = Math.ceil(max / step - 1e-9) * step;
	const ticks: number[] = [];
	for (let i = 0; i * step <= top + step / 1e6; i++) ticks.push(Number((i * step).toPrecision(12)));
	return { top, ticks };
}

/** A number of a row, or 0 when the row has none there. Negative numbers are drawn as 0. */
export function valueOf(row: Datum, key: string): number {
	const value = Number(row[key]);
	return Number.isFinite(value) && value > 0 ? value : 0;
}

/** The highest number in the rows over the given series. */
export const highest = (data: Datum[], series: ChartSeries[]) =>
	Math.max(0, ...data.flatMap((row) => series.map((s) => valueOf(row, s.key))));

// ---------- donut ----------

/** Each slice's share of the whole and where its arc starts and ends, in turns from the top, clockwise. */
export function slicesOf(slices: Slice[]): { label: string; value: number; share: number; start: number; end: number }[] {
	const values = slices.map((slice) => (Number.isFinite(slice.value) && slice.value > 0 ? slice.value : 0));
	const total = values.reduce((a, b) => a + b, 0);
	let at = 0;
	return slices.map((slice, i) => {
		const share = total > 0 ? values[i] / total : 0;
		const start = at;
		at += share;
		return { label: slice.label, value: values[i], share, start, end: at };
	});
}

/**
 * The path of a ring's piece between `start` and `end` (in turns from the top, clockwise),
 * between the radii `inner` and `outer`, around (cx, cy). A whole ring is drawn as two halves,
 * because an arc that ends where it starts draws nothing.
 */
export function arcPath(cx: number, cy: number, inner: number, outer: number, start: number, end: number): string {
	if (end - start <= 0) return '';
	if (end - start >= 1 - 1e-9) return arcPath(cx, cy, inner, outer, 0, 0.5) + arcPath(cx, cy, inner, outer, 0.5, 1);
	const n = (value: number) => Math.round(value * 1000) / 1000;
	const point = (radius: number, turn: number) => {
		const angle = turn * 2 * Math.PI;
		return `${n(cx + radius * Math.sin(angle))},${n(cy - radius * Math.cos(angle))}`;
	};
	const large = end - start > 0.5 ? 1 : 0;
	return [
		`M${point(outer, start)}`,
		`A${outer},${outer} 0 ${large},1 ${point(outer, end)}`,
		`L${point(inner, end)}`,
		`A${inner},${inner} 0 ${large},0 ${point(inner, start)}`,
		'Z'
	].join('');
}

/** A share as a percentage in whole numbers, or with one decimal below 10 % so a small slice is not "0 %". */
export function percent(share: number): string {
	const value = share * 100;
	if (value > 0 && value < 10) return `${Math.round(value * 10) / 10} %`;
	return `${Math.round(value)} %`;
}

// ---------- keyboard ----------

/**
 * Where a key moves the reading point of a chart with `count` categories or slices: the arrow
 * keys one step (and stop at the ends), Home and End to the ends, Escape off. `undefined` means
 * the key is not the chart's, so it keeps doing what it does on the page.
 */
export function stepTo(key: string, active: number | null, count: number): number | null | undefined {
	if (!count) return undefined;
	switch (key) {
		case 'ArrowRight':
		case 'ArrowDown':
			return active === null ? 0 : Math.min(count - 1, active + 1);
		case 'ArrowLeft':
		case 'ArrowUp':
			return active === null ? count - 1 : Math.max(0, active - 1);
		case 'Home':
			return 0;
		case 'End':
			return count - 1;
		case 'Escape':
			return active === null ? undefined : null;
		default:
			return undefined;
	}
}

// ---------- words ----------

/** What one category of a bar or line chart holds, as a screen reader hears it: "March: Website 120, Newsletter 80". */
export function describeRow(row: Datum, x: string, series: ChartSeries[], format: Format = plain): string {
	return `${row[x]}: ${series.map((s) => `${s.label} ${format(valueOf(row, s.key))}`).join(', ')}`;
}

/** What one slice holds: "Website: 420, 42 %". */
export const describeSlice = (slice: { label: string; value: number; share: number }, format: Format = plain) =>
	`${slice.label}: ${format(slice.value)}, ${percent(slice.share)}`;

/**
 * Spreads labels that would overlap apart along one axis: each at least `gap` from the next, as
 * close to where it wants to be as that allows, and inside `min` and `max`. Used for the names at
 * the ends of the lines.
 */
export function spread(wanted: number[], gap: number, min: number, max: number): number[] {
	const order = wanted.map((at, i) => ({ at, i })).sort((a, b) => a.at - b.at);
	const placed = order.map((entry) => entry.at);
	for (let k = 0; k < placed.length; k++) placed[k] = Math.max(placed[k], min, k ? placed[k - 1] + gap : min);
	// Pushed past the end: move back up from the bottom.
	for (let k = placed.length - 1; k >= 0; k--) placed[k] = Math.min(placed[k], k < placed.length - 1 ? placed[k + 1] - gap : max);
	const result = new Array<number>(wanted.length);
	order.forEach((entry, k) => (result[entry.i] = placed[k]));
	return result;
}
