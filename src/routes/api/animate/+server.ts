// Animates a logo for the voice page: the model writes the SVG again with CSS @keyframes.
import { json } from '@sveltejs/kit';
import { describeError } from '#lib/server/llm/index.ts';
import { animate } from '#lib/server/logo.ts';
import { requireSignedIn } from '#lib/server/accounts/guard.ts';
import type { RequestHandler } from './$types';

/** Turns a drawn logo into a looping SVG animation. */
export const POST: RequestHandler = async ({ request, locals }) => {
	// It spends model or speech credit: only for someone signed in (the hook asks first, this makes sure).
	requireSignedIn({ locals });
	const body = await request.json().catch(() => null);
	const { svg, motion, previous } = body && typeof body === 'object' ? body : ({} as Record<string, unknown>);
	if (typeof svg !== 'string' || !svg.startsWith('<svg') || typeof motion !== 'string' || !motion.trim())
		return json({ error: 'svg and motion are required' }, { status: 400 });
	if (previous !== undefined && (typeof previous !== 'string' || !previous.startsWith('<svg')))
		return json({ error: 'previous must be an SVG' }, { status: 400 });
	if (motion.length > 1000) return json({ error: 'motion is too long' }, { status: 400 });
	try {
		return json({ svg: await animate(svg, motion, previous) });
	} catch (e) {
		const message = describeError(e);
		console.error(`[voice] animation failed: ${message}`);
		return json({ error: message }, { status: 502 });
	}
};
