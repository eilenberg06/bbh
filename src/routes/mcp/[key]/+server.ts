import { currentBrand } from '#lib/server/brands/context.ts';
import { handler } from '#lib/server/mcp.ts';
import type { RequestHandler } from './$types';

/**
 * A brand's MCP endpoint (Streamable HTTP), `/b/<slug>/mcp/<key>`: every tool, for whoever holds
 * the brand's edit key. The key alone names the brand; the slug in the address is for people and
 * is not checked, so a client keeps working after the slug changes. `hooks.server.ts` has found
 * the brand by the key, refused the build key and a wrong one with 404, and entered the brand, so
 * the server built for this request works on that brand only.
 */
const serve: RequestHandler = async ({ request }) => {
	// The hook lets only the edit key in here; this holds if that ever changes.
	if (currentBrand().access !== 'mcp-edit') return new Response('Not found', { status: 404 });
	return handler.fetch(request);
};

export const GET = serve;
export const POST = serve;
export const DELETE = serve;
