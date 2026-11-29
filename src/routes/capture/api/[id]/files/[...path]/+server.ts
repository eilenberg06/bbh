import fs from 'node:fs';
import path from 'node:path';
import { runDir } from '#lib/server/capture/runs.ts';
import type { RequestHandler } from './$types';

const TYPES: Record<string, string> = {
	jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', avif: 'image/avif', gif: 'image/gif',
	svg: 'image/svg+xml', ico: 'image/x-icon', woff2: 'font/woff2', woff: 'font/woff', ttf: 'font/ttf', otf: 'font/otf'
};

/**
 * The board's files: screenshots, fonts, logos and images a capture saved. The Claude Design
 * export (design-system/) is not served here: it goes out through signed links only.
 */
export const GET: RequestHandler = ({ params }) => {
	try {
		const base = runDir(params.id);
		const file = path.resolve(base, params.path);
		const ext = path.extname(file).slice(1).toLowerCase();
		if (!file.startsWith(base + path.sep) || params.path.startsWith('design-system') || !TYPES[ext] || !fs.existsSync(file)) return new Response('not found', { status: 404 });
		const headers: Record<string, string> = { 'content-type': TYPES[ext], 'cache-control': 'private, max-age=31536000, immutable', 'x-content-type-options': 'nosniff' };
		if (ext === 'svg') headers['content-security-policy'] = "default-src 'none'; style-src 'unsafe-inline'";
		return new Response(fs.readFileSync(file), { headers });
	} catch {
		return new Response('not found', { status: 404 });
	}
};
