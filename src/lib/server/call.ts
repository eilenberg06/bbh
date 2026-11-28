import { perform, screen } from './board.ts';
import { describeError } from './claude.ts';
import { brandUrl } from './links.ts';
import type { Image } from './tool.ts';
import { tools } from './tools.ts';

/**
 * Calls a tool of the shared list by name, for callers inside this server: the studio (a click on
 * an option is a `choose`), its agent, and `apply_fix` (an audit alternative is a tool call). It
 * does what `mcp.ts` does for an MCP client, and answers in plain data instead of MCP content.
 */

export type CallResult = {
	text: string;
	isError: boolean;
	/** Files the call produced (a drawn logo, an animation), by name and address. */
	files: { name: string; url: string; svg: string }[];
	/** Pictures the reply carries, such as the contact sheet of a step's options. Only when there are any. */
	images?: Image[];
	/** What to do next, from the state of the brand. Empty for tools that name their own next step. */
	next: string;
};

async function nextLine(): Promise<string> {
	try {
		// Imported when needed: `method.ts` reaches the audit, whose fixes call tools through this file.
		const { whatNext } = await import('./method.ts');
		return await whatNext();
	} catch {
		return '';
	}
}

/** Throws if a required property is missing; the tools themselves check the rest. */
function assertInput(schema: { required: string[]; properties: Record<string, unknown> }, input: Record<string, unknown>): void {
	const missing = schema.required.filter((name) => input[name] === undefined);
	if (missing.length) throw new Error(`Missing: ${missing.join(', ')}.`);
	const unknown = Object.keys(input).filter((name) => !(name in schema.properties));
	if (unknown.length) throw new Error(`Unknown input: ${unknown.join(', ')}.`);
}

export async function callTool(name: string, input: Record<string, unknown>, origin: string): Promise<CallResult> {
	const tool = tools.find((entry) => entry.name === name);
	if (!tool) return { text: `There is no tool "${name}".`, isError: true, files: [], next: '' };
	try {
		assertInput(tool.input_schema, input ?? {});
		if (tool.run) {
			const reply = await tool.run(input ?? {}, { origin });
			return {
				text: reply.text,
				isError: Boolean(reply.isError),
				files: [],
				...(reply.images?.length ? { images: reply.images } : {}),
				next: tool.standalone ? '' : await nextLine()
			};
		}
		const outcome = tool.apply!(input ?? {}, await screen());
		if (!outcome.action) return { text: outcome.text, isError: Boolean(outcome.isError), files: [], next: '' };
		const { note, shown, failed } = await perform(outcome.action);
		return {
			text: note,
			isError: Boolean(failed),
			files: shown.map(({ file, svg }) => ({ name: file, url: brandUrl(origin, `/mcp/files/${file}`), svg })),
			next: await nextLine()
		};
	} catch (e) {
		return { text: describeError(e), isError: true, files: [], next: tool.standalone ? '' : await nextLine() };
	}
}

/** The tools as a model is told about them: name, description, input schema. */
export const toolList = () => tools.map(({ name, description, mcp, input_schema }) => ({ name, description: [description, mcp].filter(Boolean).join(' '), input_schema }));
