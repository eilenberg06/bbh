import { json } from '@sveltejs/kit';
import { chat, describeError } from '#lib/server/brain.ts';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request }) => {
	const { text, history } = await request.json();
	if (typeof text !== 'string' || !text.trim()) return json({ error: 'text is required' }, { status: 400 });
	try {
		return json(await chat(text, history));
	} catch (e) {
		return json({ error: describeError(e) }, { status: 502 });
	}
};
