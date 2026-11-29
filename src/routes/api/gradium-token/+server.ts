// A single-use Gradium token for one speech socket of the voice page, so the browser never sees the key.
import { json } from '@sveltejs/kit';
import { GRADIUM_API_KEY } from '$app/env/private';
import { requireSignedIn } from '#lib/server/accounts/guard.ts';
import type { RequestHandler } from './$types';

/** A token took about 0.1 s when measured; a socket is opened per reply, so do not wait long. */
const TIMEOUT = 10_000;

/** Mints a single-use token so the browser can open one Gradium WebSocket without seeing the key. */
export const GET: RequestHandler = async ({ locals }) => {
	// It spends speech credit: only for someone signed in (the hook asks first, this makes sure).
	requireSignedIn({ locals });
	if (!GRADIUM_API_KEY?.trim()) return json({ error: 'This server has no Gradium key (GRADIUM_API_KEY), so there is no speech' }, { status: 503 });
	try {
		const response = await fetch('https://api.gradium.ai/api/api-keys/token', {
			headers: { 'x-api-key': GRADIUM_API_KEY },
			signal: AbortSignal.timeout(TIMEOUT)
		});
		const text = await response.text();
		if (!response.ok) {
			console.error(`[voice] Gradium token ${response.status}: ${text.slice(0, 200)}`);
			return json({ error: `Gradium ${response.status}: ${text.slice(0, 200)}` }, { status: 502 });
		}
		const token = JSON.parse(text).token;
		if (typeof token !== 'string') throw new Error('the answer had no token');
		return json({ token });
	} catch (e) {
		const reason = e instanceof Error && e.name === 'TimeoutError' ? 'no answer within 10 s' : e instanceof Error ? e.message : String(e);
		console.error(`[voice] Gradium token failed: ${reason}`);
		return json({ error: `Could not get a Gradium token (${reason})` }, { status: 502 });
	}
};
