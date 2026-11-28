import {
	McpServer,
	createMcpHandler,
	fromJsonSchema,
	type CallToolResult,
	type JsonSchemaType
} from '@modelcontextprotocol/server';
import { perform, screen } from './board.ts';
import { png } from './logo.ts';
import { describe, tools } from './tools.ts';

const INSTRUCTIONS = `Logo design tools, the same ones the voice agent in this app uses.
Usual order: show_ideas, draw_logo, then for a logo the person likes show_animation_ideas, animate_logo and approve_animation.
Logos are numbered 1, 2, 3 in drawing order; every draw_logo call adds a new one.
There is no screen here: after show_ideas and show_animation_ideas, present the options to the person yourself.
draw_logo and animate_logo wait for the result, which can take a few minutes. They return a preview and a link to the SVG file.`;

/** A PNG preview for the calling model, or nothing if the SVG cannot be rendered. */
function preview(svg: string): CallToolResult['content'] {
	try {
		return [{ type: 'image', data: png(svg), mimeType: 'image/png' }];
	} catch {
		return [];
	}
}

/**
 * The MCP endpoint: every tool of the shared list, with the same name and input schema as in the
 * agent. A fresh server object answers each request; what was drawn lives in `board.ts`.
 */
export const handler = createMcpHandler(({ requestInfo }) => {
	const files = requestInfo ? `${new URL(requestInfo.url).origin}/mcp/files/` : '';
	const server = new McpServer({ name: 'bbh-logo', version: '0.0.1' }, { instructions: INSTRUCTIONS });
	for (const tool of tools)
		server.registerTool(
			tool.name,
			{
				description: describe(tool, 'mcp'),
				inputSchema: fromJsonSchema(tool.input_schema as JsonSchemaType)
			},
			async (input): Promise<CallToolResult> => {
				const outcome = tool.apply(input, screen());
				if (!outcome.action) return { content: [{ type: 'text', text: outcome.text }], isError: outcome.isError };
				const { note, shown, failed } = await perform(outcome.action);
				return {
					content: [
						{ type: 'text', text: note },
						...shown.flatMap(({ file, svg }) => [
							...preview(svg),
							{ type: 'text' as const, text: `${file}: ${files}${file}` }
						])
					],
					isError: failed
				};
			}
		);
	return server;
});
