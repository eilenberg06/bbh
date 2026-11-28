import { createServer, type Server } from 'node:http';
import { randomUUID } from 'node:crypto';

/**
 * A stand-in for Vonage Verify v2, for the unit tests and for trying the sign-in locally without
 * Vonage credentials or a phone (point VONAGE_BASE_URL at it). It is not used by the app. It
 * answers as the API is documented: 202 with a request id, 400 for a wrong code, 410 after three
 * wrong codes, 404 once a request has run out or never existed, 409 for a second request to the
 * same number while one runs, 429 when told to throttle, 401 for other credentials.
 *
 * The code is always `code` (default 123456). `/_sent` lists what was sent; `/_control` switches
 * throttling on and off and runs every open request out of time.
 *
 *   node src/lib/server/accounts/verify-standin.ts 4010   (Node 22 strips the types)
 */

type Request = { id: string; to: string; channel: string; code: string; startedAt: number; timeoutMs: number; wrong: number; done: boolean };

export type StandIn = {
	url: string;
	server: Server;
	sent: Request[];
	set(options: { throttle?: boolean; expire?: boolean }): void;
	close(): Promise<void>;
};

export function startStandIn(options: { port?: number; key?: string; secret?: string; code?: string } = {}): Promise<StandIn> {
	const auth = `Basic ${Buffer.from(`${options.key ?? 'test-key'}:${options.secret ?? 'test-secret'}`).toString('base64')}`;
	const requests = new Map<string, Request>();
	const sent: Request[] = [];
	let throttle = false;

	const problem = (status: number, title: string, detail: string) => ({
		status,
		body: { type: `https://developer.vonage.com/en/api-errors/verify-v2#${title.toLowerCase().replace(/ /g, '-')}`, title, detail, instance: randomUUID() }
	});
	const live = (request: Request | undefined) =>
		request && !request.done && Date.now() - request.startedAt < request.timeoutMs ? request : undefined;

	function answer(method: string, path: string, body: Record<string, unknown>): { status: number; body?: unknown } {
		if (method === 'POST' && path === '') {
			if (throttle) return problem(429, 'Rate Limit Hit', 'Please wait, then retry your request');
			const step = (body.workflow as { channel: string; to: string }[] | undefined)?.[0];
			if (!step?.to || !step.channel) return problem(422, 'Invalid params', 'workflow is missing');
			if ([...requests.values()].some((request) => request.to === step.to && live(request)))
				return problem(409, 'Conflict', 'Concurrent verifications to the same number are not allowed.');
			const request: Request = {
				id: randomUUID(),
				to: step.to,
				channel: step.channel,
				code: options.code ?? '123456',
				startedAt: Date.now(),
				timeoutMs: Number(body.channel_timeout ?? 300) * 1000,
				wrong: 0,
				done: false
			};
			requests.set(request.id, request);
			sent.push(request);
			console.log(`[verify stand-in] code ${request.code} sent by ${request.channel} to ${request.to}`);
			return { status: 202, body: { request_id: request.id } };
		}
		const request = live(requests.get(path.slice(1)));
		if (method === 'DELETE') {
			if (!request) return problem(404, 'Not Found', 'Request not found');
			request.done = true;
			return { status: 204 };
		}
		if (method === 'POST') {
			if (throttle) return problem(429, 'Rate Limit Hit', 'Please wait, then retry your request');
			if (!request) return problem(404, 'Not Found', 'Request not found');
			if (body.code === request.code) {
				request.done = true;
				return { status: 200, body: { request_id: request.id, status: 'completed' } };
			}
			request.wrong += 1;
			if (request.wrong >= 3) {
				request.done = true;
				return problem(410, 'Invalid Code', 'An incorrect code has been provided too many times. Workflow terminated.');
			}
			return problem(400, 'Invalid Code', 'The code you provided does not match the expected value.');
		}
		return problem(405, 'Method Not Allowed', method);
	}

	const server = createServer((req, res) => {
		let raw = '';
		req.on('data', (chunk) => (raw += chunk));
		req.on('end', () => {
			const path = (req.url ?? '/').replace(/^\/v2\/verify/, '').replace(/\/$/, '');
			const send = (status: number, body?: unknown) => {
				res.writeHead(status, body === undefined ? {} : { 'content-type': status < 300 ? 'application/json' : 'application/problem+json' });
				res.end(body === undefined ? undefined : JSON.stringify(body));
			};
			if (path === '/_sent') return send(200, sent);
			if (path === '/_control') {
				const body = JSON.parse(raw || '{}') as { throttle?: boolean; expire?: boolean };
				control(body);
				return send(200, { throttle });
			}
			if (req.headers.authorization !== auth) return send(401, problem(401, 'Unauthorized', 'Invalid credentials').body);
			let body: Record<string, unknown> = {};
			try {
				body = raw ? JSON.parse(raw) : {};
			} catch {
				return send(422, problem(422, 'Invalid params', 'Not JSON').body);
			}
			const result = answer(req.method ?? 'GET', path, body);
			send(result.status, result.body);
		});
	});

	function control(change: { throttle?: boolean; expire?: boolean }) {
		if (change.throttle !== undefined) throttle = change.throttle;
		if (change.expire) for (const request of requests.values()) request.startedAt = 0;
	}

	return new Promise((resolve) =>
		server.listen(options.port ?? 0, '127.0.0.1', () => {
			const address = server.address();
			const port = typeof address === 'object' && address ? address.port : 0;
			resolve({
				url: `http://127.0.0.1:${port}/v2/verify`,
				server,
				sent,
				set: control,
				close: () => new Promise<void>((done) => server.close(() => done()))
			});
		})
	);
}

if (process.argv[1]?.endsWith('verify-standin.ts')) {
	const standIn = await startStandIn({ port: Number(process.argv[2] ?? 4010) });
	console.log(`[verify stand-in] listening at ${standIn.url} (key test-key, secret test-secret, code 123456)`);
}
