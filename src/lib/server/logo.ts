// The logo pipeline: F13 draws (or the model designs a stylised mark), the model reviews a PNG
// render and asks for a redraw, and the model animates a finished logo. Every SVG a model writes
// goes through `checkedSvg`.
import { Resvg } from '@resvg/resvg-js';
import { converter, differenceEuclidean, formatHex } from 'culori';
import { hex } from '#lib/brand-json.ts';
import type { Palette, Token } from '#lib/brand.ts';
import { LlmError, ask, askJson, describeError, provider, vendorName, type Part } from './llm/index.ts';
import { f13Svg } from './providers/f13.ts';

const MAX_DRAWINGS = 3;
// The model writes the whole SVG back, so the source must fit in its output (64,000 tokens).
const MAX_ANIMATE_CHARS = 120_000;

/**
 * One drawing request. `drawn` is false when F13 could not draw it; `clean` is the review verdict,
 * and `problems` says what the reviewer saw, or why there is no drawing or no verdict.
 */
export type Attempt = { subject: string; drawn: boolean; clean: boolean; problems: string };

/**
 * A bounded render: the drawing's longer side is `size` pixels, whatever its shape, so a logo with
 * `viewBox="0 0 1 300"` cannot ask for a picture of 1024 by 307,200 (seen: 3 GB for one request).
 * Every render of a logo should go through this or `png`; `checkedSvg` also refuses drawings
 * longer than 20 to 1, so no later render meets one.
 */
export function boundedPng(svg: string, size = 512, background?: string): Buffer {
	const fitTo = (width: number, height: number) =>
		({ mode: width >= height ? 'width' : 'height', value: size }) as const;
	const { width, height } = new Resvg(svg, { font: { loadSystemFonts: false } });
	const image = new Resvg(svg, { fitTo: fitTo(width, height), ...(background ? { background } : {}) });
	return Buffer.from(image.render().asPng());
}

/** Models cannot read SVG as an image, so the reviewer and the animator get a PNG render (base64, longer side `size`). */
export function png(svg: string, size = 512, background = 'white'): string {
	return boundedPng(svg, size, background).toString('base64');
}

/** Longer than this to one, a drawing is a line or a strip, not a logo, and its renders get huge. */
const MAX_ASPECT = 20;

const image = (svg: string, width?: number, background?: string): Part => ({ type: 'image', mediaType: 'image/png', data: png(svg, width, background) });

/** A refusal as this module has always worded it; every other failure passes through. */
async function unlessRefused<T>(running: Promise<T>, declined: string): Promise<T> {
	try {
		return await running;
	} catch (e) {
		if (e instanceof LlmError && e.kind === 'refused') throw new Error(`${vendorName()} declined to ${declined}`);
		throw e;
	}
}

/**
 * Pulls the SVG out of a model's reply (or a file) and checks it: it must parse, and it must not
 * contain scripts, event attributes or outside references, nor be longer than 20 to 1. Returns a
 * document written anew from what was accepted (`inspectSvg`): no comments, CDATA, metadata,
 * `<foreignObject>` parts or editor data, never a copy of the source text.
 *
 * The SVG leaves this server inlined as HTML (the logo components, `brand-logo.js`, the Claude
 * Design export), where a script would run, so this is a real check, not a regex: `inspectSvg`
 * reads every tag with a strict tokenizer and keeps an allow-list of elements.
 *
 * It is also what keeps renders safe: resvg draws an `<image href>` that names a file from the
 * server's disk, so nothing is rendered here before it passed this check. `rasters: true` lets an
 * `<image>` carry a PNG, JPEG, WebP or GIF inside the file as base64 (a raster logo wrapped in SVG);
 * never an address and never another SVG.
 */
export function checkedSvg(reply: string, what: string, { rasters = false }: { rasters?: boolean } = {}): string {
	const svg = reply.match(/<svg[\s\S]*<\/svg>/)?.[0];
	if (!svg) throw new Error(`The ${what} came back without an SVG`);
	if (svg.length > MAX_SVG_CHARS) throw new Error(`The ${what} is too large (over 5 MB)`);
	let clean: string;
	try {
		clean = inspectSvg(svg, rasters);
	} catch (e) {
		if (e instanceof Unsafe) throw new Error(`The ${what} contained scripts or external references (${e.message})`);
		throw new Error(`The ${what} came back as a broken SVG`);
	}
	let size: { width: number; height: number };
	try {
		size = new Resvg(clean, { font: { loadSystemFonts: false } }); // throws if the SVG does not parse
	} catch {
		throw new Error(`The ${what} came back as a broken SVG`);
	}
	const { width, height } = size;
	if (!(width > 0 && height > 0) || Math.max(width / height, height / width) > MAX_ASPECT)
		throw new Error(`The ${what} is ${width} by ${height}: more than ${MAX_ASPECT} times longer one way than the other, which no logo is`);
	return clean;
}

