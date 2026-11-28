import type { Action, Screen } from './tools.ts';

/** JSON Schema for an object. Every property is required unless it is listed in `optional`. */
export const object = (properties: Record<string, unknown>, optional: string[] = []) => ({
	type: 'object' as const,
	properties,
	required: Object.keys(properties).filter((name) => !optional.includes(name)),
	additionalProperties: false
});

/** The answer to a call: `text` for the model, and `action` for whoever does the work. */
export type Outcome = { text: string; action?: Action; isError?: boolean };

/** A picture for the calling model, base64 without a `data:` prefix. MCP passes it on as image content. */
export type Image = { data: string; mimeType: 'image/png' | 'image/jpeg' | 'image/webp' | 'image/gif' };

/** The answer of a tool that does its own work. `images` follow the text, in this order. */
export type Reply = { text: string; isError?: boolean; images?: Image[] };

/** What a working tool is told about the request. `origin` is the address the caller used. */
export type Context = { origin: string };

/**
 * One function of the app, offered to models. A tool has either `apply` or `run`:
 * - `apply` only checks the call and says what to do. These go to the voice agent and to MCP.
 * - `run` does the work itself and waits for it. These go to MCP only.
 */
export type Tool = {
	name: string;
	description: string;
	/** Added to the description for the voice agent, where the page does the slow work afterwards. */
	agent?: string;
	/** Added to the description for MCP, where the call waits for the result. */
	mcp?: string;
	input_schema: ReturnType<typeof object>;
	/** `draw_logo` takes the next logo number by raising `screen.count`. */
	apply?(input: any, screen: Screen): Outcome;
	/** May throw; the message goes back to the caller as an error. */
	run?(input: any, context: Context): Promise<Reply>;
	/**
	 * Its replies name their own next step, so the brand builder's "Next:" line is not added.
	 * The tools for an existing brand (capture, Claude Design export) are such tools.
	 */
	standalone?: true;
};
