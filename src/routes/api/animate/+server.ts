import { json } from '@sveltejs/kit';
import { describeError } from '#lib/server/claude.ts';
import { animate } from '#lib/server/logo.ts';
import type { RequestHandler } from './$types';

/** Turns a drawn logo into a looping SVG animation. */
export const POST: RequestHandler = async ({ request }) => {
	const { svg, motion } = await request.json();
	if (typeof svg !== 'string' || !svg.startsWith('<svg') || svg.length > 300_000 || typeof motion !== 'string')
		return json({ error: 'svg and motion are required' }, { status: 400 });
	try {
		return json({ svg: await animate(svg, motion) });
	} catch (e) {
		return json({ error: describeError(e) }, { status: 502 });
	}
};