/** A raster picture inside the file, the only `data:` address `rasters` allows. */
const RASTER = /^\s*data:image\/(?:png|jpeg|webp|gif);base64,[A-Za-z0-9+/=\s]+$/;

/** Larger than any logo or animation needs; the same limit as an uploaded SVG. */
const MAX_SVG_CHARS = 5 * 1024 * 1024;

/** Something that could run or reach outside: the message says what, for the log and the person. */
class Unsafe extends Error {}
/** Not the well-formed XML subset this accepts. */
class Broken extends Error {}

const SVG_NS = 'http://www.w3.org/2000/svg';
const HTML_NAMESPACES = /^\s*http:\/\/www\.w3\.org\/(?:1999\/xhtml|1998\/Math\/MathML)\s*$/i;

/** Elements of the SVG namespace a logo or an animation may use, by lower-case local name. */
const ALLOWED = new Set(
	`svg g defs symbol use path rect circle ellipse line polyline polygon text tspan textpath title desc
	metadata style lineargradient radialgradient stop pattern clippath mask marker image a switch view
	animate animatetransform animatemotion mpath set filter feblend fecolormatrix fecomponenttransfer
	fecomposite feconvolvematrix fediffuselighting fedisplacementmap fedistantlight fedropshadow feflood
	fefunca fefuncb fefuncg fefuncr fegaussianblur feimage femerge femergenode femorphology feoffset
	fepointlight fespecularlighting fespotlight fetile feturbulence`.split(/\s+/)
);
const ANIMATION = new Set(['animate', 'animatetransform', 'animatemotion', 'set']);

const XML_ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

/** XML character references and the five predefined entities; anything else is not XML without a doctype. */
function decodeXml(text: string): string {
	return text.replace(/&([^;&\s]*);?/g, (whole, code: string) => {
		if (!whole.endsWith(';')) throw new Broken('a bare &');
		if (code[0] !== '#') {
			if (!(code in XML_ENTITIES)) throw new Broken(`the entity &${code};`);
			return XML_ENTITIES[code];
		}
		const hex = code[1] === 'x';
		const digits = code.slice(hex ? 2 : 1);
		if (!(hex ? /^[0-9a-f]+$/i : /^\d+$/).test(digits)) throw new Broken(`the reference &${code};`);
		const point = parseInt(digits, hex ? 16 : 10);
		if (!(point > 0 && point <= 0x10ffff)) throw new Broken(`the reference &${code};`);
		return String.fromCodePoint(point);
	});
}

