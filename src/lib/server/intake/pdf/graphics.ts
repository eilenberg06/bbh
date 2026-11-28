import { OPS } from 'pdfjs-dist/legacy/build/pdf.mjs';
import type { Paint } from './colors.ts';

/**
 * What a page paints, read from its operator list (the drawing instructions pdf.js hands out):
 * every shape and every run of text with its colour and the area it covers, every picture with
 * where it sits, and the groups the drawing is made of (a `save` ... `restore` block or a form),
 * which is where logos are found. Areas are in square points on the page; boxes are in points
 * from the top left of the page.
 */

export type Matrix = [number, number, number, number, number, number];
export type Box = { x: number; y: number; width: number; height: number };

/** A picture painted on the page. `id` names it in `page.objs`; `inline` holds an inline picture's data. */
export type Placement = { id?: string; inline?: unknown; box: Box; area: number };

/** One shape painted, as SVG path data in page points, so a vector logo can be written out again. */
export type Shape = { d: string; fill?: string; stroke?: string; lineWidth?: number; evenOdd: boolean };

/** A `save` ... `restore` block or a form: what it paints, for finding logos. */
export type Group = {
	box: Box;
	/** The shapes, in order; `undefined` once there were too many to keep. */
	shapes: Shape[] | undefined;
	/** Painted shapes, text runs and pictures in it. */
	shapeCount: number;
	letters: number;
	pictures: number;
	/** Shapes that are not plain rectangles: a logo has curves. */
	curves: number;
	/** The order of colours and kinds of what it paints: the same logo drawn twice has the same signature. */
	signature: string;
	form: boolean;
};

export type PageGraphics = { paints: Paint[]; placements: Placement[]; groups: Group[] };

const multiply = (m: Matrix, n: Matrix | ArrayLike<number>): Matrix => [
	m[0] * n[0] + m[2] * n[1],
	m[1] * n[0] + m[3] * n[1],
	m[0] * n[2] + m[2] * n[3],
	m[1] * n[2] + m[3] * n[3],
	m[0] * n[4] + m[2] * n[5] + m[4],
	m[1] * n[4] + m[3] * n[5] + m[5]
];

const apply = (m: Matrix, x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

const scaleOf = (m: Matrix) => Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]));

