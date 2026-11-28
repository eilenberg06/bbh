import { onDraftChange } from '#lib/server/draft.ts';
import type { RequestHandler } from './$types';

/**
 * Server-sent events: one `change` event after every change of the brand, its sources or its logos
 * (whoever made it: the studio, its agent, or an MCP client). The pages fetch the state again when
 * they hear one. A comment line every 25 seconds keeps the connection open through proxies.
 */
export const GET: RequestHandler = () => {
	let stop = () => {};
	const stream = new ReadableStream<Uint8Array>({
		start(controller) {
			const encoder = new TextEncoder();
			const send = (text: string) => {
				try {
					controller.enqueue(encoder.encode(text));
				} catch {
					stop();
				}
			};
			send('event: ready\ndata: {}\n\n');
			const off = onDraftChange(() => send('event: change\ndata: {}\n\n'));
			const beat = setInterval(() => send(': keep-alive\n\n'), 25_000);
			stop = () => {
				off();
				clearInterval(beat);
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
