import { perform, screen } from './board.ts';
import { describeError } from './claude.ts';
import { brandUrl } from './links.ts';
import { personGate, type Image, type Who } from './tool.ts';
import { inputError, inputProblems } from './input.ts';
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

/** Throws unless the input fits the tool's schema, saying what is wrong; the tools themselves check the rest. */
function assertInput(schema: object, input: Record<string, unknown>): void {
	const problems = inputProblems(schema, input);
	if (problems.length) throw new Error(inputError(problems));
}

/**
 * `who` says who is calling: `{ by: 'person', account }` from a click in the studio, `{ by:
 * 'assistant' }` from its agent. The acts only a person may do (`PERSON_ONLY` in `tool.ts`) are
 * refused for the agent.
 */
export async function callTool(name: string, input: Record<string, unknown>, origin: string, who: Who = {}): Promise<CallResult> {
	const tool = tools.find((entry) => entry.name === name);
	if (!tool) return { text: `There is no tool "${name}".`, isError: true, files: [], next: '' };
	try {
		assertInput(tool.input_schema, input ?? {});
		// A call from inside the server that does not say who made it is not the person's word.
		const refused = personGate(name, input ?? {}, who.by ? who : { by: 'assistant' }, (path) => brandUrl(origin, path));
		if (refused) return { text: refused, isError: true, files: [], next: '' };
		if (tool.run) {
			const reply = await tool.run(input ?? {}, { origin, ...who });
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