/** The box, on the page, of a rectangle given in the space of `m`. */
function boxOf(m: Matrix, x0: number, y0: number, x1: number, y1: number): Box {
	const corners = [apply(m, x0, y0), apply(m, x1, y0), apply(m, x0, y1), apply(m, x1, y1)];
	const xs = corners.map((point) => point[0]);
	const ys = corners.map((point) => point[1]);
	const x = Math.min(...xs);
	const y = Math.min(...ys);
	return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

export const union = (a: Box | undefined, b: Box): Box => {
	if (!a) return b;
	const x = Math.min(a.x, b.x);
	const y = Math.min(a.y, b.y);
	return { x, y, width: Math.max(a.x + a.width, b.x + b.width) - x, height: Math.max(a.y + a.height, b.y + b.height) - y };
};

/** A colour as pdf.js passes it: a hex string, or numbers from 0 to 255. */
function colorOf(args: unknown[]): string | undefined {
	const [first] = args;
	if (typeof first === 'string' && /^#[0-9a-f]{6}$/i.test(first)) return first.toLowerCase();
	if (args.length >= 3 && args.slice(0, 3).every((value) => typeof value === 'number')) {
		const [r, g, b] = args as number[];
		return `#${[r, g, b].map((value) => Math.max(0, Math.min(255, Math.round(value))).toString(16).padStart(2, '0')).join('')}`;
	}
	return undefined;
}

/** The most numbers of path data kept per group for writing it out again; more is not a logo. */
const MAX_PATH_DATA = 20_000;

const num = (value: number) => (Math.round(value * 100) / 100).toString();

/** Path data (pdf.js draw commands) as SVG path data in page points. */
function svgPath(m: Matrix, data: ArrayLike<number>): string {
	const parts: string[] = [];
	const point = (x: number, y: number) => apply(m, x, y).map(num).join(' ');
	for (let i = 0; i < data.length; ) {
		switch (data[i]) {
			case 0:
				parts.push(`M${point(data[i + 1], data[i + 2])}`);
				i += 3;
				break;
			case 1:
				parts.push(`L${point(data[i + 1], data[i + 2])}`);
				i += 3;
				break;
			case 2:
				parts.push(`C${point(data[i + 1], data[i + 2])} ${point(data[i + 3], data[i + 4])} ${point(data[i + 5], data[i + 6])}`);
				i += 7;
				break;
			case 3:
				parts.push(`Q${point(data[i + 1], data[i + 2])} ${point(data[i + 3], data[i + 4])}`);
				i += 5;
				break;
			case 4:
				parts.push('Z');
				i += 1;
				break;
			default:
				return parts.join('');
		}
	}
	return parts.join('');
}

/** True if the path has a curve in it (a plain rectangle or line has none). */
function hasCurve(data: ArrayLike<number>): boolean {
	for (let i = 0; i < data.length; ) {
		const op = data[i];
		if (op === 2 || op === 3) return true;
		i += op === 0 || op === 1 ? 3 : op === 4 ? 1 : data.length;
	}
	return false;
}

const FILLS = new Set<number>([OPS.fill, OPS.eoFill, OPS.fillStroke, OPS.eoFillStroke, OPS.closeFillStroke, OPS.closeEOFillStroke]);
const STROKES = new Set<number>([OPS.stroke, OPS.closeStroke, OPS.fillStroke, OPS.eoFillStroke, OPS.closeFillStroke, OPS.closeEOFillStroke]);
const EVEN_ODD = new Set<number>([OPS.eoFill, OPS.eoFillStroke, OPS.closeEOFillStroke]);

type State = { m: Matrix; fill?: string; stroke?: string; fillAlpha: number; strokeAlpha: number; lineWidth: number; fontSize: number; leading: number; textMatrix: Matrix; lineMatrix: Matrix; textMode: number };

type Open = { box?: Box; shapes: Shape[] | undefined; data: number; shapeCount: number; letters: number; pictures: number; curves: number; signature: string[]; form: boolean };

const openGroup = (form: boolean): Open => ({ shapes: [], data: 0, shapeCount: 0, letters: 0, pictures: 0, curves: 0, signature: [], form });

/**
 * Walks one page's operator list. `view` turns the PDF's own coordinates into page points from
 * the top left (pdf.js gives it as `page.getViewport({ scale: 1 }).transform`).
 */
export function readGraphics(list: { fnArray: number[]; argsArray: unknown[][] }, view: Matrix, page: number): PageGraphics {
	const paints: Paint[] = [];
	const placements: Placement[] = [];
	const groups: Group[] = [];
	let state: State = { m: view, fillAlpha: 1, strokeAlpha: 1, lineWidth: 1, fontSize: 0, leading: 0, textMatrix: [1, 0, 0, 1, 0, 0], lineMatrix: [1, 0, 0, 1, 0, 0], textMode: 0 };
	const states: State[] = [];
	const open: Open[] = [openGroup(false)];

	const note = (box: Box, signature: string, shape?: { data: ArrayLike<number>; shape: Shape }) => {
		for (const group of open) {
			group.box = union(group.box, box);
			group.signature.push(signature);
			if (shape) {
				group.shapeCount++;
				if (hasCurve(shape.data)) group.curves++;
				group.data += shape.data.length;
				if (group.shapes && group.data <= MAX_PATH_DATA) group.shapes.push(shape.shape);
				else group.shapes = undefined;
			}
		}
	};

	const close = () => {
		const group = open.pop();
		if (!group?.box || !group.signature.length) return;
		groups.push({
			box: group.box,
			shapes: group.shapes,
			shapeCount: group.shapeCount,
			letters: group.letters,
			pictures: group.pictures,
			curves: group.curves,
			signature: group.signature.join('|'),
			form: group.form
		});
	};

	for (let i = 0; i < list.fnArray.length; i++) {
		const fn = list.fnArray[i];
		const args = (list.argsArray[i] ?? []) as unknown[];
		switch (fn) {
			case OPS.save:
				states.push({ ...state });
				open.push(openGroup(false));
				break;
			case OPS.restore:
				state = states.pop() ?? state;
				if (open.length > 1) close();
				break;
			case OPS.paintFormXObjectBegin:
				states.push({ ...state });
				open.push(openGroup(true));
				if (Array.isArray(args[0]) || ArrayBuffer.isView(args[0])) state.m = multiply(state.m, args[0] as ArrayLike<number>);
				break;
			case OPS.paintFormXObjectEnd:
				state = states.pop() ?? state;
				if (open.length > 1) close();
				break;
			case OPS.transform:
				state.m = multiply(state.m, args as number[]);
				break;
			case OPS.setFillRGBColor:
				state.fill = colorOf(args);
				break;
			case OPS.setStrokeRGBColor:
				state.stroke = colorOf(args);
				break;
			case OPS.setFillGray:
				state.fill = colorOf([Number(args[0]) * 255, Number(args[0]) * 255, Number(args[0]) * 255]);
				break;
			case OPS.setStrokeGray:
				state.stroke = colorOf([Number(args[0]) * 255, Number(args[0]) * 255, Number(args[0]) * 255]);
				break;
			// A pattern or a colour space pdf.js did not turn into RGB: the colour is not known.
			case OPS.setFillColorN:
			case OPS.setFillColor:
			case OPS.setFillTransparent:
				state.fill = undefined;
				break;
			case OPS.setStrokeColorN:
			case OPS.setStrokeColor:
			case OPS.setStrokeTransparent:
				state.stroke = undefined;
				break;
			case OPS.setLineWidth:
				state.lineWidth = Number(args[0]) || 0;
				break;
			case OPS.setGState:
				for (const entry of (args[0] ?? []) as [string, unknown][]) {
					if (entry[0] === 'ca') state.fillAlpha = Number(entry[1]);
					else if (entry[0] === 'CA') state.strokeAlpha = Number(entry[1]);
					else if (entry[0] === 'LW') state.lineWidth = Number(entry[1]) || 0;
				}
				break;
			case OPS.constructPath: {
				const op = args[0] as number;
				const data = ((args[1] as ArrayLike<number>[] | undefined)?.[0] ?? []) as ArrayLike<number>;
				const minMax = args[2] as ArrayLike<number> | null | undefined;
				if (!minMax || !(FILLS.has(op) || STROKES.has(op))) break;
				const box = boxOf(state.m, minMax[0], minMax[1], minMax[2], minMax[3]);
				const fills = FILLS.has(op) && state.fill !== undefined && state.fillAlpha > 0;
				const strokes = STROKES.has(op) && state.stroke !== undefined && state.strokeAlpha > 0 && state.lineWidth >= 0;
				if (!fills && !strokes) break;
				const width = Math.max(state.lineWidth, 0.5) * scaleOf(state.m);
				if (fills) paints.push({ hex: state.fill!, area: box.width * box.height, kind: 'shapes', page });
				if (strokes) paints.push({ hex: state.stroke!, area: (box.width + box.height) * width, kind: 'shapes', page });
				note(box, `${fills ? `f${state.fill}` : ''}${strokes ? `s${state.stroke}` : ''}:${data.length}`, {
					data,
					shape: {
						d: svgPath(state.m, data),
						...(fills ? { fill: state.fill } : {}),
						...(strokes ? { stroke: state.stroke, lineWidth: Math.round(width * 100) / 100 } : {}),
						evenOdd: EVEN_ODD.has(op)
					}
				});
				break;
			}
			case OPS.setFont:
				state.fontSize = Number(args[1]) || 0;
				break;
			case OPS.beginText:
				state.textMatrix = state.lineMatrix = [1, 0, 0, 1, 0, 0];
				break;
			case OPS.setTextMatrix:
				state.textMatrix = state.lineMatrix = Array.from(args[0] as ArrayLike<number>).slice(0, 6) as Matrix;
				break;
			case OPS.setLeading:
				state.leading = Number(args[0]) || 0;
				break;
			case OPS.moveText:
			case OPS.setLeadingMoveText:
				if (fn === OPS.setLeadingMoveText) state.leading = -(Number(args[1]) || 0);
				state.textMatrix = state.lineMatrix = multiply(state.lineMatrix, [1, 0, 0, 1, Number(args[0]) || 0, Number(args[1]) || 0]);
				break;
			case OPS.nextLine:
				state.textMatrix = state.lineMatrix = multiply(state.lineMatrix, [1, 0, 0, 1, 0, -state.leading]);
				break;
			case OPS.setTextRenderingMode:
				state.textMode = Number(args[0]) || 0;
				break;
			case OPS.showText:
			case OPS.showSpacedText: {
				const glyphs = (args[0] ?? []) as unknown[];
				let letters = 0;
				// How far the text moves, in text space: glyph widths and spacing are in thousandths of the type size.
				let advance = 0;
				for (const glyph of glyphs) {
					if (typeof glyph === 'number') advance -= (glyph / 1000) * state.fontSize;
					else if (glyph && typeof glyph === 'object') {
						const { width, isSpace, unicode } = glyph as { width?: number; isSpace?: boolean; unicode?: string };
						advance += ((width ?? 0) / 1000) * state.fontSize;
						if (!isSpace && unicode?.trim()) letters++;
					}
				}
				const start = multiply(state.m, state.textMatrix);
				state.textMatrix = multiply(state.textMatrix, [1, 0, 0, 1, advance, 0]);
				// Invisible text (mode 3) is the hidden words over a scanned page: read, not painted.
				if (!letters || state.textMode === 3 || state.textMode === 7 || state.fill === undefined || state.fillAlpha <= 0) break;
				const size = Math.abs(state.fontSize) * scaleOf(start);
				// A letter covers roughly half of its em square.
				paints.push({ hex: state.fill, area: letters * size * size * 0.5, kind: 'text', page });
				const box = boxOf(start, 0, -0.25 * state.fontSize, Math.max(advance, letters * 0.5 * state.fontSize), 0.85 * state.fontSize);
				for (const group of open) group.letters += letters;
				note(box, `t${state.fill}:${letters}`);
				break;
			}
			case OPS.paintImageXObject:
			case OPS.paintInlineImageXObject:
			case OPS.paintImageXObjectRepeat: {
				const box = boxOf(state.m, 0, 0, 1, 1);
				const area = Math.abs(state.m[0] * state.m[3] - state.m[1] * state.m[2]);
				placements.push(fn === OPS.paintInlineImageXObject ? { inline: args[0], box, area } : { id: String(args[0]), box, area });
				for (const group of open) group.pictures++;
				// Ids differ from page to page, so the picture's proportions stand for it.
				note(box, `i:${Math.round((box.width / Math.max(box.height, 1e-3)) * 10)}`);
				break;
			}
			case OPS.paintImageMaskXObject:
			case OPS.paintSolidColorImageMask: {
				// A stencil: the picture's shape in the fill colour.
				if (state.fill === undefined) break;
				const box = boxOf(state.m, 0, 0, 1, 1);
				paints.push({ hex: state.fill, area: Math.abs(state.m[0] * state.m[3] - state.m[1] * state.m[2]) * 0.5, kind: 'shapes', page });
				note(box, `m${state.fill}`);
				break;
			}
		}
	}
	while (open.length > 1) close();
	return { paints, placements, groups };
}
