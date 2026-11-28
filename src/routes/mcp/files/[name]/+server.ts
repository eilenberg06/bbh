import { SVG_HEADERS, file } from '#lib/server/board.ts';
import type { RequestHandler } from './$types';

/**
 * A logo or animation made through MCP, as an SVG file. F13 drawings are not checked for scripts,
 * and here they are opened directly instead of through <img>, so the headers forbid running any.
 */
export const GET: RequestHandler = async ({ params }) => {
	const svg = await file(params.name);
	if (!svg) return new Response('not found', { status: 404 });
	return new Response(svg, { headers: SVG_HEADERS });
};
