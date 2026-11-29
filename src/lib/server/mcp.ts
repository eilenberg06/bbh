import {
	McpServer,
	createMcpHandler,
	fromJsonSchema,
	type CallToolResult,
	type JsonSchemaType
} from '@modelcontextprotocol/server';
import { plainValidator } from './input.ts';
import { signOffAnswer, standing } from './audit/apply.ts';
import { perform, screen } from './board.ts';
import { currentBrand } from './brands/context.ts';
import { describeError } from './claude.ts';
import { loadDraft } from './draft.ts';
import { brandUrl } from './links.ts';
import { png } from './logo.ts';
import { attachMethod, connectInstructions, placeOf, whatNext, type Place } from './method.ts';
import { CONFIRMED_PROPERTY, PERSON_ONLY, personGate, withMaterialNote, type Image, type Tool } from './tool.ts';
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

/** A person-only tool's schema with `confirmed` added, for the MCP client to pass the person's word in. */
function withConfirmed(tool: Tool): Tool['input_schema'] {
	const rule = PERSON_ONLY[tool.name];
	// The acts that never run over MCP take no confirmation: there is nothing to confirm here.
	if (!rule || rule.where) return tool.input_schema;
	return { ...tool.input_schema, properties: { ...tool.input_schema.properties, confirmed: CONFIRMED_PROPERTY } };
}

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
async function call(tool: Tool, given: unknown, origin: string, place: Place): Promise<CallToolResult> {
	// The person's word for an act only they may do travels in the call itself; the tool gets it in its context.
	const { confirmed, ...input } = (given ?? {}) as Record<string, unknown>;
	const who = { by: 'mcp' as const, confirmed: confirmed === true };
	let refused = personGate(tool.name, input, who, (path) => brandUrl(origin, path));
	// The sign-off is not done over MCP, but what it still needs is worth saying first, so the
	// person is not sent to the studio for a sign-off that would be refused there.
	if (refused && tool.name === 'publish_brand') {
		const missing = await standing().then((now) => signOffAnswer(now, origin)).catch(() => undefined);
		if (missing) refused = missing.text;
	}
	if (refused) return { content: [text(refused), ...(tool.standalone ? [] : [text(await next())])], isError: true };
	if (tool.run) {
		try {
			const reply = await tool.run(input, { origin, ...who });
			const content = [text(withMaterialNote(tool.name, reply.text)), ...(reply.images ?? []).map(image)];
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
			// Under the client's own key: the client has no session, and the key is what lets it in.
			...shown.flatMap(({ file, svg }) => [...preview(svg), text(`${file}: ${brandUrl(origin, `/mcp/${place.key}/files/${file}`)}`)]),
			...(draft ? [text(await next())] : [])
		],
		isError: failed
	};
}

/**
 * The MCP endpoint of one brand, `/b/<slug>/mcp/<key>`: every tool of the shared list, with the
 * same name and input schema as in the agent. A fresh server object answers each request, inside
 * the brand the key named (`hooks.server.ts` entered it), so every tool call reads and changes
 * that brand and no other; the state lives in the brand's store. Its name carries the brand's
 * name, so a client connected to two brands can tell them apart.
 */
export const handler = createMcpHandler(async ({ requestInfo }) => {
	const { origin } = currentBrand();
	const place = await placeOf(requestInfo?.url ?? brandUrl(origin, '/mcp'), 'edit');
	const server = new McpServer(
		{ name: `bbh-brand: ${place.name}`, title: `${place.name}: brand work`, version: '0.2.0' },
		{ instructions: connectInstructions(place) }
	);
	await attachMethod(server, place);
	for (const tool of tools)
		server.registerTool(
			tool.name,
			{
				description: describe(tool, 'mcp'),
				inputSchema: fromJsonSchema(withConfirmed(tool) as JsonSchemaType, plainValidator)
			},
			(input) => call(tool, input, origin, place)
		);
	return server;
});
