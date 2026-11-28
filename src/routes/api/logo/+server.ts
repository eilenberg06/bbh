import { json } from '@sveltejs/kit';
import { geminiLogo } from '#lib/server/providers/gemini.ts';
import { f13Mark } from '#lib/server/providers/f13.ts';
import type { RequestHandler } from './$types';

const providers: Record<string, (prompt: string) => Promise<string>> = {
	gemini: geminiLogo,
	f13: f13Mark
};

export const POST: RequestHandler = async ({ request }) => {
	const { provider, prompt } = await request.json();
	const generate = providers[provider];
	if (!generate || typeof prompt !== 'string' || !prompt.trim())
		return json({ error: 'provider and prompt are required' }, { status: 400 });
	try {
		return json({ src: await generate(prompt) });
	} catch (e) {
		return json({ error: e instanceof Error ? e.message : String(e) }, { status: 502 });
	}
};
