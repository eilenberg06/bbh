import { error, json } from '@sveltejs/kit';
import { callTool } from '#lib/server/call.ts';
import { studioState } from '#lib/server/studio/state.ts';
import type { ActResult } from '#lib/studio.ts';
import type { RequestHandler } from './$types';

/**
 * One tool call from the studio's pages: `{ tool, input }`. A click on an option is `choose`, a
 * form is `set_strategy`, and so on: the pages use the same tools a model does. Answers with what
 * the tool said and the state afterwards (`ActResult`).
 */
export const POST: RequestHandler = async ({ request, url }) => {
	const body = (await request.json().catch(() => null)) as { tool?: unknown; input?: unknown } | null;
	if (!body || typeof body.tool !== 'string') error(400, 'Send { tool, input }.');
	const input = body.input && typeof body.input === 'object' ? (body.input as Record<string, unknown>) : {};
	const { text, isError, files } = await callTool(body.tool, input, url.origin);
	const result: ActResult = { text, isError, files: files.map(({ name, url }) => ({ name, url })), state: await studioState() };
	return json(result);
};
