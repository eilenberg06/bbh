// One way for server code to ask a model, whichever vendor answers: Gemini when GEMINI_API_KEY is
// set, else Claude when ANTHROPIC_API_KEY is, else none (and every call says so). The three kinds
// of call this app makes:
// - `ask`: a system prompt, text and pictures in, text out
// - `askJson`: the same with a JSON Schema, answering the parsed object
// - `converse`: a turn of a conversation with tools, streamed; the caller runs the tools, feeds the
//   results back as the next turn's input, and stores the history it is handed
// Failures are errors whose `describeError` is one plain sentence; an answer that came back but
// cannot be used is an `LlmError` whose `kind` says why (refused, cut off, malformed).
import { ANTHROPIC_API_KEY, GEMINI_API_KEY } from '$app/env/private';
import { MODEL as CLAUDE_MODEL } from '../claude.ts';
import { askClaude, askClaudeJson, converseClaude } from './anthropic.ts';
import { LlmError, NO_MODEL } from './errors.ts';
import { askGemini, askGeminiJson, converseGemini, geminiModel } from './gemini.ts';
import type { AskJsonRequest, AskRequest, ConverseEvent, ConverseRequest, Vendor } from './types.ts';

export type * from './types.ts';
export { LlmError, GeminiError, NO_MODEL, describeError, type LlmErrorKind } from './errors.ts';

/** Which vendor answers, or null when neither key is set. Read on every call, so a changed key counts at once. */
export function provider(): Vendor | null {
	if (GEMINI_API_KEY?.trim()) return 'gemini';
	if (ANTHROPIC_API_KEY?.trim()) return 'claude';
	return null;
}

/** Whether any model answers. Without one, skip the part that needs it and say so (`NO_MODEL`). */
export const llmAvailable = () => provider() !== null;

/** The model that answers, such as `gemini-4-neon`, or null. */
export function modelName(): string | null {
	const vendor = provider();
	return vendor === 'gemini' ? geminiModel() : vendor === 'claude' ? CLAUDE_MODEL : null;
}

/** The vendor's name for sentences a person reads ("Gemini could not read the material"). */
export function vendorName(vendor: Vendor | null = provider()): string {
	return vendor === 'gemini' ? 'Gemini' : vendor === 'claude' ? 'Claude' : 'The model';
}

function vendorOrThrow(): Vendor {
	const vendor = provider();
	if (!vendor) throw new LlmError('unavailable', NO_MODEL);
	return vendor;
}

/** Asks once and answers the text. Throws `LlmError` `refused` or `cut_off` for an answer that cannot be used. */
export async function ask(request: AskRequest): Promise<string> {
	return vendorOrThrow() === 'gemini' ? askGemini(request) : askClaude(request);
}

/**
 * Parses an answer that should be JSON. Both vendors constrain the answer to the schema; a fence
 * around it is still taken off, in case a model wraps it anyway.
 */
export function parseJson(text: string, vendor: Vendor): unknown {
	const bare = text
		.trim()
		.replace(/^```(?:json)?\s*/i, '')
		.replace(/\s*```$/, '');
	try {
		return JSON.parse(bare);
	} catch {
		throw new LlmError('malformed', `${vendorName(vendor)} did not answer in the expected form`);
	}
}

/**
 * Asks once for an answer that follows `schema` and answers it parsed. The object is not checked
 * against the schema here: check what the code relies on, as the callers already do.
 */
export async function askJson<T = unknown>(request: AskJsonRequest): Promise<T> {
	const vendor = vendorOrThrow();
	const text = vendor === 'gemini' ? await askGeminiJson(request) : await askClaudeJson(request);
	return parseJson(text, vendor) as T;
}

/**
 * One turn of a conversation with tools. Yields the text as it is written, then each tool call,
 * then `done` with why the turn ended, its whole text, its calls and the history to store. When
 * the turn ends with `tool_calls`, run them and call `converse` again with
 * `input: { results }` and that history; a call without a result is answered "not run".
 * Throws (before or during the stream) when the request fails; the history is then unchanged.
 */
export function converse(request: ConverseRequest): AsyncGenerator<ConverseEvent> {
	const vendor = provider();
	if (!vendor)
		return (async function* (): AsyncGenerator<ConverseEvent> {
			throw new LlmError('unavailable', NO_MODEL);
		})();
	return vendor === 'gemini' ? converseGemini(request) : converseClaude(request);
}
