// The one guard proxy: every browser that opens a customer's address (the capture, the social
// profile reader) reaches the web only through it, for the length of one reading. It looks every
// host up itself, refuses any that resolves to this machine or a private network
// (`isPublicAddress`), and connects to the very address it checked, so redirects, frames,
// sub-resources, WebSockets and names whose answer changes (DNS rebinding) all meet the same check.
// It bounds what one reading may pull in: bytes in total, and how long a connection may idle.
//
// Where this server reaches the internet through a proxy of its own (`HTTPS_PROXY`, as in the
// cloud sandbox), checked connections go on through that one; there the upstream proxy resolves
// the name again, so the pinning to the checked address holds only for direct connections.
import http from 'node:http';
import net from 'node:net';
import type { AddressInfo } from 'node:net';
import { isPublicAddress, isPublicIp, type AddressVerdict } from './address.ts';

/** What one reading may download in total through the proxy. */
export const MAX_BYTES = 400_000_000;
/** A connection that sends nothing for this long is closed (a slow drip of bytes). */
export const IDLE_MS = 20_000;

export interface GuardProxy {
	/** For `chromium.launch({ proxy })` or `browser.newContext({ proxy })`. */
	server: string;
	/** Bytes that came in so far. */
	bytes: () => number;
	close: () => Promise<void>;
}

/** The upstream proxy this server must use to reach the internet, if any. */
export function upstreamProxy(): URL | undefined {
	const given = process.env.HTTPS_PROXY || process.env.https_proxy;
	if (!given) return undefined;
	try {
		return new URL(given);
	} catch {
		return undefined;
	}
}

/** A tunnel to `host:port` through the upstream proxy. */
function tunnelVia(proxy: URL, host: string, port: number): Promise<net.Socket> {
	return new Promise((resolve, reject) => {
		const socket = net.connect(Number(proxy.port) || 80, proxy.hostname);
		socket.setTimeout(IDLE_MS, () => socket.destroy(new Error('upstream proxy timed out')));
		socket.once('error', reject);
		socket.once('connect', () => {
			const auth = proxy.username ? `Proxy-Authorization: Basic ${Buffer.from(`${decodeURIComponent(proxy.username)}:${decodeURIComponent(proxy.password)}`).toString('base64')}\r\n` : '';
			const name = net.isIPv6(host) ? `[${host}]` : host;
			socket.write(`CONNECT ${name}:${port} HTTP/1.1\r\nHost: ${name}:${port}\r\n${auth}\r\n`);
		});
		let head = Buffer.alloc(0);
		const onData = (chunk: Buffer) => {
			head = Buffer.concat([head, chunk]);
			const end = head.indexOf('\r\n\r\n');
			if (end < 0) {
				if (head.length > 16_384) socket.destroy(new Error('upstream proxy answered too much'));
				return;
			}
			socket.off('data', onData);
			if (!/^HTTP\/1\.[01] 2\d\d/.test(head.toString('latin1', 0, 16))) {
				socket.destroy();
				return reject(new Error('upstream proxy refused'));
			}
			const rest = head.subarray(end + 4);
			if (rest.length) socket.unshift(rest);
			resolve(socket);
		};
		socket.on('data', onData);
	});
}

/**
 * A connection to a host whose `address` was checked: straight to that address, or through the
 * upstream proxy when there is one. Loopback addresses that a test switch opened are always
 * reached directly (an upstream proxy cannot reach this machine).
 */
export function openTo(host: string, port: number, address: string): Promise<net.Socket> {
	const via = upstreamProxy();
	if (via && isPublicIp(address)) return tunnelVia(via, host, port);
	return new Promise((resolve, reject) => {
		const socket = net.connect({ host: address, port }, () => resolve(socket));
		socket.once('error', reject);
	});
}

/**
 * Starts the proxy on a free loopback port. `onRefuse` hears every request it turned away,
 * with the sentence that says why. `local`: the reading's own addresses, which a test switch
 * may open on loopback (`CAPTURE_ALLOW_LOCAL`, see address.ts).
 */
