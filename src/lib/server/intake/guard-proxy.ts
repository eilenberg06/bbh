import { createServer, request as httpRequest, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { connect, isIP, type Socket } from 'node:net';
import { lookup } from 'node:dns/promises';
import { isPrivateIp } from './address.ts';

/**
 * A small forward proxy inside this process that a reader's browser is told to use, so that every
 * request it makes (the page, each hop of a redirect, frames, pictures, scripts) is checked before
 * it leaves: only public addresses are opened. A request filter in Playwright cannot do this, as
 * it never sees the hops of a redirect. The proxy resolves a name itself and connects to the
 * address it checked, so a name cannot resolve to something else a moment later.
 *
 * Where this server reaches the internet through a proxy of its own (`HTTPS_PROXY`, as in the
 * cloud sandbox), the checked requests go on through that one.
 */

export type Guard = {
	/** For `browser.newContext({ proxy })`. Loopback is not bypassed, so it is checked too. */
	proxy: { server: string; bypass: string };
	/** Addresses that were refused, in order. */
	blocked: string[];
	close(): Promise<void>;
};

/** The address a public name resolves to, or `undefined` if it, or any of its addresses, is not public. */
async function publicTarget(host: string): Promise<string | undefined> {
	const bare = host.replace(/^\[|\]$/g, '');
	if (!bare || /^(localhost|.*\.localhost|.*\.local|.*\.internal|.*\.lan|.*\.home\.arpa)$/i.test(bare)) return undefined;
	if (isIP(bare)) return isPrivateIp(bare) ? undefined : bare;
	const found = await lookup(bare, { all: true }).catch(() => []);
	if (!found.length || found.some((entry) => isPrivateIp(entry.address))) return undefined;
	return found[0].address;
}

function upstream(): URL | undefined {
	const given = process.env.HTTPS_PROXY || process.env.https_proxy;
	if (!given) return undefined;
	try {
		return new URL(given);
	} catch {
		return undefined;
	}
}

/** A tunnel to `host:port` through the upstream proxy. */
function tunnelVia(proxy: URL, host: string, port: number): Promise<Socket> {
	return new Promise((resolve, reject) => {
		const socket = connect(Number(proxy.port) || 80, proxy.hostname);
		socket.once('error', reject);
		socket.once('connect', () => {
			const auth = proxy.username ? `Proxy-Authorization: Basic ${Buffer.from(`${decodeURIComponent(proxy.username)}:${decodeURIComponent(proxy.password)}`).toString('base64')}\r\n` : '';
			socket.write(`CONNECT ${host}:${port} HTTP/1.1\r\nHost: ${host}:${port}\r\n${auth}\r\n`);
		});
		let head = Buffer.alloc(0);
		const onData = (chunk: Buffer) => {
			head = Buffer.concat([head, chunk]);
			const end = head.indexOf('\r\n\r\n');
			if (end < 0) return;
			socket.off('data', onData);
			if (!/^HTTP\/1\.[01] 2\d\d/.test(head.toString('latin1', 0, 16))) return reject(new Error('upstream refused'));
			const rest = head.subarray(end + 4);
			if (rest.length) socket.unshift(rest);
			resolve(socket);
		};
		socket.on('data', onData);
	});
}

/** Opens a connection to a checked host, directly or through the upstream proxy. */
async function open(host: string, port: number, address: string): Promise<Socket> {
	const via = upstream();
	if (via) return tunnelVia(via, host, port);
	return new Promise((resolve, reject) => {
		const socket = connect(port, address, () => resolve(socket));
		socket.once('error', reject);
	});
}

/** Starts a guard proxy on a free port on 127.0.0.1. Close it when the browser is done. */
export async function startGuard(): Promise<Guard> {
	const blocked: string[] = [];
	const sockets = new Set<Socket>();
	const refuse = (what: string) => {
		blocked.push(what);
	};

	// Plain http: the browser sends the whole address; it is fetched through a tunnel of our own.
	const onRequest = async (req: IncomingMessage, res: ServerResponse) => {
		let url: URL;
		try {
			url = new URL(req.url ?? '');
		} catch {
			res.writeHead(400).end();
			return;
		}
		const address = url.protocol === 'http:' ? await publicTarget(url.hostname) : undefined;
		if (!address) {
			refuse(url.href);
			res.writeHead(403, { 'content-type': 'text/plain', 'x-refused-by': 'source-reader' }).end('This address is not opened.');
			return;
		}
		try {
			const port = Number(url.port) || 80;
			const socket = await open(url.hostname, port, address);
			const forward = httpRequest(
				{ createConnection: () => socket, host: url.hostname, port, method: req.method, path: `${url.pathname}${url.search}`, headers: { ...req.headers, host: url.host, connection: 'close' } },
				(answer) => {
					res.writeHead(answer.statusCode ?? 502, answer.headers);
					answer.pipe(res);
				}
			);
			forward.on('error', () => res.headersSent ? res.destroy() : res.writeHead(502).end());
			req.pipe(forward);
		} catch {
			if (!res.headersSent) res.writeHead(502).end();
		}
	};

	const server: Server = createServer((req, res) => void onRequest(req, res));
	// https: the browser asks for a tunnel to host:port.
	server.on('connect', async (req: IncomingMessage, client: Socket, head: Buffer) => {
		sockets.add(client);
		client.on('close', () => sockets.delete(client));
		client.on('error', () => client.destroy());
		const parts = (req.url ?? '').match(/^\[([^\]]+)\]:(\d+)$/) ?? (req.url ?? '').match(/^([^:[\]]+):(\d+)$/);
		const host = parts?.[1] ?? '';
		const port = Number(parts?.[2]) || 443;
		const address = host ? await publicTarget(host) : undefined;
		if (!address) {
			refuse(`https://${req.url}`);
			client.end('HTTP/1.1 403 Forbidden\r\nX-Refused-By: source-reader\r\n\r\n');
			return;
		}
		try {
			const target = await open(host, port, address);
			sockets.add(target);
			target.on('close', () => sockets.delete(target));
			target.on('error', () => client.destroy());
			client.write('HTTP/1.1 200 Connection Established\r\n\r\n');
			if (head.length) target.write(head);
			target.pipe(client);
			client.pipe(target);
		} catch {
			client.end('HTTP/1.1 502 Bad Gateway\r\n\r\n');
		}
	});
	server.on('connection', (socket) => {
		sockets.add(socket);
		socket.on('close', () => sockets.delete(socket));
	});
	await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
	const { port } = server.address() as { port: number };
	return {
		// "<-loopback>" stops Chromium from sending localhost past the proxy, as it does by default.
		proxy: { server: `http://127.0.0.1:${port}`, bypass: '<-loopback>' },
		blocked,
		close: () =>
			new Promise<void>((resolve) => {
				for (const socket of sockets) socket.destroy();
				server.close(() => resolve());
			})
	};
}
