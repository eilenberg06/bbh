import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { sourcePath } from '#lib/server/intake/sources.ts';
import type { RequestHandler } from './$types';

/**
 * A file of a source: what was uploaded, and what reading it produced (page pictures, cut-out
 * logos, a poster frame). Uploads come from outside, so nothing served here may run: every file
 * goes out with a policy that forbids scripts, and an SVG is only meant for `<img>`.
 */

const TYPES: Record<string, string> = {
	svg: 'image/svg+xml',
	png: 'image/png',
	jpg: 'image/jpeg',
	jpeg: 'image/jpeg',
	webp: 'image/webp',
	gif: 'image/gif',
	avif: 'image/avif',
	pdf: 'application/pdf',
	mp4: 'video/mp4',
	m4v: 'video/mp4',
	mov: 'video/quicktime',
	webm: 'video/webm',
	woff: 'font/woff',
	woff2: 'font/woff2',
	ttf: 'font/ttf',
	otf: 'font/otf',
	json: 'application/json',
	txt: 'text/plain; charset=utf-8'
};

export const GET: RequestHandler = async ({ params }) => {
	let file: string;
	try {
		file = sourcePath(params.id, ...params.path.split('/'));
	} catch {
		return new Response('not found', { status: 404 });
	}
	try {
		const body = await readFile(file);
		const type = TYPES[path.extname(file).slice(1).toLowerCase()] ?? 'application/octet-stream';
		return new Response(new Uint8Array(body), {
			headers: {
				'content-type': type,
				'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
				'x-content-type-options': 'nosniff',
				'cache-control': 'private, max-age=300'
			}
		});
	} catch {
		return new Response('not found', { status: 404 });
	}
};