export async function startGuardProxy(onRefuse: (address: string, reason: string) => void = () => {}, local: string[] = []): Promise<GuardProxy> {
	let bytes = 0;
	const sockets = new Set<net.Socket>();
	const memo = new Map<string, { at: number; verdict: Promise<AddressVerdict> }>();
	// One lookup per host and port for a short while: a page asks for the same hosts many times.
	const check = (scheme: 'http' | 'https', host: string, port: number): Promise<AddressVerdict> => {
		const key = `${scheme}://${host}:${port}`;
		const hit = memo.get(key);
		if (hit && Date.now() - hit.at < 30_000) return hit.verdict;
		const name = net.isIPv6(host) ? `[${host}]` : host;
		const verdict = isPublicAddress(`${scheme}://${name}:${port}/`, local);
		memo.set(key, { at: Date.now(), verdict });
		return verdict;
	};
	const track = (socket: net.Socket) => {
		sockets.add(socket);
		socket.setTimeout(IDLE_MS, () => socket.destroy());
		socket.on('close', () => sockets.delete(socket));
		socket.on('error', () => socket.destroy());
	};
	const count = (socket: net.Socket) =>
		socket.on('data', (chunk: Buffer) => {
			bytes += chunk.length;
			if (bytes > MAX_BYTES) socket.destroy();
		});

	const server = http.createServer(async (req, res) => {
		// Plain http: the browser sends the whole address.
		let url: URL;
		try {
			url = new URL(req.url ?? '');
		} catch {
			res.writeHead(400).end();
			return;
		}
		if (url.protocol !== 'http:') {
			res.writeHead(400).end();
			return;
		}
		const port = Number(url.port || 80);
		const host = url.hostname.replace(/^\[|\]$/g, '');
		const verdict = await check('http', host, port);
		if (!verdict.public) {
			onRefuse(url.href, verdict.reason);
			// The header lets a reader say why a page it opened came back empty.
			res.writeHead(403, { 'content-type': 'text/plain', 'x-capture-refused': url.host, 'x-refused-by': 'guard' }).end('This address is not opened.');
			return;
		}
		let socket: net.Socket;
		try {
			socket = await openTo(host, port, verdict.addresses[0]);
		} catch {
			if (!res.headersSent) res.writeHead(502).end();
			return;
		}
		track(socket);
		count(socket);
		const headers: http.OutgoingHttpHeaders = { ...req.headers, host: url.host, connection: 'close' };
		delete headers['proxy-connection'];
		delete headers['proxy-authorization'];
		const forward = http.request({ createConnection: () => socket, method: req.method, path: url.pathname + url.search, headers, setHost: false }, (up) => {
			res.writeHead(up.statusCode ?? 502, up.headers);
			up.pipe(res);
		});
		forward.on('error', () => (res.headersSent ? res.destroy() : res.writeHead(502).end()));
		req.pipe(forward);
	});

	// https and wss: a tunnel to the checked address.
	server.on('connect', async (req: http.IncomingMessage, client: net.Socket, head: Buffer) => {
		track(client);
		const target = req.url ?? '';
		const m = target.match(/^\[?([^\]]+?)\]?:(\d+)$/);
		if (!m) return client.end('HTTP/1.1 400 Bad Request\r\n\r\n');
		const [, host, portText] = m;
		const port = Number(portText);
		const verdict = await check(port === 80 ? 'http' : 'https', host, port);
		if (!verdict.public) {
			onRefuse(`https://${target}`, verdict.reason);
			return client.end('HTTP/1.1 403 Forbidden\r\nX-Refused-By: guard\r\n\r\n');
		}
		let upstream: net.Socket;
		try {
			upstream = await openTo(host, port, verdict.addresses[0]);
		} catch {
			if (!client.destroyed) client.end('HTTP/1.1 502 Bad Gateway\r\n\r\n');
			return;
		}
		track(upstream);
		count(upstream);
		client.write('HTTP/1.1 200 Connection Established\r\n\r\n');
		if (head.length) upstream.write(head);
		upstream.pipe(client);
		client.pipe(upstream);
		upstream.on('close', () => client.destroy());
		client.on('close', () => upstream.destroy());
	});
	server.on('connection', track);

	await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
	const { port } = server.address() as AddressInfo;
	return {
		server: `http://127.0.0.1:${port}`,
		bytes: () => bytes,
		close: () =>
			new Promise((resolve) => {
				for (const s of sockets) s.destroy();
				server.close(() => resolve());
			})
	};
}
