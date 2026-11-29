// What can go wrong when a model is asked, and the one plain sentence a person reads about it.
import Anthropic from '@anthropic-ai/sdk';
import { describeError as describeClaudeError } from '../claude.ts';

/**
 * - `unavailable`: no key is set, so there is no model to ask
 * - `refused`: the model declined (Claude's `refusal`, Gemini's content filter)
 * - `cut_off`: the answer hit its token limit
 * - `malformed`: the answer is not in the form that was asked for
 * - `timeout`: no whole answer within the time the caller allowed
 */
export type LlmErrorKind = 'unavailable' | 'refused' | 'cut_off' | 'malformed' | 'timeout';

/** An answer that came back but cannot be used. Callers tell the kinds apart by `kind`. */
export class LlmError extends Error {
	constructor(
		readonly kind: LlmErrorKind,
		message: string
	) {
		super(message);
		this.name = 'LlmError';
	}
}

/** A failed request to Gemini. `status` is 0 when the server could not be reached at all. */
export class GeminiError extends Error {
	constructor(
		readonly status: number,
		message: string
	) {
		super(message);
		this.name = 'GeminiError';
	}
}

export const NO_MODEL = 'This server has no model key (GEMINI_API_KEY or ANTHROPIC_API_KEY), so no model could be asked';

/** The first sentence of a vendor's message: Google's run to several, with links. */
function firstSentence(text: string): string {
	const one = text.trim().split(/(?<=[.!?])\s+/)[0] ?? '';
	return one.replace(/[.\s]+$/, '');
}

/** Reads Google's error body: `[{ "error": {...} }]` from the OpenAI-compatible endpoint, or `{ "error": {...} }`. */
export function geminiErrorText(status: number, body: string): string {
	let message = '';
	try {
		const parsed = JSON.parse(body);
		const entry = Array.isArray(parsed) ? parsed[0] : parsed;
		message = String(entry?.error?.message ?? entry?.message ?? '');
	} catch {
		message = body.length < 200 ? body : '';
	}
	if (status === 401 || status === 403) return 'The Gemini API key is missing or invalid';
	if (status === 429) return 'Gemini rate limit reached, try again shortly';
	const said = firstSentence(message);
	return said ? `Gemini ${status}: ${said}` : `Gemini answered with HTTP ${status}`;
}

const aborted = (error: unknown) => error instanceof Error && (error.name === 'AbortError' || error instanceof Anthropic.APIUserAbortError);

/** One plain sentence for a person, without a full stop, so it can be set into a longer one. */
export function describeError(error: unknown): string {
	if (error instanceof LlmError || error instanceof GeminiError) return error.message;
	if (aborted(error)) return 'The request was cancelled';
	if (error instanceof Anthropic.APIConnectionError) return 'Could not reach the Anthropic API';
	if (error instanceof Anthropic.APIError) return describeClaudeError(error).replace(/[.\s]+$/, '');
	return error instanceof Error ? error.message : String(error);
}
