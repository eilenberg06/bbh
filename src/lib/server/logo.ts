import { Resvg } from '@resvg/resvg-js';
import { MODEL, client, fallback, textOf } from './claude.ts';
import { f13Svg } from './providers/f13.ts';

const MAX_DRAWINGS = 3;

export type Attempt = { subject: string; clean: boolean; problems: string };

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
 * reviewer calls it clean (at most MAX_DRAWINGS drawings). Returns the last drawing.
 */
export async function drawReviewed(subject: string) {
	const attempts: Attempt[] = [];
	let svg = '';
	for (let i = 0; i < MAX_DRAWINGS; i++) {
		let drawing: string;
		try {
			drawing = await f13Svg(subject);
		} catch (e) {
			if (!svg) throw e; // the first drawing failed: nothing to show
			break; // F13 refused a reworded request: keep the previous drawing
		}
		svg = drawing;
		const verdict = await review(svg, subject);
		attempts.push({ subject, clean: verdict.clean, problems: verdict.problems });
		if (verdict.clean || i === MAX_DRAWINGS - 1) break;
		subject = verdict.better_request;
	}
	return { svg, attempts };
}

type Verdict = { clean: boolean; problems: string; better_request: string };

async function review(svg: string, subject: string): Promise<Verdict> {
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
	if (response.stop_reason === 'refusal') return { clean: true, problems: 'not reviewed', better_request: subject };
	return JSON.parse(textOf(response));
}

/**
 * Adds a looping CSS animation to an SVG logo. The result is shown through <img>, where scripts
 * never run, and it is also checked here for anything active or external.
 */
export async function animate(svg: string, motion: string): Promise<string> {
	const response = await client().beta.messages.create({
		model: MODEL,
		max_tokens: 16000,
		output_config: { effort: 'medium' },
		...fallback,
		messages: [
			{
				role: 'user',
				content: [
					image(svg),
					{
						type: 'text',
						text: `This is a logo mark (rendered above, source below). Animate it: ${motion}.

Return the complete SVG with a looping animation made with CSS @keyframes in a <style> element inside the SVG. Keep every shape and its look; you may add class or id attributes and wrap shapes in <g>. Use transform-box: fill-box and a sensible transform-origin for anything that moves. Keep it subtle and loop seamlessly, about two to four seconds per loop. Add @media (prefers-reduced-motion: reduce) that turns the animation off. No scripts, no event attributes, no links or external files.

Reply with the SVG document only, nothing before or after it.

${svg}`
					}
				]
			}
		]
	});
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
