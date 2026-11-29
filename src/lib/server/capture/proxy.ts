// The capture's browser reaches the web only through this proxy, which runs inside the server for
// the length of one capture. It looks every host up itself, refuses any that resolves to this
// machine or a private network, and connects to the very address it checked, so redirects, frames,
// sub-resources, WebSockets and names whose answer changes (DNS rebinding) all meet the same check.
// It also bounds what one capture may pull in: bytes in total, and how long a connection may idle.
import http from 'node:http';
import net from 'node:net';
import type { AddressInfo } from 'node:net';
import { isPublicAddress, type AddressVerdict } from './address.ts';

/** What one capture may download in total through the proxy. */
export const MAX_BYTES = 400_000_000;
/** A connection that sends nothing for this long is closed (a slow drip of bytes). */
export const IDLE_MS = 20_000;

export interface GuardProxy {
	/** For `chromium.launch({ proxy: { server } })`. */
	server: string;
	/** Bytes that came in so far. */
	bytes: () => number;
	close: () => Promise<void>;
}

/**
 * Starts the proxy on a free loopback port. `onRefuse` hears every request it turned away,
 * with the sentence that says why. `local`: the capture's own addresses, which a test switch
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
		const verdict = await check('http', url.hostname.replace(/^\[|\]$/g, ''), port);
		if (!verdict.public) {
			onRefuse(url.href, verdict.reason);
			// The header lets the capture say why a page it opened came back empty.
			res.writeHead(403, { 'content-type': 'text/plain', 'x-capture-refused': url.host }).end('This address is not opened by a capture.');
			return;
		}
		const headers = { ...req.headers };
		delete headers['proxy-connection'];
		delete headers['proxy-authorization'];
		const upstream = http.request({ host: verdict.addresses[0], port, method: req.method, path: url.pathname + url.search, headers, setHost: false }, (up) => {
			res.writeHead(up.statusCode ?? 502, up.headers);
			up.on('data', (chunk: Buffer) => {
				bytes += chunk.length;
				if (bytes > MAX_BYTES) up.destroy();
			});
			up.pipe(res);
		});
		upstream.setTimeout(IDLE_MS, () => upstream.destroy());
		upstream.on('error', () => (res.headersSent ? res.destroy() : res.writeHead(502).end()));
		req.pipe(upstream);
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
			return client.end('HTTP/1.1 403 Forbidden\r\n\r\n');
		}
		const upstream = net.connect({ host: verdict.addresses[0], port });
		track(upstream);
		count(upstream);
		let connected = false;
		upstream.once('error', () => {
			if (!connected && !client.destroyed) client.end('HTTP/1.1 502 Bad Gateway\r\n\r\n');
		});
		upstream.once('connect', () => {
			connected = true;
			client.write('HTTP/1.1 200 Connection Established\r\n\r\n');
			if (head.length) upstream.write(head);
			upstream.pipe(client);
			client.pipe(upstream);
		});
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
