// Fetching one file a page names (its logo, favicon, a picture) from this server, for a capture.
// Every hop of a redirect is checked like the browser's requests (`isPublicAddress`), and the
// connection goes to the very address that was checked, so a name cannot point inward a moment
// later. A size cap and a time limit hold whatever the other side sends.
import http from 'node:http';
import https from 'node:https';
import { createBrotliDecompress, createGunzip, createInflate } from 'node:zlib';
import type { Readable } from 'node:stream';
import { isPublicAddress } from './address.ts';

const USER_AGENT = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';

export type Fetched = { buf: Buffer; type: string; url: string };

/**
 * GETs `url` (http or https, public addresses only), following up to five redirects, and gives
 * back the body if it is at most `max` bytes (after decompression) and came within `ms`.
 * `onRefuse` hears an address that was turned away. Never throws: null when it did not work.
 */
export async function guardedGet(url: string, { max = 12_000_000, ms = 20_000, onRefuse, local = [] }: { max?: number; ms?: number; onRefuse?: (url: string, reason: string) => void; local?: string[] } = {}): Promise<Fetched | null> {
	const until = Date.now() + ms;
	let current = url;
	for (let hop = 0; hop <= 5; hop++) {
		const verdict = await isPublicAddress(current, local);
		if (!verdict.public) {
			onRefuse?.(current, verdict.reason);
			return null;
		}
		const address = verdict.addresses[0];
		const target = new URL(current);
		const answer = await new Promise<{ status: number; headers: http.IncomingHttpHeaders; body: Readable } | null>((resolve) => {
			const lib = target.protocol === 'https:' ? https : http;
			const req = lib.get(
				target,
				{
					headers: { 'user-agent': USER_AGENT, accept: 'image/avif,image/webp,image/png,image/svg+xml,image/*,*/*;q=0.8', 'accept-encoding': 'gzip, deflate, br' },
					// Connect to the address that was checked, whatever the name says now.
					lookup: (_host, options, callback) => {
						const family = address.includes(':') ? 6 : 4;
						if ((options as { all?: boolean }).all) (callback as (e: null, a: { address: string; family: number }[]) => void)(null, [{ address, family }]);
						else (callback as (e: null, a: string, f: number) => void)(null, address, family);
					},
					timeout: Math.max(1000, until - Date.now())
				},
				(res) => resolve({ status: res.statusCode ?? 0, headers: res.headers, body: res })
			);
			req.on('timeout', () => req.destroy());
			req.on('error', () => resolve(null));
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
