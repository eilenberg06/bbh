// A small stand-in server for the unit tests: answers each request with the next scripted reply
// (a status and body, or server-sent events) and keeps what was asked, to check the wire format.
import { createServer, type IncomingMessage, type Server } from 'node:http';

export type Reply =
	| { status?: number; json: unknown; headers?: Record<string, string> }
	| { status?: number; text: string }
	/** Server-sent events: each entry is one event's `data`, or a named event for Anthropic's stream. */
	| { events: (unknown | { event: string; data: unknown })[]; raw?: string };

export type Seen = { path: string; headers: IncomingMessage['headers']; body: any };

export type StandIn = { url: string; seen: Seen[]; script(...replies: Reply[]): void; close(): Promise<void> };

const named = (entry: unknown): entry is { event: string; data: unknown } =>
	!!entry && typeof entry === 'object' && 'event' in entry && 'data' in entry && Object.keys(entry).length === 2;

export async function standIn(): Promise<StandIn> {
	const queue: Reply[] = [];
	const seen: Seen[] = [];
	const server: Server = createServer(async (request, response) => {
		let raw = '';
		for await (const chunk of request) raw += chunk;
		seen.push({ path: request.url ?? '', headers: request.headers, body: raw ? JSON.parse(raw) : undefined });
		const reply = queue.shift() ?? { status: 500, text: 'The stand-in has no reply scripted.' };
		if ('events' in reply) {
			response.writeHead(200, { 'content-type': 'text/event-stream' });
			for (const entry of reply.events) {
				// Written one event at a time, so the client sees them arrive in pieces.
				response.write(named(entry) ? `event: ${entry.event}\ndata: ${JSON.stringify(entry.data)}\n\n` : `data: ${JSON.stringify(entry)}\n\n`);
				await new Promise((resolve) => setTimeout(resolve, 2));
			}
			response.end(reply.raw ?? '');
		} else if ('json' in reply) {
			response.writeHead(reply.status ?? 200, { 'content-type': 'application/json', ...reply.headers });
			response.end(JSON.stringify(reply.json));
		} else {
			response.writeHead(reply.status ?? 200, { 'content-type': 'text/plain' });
			response.end(reply.text);
		}
	});
	await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
	const address = server.address();
	const port = typeof address === 'object' && address ? address.port : 0;
	return {
		url: `http://127.0.0.1:${port}`,
		seen,
		script: (...replies) => void queue.push(...replies),
		close: () => new Promise((resolve) => server.close(() => resolve()))
	};
}
