import { currentBrand } from '#lib/server/brands/context.ts';
import { buildHandler } from '#lib/server/build/mcp.ts';
import type { RequestHandler } from './$types';

/**
 * A brand's MCP endpoint for building with it, `/b/<slug>/mcp/<key>/build`: only the read-only
 * build tools, for whoever holds the brand's build key or its edit key. As on the main endpoint,
 * the key alone names the brand and `hooks.server.ts` has entered it.
 */
const serve: RequestHandler = async ({ request }) => {
	const { access } = currentBrand();
	if (access !== 'mcp-build' && access !== 'mcp-edit') return new Response('Not found', { status: 404 });
	return buildHandler.fetch(request);
};

export const GET = serve;
export const POST = serve;
export const DELETE = serve;
