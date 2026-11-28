import { file } from '#lib/server/board.ts';
import type { RequestHandler } from './$types';

/**
 * A logo or animation made through MCP, as an SVG file. F13 drawings are not checked for scripts,
 * and here they are opened directly instead of through <img>, so the headers forbid running any.
 */
export const GET: RequestHandler = ({ params }) => {
	const svg = file(params.name);
	if (!svg) return new Response('not found', { status: 404 });
	return new Response(svg, {
		headers: {
			'content-type': 'image/svg+xml',
			'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
			'x-content-type-options': 'nosniff',
			'cache-control': 'no-store'
		}
	});
};
