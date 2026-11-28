import { json } from '@sveltejs/kit';
import { describeError } from '#lib/server/llm/index.ts';
import { drawReviewed } from '#lib/server/logo.ts';
import { requireSignedIn } from '#lib/server/accounts/guard.ts';
import type { RequestHandler } from './$types';

/** Draws the mark (F13, or the model for a stylised one), reviews it with the model, redraws if needed. */
export const POST: RequestHandler = async ({ request, locals }) => {
	// It spends model or speech credit: only for someone signed in (the hook asks first, this makes sure).
	requireSignedIn({ locals });
	const { subject, name, stylised } = await request.json();
	if (typeof subject !== 'string' || !subject.trim())
		return json({ error: 'subject is required' }, { status: 400 });
	try {
		return json(await drawReviewed(subject, typeof name === 'string' ? name : '', stylised === true));
	} catch (e) {
		return json({ error: describeError(e) }, { status: 502 });
	}
};
