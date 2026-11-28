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
function png(svg: string): string {
	const image = new Resvg(svg, { fitTo: { mode: 'width', value: 512 }, background: 'white' });
	return Buffer.from(image.render().asPng()).toString('base64');
}

const image = (svg: string) => ({
	type: 'image' as const,
	source: { type: 'base64' as const, media_type: 'image/png' as const, data: png(svg) }
});

/**
 * Draws with F13, has Claude review the result, and redraws with a better request until the
 * reviewer calls it clean (at most MAX_DRAWINGS drawings). Returns the latest drawing and the
 * index of its attempt in `shown`. A failed review or a failed redraw keeps the drawing there is.
 */
export async function drawReviewed(subject: string) {
	const attempts: Attempt[] = [];
	let svg = '';
	let shown = -1;
	for (let i = 0; i < MAX_DRAWINGS; i++) {
		try {
			svg = await f13Svg(subject);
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
			verdict = await review(svg, subject);
		} catch (e) {
			unreviewed = `not reviewed (${describeError(e)})`;
		}
		if (!verdict) {
			attempts.push({ subject, drawn: true, clean: false, problems: unreviewed });
			break;
		}
		attempts.push({ subject, drawn: true, clean: verdict.clean, problems: verdict.problems });
		if (verdict.clean || i === MAX_DRAWINGS - 1 || !verdict.better_request.trim()) break;
		subject = verdict.better_request;
	}
	return { svg, attempts, shown };
}

type Verdict = { clean: boolean; problems: string; better_request: string };

/** Returns null when Claude declines to review. Throws on API errors or a malformed verdict. */
async function review(svg: string, subject: string): Promise<Verdict | null> {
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
				content: [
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
	const animated = textOf(response).match(/<svg[\s\S]*<\/svg>/)?.[0];
	if (!animated) throw new Error('The animation came back without an SVG');
	try {
		png(animated); // throws if the SVG does not parse
	} catch {
		throw new Error('The animation came back as a broken SVG');
	}
	if (/<script|\son\w+\s*=|(?:href|src)\s*=\s*(?!["']?#)|@import|url\(\s*(?!["']?#)/i.test(animated))
		throw new Error('The animation contained scripts or external references');
	return animated;
}
