// The logo pipeline: F13 draws (or the model designs a stylised mark), the model reviews a PNG
// render and asks for a redraw, and the model animates a finished logo. Every SVG a model writes
// goes through `checkedSvg`.
import { Resvg } from '@resvg/resvg-js';
import { converter, differenceEuclidean } from 'culori';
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

/** Models cannot read SVG as an image, so the reviewer and the animator get a PNG render. */
export function png(svg: string, width = 512): string {
	const image = new Resvg(svg, { fitTo: { mode: 'width', value: width }, background: 'white' });
	return Buffer.from(image.render().asPng()).toString('base64');
}

const image = (svg: string, width?: number): Part => ({ type: 'image', mediaType: 'image/png', data: png(svg, width) });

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
 * contain scripts, event attributes or outside references. Returns it without comments and
 * without `<foreignObject>` parts (Illustrator's fallbacks; never needed to draw a mark).
 *
 * The SVG leaves this server inlined as HTML (the logo components, `brand-logo.js`, the Claude
 * Design export), where a script would run, so this is a real check, not a regex: `inspectSvg`
 * reads every tag with a strict tokenizer and keeps an allow-list of elements.
 */
export function checkedSvg(reply: string, what: string): string {
	const svg = reply.match(/<svg[\s\S]*<\/svg>/)?.[0];
	if (!svg) throw new Error(`The ${what} came back without an SVG`);
	if (svg.length > MAX_SVG_CHARS) throw new Error(`The ${what} is too large (over 5 MB)`);
	let clean: string;
	try {
		clean = inspectSvg(svg);
	} catch (e) {
		if (e instanceof Unsafe) throw new Error(`The ${what} contained scripts or external references (${e.message})`);
		throw new Error(`The ${what} came back as a broken SVG`);
	}
	try {
		new Resvg(clean, { font: { loadSystemFonts: false } }); // throws if the SVG does not parse
	} catch {
		throw new Error(`The ${what} came back as a broken SVG`);
	}
	return clean;
}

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

/**
 * Reads the SVG tag by tag (the well-formed XML subset a drawing needs: elements, attributes in
 * quotes, text, CDATA, comments) and throws `Unsafe` or `Broken` for anything else. Returns the
 * SVG without comments and `<foreignObject>` parts. Comments are dropped and everything else is
 * read as markup, so an HTML parser that later reads the result sees exactly the tags seen here.
 */
function inspectSvg(svg: string): string {
	const out: string[] = [];
	// Open elements: name, namespace bindings in scope, and whether it is inside a dropped part.
	const stack: { name: string; ns: Map<string, string>; dropped: boolean; style: boolean }[] = [];
	let rootClosed = false;
	let at = 0;
	const emit = (text: string) => {
		if (!stack.at(-1)?.dropped) out.push(text);
	};
	while (at < svg.length) {
		const lt = svg.indexOf('<', at);
		const text = svg.slice(at, lt < 0 ? svg.length : lt);
		if (text) {
			if (rootClosed || !stack.length) {
				if (text.trim()) throw new Broken('text outside the root element');
			} else {
				const decoded = decodeXml(text);
				if (stack.at(-1)!.style) checkCss(decoded, '<style>');
				emit(text);
			}
		}
		if (lt < 0) break;
		at = lt;
		if (svg.startsWith('<!--', at)) {
			const end = svg.indexOf('-->', at + 4);
			if (end < 0 || svg.slice(at + 4, end).includes('--')) throw new Broken('a comment');
			at = end + 3; // dropped: a comment reads differently in XML and in HTML (`<!-->`)
			continue;
		}
		if (svg.startsWith('<![CDATA[', at)) {
			const end = svg.indexOf(']]>', at);
			if (end < 0 || !stack.length) throw new Broken('a CDATA section');
			if (stack.at(-1)!.style) checkCss(svg.slice(at + 9, end), '<style>');
			emit(svg.slice(at, end + 3));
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
			if (!open.dropped) out.push(match[0]);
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

		const parent = stack.at(-1);
		const ns = new Map(parent?.ns ?? [['', SVG_NS]]);
		for (const [key, value] of attributes) {
			if (key !== 'xmlns' && !key.startsWith('xmlns:')) continue;
			if (HTML_NAMESPACES.test(value)) throw new Unsafe(`the HTML namespace on <${name}>`);
			ns.set(key === 'xmlns' ? '' : key.slice(6), value.trim());
		}
		const colon = name.indexOf(':');
		const local = (colon < 0 ? name : name.slice(colon + 1)).toLowerCase();
		const space = ns.get(colon < 0 ? '' : name.slice(0, colon));
		// A prefix the document binds to another vocabulary (Inkscape, RDF) draws nothing anywhere.
		const isSvg = space === SVG_NS || space === undefined;
		const dropped = !!parent?.dropped || (isSvg && local === 'foreignobject');
		if (!dropped) {
			if (isSvg && !ALLOWED.has(local)) throw new Unsafe(`the element <${name}>`);
			for (const [key, value] of attributes) {
				const split = key.indexOf(':');
				const bare = (split < 0 ? key : key.slice(split + 1)).toLowerCase();
				if (bare.startsWith('on')) throw new Unsafe(`the event attribute ${key}`);
				if ((bare === 'href' || bare === 'src') && !value.trim().startsWith('#'))
					throw new Unsafe(`${key}="${value.slice(0, 60)}"`);
				if (/^(?:javascript|vbscript|data):/i.test(value.replace(/[\s\u0000-\u001f]+/g, '')))
					throw new Unsafe(`${key}="${value.slice(0, 60)}"`);
				if (isSvg && ANIMATION.has(local) && bare === 'attributename' && /(?:^|:)(?:href|src)$|^(?:[\w-]+:)?on/i.test(value.trim()))
					throw new Unsafe(`<${name}> changing ${value}`);
				checkCss(value, `${key}="${value.slice(0, 60)}"`);
			}
		}
		const style = isSvg && local === 'style';
		if (!dropped) out.push(svg.slice(at, end.lastIndex));
		if (!selfClosing) stack.push({ name, ns, dropped, style });
		else if (!stack.length) rootClosed = true;
		at = end.lastIndex;
	}
	if (stack.length || !rootClosed) throw new Broken('an element that is never closed');
	return out.join('');
}

/** The colours a stylised mark is drawn in when the brand has a palette, as hex values. */
export type MarkColours = { primary: string; accent: string; foreground: string };

const oklch = converter('oklch');
const distance = differenceEuclidean('oklab');

/**
 * The three colours of a palette that a mark is drawn in: the primary, a second colour and the
 * text colour. shadcn's `accent` and `secondary` are often faint tints made for hover states, so
 * the second colour is the first of these that has colour of its own and stands apart from the
 * primary; the chart colours come after them. If none does, the accent is used as it is.
 */
export function markColours({ light }: Palette): MarkColours {
	const order: Token[] = ['accent', 'secondary', 'chart-2', 'chart-3', 'chart-4', 'chart-5', 'chart-1'];
	const carries = (css: string) => {
		const color = oklch(css);
		return !!color && color.c >= 0.05 && color.l >= 0.35 && color.l <= 0.9 && distance(css, light.primary) >= 0.1;
	};
	const second = order.map((token) => light[token]).find(carries) ?? light.accent;
	return { primary: hex(light.primary), accent: hex(second), foreground: hex(light.foreground) };
}

const isLight = (colour: string) => (oklch(colour)?.l ?? 0) > 0.85;

/**
 * A stylised mark: the model designs it as SVG from simple geometry. F13 ignores style words, so it
 * cannot do this; rules from the research in the cloud session (8 of 8 hand-made test marks passed).
 * `fix` carries the reviewer's problems on a redraw. With `colours` the mark may use only those;
 * without them (the voice agent) the designer picks, and the request is the same as it always was.
 */
async function designSvg(name: string, subject: string, fix?: string, colours?: MarkColours): Promise<string> {
	const colourRule = colours
		? `Only these colours, flat: ${colours.primary} (dominant), ${colours.accent} (accent), ${colours.foreground} (dark details). They are the brand's palette: no other colour, not even white or black.`
		: 'At most 3 flat colours (one dominant, one accent, optionally one light).';
	const silhouetteRule = !colours
		? ' White only inside a coloured shape, never touching the page.'
		: isLight(colours.accent)
			? ` ${colours.accent} is light: use it only inside a darker shape, never touching the page.`
			: '';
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
- If strokes are used: one width, at least 4 units, round caps.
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
 * redraw keeps the drawing there is. `colours` only reaches a stylised mark: F13 cannot take them.
 */
export async function drawReviewed(subject: string, name: string, stylised: boolean, colours?: MarkColours) {
	if (!stylised) colours = undefined;
	let fix: string | undefined;
	const attempts: Attempt[] = [];
	let svg = '';
	let shown = -1;
	for (let i = 0; i < MAX_DRAWINGS; i++) {
		try {
			// F13's drawing is checked too: a logo leaves this server inlined in components and exports.
			svg = stylised ? await designSvg(name, subject, fix, colours) : checkedSvg(await f13Svg(subject), 'F13 drawing');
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
		if (!verdict) {
			attempts.push({ subject, drawn: true, clean: false, problems: unreviewed });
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
		? `\n\nIt is drawn in the brand's colours (${Object.values(colours).join(', ')}) on purpose. Do not count the colours against it, also where they are not the natural colours of the subject.`
		: '';
	const content: Part[] = stylised
		? [
				image(svg),
				image(svg, 32),
				{
					type: 'text',
					text: `A designer drew this stylised logo mark of "${subject}", shown large and then at 32 px. The company name is set beside it as text.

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
	const source = previous ?? svg;
	if (source.length > MAX_ANIMATE_CHARS || svg.length > MAX_ANIMATE_CHARS) throw new Error('This logo is too detailed to animate');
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
