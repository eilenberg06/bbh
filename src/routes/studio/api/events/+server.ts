import { currentBrand } from '#lib/server/brands/context.ts';
import { isMemberOf } from '#lib/server/brands/registry.ts';
import { onDraftChange } from '#lib/server/draft.ts';
import type { RequestHandler } from './$types';

/**
 * Server-sent events: one `change` event after every change of the brand, its sources or its logos
 * (whoever made it: the studio, its agent, or an MCP client). The pages fetch the state again when
 * they hear one. A comment line every 25 seconds keeps the connection open through proxies.
 *
 * Access was checked when the stream opened, but a stream can stay open for hours: a person
 * removed from the brand must stop hearing about it. So a member's membership is looked at again
 * before every event and every few seconds, and the stream ends once it is gone. (Admins are let
 * in by the admin list, not by membership.)
 */
const RECHECK_MS = 10_000;

export const GET: RequestHandler = () => {
	const { brand, access, user } = currentBrand();
	// Resolved now: the listener and the timers run outside this request's context.
	const stillIn = access === 'member' && user ? () => isMemberOf(brand.id, user.id) : async () => true;
	let stop = () => {};
	const stream = new ReadableStream<Uint8Array>({
		start(controller) {
			const encoder = new TextEncoder();
			let open = true;
			const end = () => {
				if (!open) return;
				open = false;
				stop();
				try {
					controller.close();
				} catch {}
			};
			const send = (text: string) => {
				if (!open) return;
				try {
					controller.enqueue(encoder.encode(text));
				} catch {
					end();
				}
			};
			/** Sends only while the person may still see the brand; ends the stream otherwise. */
			const sendIfIn = (text: string) =>
				void stillIn().then(
					(member) => (member ? text && send(text) : end()),
					() => end()
				);
			send('event: ready\ndata: {}\n\n');
			const off = onDraftChange(() => sendIfIn('event: change\ndata: {}\n\n'));
			const beat = setInterval(() => send(': keep-alive\n\n'), 25_000);
			const check = setInterval(() => sendIfIn(''), RECHECK_MS);
			stop = () => {
				off();
				clearInterval(beat);
				clearInterval(check);
			};
		},
		cancel() {
			stop();
		}
	});
	return new Response(stream, {
		headers: { 'content-type': 'text/event-stream', 'cache-control': 'no-store', 'x-accel-buffering': 'no' }
	});
};
