import { json } from '@sveltejs/kit';
import { f13Mark } from '#lib/server/providers/f13.ts';
import type { RequestHandler } from './$types';

/** Draws the logo mark with F13 Espresso. Can take a few minutes. */
export const POST: RequestHandler = async ({ request }) => {
	const { subject } = await request.json();
	if (typeof subject !== 'string' || !subject.trim())
		return json({ error: 'subject is required' }, { status: 400 });
	try {
		return json({ src: await f13Mark(subject) });
	} catch (e) {
		return json({ error: e instanceof Error ? e.message : String(e) }, { status: 502 });
	}
};
