import { json } from '@sveltejs/kit';
import { listRuns } from '#lib/server/capture/runs.ts';
import { startCapture } from '#lib/server/capture/tools.ts';
import type { RequestHandler } from './$types';

/** Start a capture (the form on /capture); it runs in the background, progress via /events. */
export const POST: RequestHandler = async ({ request }) => {
	try {
		const body = await request.json();
		if (typeof body.url !== 'string' || !body.url.trim()) return json({ error: 'Enter a website URL' }, { status: 400 });
		const id = startCapture(body.url, typeof body.guidelineUrl === 'string' ? body.guidelineUrl : undefined);
		return json({ id });
	} catch (e) {
		return json({ error: e instanceof Error ? e.message : 'Invalid input' }, { status: 400 });
	}
};

export const GET: RequestHandler = () => json(listRuns());
