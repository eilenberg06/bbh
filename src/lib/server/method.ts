import type { McpServer } from '@modelcontextprotocol/server';

/**
 * The method that guides the calling model: the master prompt and the skills. Attached to every
 * MCP server object `mcp.ts` builds.
 */
export async function attachMethod(_server: McpServer): Promise<void> {}

/** Short instructions sent to every MCP client when it connects. */
export const INSTRUCTIONS = '';
