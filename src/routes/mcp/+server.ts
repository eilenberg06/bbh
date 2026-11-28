import {
	hostHeaderValidationResponse,
	localhostAllowedHostnames,
	localhostAllowedOrigins,
	originValidationResponse
} from '@modelcontextprotocol/server';
import { handler } from '#lib/server/mcp.ts';
import type { RequestHandler } from './$types';

/**
 * The MCP endpoint (Streamable HTTP). It has no login, so it only answers requests addressed to
 * localhost and, when a browser sends them, coming from a localhost page.
 */
const serve: RequestHandler = async ({ request }) =>
	hostHeaderValidationResponse(request, localhostAllowedHostnames()) ??
	originValidationResponse(request, localhostAllowedOrigins()) ??
	handler.fetch(request);

export const GET = serve;
export const POST = serve;
export const DELETE = serve;
