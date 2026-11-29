import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { Readable } from 'node:stream';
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
	let size: number;
	try {
		const info = await stat(file);
		if (!info.isFile()) return new Response('not found', { status: 404 });
		size = info.size;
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
	const wanted = wantedRange(request.headers.get('range'), size);
	if (wanted.kind === 'none') {
		return new Response(null, { status: 416, headers: { ...headers, 'content-range': `bytes */${size}` } });
	}
	// Streamed from the disk, so seeking in a 40 MB film does not read the whole file for every part.
	const { start, end } = wanted.kind === 'part' ? wanted : { start: 0, end: size - 1 };
	const body = size ? (Readable.toWeb(createReadStream(file, { start, end })) as ReadableStream<Uint8Array>) : null;
	const length = size ? end - start + 1 : 0;
	if (wanted.kind === 'part')
		return new Response(body, { status: 206, headers: { ...headers, 'content-range': `bytes ${start}-${end}/${size}`, 'content-length': String(length) } });
	return new Response(body, { headers: { ...headers, 'content-length': String(length) } });
};
