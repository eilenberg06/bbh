import { json } from '@sveltejs/kit';
import { GRADIUM_API_KEY } from '$app/env/private';
import { requireSignedIn } from '#lib/server/accounts/guard.ts';
import type { RequestHandler } from './$types';

/** Mints a single-use token so the browser can open one Gradium WebSocket without seeing the key. */
export const GET: RequestHandler = async ({ locals }) => {
	// It spends speech credit: only for someone signed in (the hook asks first, this makes sure).
	requireSignedIn({ locals });
	const response = await fetch('https://api.gradium.ai/api/api-keys/token', {
		headers: { 'x-api-key': GRADIUM_API_KEY ?? '' }
	});
	if (!response.ok)
		return json({ error: `Gradium ${response.status}: ${await response.text()}` }, { status: 502 });
	const { token } = await response.json();
	return json({ token });
};
