import { Resvg } from '@resvg/resvg-js';
import { MODEL, client, describeError, fallback, textOf } from './claude.ts';
import { f13Svg } from './providers/f13.ts';

const MAX_DRAWINGS = 3;
// Claude writes the whole SVG back, so the source must fit in its output (64,000 tokens).
const MAX_ANIMATE_CHARS = 120_000;

/**
 * One drawing request. `drawn` is false when F13 could not draw it; `clean` is the review verdict,
 * and `problems` says what the reviewer saw, or why there is no drawing or no verdict.
 */
export type Attempt = { subject: string; drawn: boolean; clean: boolean; problems: string };

/** Claude cannot read SVG as an image, so the reviewer and the animator get a PNG render. */
export function png(svg: string, width = 512): string {
	const image = new Resvg(svg, { fitTo: { mode: 'width', value: width }, background: 'white' });
	return Buffer.from(image.render().asPng()).toString('base64');
}

const image = (svg: string, width?: number) => ({
	type: 'image' as const,
	source: { type: 'base64' as const, media_type: 'image/png' as const, data: png(svg, width) }
});

/**
 * Pulls the SVG out of a Claude reply and checks it: it must parse, and it must not contain
 * scripts, event attributes or external references. It is shown through <img> either way.
 */
function checkedSvg(reply: string, what: string): string {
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

/**
 * A stylised mark: Claude designs it as SVG from simple geometry. F13 ignores style words, so it
 * cannot do this; rules from the research in the cloud session (8 of 8 hand-made test marks passed).
 * `fix` carries the reviewer's problems on a redraw.
 */
async function designSvg(name: string, subject: string, fix?: string): Promise<string> {
	const response = await client().beta.messages.create({
		model: MODEL,
		max_tokens: 16000,
		output_config: { effort: 'medium' },
		...fallback,
		messages: [
			{
				role: 'user',
				content: `Design the mark of a logo for "${name}": ${subject}. The name is set beside it as text.
${fix ? `\nA previous version had these problems; avoid them: ${fix}.\n` : ''}
Reply with one SVG document only. Rules:
- viewBox="0 0 64 64", coordinates on a whole or half grid, mark fills about 52 of 64 units, centred.
- Built from simple geometry: circle, rect, straight-edged or single-arc paths. At most 10 shapes.
- At most 3 flat colours (one dominant, one accent, optionally one light). No gradients, opacity, filters, text, outlines around fills.
- Reduce the subject to its 2-4 defining features, front or side view; drop everything else.
- If strokes are used: one width, at least 4 units, round caps.
- No part thinner than 3 units, no gap narrower than 2: it must read at 32 px.
- It must read as a single-colour silhouette. White only inside a coloured shape, never touching the page.`
			}
		]
	});
	if (response.stop_reason === 'refusal') throw new Error('Claude declined to design this mark');
	return checkedSvg(textOf(response), 'stylised mark');
}

/**
 * Draws the mark (F13, or Claude for a stylised one), has Claude review the result, and redraws
 * until the reviewer calls it clean (at most MAX_DRAWINGS drawings). An F13 redraw uses the
 * reviewer's rewritten request; a stylised redraw keeps the subject and gets the problems to fix.
 * Returns the latest drawing and the index of its attempt in `shown`. A failed review or a failed
 * redraw keeps the drawing there is.
 */
export async function drawReviewed(subject: string, name: string, stylised: boolean) {
	let fix: string | undefined;
	const attempts: Attempt[] = [];
	let svg = '';
	let shown = -1;
	for (let i = 0; i < MAX_DRAWINGS; i++) {
		try {
			svg = stylised ? await designSvg(name, subject, fix) : await f13Svg(subject);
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
			verdict = await review(svg, subject, stylised);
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

/** Returns null when Claude declines to review. Throws on API errors or a malformed verdict. */
async function review(svg: string, subject: string, stylised: boolean): Promise<Verdict | null> {
	const response = await client().beta.messages.create({
		model: MODEL,
		max_tokens: 16000,
		output_config: {
			effort: 'medium',
			format: {
				type: 'json_schema',
				schema: {
					type: 'object',
					properties: {
						clean: { type: 'boolean' },
						problems: { type: 'string' },
						better_request: { type: 'string' }
					},
					required: ['clean', 'problems', 'better_request'],
					additionalProperties: false
				}
			}
		},
		...fallback,
		messages: [
			{
				role: 'user',
				content: stylised
					? [
							image(svg),
							image(svg, 32),
							{
								type: 'text',
								text: `A designer drew this stylised logo mark of "${subject}", shown large and then at 32 px. The company name is set beside it as text.

Is it clean enough to use as it is? Clean means: recognisable at both sizes, flat and geometric, at most three colours, nothing misaligned, floating or cut off, no text, and no white shape touching the white page.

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
						]
			}
		]
	});
	if (response.stop_reason === 'refusal') return null;
	const verdict = JSON.parse(textOf(response));
	if (typeof verdict.clean !== 'boolean') throw new Error('The review came back malformed');
	return verdict;
}

/**
 * Adds a looping CSS animation to an SVG logo. The result is shown through <img>, where scripts
 * never run, and it is also checked here for anything active or external.
 */
export async function animate(svg: string, motion: string, previous?: string): Promise<string> {
	const source = previous ?? svg;
	if (source.length > MAX_ANIMATE_CHARS) throw new Error('This logo is too detailed to animate');
	const task = previous
		? `This is an animated logo (still frame above, current animated source below). Change the animation: ${motion}. Keep everything else as it is.`
		: `This is a logo mark (rendered above, source below). Animate it: ${motion}.`;
	// Streamed because the reply is the whole SVG again, which can be long.
	const response = await client().beta.messages.stream({
		model: MODEL,
		max_tokens: 64000,
		output_config: { effort: 'medium' },
		...fallback,
		messages: [
			{
				role: 'user',
				content: [
					image(svg),
					{
						type: 'text',
						text: `${task}

Return the complete SVG with a looping animation made with CSS @keyframes in a <style> element inside the SVG. Keep every shape and its look; you may add class or id attributes and wrap shapes in <g>. Use transform-box: fill-box and a sensible transform-origin for anything that moves. Keep it subtle and loop seamlessly, about two to four seconds per loop. Add @media (prefers-reduced-motion: reduce) that turns the animation off. No scripts, no event attributes, no links or external files.

Reply with the SVG document only, nothing before or after it.

${source}`
					}
				]
			}
		]
	}).finalMessage();
	if (response.stop_reason === 'max_tokens') throw new Error('This logo is too detailed to animate');
	if (response.stop_reason === 'refusal') throw new Error('Claude declined to animate this logo');
	return checkedSvg(textOf(response), 'animation');
}
