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
 * Pulls the SVG out of a model's reply and checks it: it must parse, and it must not contain
 * scripts, event attributes or external references. It is shown through <img> either way.
 */
export function checkedSvg(reply: string, what: string): string {
	const svg = reply.match(/<svg[\s\S]*<\/svg>/)?.[0];
	if (!svg) throw new Error(`The ${what} came back without an SVG`);
	try {
		png(svg); // throws if the SVG does not parse
	} catch {
		throw new Error(`The ${what} came back as a broken SVG`);
	}
	if (/<script|\son\w+\s*=|(?:href|src)\s*=\s*(?!["']?#)|@import|url\(\s*(?!["']?#)/i.test(svg))
		throw new Error(`The ${what} contained scripts or external references`);
	return svg;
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
			svg = stylised ? await designSvg(name, subject, fix, colours) : await f13Svg(subject);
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
	if (source.length > MAX_ANIMATE_CHARS) throw new Error('This logo is too detailed to animate');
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
