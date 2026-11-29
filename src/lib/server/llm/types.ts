// The shapes every caller of a model uses, whichever vendor answers: what goes in (text, pictures,
// tools, a conversation's history) and what comes back (text, parsed JSON, streamed events).

/** Which vendor answers. Gemini first; Claude when only an Anthropic key is set. */
export type Vendor = 'gemini' | 'claude';

/** How hard the model thinks. Both vendors take these three words as they are. */
export type Effort = 'low' | 'medium' | 'high';

/** Picture formats both vendors read. An SVG has to be rendered to PNG first (`png` in `logo.ts`). */
export type ImageType = 'image/png' | 'image/jpeg' | 'image/webp' | 'image/gif';

/**
 * One piece of a message. `cache` marks the end of a part that later calls share (Claude's
 * `cache_control`); Gemini caches shared beginnings by itself and ignores the mark.
 */
export type Part =
	| { type: 'text'; text: string; cache?: boolean }
	/** `data` is base64, without a `data:` prefix. */
	| { type: 'image'; mediaType: ImageType; data: string };

/** A message's content: plain text, or text and pictures in order. */
export type Content = string | Part[];

/** One question to the model: a system prompt and one user message. */
export type AskRequest = {
	/** Names the call in the usage line of the server console (`[gemini] review: ...`). */
	label: string;
	system?: string;
	content: Content;
	effort?: Effort;
	/** Upper limit for the answer, thinking included. Claude needs one: 16,000 when not given. */
	maxTokens?: number;
	/** Called once, when the first part of the answer arrives (the moment Claude's cache is readable). */
	onStart?: () => void;
	signal?: AbortSignal;
	/** Milliseconds before the call gives up with an `LlmError` `timeout` (default `DEFAULT_TIMEOUT`). */
	timeout?: number;
};

/** The same with a JSON Schema the answer must follow. */
export type AskJsonRequest = AskRequest & {
	schema: Record<string, unknown>;
	/** The schema's name, where a vendor asks for one. Letters, digits, `_` and `-`. */
	name?: string;
};

/** A tool as a model is told about it: the shape of `toolList()` in `call.ts`. */
export type ToolDef = {
	name: string;
	description: string;
	input_schema: Record<string, unknown>;
	/** Claude only: the input is checked against the schema before it is handed over. */
	strict?: boolean;
};

/**
 * A tool call the model made. `invalid` says why the arguments could not be read; `input` is
 * then empty, and the caller should answer with an error result instead of running the tool.
 */
export type ToolCall = { id: string; name: string; input: Record<string, unknown>; invalid?: string };

/** What the caller answers to one tool call. */
export type ToolResult = { id: string; text: string; isError?: boolean };

/**
 * A conversation as one vendor needs it, with its own fields kept (Claude's thinking blocks,
 * Gemini's thought signatures). Store it and hand it back unchanged; never edit it. If the vendor
 * or model changes between turns, the next turn carries the conversation over without those fields.
 */
export type History = { vendor: Vendor; model: string; messages: unknown[] };

/** What a turn starts with: something the person said, or the results of the last turn's tool calls. */
export type TurnInput = Content | { results: ToolResult[] };

export type ConverseRequest = {
	label: string;
	/** Keep it, the tools, the effort and the model the same on every turn, or Claude's cache misses. */
	system: string;
	tools: ToolDef[];
	/** Absent or null for the first turn. */
	history?: History | null;
	input: TurnInput;
	effort?: Effort;
	maxTokens?: number;
	signal?: AbortSignal;
	/** Milliseconds before the turn gives up with an `LlmError` `timeout` (default `DEFAULT_TIMEOUT`). */
	timeout?: number;
};

/**
 * Why a turn ended. `tool_calls`: run them and start the next turn with their results.
 * `refused` and `cut_off`: the answer is not kept in the history (the input is).
 */
export type Stop = 'end' | 'tool_calls' | 'refused' | 'cut_off';

export type ConverseEvent =
	| { type: 'text'; delta: string }
	| { type: 'tool'; call: ToolCall }
	| { type: 'done'; stop: Stop; text: string; calls: ToolCall[]; history: History };
