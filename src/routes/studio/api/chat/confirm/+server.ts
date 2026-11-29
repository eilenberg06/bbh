import { json } from '@sveltejs/kit';
import { answerConfirmation } from '#lib/server/studio/brain.ts';
import { studioState } from '#lib/server/studio/state.ts';
import type { ConfirmResult } from '#lib/studio/chat.ts';
import type { RequestHandler } from './$types';

/**
 * The person's answer to a call the assistant may not make on its own (`studio/confirm.ts`):
 * `POST { id, yes }`. "Do it" runs the call as the assistant asked for it; "No" drops it. Answers
 * `ConfirmResult` with the state afterwards; 409 while a reply is being written or once answered.
 */
const plain = (text: string, status: number) => new Response(text, { status, headers: { 'content-type': 'text/plain; charset=utf-8' } });

export const POST: RequestHandler = async ({ request, url }) => {
	const body = (await request.json().catch(() => null)) as { id?: unknown; yes?: unknown } | null;
	if (typeof body?.id !== 'string' || typeof body.yes !== 'boolean') return plain('Send { id, yes }.', 400);
	const answer = await answerConfirmation(body.id, body.yes, url.origin);
	if ('refused' in answer) return plain(answer.refused, answer.status);
	return json({ ...answer, state: await studioState() } satisfies ConfirmResult);
};
