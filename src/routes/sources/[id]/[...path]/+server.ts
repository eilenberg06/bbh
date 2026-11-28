import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { currentBrand } from '#lib/server/brands/context.ts';
import { sourcePath } from '#lib/server/intake/sources.ts';
import { isPublicFile } from '#lib/server/public-view.ts';
import type { RequestHandler } from './$types';
import { wantedRange } from './range.ts';

/**
 * A file of a source: what was uploaded, and what reading it produced (page pictures, cut-out
 * logos, a poster frame). Uploads come from outside, so nothing served here may run: every file
 * goes out with a policy that forbids scripts, and an SVG is only meant for `<img>`. Font files
 * may be loaded from any page (browsers fetch fonts cross-origin, and a kit or a project built
 * from the export may live elsewhere); nothing else is opened that way. Ranges are answered, so a
 * film can be sought.
 *
 * The brand's people see every file. On a published brand anyone else sees only the pictures,
 * films, logos and fonts the public kit shows (`public-view.ts`): never a document, and nothing
 * that was cut out of one.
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

const FONTS = new Set(['woff', 'woff2', 'ttf', 'otf']);

export const GET: RequestHandler = async ({ params, request }) => {
	let file: string;
	try {
		file = sourcePath(params.id, ...params.path.split('/'));
	} catch {
		return new Response('not found', { status: 404 });
	}
	if (currentBrand().access === 'public' && !(await isPublicFile(params.id, params.path))) return new Response('not found', { status: 404 });
	let body: Buffer;
	try {
		body = await readFile(file);
	} catch {
		return new Response('not found', { status: 404 });
	}
	const extension = path.extname(file).slice(1).toLowerCase();
	const headers: Record<string, string> = {
		'content-type': TYPES[extension] ?? 'application/octet-stream',
		'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
		'x-content-type-options': 'nosniff',
		'cache-control': 'private, max-age=300',
		'accept-ranges': 'bytes'
	};
	if (FONTS.has(extension)) headers['access-control-allow-origin'] = '*';
	const wanted = wantedRange(request.headers.get('range'), body.length);
	if (wanted.kind === 'none') {
		return new Response(null, { status: 416, headers: { ...headers, 'content-range': `bytes */${body.length}` } });
	}
	if (wanted.kind === 'part') {
		const part = body.subarray(wanted.start, wanted.end + 1);
		return new Response(new Uint8Array(part), {
			status: 206,
			headers: { ...headers, 'content-range': `bytes ${wanted.start}-${wanted.end}/${body.length}`, 'content-length': String(part.length) }
		});
	}
	return new Response(new Uint8Array(body), { headers: { ...headers, 'content-length': String(body.length) } });
};
