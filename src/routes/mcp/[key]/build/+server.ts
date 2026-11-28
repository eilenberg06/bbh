import { timingSafeEqual } from 'node:crypto';
import { MCP_KEY } from '$app/env/private';
import { buildHandler } from '#lib/server/build/mcp.ts';
import type { RequestHandler } from './$types';

/**
 * The build endpoint for callers that are not on this machine: whoever knows the key in the
 * address may use it, as on `/mcp/<key>`. Without MCP_KEY this route does not exist and only
 * `/mcp/build` on localhost answers.
 */
const serve: RequestHandler = async ({ request, params }) => {
	const key = Buffer.from(MCP_KEY ?? '');
	const given = Buffer.from(params.key);
	if (!key.length || key.length !== given.length || !timingSafeEqual(key, given))
		return new Response('not found', { status: 404 });
	return buildHandler.fetch(request);
};

export const GET = serve;
export const POST = serve;
export const DELETE = serve;
