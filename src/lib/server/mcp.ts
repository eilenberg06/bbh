import {
	McpServer,
	createMcpHandler,
	fromJsonSchema,
	type CallToolResult,
	type JsonSchemaType
} from '@modelcontextprotocol/server';
import { perform, screen } from './board.ts';
import { describeError } from './claude.ts';
import { loadDraft } from './draft.ts';
import { brandUrl } from './links.ts';
import { png } from './logo.ts';
import { INSTRUCTIONS, attachMethod, whatNext } from './method.ts';
import type { Image, Tool } from './tool.ts';
import { describe, tools } from './tools.ts';

/** A PNG preview for the calling model, or nothing if the SVG cannot be rendered. */
function preview(svg: string): CallToolResult['content'] {
	try {
		return [{ type: 'image', data: png(svg), mimeType: 'image/png' }];
	} catch {
		return [];
	}
}

const text = (value: string) => ({ type: 'text' as const, text: value });

const image = ({ data, mimeType }: Image) => ({ type: 'image' as const, data, mimeType });

/** What to do next, from the state of the brand, its sources and the audit. Empty if the state cannot be read. */
async function next(): Promise<string> {
	try {
		return await whatNext();
	} catch {
		return '';
	}
}

/**
 * Answers one call. A working tool (`run`) is awaited and its error message goes back as text;
 * pictures it attaches follow the text. A checking tool (`apply`) has its action done by the
 * board, as the page does for the voice agent. Every answer ends with what to do next, so a caller
 * without the skills still finds its way.
 */
async function call(tool: Tool, input: unknown, origin: string): Promise<CallToolResult> {
	if (tool.run) {
		try {
			const reply = await tool.run(input, { origin });
			const content = [text(reply.text), ...(reply.images ?? []).map(image)];
			if (tool.standalone) return { content, isError: reply.isError };
			return { content: [...content, text(await next())], isError: reply.isError };
		} catch (e) {
			if (tool.standalone) return { content: [text(describeError(e))], isError: true };
			return { content: [text(describeError(e)), text(await next())], isError: true };
		}
	}
	const outcome = tool.apply!(input, await screen());
	if (!outcome.action) return { content: [text(outcome.text)], isError: outcome.isError };
	const { note, shown, failed } = await perform(outcome.action);
	// The logo tools are also the last step of a brand; without a brand there is no next step to name.
	const draft = await loadDraft().catch(() => undefined);
	return {
		content: [
			text(note),
			...shown.flatMap(({ file, svg }) => [...preview(svg), text(`${file}: ${brandUrl(origin, `/mcp/files/${file}`)}`)]),
			...(draft ? [text(await next())] : [])
		],
		isError: failed
	};
}

/**
 * The MCP endpoint: every tool of the shared list, with the same name and input schema as in the
 * agent. A fresh server object answers each request; the state lives in the store.
 */
export const handler = createMcpHandler(async ({ requestInfo }) => {
	const origin = requestInfo ? new URL(requestInfo.url).origin : '';
	const server = new McpServer({ name: 'bbh-brand', version: '0.1.0' }, { instructions: INSTRUCTIONS });
	await attachMethod(server);
	for (const tool of tools)
		server.registerTool(
			tool.name,
			{
				description: describe(tool, 'mcp'),
				inputSchema: fromJsonSchema(tool.input_schema as JsonSchemaType)
			},
			(input) => call(tool, input, origin)
		);
	return server;
});
