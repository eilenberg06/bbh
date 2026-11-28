import { json } from '@sveltejs/kit';
import { describeError } from '#lib/server/claude.ts';
import { drawReviewed } from '#lib/server/logo.ts';
import type { RequestHandler } from './$types';

/** Draws the mark with F13, reviews it with Claude and redraws if needed. Can take a few minutes. */
export const POST: RequestHandler = async ({ request }) => {
	const { subject } = await request.json();
	if (typeof subject !== 'string' || !subject.trim())
		return json({ error: 'subject is required' }, { status: 400 });
	try {
		return json(await drawReviewed(subject));
	} catch (e) {
		return json({ error: describeError(e) }, { status: 502 });
	}
};
