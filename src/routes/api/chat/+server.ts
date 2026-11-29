// One turn of the voice logo page's conversation: the page sends what was said (or a [screen]
// note), the whole history it keeps and what is on screen; the answer is the reply to speak, the
// history to keep and the actions to carry out.
import { json } from '@sveltejs/kit';
import { chat } from '#lib/server/brain.ts';
import { describeError } from '#lib/server/llm/index.ts';
import { requireSignedIn } from '#lib/server/accounts/guard.ts';
import type { RequestHandler } from './$types';

const numbers = (value: unknown) => (Array.isArray(value) ? value.filter((n): n is number => Number.isInteger(n)) : []);
const strings = (value: unknown) => (Array.isArray(value) ? value.filter((s): s is string => typeof s === 'string') : []);

export const POST: RequestHandler = async ({ request, locals }) => {
	// It spends model or speech credit: only for someone signed in (the hook asks first, this makes sure).
	requireSignedIn({ locals });
	const body = await request.json().catch(() => null);
	const { text, history, count, ready, built } = body && typeof body === 'object' ? body : ({} as Record<string, unknown>);
	if (typeof text !== 'string' || !text.trim()) return json({ error: 'text is required' }, { status: 400 });
	try {
		const screen = { count: Number(count) || 0, ready: numbers(ready), built: strings(built) };
		// The request's signal: a page that closed stops its turn instead of paying for it.
		return json(await chat(text, history, screen, request.signal));
	} catch (e) {
		const message = describeError(e);
		if (!request.signal.aborted) console.error(`[voice] chat failed: ${message}`);
		return json({ error: message }, { status: 502 });
	}
};
