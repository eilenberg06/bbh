import { SVG_HEADERS, file } from '#lib/server/board.ts';
import { currentBrand } from '#lib/server/brands/context.ts';
import type { RequestHandler } from './$types';

/**
 * A logo or animation of the brand, as an SVG file, for an MCP client: the tool replies of
 * `/b/<slug>/mcp/<key>` link here, under the same key, because the client has no session. The
 * edit key opens it (`hooks.server.ts`); the build key and a wrong key get 404. F13 drawings are
 * not checked for scripts, and here they are opened directly instead of through <img>, so the
 * headers forbid running any.
 */
export const GET: RequestHandler = async ({ params }) => {
	if (currentBrand().access !== 'mcp-edit') return new Response('not found', { status: 404 });
	const svg = await file(params.name);
	if (!svg) return new Response('not found', { status: 404 });
	return new Response(svg, { headers: SVG_HEADERS });
};
