import { json } from '@sveltejs/kit';
import { chat } from '#lib/server/brain.ts';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request }) => {
	const { text, previousId } = await request.json();
	if (typeof text !== 'string' || !text.trim()) return json({ error: 'text is required' }, { status: 400 });
	try {
		return json(await chat(text, previousId));
	} catch (e) {
		return json({ error: e instanceof Error ? e.message : String(e) }, { status: 502 });
	}
};
