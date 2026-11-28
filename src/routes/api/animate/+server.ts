import { json } from '@sveltejs/kit';
import { describeError } from '#lib/server/llm/index.ts';
import { animate } from '#lib/server/logo.ts';
import { requireSignedIn } from '#lib/server/accounts/guard.ts';
import type { RequestHandler } from './$types';

/** Turns a drawn logo into a looping SVG animation. */
export const POST: RequestHandler = async ({ request, locals }) => {
	// It spends model or speech credit: only for someone signed in (the hook asks first, this makes sure).
	requireSignedIn({ locals });
	const { svg, motion, previous } = await request.json();
	if (typeof svg !== 'string' || !svg.startsWith('<svg') || typeof motion !== 'string')
		return json({ error: 'svg and motion are required' }, { status: 400 });
	if (previous !== undefined && (typeof previous !== 'string' || !previous.startsWith('<svg')))
		return json({ error: 'previous must be an SVG' }, { status: 400 });
	try {
		return json({ svg: await animate(svg, motion, previous) });
	} catch (e) {
		return json({ error: describeError(e) }, { status: 502 });
	}
};
