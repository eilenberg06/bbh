// Draws a logo for the voice page: F13 draws (or the model designs a stylised mark), the model
// reviews a PNG of it and asks for a redraw if needed.
import { json } from '@sveltejs/kit';
import { describeError } from '#lib/server/llm/index.ts';
import { drawReviewed } from '#lib/server/logo.ts';
import { DrawingServiceDown } from '#lib/server/providers/f13.ts';
import { requireSignedIn } from '#lib/server/accounts/guard.ts';
import type { RequestHandler } from './$types';

/** Longer than any subject the agent writes; F13 wants a few words. */
const MAX_SUBJECT = 500;

/** Draws the mark (F13, or the model for a stylised one), reviews it with the model, redraws if needed. */
export const POST: RequestHandler = async ({ request, locals }) => {
	// It spends model or speech credit: only for someone signed in (the hook asks first, this makes sure).
	requireSignedIn({ locals });
	const body = await request.json().catch(() => null);
	const { subject, name, stylised } = body && typeof body === 'object' ? body : ({} as Record<string, unknown>);
	if (typeof subject !== 'string' || !subject.trim()) return json({ error: 'subject is required' }, { status: 400 });
	if (subject.length > MAX_SUBJECT || (typeof name === 'string' && name.length > 200))
		return json({ error: 'subject or name is too long' }, { status: 400 });
	try {
		return json(await drawReviewed(subject, typeof name === 'string' ? name : '', stylised === true));
	} catch (e) {
		// F13 down: its own sentence, logged by the provider with what F13 said, and a 503.
		if (e instanceof DrawingServiceDown) return json({ error: e.message, unavailable: true }, { status: 503 });
		const message = describeError(e);
		console.error(`[voice] logo failed: ${message}`);
		return json({ error: message }, { status: 502 });
	}
};
