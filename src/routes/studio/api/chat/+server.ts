import { json } from '@sveltejs/kit';
import type { ChatHistory } from '#lib/studio.ts';
import type { RequestHandler } from './$types';

/**
 * The conversation with the studio's own agent. Work package "studio-brain" replaces this file:
 * `GET` answers `ChatHistory`, `POST { text }` streams `ChatEvent`s (see `src/lib/studio.ts`),
 * `DELETE` forgets the conversation.
 */
export const GET: RequestHandler = () => json({ messages: [], available: false } satisfies ChatHistory);

export const POST: RequestHandler = () => new Response('The studio agent is not built yet.', { status: 501 });

export const DELETE: RequestHandler = () => json({ ok: true });
