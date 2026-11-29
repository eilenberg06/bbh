// Fetching one file a page names (its logo, favicon, a picture) from this server, for a capture.
// Every hop of a redirect is checked like the browser's requests (`isPublicAddress`), and the
// connection goes to the very address that was checked, so a name cannot point inward a moment
// later (through the upstream proxy where the server has one). A size cap and a time limit hold
// whatever the other side sends.
import http from 'node:http';
import net from 'node:net';
import tls from 'node:tls';
import { createBrotliDecompress, createGunzip, createInflate } from 'node:zlib';
import type { Readable } from 'node:stream';
import { isPublicAddress } from './address.ts';
import { openTo } from './proxy.ts';
import { fetchHeaders, type Identity } from './identity.ts';

/** What a browser says it accepts when it asks for a picture. */
const ACCEPT = 'image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8';

export type Fetched = { buf: Buffer; type: string; url: string };

/**
 * GETs `url` (http or https, public addresses only), following up to five redirects, and gives
 * back the body if it is at most `max` bytes (after decompression) and came within `ms`.
 * `onRefuse` hears an address that was turned away. `identity`: the browser that read the page
 * naming this file, so the file is asked for under the same user agent. Never throws: null when
 * it did not work.
 */
export async function guardedGet(url: string, { max = 12_000_000, ms = 20_000, onRefuse, local = [], identity }: { max?: number; ms?: number; onRefuse?: (url: string, reason: string) => void; local?: string[]; identity?: Identity } = {}): Promise<Fetched | null> {
	const until = Date.now() + ms;
	let current = url;
	for (let hop = 0; hop <= 5; hop++) {
		const verdict = await isPublicAddress(current, local);
		if (!verdict.public) {
			onRefuse?.(current, verdict.reason);
			return null;
		}
		const target = new URL(current);
		// Connect to one of the addresses that were checked (or through the upstream proxy, see proxy.ts).
		const host = target.hostname.replace(/^\[|\]$/g, '');
		const port = Number(target.port) || (target.protocol === 'https:' ? 443 : 80);
		let socket: net.Socket;
		try {
			const raw = await openTo(host, port, verdict.addresses);
			socket = target.protocol === 'https:' ? tls.connect({ socket: raw, servername: net.isIP(host) ? undefined : host }) : raw;
		} catch {
			return null;
		}
		const answer = await new Promise<{ status: number; headers: http.IncomingHttpHeaders; body: Readable } | null>((resolve) => {
			const req = http.request(
				{
					createConnection: () => socket,
					method: 'GET',
					path: target.pathname + target.search,
					headers: { host: target.host, ...fetchHeaders(ACCEPT, identity), 'accept-encoding': 'gzip, deflate, br', connection: 'close' },
					timeout: Math.max(1000, until - Date.now())
				},
				(res) => resolve({ status: res.statusCode ?? 0, headers: res.headers, body: res })
			);
			req.on('timeout', () => req.destroy());
			req.on('error', () => resolve(null));
			req.end();
		});
		if (!answer) return null;
		if (answer.status >= 300 && answer.status < 400 && answer.headers.location) {
			answer.body.resume();
			try {
				current = new URL(answer.headers.location, current).href;
			} catch {
				return null;
			}
			continue;
		}
		if (answer.status < 200 || answer.status >= 300) {
			answer.body.resume();
			return null;
		}
		const declared = Number(answer.headers['content-length']);
		if (Number.isFinite(declared) && declared > max) {
			answer.body.destroy();
			return null;
		}
		const encoding = String(answer.headers['content-encoding'] ?? '').toLowerCase();
		const stream: Readable = encoding === 'gzip' ? answer.body.pipe(createGunzip()) : encoding === 'br' ? answer.body.pipe(createBrotliDecompress()) : encoding === 'deflate' ? answer.body.pipe(createInflate()) : answer.body;
		const buf = await new Promise<Buffer | null>((resolve) => {
			const chunks: Buffer[] = [];
			let size = 0;
			const timer = setTimeout(() => {
				answer.body.destroy();
				resolve(null);
			}, Math.max(0, until - Date.now()));
			stream.on('data', (chunk: Buffer) => {
				size += chunk.length;
				if (size > max) {
					clearTimeout(timer);
					answer.body.destroy();
					resolve(null);
					return;
				}
				chunks.push(chunk);
			});
			stream.on('end', () => {
				clearTimeout(timer);
				resolve(Buffer.concat(chunks));
			});
			stream.on('error', () => {
				clearTimeout(timer);
				resolve(null);
			});
		});
		return buf ? { buf, type: String(answer.headers['content-type'] ?? ''), url: current } : null;
	}
	return null;
}
