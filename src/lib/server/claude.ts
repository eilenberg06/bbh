// Claude's settings for the model layer (`llm/anthropic.ts`), which is the only caller of the
// client now: the model, the refusal fallback, cache points and the usage line. `describeError`
// stays for the many places that import it; for an error of either vendor prefer the layer's.
import Anthropic from '@anthropic-ai/sdk';
import { ANTHROPIC_API_KEY } from '$app/env/private';

export const MODEL = 'claude-opus-5-5';

export const client = () => new Anthropic({ apiKey: ANTHROPIC_API_KEY });

/** Shared request options: if a safety classifier declines, the API retries on a fallback model. */
export const fallback = {
	betas: ['server-side-fallback-2026-07-01'] satisfies Anthropic.Beta.AnthropicBeta[],
	fallbacks: 'default' as const
};

/** One cache point (5-minute lifetime; a read renews it). */
export const cached = { cache_control: { type: 'ephemeral' as const } };

/**
 * Logs token use, so caching can be checked in the server console: on a second chat turn,
 * `cache read` should cover the earlier conversation and `uncached` stay small.
 */
export function logUsage(label: string, message: Anthropic.Beta.BetaMessage) {
	const u = message.usage;
	console.log(
		`[claude] ${label}: cache read ${u.cache_read_input_tokens ?? 0}, cache written ${u.cache_creation_input_tokens ?? 0}, uncached ${u.input_tokens}, output ${u.output_tokens}`
	);
}

/** Readable message for the page when an Anthropic call fails. */
export function describeError(error: unknown): string {
	if (error instanceof Anthropic.AuthenticationError) return 'Anthropic API key is missing or invalid';
	if (error instanceof Anthropic.RateLimitError) return 'Anthropic rate limit reached, try again shortly';
	if (error instanceof Anthropic.APIError) return `Anthropic ${error.status ?? ''}: ${error.message}`;
	return error instanceof Error ? error.message : String(error);
}
