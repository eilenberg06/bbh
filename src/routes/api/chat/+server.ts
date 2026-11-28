import { json } from '@sveltejs/kit';
import { chat } from '#lib/server/brain.ts';
import { describeError } from '#lib/server/llm/index.ts';
import { requireSignedIn } from '#lib/server/accounts/guard.ts';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request, locals }) => {
	// It spends model or speech credit: only for someone signed in (the hook asks first, this makes sure).
	requireSignedIn({ locals });
	const { text, history, count, ready, built } = await request.json();
	if (typeof text !== 'string' || !text.trim()) return json({ error: 'text is required' }, { status: 400 });
	try {
		const screen = { count: Number(count) || 0, ready: ready ?? [], built: built ?? [] };
		return json(await chat(text, history, screen));
	} catch (e) {
		return json({ error: describeError(e) }, { status: 502 });
	}
};
