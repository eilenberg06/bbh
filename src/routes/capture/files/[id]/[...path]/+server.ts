import fs from 'node:fs';
import path from 'node:path';
import { runDir } from '#lib/server/capture/runs.ts';
import { verifyFileUrl } from '#lib/server/capture/files.ts';
import type { RequestHandler } from './$types';

const TYPES: Record<string, string> = {
	json: 'application/json',
	md: 'text/markdown; charset=utf-8',
	css: 'text/css; charset=utf-8',
	html: 'text/plain; charset=utf-8',
	svg: 'image/svg+xml',
	png: 'image/png',
	jpg: 'image/jpeg',
	jpeg: 'image/jpeg',
	webp: 'image/webp',
	gif: 'image/gif',
	woff2: 'font/woff2',
	woff: 'font/woff',
	ttf: 'font/ttf',
	otf: 'font/otf'
};

/**
 * One file of a capture's Claude Design export, for the agent that publishes it. Only signed links
 * from export_claude_design open (they expire after a day); nothing is run or rendered here.
 */
export const GET: RequestHandler = async ({ params, url }) => {
	const rel = params.path;
	if (!rel.startsWith('design-system/') || !verifyFileUrl(params.id, rel, url.searchParams.get('exp'), url.searchParams.get('sig')))
		return new Response('not found', { status: 404 });
	let base: string;
	try {
		base = runDir(params.id);
	} catch {
		return new Response('not found', { status: 404 });
	}
	const file = path.resolve(base, rel);
	if (!file.startsWith(path.join(base, 'design-system') + path.sep) || !fs.existsSync(file)) return new Response('not found', { status: 404 });
	return new Response(fs.readFileSync(file), {
		headers: {
			'content-type': TYPES[path.extname(file).slice(1).toLowerCase()] || 'application/octet-stream',
			'cache-control': 'private, no-store',
			'content-security-policy': "default-src 'none'",
			'x-content-type-options': 'nosniff'
		}
	});
};
