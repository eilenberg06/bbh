import { SVG_HEADERS, file } from '#lib/server/board.ts';
import { currentBrand } from '#lib/server/brands/context.ts';
import type { RequestHandler } from './$types';

/**
 * A logo or animation of the brand, as an SVG file, for the brand's people:
 * `/b/<slug>/mcp/files/<name>`, as the studio and its replies link it. An MCP client opens the
 * same file under its key instead (`/mcp/<key>/files/<name>`), because it has no session. F13
 * drawings are not checked for scripts, and here they are opened directly instead of through
 * <img>, so the headers forbid running any.
 */
export const GET: RequestHandler = async ({ params }) => {
	// The hook lets in only the brand's people and our team (or the server's own request made for
	// them); never a published brand's public, since these are not part of the kit.
	const { access } = currentBrand();
	if (access !== 'member' && access !== 'admin' && access !== 'mcp-edit') return new Response('not found', { status: 404 });
	const svg = await file(params.name);
	if (!svg) return new Response('not found', { status: 404 });
	return new Response(svg, { headers: SVG_HEADERS });
};
