import { readEvents } from '#lib/server/capture/runs.ts';
import type { RunEvent } from '#lib/capture-events.ts';
import type { RequestHandler } from './$types';

/** Server-sent events: replays what happened so far, then streams the capture live. */
export const GET: RequestHandler = ({ params, request }) => {
	const enc = new TextEncoder();
	const stream = new ReadableStream({
		start(controller) {
			let closed = false;
			const send = (ev: RunEvent) => !closed && controller.enqueue(enc.encode(`data: ${JSON.stringify(ev)}\n\n`));
			const close = () => {
				if (closed) return;
				closed = true;
				try {
					controller.close();
				} catch {
					// already closed
				}
			};
			let snap: ReturnType<typeof readEvents>;
			try {
				snap = readEvents(params.id);
			} catch {
				send({ type: 'error', t: 0, message: 'Unknown capture' });
				return close();
			}
			snap.events.forEach(send);
			if (snap.events.some((e) => e.type === 'done' || e.type === 'error')) return close();
			if (!snap.live) {
				send({ type: 'error', t: 0, message: 'This capture was interrupted (the server restarted). Start it again.' });
				return close();
			}
			const live = snap.live;
			const onEv = (ev: RunEvent) => {
				send(ev);
				if (ev.type === 'done' || ev.type === 'error') {
					live.emitter.off('event', onEv);
					close();
				}
			};
			live.emitter.on('event', onEv);
			const ping = setInterval(() => !closed && controller.enqueue(enc.encode(': ping\n\n')), 15000);
			request.signal.addEventListener('abort', () => {
				clearInterval(ping);
				live.emitter.off('event', onEv);
				close();
			});
		}
	});
	return new Response(stream, { headers: { 'content-type': 'text/event-stream', 'cache-control': 'no-cache, no-transform', connection: 'keep-alive' } });
};