/** CSS as a browser reads it: escapes resolved (`\75 rl(` is `url(`), comments taken out. */
function decodeCss(text: string): string {
	return text
		.replace(/\\([0-9a-f]{1,6})[ \t\n\r\f]?/gi, (_, hex: string) => {
			const point = parseInt(hex, 16);
			return point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : '�';
		})
		.replace(/\\\r?\n/g, '')
		.replace(/\\(.)/g, '$1')
		.replace(/\/\*[\s\S]*?\*\//g, '');
}

/** What in CSS (or an attribute a browser reads as CSS) fetches or runs something. `url(#id)` stays. */
const CSS_OUTSIDE =
	/url\(\s*(?!['"]?\s*#)|@import|expression\s*\(|javascript\s*:|vbscript\s*:|-moz-binding|behavior\s*:|(?:^|[^\w-])(?:-webkit-)?(?:image-set|image|cross-fade|src)\s*\(/i;

function checkCss(text: string, where: string) {
	const found = decodeCss(text).match(CSS_OUTSIDE)?.[0];
	if (found) throw new Unsafe(`${found.trim()} in ${where}`);
}

const XLINK_NS = 'http://www.w3.org/1999/xlink';
/** Prefixed attributes that are part of SVG itself and are kept; every other prefixed one is editor data. */
const KEPT_PREFIXED = /^(?:xlink:(?:href|title)|xml:(?:space|lang))$/;

/** Text as markup that every parser reads as text: XML and HTML alike. */
const escapeText = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escapeValue = (text: string) => escapeText(text).replace(/"/g, '&quot;');

/**
 * Reads the SVG tag by tag (the well-formed XML subset a drawing needs: elements, attributes in
 * quotes, text, CDATA in a style sheet, comments) and throws `Unsafe` or `Broken` for anything
 * else. The answer is not the source text but a new document written from what was read and
 * accepted: elements of the SVG namespace from the allow-list, their checked attributes, text
 * escaped, CDATA turned into escaped text. Comments, `<metadata>`, `<foreignObject>` and the
 * elements of editors' own namespaces (Inkscape, Illustrator, RDF) are left out with everything
 * inside them, so an HTML parser that later reads the result can only meet what was checked.
 */
function inspectSvg(svg: string, rasters = false): string {
	const out: string[] = [];
	// Open elements: name, namespace bindings in scope, whether it is left out, whether it is a style sheet.
	const stack: { name: string; written: string; ns: Map<string, string>; dropped: boolean; style: boolean }[] = [];
	let rootClosed = false;
	let at = 0;
	const keep = () => stack.length > 0 && !stack.at(-1)!.dropped;
	while (at < svg.length) {
		const lt = svg.indexOf('<', at);
		const text = svg.slice(at, lt < 0 ? svg.length : lt);
		if (text) {
			if (rootClosed || !stack.length) {
				if (text.trim()) throw new Broken('text outside the root element');
			} else if (keep()) {
				const decoded = decodeXml(text);
				if (stack.at(-1)!.style) checkCss(decoded, '<style>');
				out.push(escapeText(decoded));
			} else decodeXml(text); // still well-formed, even where it is left out
		}
		if (lt < 0) break;
		at = lt;
		if (svg.startsWith('<!--', at)) {
			const end = svg.indexOf('-->', at + 4);
			if (end < 0 || svg.slice(at + 4, end).includes('--')) throw new Broken('a comment');
			at = end + 3; // left out: a comment reads differently in XML and in HTML (`<!-->`)
			continue;
		}
		if (svg.startsWith('<![CDATA[', at)) {
			const end = svg.indexOf(']]>', at);
			if (end < 0 || !stack.length) throw new Broken('a CDATA section');
			const inside = svg.slice(at + 9, end);
			if (keep()) {
				// Only a style sheet has a use for CDATA; anywhere else it is a way to hide markup.
				if (!stack.at(-1)!.style) throw new Unsafe('a CDATA section outside a style sheet');
				checkCss(inside, '<style>');
				out.push(escapeText(inside));
			}
			at = end + 3;
			continue;
		}
		if (svg.startsWith('<?', at) || svg.startsWith('<!', at)) throw new Unsafe('a doctype, entity declaration or processing instruction');
		if (svg.startsWith('</', at)) {
			const close = /<\/([A-Za-z_][\w.:-]*)\s*>/y;
			close.lastIndex = at;
			const match = close.exec(svg);
			const open = stack.pop();
			if (!match || !open || open.name !== match[1]) throw new Broken('a closing tag');
			if (!open.dropped) out.push(`</${open.written}>`);
			if (!stack.length) rootClosed = true;
			at = close.lastIndex;
			continue;
		}
		if (rootClosed) throw new Broken('a second root element');
		const tag = /<([A-Za-z_][\w.:-]*)/y;
		tag.lastIndex = at;
		const name = tag.exec(svg)?.[1];
		if (!name) throw new Broken('a "<" that starts no tag');
		let cursor = tag.lastIndex;
		const attributes: [string, string][] = [];
		const attribute = /\s+([A-Za-z_][\w.:-]*)\s*=\s*(?:"([^"<]*)"|'([^'<]*)')/y;
		for (;;) {
			attribute.lastIndex = cursor;
			const found = attribute.exec(svg);
			if (!found) break;
			if (attributes.some(([seen]) => seen === found[1])) throw new Broken(`the attribute ${found[1]} twice`);
			attributes.push([found[1], decodeXml(found[2] ?? found[3])]);
			cursor = attribute.lastIndex;
		}
		const end = /\s*(\/?)>/y;
		end.lastIndex = cursor;
		const ending = end.exec(svg);
		if (!ending) throw new Broken(`the tag <${name}>`);
		const selfClosing = ending[1] === '/';
		at = end.lastIndex;

		const parent = stack.at(-1);
		const ns = new Map(parent?.ns ?? [['', SVG_NS]]);
		for (const [key, value] of attributes) {
			if (key !== 'xmlns' && !key.startsWith('xmlns:')) continue;
			if (HTML_NAMESPACES.test(value)) throw new Unsafe(`the HTML namespace on <${name}>`);
			ns.set(key === 'xmlns' ? '' : key.slice(6), value.trim());
		}
		const colon = name.indexOf(':');
		const prefix = colon < 0 ? '' : name.slice(0, colon);
		const local = (colon < 0 ? name : name.slice(colon + 1)).toLowerCase();
		const space = ns.get(prefix);
		let dropped = !!parent?.dropped;
		if (!dropped) {
			if (space !== SVG_NS) {
				// Editors keep their own data under a prefix (sodipodi:namedview, i:pgf): it draws
				// nothing and is left out. An unprefixed element in another namespace is HTML waiting
				// to break out of <svg> (`<p xmlns="urn:x">`): refused.
				if (!prefix) throw new Unsafe(`the element <${name}> outside the SVG namespace`);
				dropped = true;
			} else if (!ALLOWED.has(local) && local !== 'foreignobject') throw new Unsafe(`the element <${name}>`);
			else if (local === 'metadata' || local === 'foreignobject') dropped = true;
		}
		const style = !dropped && local === 'style';
		if (!dropped) {
			// Written without a prefix: the root declares the SVG namespace and xlink, nothing else.
			const kept: string[] = [];
			for (const [key, value] of attributes) {
				if (key === 'xmlns' || key.startsWith('xmlns:')) continue;
				const split = key.indexOf(':');
				const bare = (split < 0 ? key : key.slice(split + 1)).toLowerCase();
				if (bare.startsWith('on')) throw new Unsafe(`the event attribute ${key}`);
				if (split >= 0) {
					const bound = key.slice(0, split) === 'xml' || ns.get(key.slice(0, split)) === XLINK_NS;
					const asKept = key.slice(0, split) === 'xml' ? key : `xlink:${key.slice(split + 1)}`;
					if (!bound || !KEPT_PREFIXED.test(asKept)) continue; // editor data: left out
				}
				const written = split < 0 ? key : key.slice(0, split) === 'xml' ? key : `xlink:${key.slice(split + 1)}`;
				// A picture carried inside the file, where the caller asks for it (a raster logo wrapped in SVG).
				if (rasters && local === 'image' && bare === 'href' && RASTER.test(value)) {
					kept.push(` ${written}="${escapeValue(value.trim())}"`);
					continue;
				}
				if ((bare === 'href' || bare === 'src') && !value.trim().startsWith('#')) throw new Unsafe(`${key}="${value.slice(0, 60)}"`);
				if (/^(?:javascript|vbscript|data):/i.test(value.replace(/[\s\u0000-\u001f]+/g, ''))) throw new Unsafe(`${key}="${value.slice(0, 60)}"`);
				if (ANIMATION.has(local) && bare === 'attributename' && /(?:^|:)(?:href|src)$|^(?:[\w-]+:)?on/i.test(value.trim()))
					throw new Unsafe(`<${name}> changing ${value}`);
				checkCss(value, `${key}="${value.slice(0, 60)}"`);
				kept.push(` ${written}="${escapeValue(value)}"`);
			}
			const root = !stack.length;
			const declared = root ? ` xmlns="${SVG_NS}"${kept.some((a) => a.startsWith(' xlink:')) || /\sxlink:/.test(svg) ? ` xmlns:xlink="${XLINK_NS}"` : ''}` : '';
			const written = colon < 0 ? name : name.slice(colon + 1);
			out.push(`<${written}${declared}${kept.join('')}${selfClosing ? '/>' : '>'}`);
			if (!selfClosing) stack.push({ name, written, ns, dropped, style });
		} else if (!selfClosing) stack.push({ name, written: name, ns, dropped, style });
		if (selfClosing && !stack.length) rootClosed = true;
	}
	if (stack.length || !rootClosed) throw new Broken('an element that is never closed');
	return out.join('');
}

/**
 * The colours a stylised mark is drawn in when the brand has a palette, as hex values, and the
 * three grounds it must hold on: the page, the dark background, and the brand colour (`primary`),
 * where it stands in one colour, `onPrimary`, as the logo pack's avatar does.
 */
export type MarkColours = { primary: string; accent: string; foreground: string; page?: string; dark?: string; onPrimary?: string };

/** The paints of a mark, without the grounds: for sentences that list "the brand's colours". */
export const paints = ({ primary, accent, foreground }: MarkColours) => [primary, accent, foreground];

const oklch = converter('oklch');
const distance = differenceEuclidean('oklab');

/**
 * The three colours of a palette that a mark is drawn in: the primary, a second colour and the
 * text colour. shadcn's `accent` and `secondary` are often faint tints made for hover states, so
 * the second colour is the first of these that has colour of its own and stands apart from the
 * primary; the chart colours come after them. If none does, the accent is used as it is.
 */
export function markColours({ light, dark }: Palette): MarkColours {
	const order: Token[] = ['accent', 'secondary', 'chart-2', 'chart-3', 'chart-4', 'chart-5', 'chart-1'];
	const carries = (css: string) => {
		const color = oklch(css);
		return !!color && color.c >= 0.05 && color.l >= 0.35 && color.l <= 0.9 && distance(css, light.primary) >= 0.1;
	};
	const second = order.map((token) => light[token]).find(carries) ?? light.accent;
	return {
		primary: hex(light.primary),
		accent: hex(second),
		foreground: hex(light.foreground),
		page: hex(light.background),
		dark: hex(dark.background),
		onPrimary: hex(light['primary-foreground'])
	};
}

/** Closer than this in OKLab, a part of a mark reads as the ground it touches (calibrated on real marks). */
const MERGES = 0.12;
/** A mark that loses more than this share of its area into a ground does not hold there. */
const MAY_LOSE = 0.08;

/** How a mark fares on one ground: the share of its area that merges into it, and the paints that do. */
export type OnGround = { lost: number; paints: string[] };

/**
 * Measures, without a model, how much of a mark merges into a ground: the mark is drawn on it, and
 * everything reachable from the edge through pixels that look like the ground is lost. A dark eye
 * inside a coloured head is not lost on a dark ground (it is enclosed); dark legs standing on the
 * page are. `as` paints every part of the mark in one colour (the one-colour version).
 */
export function onGround(svg: string, ground: string, as?: string): OnGround {
	const quick = { font: { loadSystemFonts: false } };
	const shape = new Resvg(svg, quick);
	const rendered = new Resvg(svg, { ...quick, fitTo: { mode: shape.width >= shape.height ? 'width' : 'height', value: 96 } }).render();
	const { width, height, pixels } = rendered;
	const back = rgb(ground) ?? { mode: 'rgb' as const, r: 1, g: 1, b: 1 };
	const solid = as ? rgb(as) : undefined;
	const size = width * height;
	const inMark = new Uint8Array(size);
	const like = new Uint8Array(size);
	const paint: string[] = [];
	for (let i = 0; i < size; i++) {
		const a = pixels[i * 4 + 3] / 255;
		// resvg's pixels are premultiplied by alpha: divide it out, or a soft white edge reads as grey.
		const straight = a > 0 ? 255 * a : 255;
		const own = solid ?? {
			mode: 'rgb' as const,
			r: Math.min(1, pixels[i * 4] / straight),
			g: Math.min(1, pixels[i * 4 + 1] / straight),
			b: Math.min(1, pixels[i * 4 + 2] / straight)
		};
		const seen = { mode: 'rgb' as const, r: own.r * a + back.r * (1 - a), g: own.g * a + back.g * (1 - a), b: own.b * a + back.b * (1 - a) };
		like[i] = distance(seen, back) < MERGES ? 1 : 0;
		if (a >= 0.5) (inMark[i] = 1), (paint[i] = formatHex(own));
	}
	const reached = new Uint8Array(size);
	const queue: number[] = [];
	for (let x = 0; x < width; x++) queue.push(x, (height - 1) * width + x);
	for (let y = 0; y < height; y++) queue.push(y * width, y * width + width - 1);
	while (queue.length) {
		const i = queue.pop()!;
		if (reached[i] || !like[i]) continue;
		reached[i] = 1;
		const x = i % width;
		if (x > 0) queue.push(i - 1);
		if (x < width - 1) queue.push(i + 1);
		if (i >= width) queue.push(i - width);
		if (i + width < size) queue.push(i + width);
	}
	let area = 0;
	const lostBy = new Map<string, number>();
	for (let i = 0; i < size; i++) {
		if (!inMark[i]) continue;
		area++;
		if (reached[i]) lostBy.set(paint[i], (lostBy.get(paint[i]) ?? 0) + 1);
	}
	const lost = [...lostBy.values()].reduce((sum, n) => sum + n, 0);
	const paints = [...lostBy].filter(([, n]) => n >= area * 0.02).sort((a, b) => b[1] - a[1]).map(([p]) => p);
	return { lost: area ? lost / area : 0, paints };
}

/** The mark on the page, the dark background and the brand colour, measured, with what goes wrong in words. */
export function onGrounds(svg: string, colours: MarkColours) {
	const percent = (share: number) => `${Math.round(share * 100)}%`;
	const problems: string[] = [];
	const report = (where: string, ground: string, fit: OnGround) => {
		if (fit.lost > MAY_LOSE)
			problems.push(`on ${where} (${ground}) ${percent(fit.lost)} of it vanishes${fit.paints.length ? `: the parts in ${fit.paints.join(', ')}` : ''}`);
	};
	const page = colours.page ? onGround(svg, colours.page) : undefined;
	const dark = colours.dark ? onGround(svg, colours.dark) : undefined;
	if (page) report('the page', colours.page!, page);
	if (dark) report('the dark background', colours.dark!, dark);
	// On the brand colour a mark mostly in that colour is shown in one colour, as the avatar is.
	let primary = onGround(svg, colours.primary);
	let onPrimary: 'as is' | 'one colour' = 'as is';
	if (primary.lost > MAY_LOSE && colours.onPrimary) {
		primary = onGround(svg, colours.primary, colours.onPrimary);
		onPrimary = 'one colour';
	}
	report('the brand colour', colours.primary, primary);
	return { page, dark, primary, onPrimary, problems };
}

const rgb = converter('rgb');
const isLight = (colour: string) => (oklch(colour)?.l ?? 0) > 0.85;

/** What the brand's decided corners mean for a mark, by the roundness step's id (`presets.ts`). */
const CORNERS: Record<string, string> = {
	square: 'The brand is square-cornered: no rx or ry, miter joins, butt or square line ends.',
	slight: 'The brand is barely rounded: rx at most 1, miter or round joins.',
	medium: 'The brand is gently rounded: rx about 2 where corners show.',
	round: 'The brand is round: soft corners and round line ends suit it.',
	'very-round': 'The brand is very round: generous rounding and round line ends suit it.'
};

/**
 * A stylised mark: the model designs it as SVG from simple geometry. F13 ignores style words, so it
 * cannot do this; rules from the research in the cloud session (8 of 8 hand-made test marks passed).
 * `fix` carries the reviewer's problems on a redraw. With `colours` the mark may use only those;
 * without them (the voice agent) the designer picks, and the request is the same as it always was.
 */
async function designSvg(name: string, subject: string, fix?: string, colours?: MarkColours, corners?: string): Promise<string> {
	const colourRule = colours
		? `Only these colours, flat: ${colours.primary} (dominant), ${colours.accent} (accent), ${colours.foreground} (dark details). They are the brand's palette: no other colour, not even white or black.`
		: 'At most 3 flat colours (one dominant, one accent, optionally one light).';
	// A paint close to a ground the mark stands on vanishes there wherever it touches the outside.
	const grounds = colours && [colours.page, colours.dark].filter((ground): ground is string => !!ground);
	const fading = colours && grounds?.length ? paints(colours).filter((paint) => grounds.some((ground) => distance(paint, ground) < MERGES * 1.5)) : [];
	const silhouetteRule = !colours
		? ' White only inside a coloured shape, never touching the page.'
		: grounds?.length
			? ` It stands on the page (${colours.page ?? grounds[0]}) and on the dark background (${colours.dark ?? grounds[0]}), and must hold on both.${
					fading.length ? ` ${fading.join(' and ')} would vanish on one of them: use ${fading.length > 1 ? 'them' : 'it'} only inside a shape of another colour, never touching the outside.` : ''
				} On the brand colour (${colours.primary}) the mark is shown in ${colours.onPrimary ?? 'white'} alone, so its outline must say what it is.`
			: isLight(colours.accent)
				? ` ${colours.accent} is light: use it only inside a darker shape, never touching the page.`
				: '';
	const square = corners === 'square' || corners === 'slight';
	const cornerRule = corners && CORNERS[corners] ? `\n- ${CORNERS[corners]}` : '';
	const reply = ask({
		label: 'design',
		// Gemini at medium thought for about 11,000 tokens and took 98 s on a mark of a few shapes;
		// low gives a mark that reads as well. Claude keeps the effort decided for it.
		effort: provider() === 'gemini' ? 'low' : 'medium',
		maxTokens: 16000,
		content: `Design the mark of a logo for "${name}": ${subject}. The name is set beside it as text.
${fix ? `\nA previous version had these problems; avoid them: ${fix}.\n` : ''}
Reply with one SVG document only. Rules:
- viewBox="0 0 64 64", coordinates on a whole or half grid, mark fills about 52 of 64 units, centred.
- Built from simple geometry: circle, rect, straight-edged or single-arc paths. At most 10 shapes.
- ${colourRule} No gradients, opacity, filters, text, outlines around fills.
- Reduce the subject to its 2-4 defining features, front or side view; drop everything else.
- If strokes are used: one width, at least 4 units, ${square ? 'square caps' : 'round caps'}.${cornerRule}
- No part thinner than 3 units, no gap narrower than 2: it must read at 32 px.
- It must read as a single-colour silhouette.${silhouetteRule}`
	});
	return checkedSvg(await unlessRefused(reply, 'design this mark'), 'stylised mark');
}

/**
 * Draws the mark (F13, or the model for a stylised one), has the model review the result, and redraws
 * until the reviewer calls it clean (at most MAX_DRAWINGS drawings). An F13 redraw uses the
 * reviewer's rewritten request; a stylised redraw keeps the subject and gets the problems to fix.
 * Returns the latest drawing and the index of its attempt in `shown`. A failed review or a failed
 * redraw keeps the drawing there is. `colours` and `roundness` (the brand's decided step, for
 * its corners) only reach a stylised mark: F13 cannot take them. With the grounds in `colours`,
 * a stylised mark is also measured on the page, the dark background and the brand colour
 * (`onGrounds`), and one that vanishes on any of them is not clean, whatever the model says.
 */
export async function drawReviewed(subject: string, name: string, stylised: boolean, colours?: MarkColours, roundness?: { id: string }) {
	if (!stylised) colours = undefined;
	const corners = stylised ? roundness?.id : undefined;
	let fix: string | undefined;
	const attempts: Attempt[] = [];
	let svg = '';
	let shown = -1;
	for (let i = 0; i < MAX_DRAWINGS; i++) {
		try {
			// F13's drawing is checked too: a logo leaves this server inlined in components and exports.
			svg = stylised ? await designSvg(name, subject, fix, colours, corners) : checkedSvg(await f13Svg(subject), 'F13 drawing');
			shown = i;
		} catch (e) {
			if (!svg) throw e; // the first drawing failed: nothing to show
			const reason = e instanceof Error ? e.message : String(e);
			attempts.push({ subject, drawn: false, clean: false, problems: `could not be drawn (${reason})` });
			break;
		}
		let verdict: Verdict | null = null;
		let unreviewed = 'not reviewed';
		try {
			verdict = await review(svg, subject, stylised, colours);
		} catch (e) {
			unreviewed = `not reviewed (${describeError(e)})`;
		}
		// Measured, not asked: whether the mark holds on the grounds it will stand on.
		const grounds = colours && (colours.page || colours.dark) ? onGrounds(svg, colours).problems : [];
		if (verdict && grounds.length) {
			const said = /^\s*none\.?\s*$/i.test(verdict.problems) ? [] : [verdict.problems];
			verdict = { ...verdict, clean: false, problems: [...said, ...grounds].join('; ') };
		}
		if (!verdict) {
			attempts.push({ subject, drawn: true, clean: false, problems: [unreviewed, ...grounds].join('; ') });
			break;
		}
		attempts.push({ subject, drawn: true, clean: verdict.clean, problems: verdict.problems });
		if (verdict.clean || i === MAX_DRAWINGS - 1) break;
		if (stylised) fix = verdict.problems;
		else if (verdict.better_request.trim()) subject = verdict.better_request;
		else break;
	}
	return { svg, attempts, shown };
}

type Verdict = { clean: boolean; problems: string; better_request: string };


const VERDICT = {
	type: 'object',
	properties: {
		clean: { type: 'boolean' },
		problems: { type: 'string' },
		better_request: { type: 'string' }
	},
	required: ['clean', 'problems', 'better_request'],
	additionalProperties: false
};

/**
 * Returns null when the model declines to review. Throws on API errors or a malformed verdict.
 * No cache point here or in designSvg: their fixed text is under Claude's 512-token minimum.
 */
async function review(
	svg: string,
	subject: string,
	stylised: boolean,
	colours?: MarkColours
): Promise<Verdict | null> {
	// Without this the reviewer may fault a mark for colours it was told to use (a blue fox).
	const colourNote = colours
		? `\n\nIt is drawn in the brand's colours (${paints(colours).join(', ')}) on purpose. Do not count the colours against it, also where they are not the natural colours of the subject.`
		: '';
	// The mark also stands on the dark background and on the brand colour: show it there too.
	const dark = colours?.dark;
	const grounds: Part[] = dark && colours ? [image(svg, 256, dark), image(svg, 256, colours.primary)] : [];
	const groundNote = grounds.length
		? ` Then it is shown on the brand's dark background and on the brand colour: no part may vanish into the dark background, and on the brand colour it will be used in one light colour, so its outline alone must be recognisable.`
		: '';
	const content: Part[] = stylised
		? [
				image(svg),
				image(svg, 32),
				...grounds,
				{
					type: 'text',
					text: `A designer drew this stylised logo mark of "${subject}", shown large and then at 32 px.${groundNote} The company name is set beside it as text.

Is it clean enough to use as it is? Clean means: recognisable at both sizes, flat and geometric, at most three colours, nothing misaligned, floating or cut off, no text, and no white shape touching the white page.${colourNote}

Set clean to true or false and name the problems in a few words ("none" if clean); the designer gets them to fix. Repeat the original request as better_request.`
				}
			]
		: [
				image(svg),
				{
					type: 'text',
					text: `A vector drawing model made this picture from the request "${subject}". It will be the mark of a logo; the company name is set beside it as text.

Is it clean enough to use as it is? Clean means: one clear subject that matches the request, simple shapes that still read at icon size, nothing stray, broken, cut off or garbled, no text or labels, no background scene.

Set clean to true or false and name the problems in a few words ("none" if clean). If it is not clean, write better_request: a new request for the same model, which draws ONE concrete real thing from a few words (object or animal, colour, pose or view) and cannot edit, so describe the whole thing again, simpler, avoiding the problems. If it is clean, repeat the original request.`
				}
			];
	let verdict: Partial<Verdict>;
	try {
		verdict = await askJson<Partial<Verdict>>({ label: 'review', content, schema: VERDICT, name: 'verdict', effort: 'medium', maxTokens: 16000 });
	} catch (e) {
		if (e instanceof LlmError && e.kind === 'refused') return null;
		throw e;
	}
	if (typeof verdict?.clean !== 'boolean') throw new Error('The review came back malformed');
	return { clean: verdict.clean, problems: String(verdict.problems ?? ''), better_request: String(verdict.better_request ?? '') };
}

/**
 * Parallel builds of one logo share their prefix (render, rules, source), which can be tens of
 * thousands of tokens. A Claude cache entry is readable only once the first response has started,
 * so a build that finds another one for the same logo in flight waits for its first streamed part
 * (at most 15 s) and then reads the cache instead of paying for the same prefix again. Gemini
 * caches shared beginnings by itself and has no such moment to wait for, so its builds all start
 * at once.
 */
const firstStarted = new Map<string, Promise<void>>();

const RULES = `Return the complete SVG with a looping animation made with CSS @keyframes in a <style> element inside the SVG. Keep every shape and its look; you may add class or id attributes and wrap shapes in <g>. Use transform-box: fill-box and a sensible transform-origin for anything that moves. Keep it subtle and loop seamlessly, about two to four seconds per loop. Add @media (prefers-reduced-motion: reduce) that turns the animation off. No scripts, no event attributes, no links or external files.

Reply with the SVG document only, nothing before or after it.`;

/**
 * Adds a looping CSS animation to an SVG logo, or changes an existing one (`previous`). The result
 * is shown through <img>, where scripts never run, and is also checked here.
 */
export async function animate(svg: string, motion: string, previous?: string): Promise<string> {
	if ((previous ?? svg).length > MAX_ANIMATE_CHARS || svg.length > MAX_ANIMATE_CHARS) throw new Error('This logo is too detailed to animate');
	// What comes in (from the page, or a stored logo) is checked before it is rendered or sent on.
	svg = checkedSvg(svg, 'logo');
	if (previous !== undefined) previous = checkedSvg(previous, 'current animation');
	const source = previous ?? svg;
	const task = previous
		? `The image is the still logo; the source above is its current animation. Change the animation: ${motion}. Keep everything else as it is.`
		: `The image is the logo; the source above is its SVG. Animate it: ${motion}.`;

	let started = () => {};
	const mine = new Promise<void>((resolve) => (started = resolve));
	if (provider() === 'claude') {
		const earlier = firstStarted.get(source);
		if (earlier) await Promise.race([earlier, new Promise((r) => setTimeout(r, 15_000))]);
		else firstStarted.set(source, mine);
	}

	let reply: string;
	try {
		// The layer streams every call, which this one needs: the reply is the whole SVG again.
		reply = await ask({
			label: 'animate',
			effort: 'medium',
			maxTokens: 64000,
			onStart: () => started(),
			content: [
				image(svg),
				{ type: 'text', text: RULES },
				// Cache point after the part every option of this logo shares; the task follows it.
				{ type: 'text', text: `Source:\n\n${source}`, cache: true },
				{ type: 'text', text: task }
			]
		});
	} catch (e) {
		if (e instanceof LlmError && e.kind === 'cut_off') throw new Error('This logo is too detailed to animate');
		if (e instanceof LlmError && e.kind === 'refused') throw new Error(`${vendorName()} declined to animate this logo`);
		throw e;
	} finally {
		started();
		if (firstStarted.get(source) === mine) firstStarted.delete(source);
	}
	return checkedSvg(reply, 'animation');
}
