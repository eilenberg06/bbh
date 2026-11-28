import {
	hostHeaderValidationResponse,
	localhostAllowedHostnames,
	localhostAllowedOrigins,
	originValidationResponse
} from '@modelcontextprotocol/server';
import { buildHandler } from '#lib/server/build/mcp.ts';
import type { RequestHandler } from './$types';

/**
 * The MCP endpoint for building with the brand (Streamable HTTP): only the read-only build tools.
 * Like `/mcp` it has no login, so it only answers requests addressed to localhost and, when a
 * browser sends them, coming from a localhost page.
 */
const serve: RequestHandler = async ({ request }) =>
	hostHeaderValidationResponse(request, localhostAllowedHostnames()) ??
	originValidationResponse(request, localhostAllowedOrigins()) ??
	buildHandler.fetch(request);

export const GET = serve;
export const POST = serve;
export const DELETE = serve;
