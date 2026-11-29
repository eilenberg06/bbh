/**
 * The measurements the kit's Logos page draws with: where the drawing really sits inside the
 * logo's canvas (a drawing rarely fills it), how much clear space to keep around it, and how small
 * it may be used. Pure arithmetic, shared by the page and its tests; the measuring itself happens
 * on the server (`src/routes/kit/logos/measure.ts`).
 */

/** A rectangle in the logo's own units (its SVG width and height). */
export type Box = { x: number; y: number; width: number; height: number };

/** The grounds the page shows the logo on. */
export const GROUNDS = ['light', 'dark', 'brand'] as const;
export type Ground = (typeof GROUNDS)[number];

export type Measure = {
	/** The logo's canvas. */
	width: number;
	height: number;
	/** The part of the canvas that is drawn on, so empty margins in the file do not count. */
	box: Box;
	/** For each ground: the share (0 to 1) of the drawing's outline that stands out against it (3 to 1). */
	reads: Record<Ground, number>;
	/** The same at 4.5 to 1: the outline reads as comfortably as text does. */
	strong?: Record<Ground, number>;
	/**
	 * For each ground: the share of the whole drawn area (not only its outline) that reaches 3 to 1.
	 * A coloured logo with a pale edge or a grey detail (Halde's drill) mostly reads although part of
	 * its outline does not; a white logo on white reads nowhere.
	 */
	area?: Record<Ground, number>;
};

/**
 * Below this share a logo does not read on a ground: of its outline at 3 to 1, of its area at 3 to
 * 1, or (on the brand's own light page ground) of its area at 1.8 to 1 (see `measure`).
 */
export const READS_WELL = 0.85;

const percent = (value: number) => `${Math.round(value * 10000) / 100}%`;

/**
 * CSS for an element that shows the logo as its background, cropped to the drawn part: the
 * element's aspect ratio and the background's size and position. With these the drawing touches
 * the element's edges, so clear space and sizes are measured from the drawing, not the file.
 */
export function crop(measure: Pick<Measure, 'width' | 'height' | 'box'>): { ratio: string; size: string; position: string } {
	const { width, height, box } = measure;
	// Along each axis the background is (canvas / drawing) times the element; a percentage position
	// p places the background's p-point on the element's p-point, which gives offset / (canvas - drawing).
	const position = (offset: number, canvas: number, drawn: number) => (canvas - drawn <= 0 ? 0 : offset / (canvas - drawn));
	return {
		ratio: `${box.width} / ${box.height}`,
		size: `${percent(width / box.width)} ${percent(height / box.height)}`,
		position: `${percent(position(box.x, width, box.width))} ${percent(position(box.y, height, box.height))}`
	};
}

/**
 * The clear space: a quarter of the drawing's shorter side, called x. As a share of the drawing's
 * width and height, for drawing it with percentages.
 */
export function clearSpace(box: Box): { x: number; ofWidth: number; ofHeight: number } {
	const x = Math.min(box.width, box.height) / 4;
	return { x, ofWidth: x / box.width, ofHeight: x / box.height };
}

/** How wide the drawing is against its height. */
export const ratioOf = (box: Box) => (box.height > 0 ? box.width / box.height : 1);

/**
 * The smallest the logo may be used, along its long side: a width for a wide logo, a height for a
 * tall one (a stacked lock-up held to 24 px of width would stand 300 px high). A compact mark
 * holds up small; a long one needs more length for its detail to stay readable.
 */
export function minimum(box: Box): { screen: number; print: number; kind: 'compact' | 'wide' | 'long'; side: 'width' | 'height' } {
	const ratio = ratioOf(box);
	const side = ratio < 1 ? 'height' : 'width';
	const long = ratio < 1 ? 1 / ratio : ratio;
	if (long < 1.6) return { screen: 24, print: 8, kind: 'compact', side };
	if (long < 3) return { screen: 64, print: 18, kind: 'wide', side };
	return { screen: 96, print: 25, kind: 'long', side };
}

/**
 * How to size the logo in a tile of a fixed height: a wide logo by a share of the tile's width
 * (`wide`), a tall one by a height, worked out as a width so the cropped background keeps its
 * proportions (`tall`, a CSS width).
 */
export function tileWidth(measure: Pick<Measure, 'box'> | null, height = '6rem'): string | undefined {
	const ratio = measure ? ratioOf(measure.box) : 1;
	return ratio < 1 ? `calc(${height} * ${Math.round(ratio * 1000) / 1000})` : undefined;
}

/** The whole canvas, for a logo that could not be measured. */
export const wholeCanvas = (width: number, height: number): Box => ({ x: 0, y: 0, width, height });
