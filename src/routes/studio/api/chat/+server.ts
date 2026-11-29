import { json } from '@sveltejs/kit';
import { NO_MODEL } from '#lib/server/llm/index.ts';
import { agentAvailable, answering, startTurn } from '#lib/server/studio/brain.ts';
import { forgetConversation, loadConversation } from '#lib/server/studio/history.ts';
import type { ChatEvent, ChatHistory } from '#lib/studio.ts';
import type { RequestHandler } from './$types';

/**
 * The conversation with the studio's own agent (`studio/brain.ts`).
 * - `GET` answers `ChatHistory`: the messages so far, whether a model can answer, and whether a
 *   reply is being written right now (a page reloaded mid-reply follows it until it is done).
 * - `POST /studio/api/chat/confirm` answers a call that waits for the person (`confirm/`).
 * - `POST { text, spoken? }` streams the reply as server-sent events, one `ChatEvent` per `data:`
 *   line, ending with `done` or `error`. `spoken: true` when the person talked instead of typing.
 *   Refused with 409 while another reply is being written, 503 without a model.
 * - `DELETE` forgets the conversation; the brand stays as it is.
 */

const BUSY = 'The assistant is still answering the last message. Wait for it to finish, then send this again.';
const LONGEST = 20_000;
/** A comment line now and then, so nothing on the way closes a stream that waits for a long tool (a logo). */
const KEEP_ALIVE_MS = 15_000;

const plain = (text: string, status: number) => new Response(text, { status, headers: { 'content-type': 'text/plain; charset=utf-8' } });

export const GET: RequestHandler = async () => {
	const { messages } = await loadConversation();
	return json({ messages, available: agentAvailable(), answering: answering() } satisfies ChatHistory, { headers: { 'cache-control': 'no-store' } });
};

export const POST: RequestHandler = async ({ request, url }) => {
	if (!agentAvailable()) return plain(`${NO_MODEL}. The studio works by clicking; set GEMINI_API_KEY to talk to the assistant.`, 503);
	const body = (await request.json().catch(() => null)) as { text?: unknown; spoken?: unknown; carryOn?: unknown } | null;
	const carryOn = body?.carryOn === true;
	const text = typeof body?.text === 'string' ? body.text.trim() : '';
	if (!text && !carryOn) return plain('Send { text } with what the person said, or { carryOn: true } after an answered card.', 400);
	if (text.length > LONGEST) return plain(`That message is too long (${text.length} characters; at most ${LONGEST}). Add long material as a source instead.`, 413);

	const turn = startTurn({ text, spoken: body?.spoken === true, origin: url.origin, carryOn });
	if (!turn) return plain(BUSY, 409);

	const encoder = new TextEncoder();
	let open = true;
	let timer: ReturnType<typeof setInterval> | undefined;
	const stream = new ReadableStream<Uint8Array>({
		async start(controller) {
			const send = (chunk: string) => {
				if (!open) return;
				try {
					controller.enqueue(encoder.encode(chunk));
				} catch {
					open = false;
				}
			};
			timer = setInterval(() => send(': still working\n\n'), KEEP_ALIVE_MS);
			try {
				// Read to the end even when nobody listens any more: the turn finishes and is stored.
				for await (const event of turn) send(`data: ${JSON.stringify(event satisfies ChatEvent)}\n\n`);
			} finally {
				clearInterval(timer);
				if (open)
					try {
						controller.close();
					} catch {}
				open = false;
			}
		},
		cancel() {
			open = false;
			clearInterval(timer);
		}
	});
	return new Response(stream, {
		headers: { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-cache, no-transform', 'x-accel-buffering': 'no' }
	});
};

export const DELETE: RequestHandler = async () => {
	if (answering()) return plain(BUSY.replace('send this again', 'start over'), 409);
	await forgetConversation();
	return json({ ok: true });
};
