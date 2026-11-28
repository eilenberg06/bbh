import Anthropic from '@anthropic-ai/sdk';
import { ANTHROPIC_API_KEY } from '$app/env/private';

export const MODEL = 'claude-opus-5-5';

export const client = () => new Anthropic({ apiKey: ANTHROPIC_API_KEY });

/** Shared request options: if a safety classifier declines, the API retries on a fallback model. */
export const fallback = {
	betas: ['server-side-fallback-2026-07-01'] satisfies Anthropic.Beta.AnthropicBeta[],
	fallbacks: 'default' as const
};

/** All text blocks of a response, joined. Thinking blocks are skipped. */
export function textOf(message: Anthropic.Beta.BetaMessage): string {
	return message.content
		.filter((block) => block.type === 'text')
		.map((block) => block.text)
		.join(' ')
		.trim();
}

/** Readable message for the page when an Anthropic call fails. */
export function describeError(error: unknown): string {
	if (error instanceof Anthropic.AuthenticationError) return 'Anthropic API key is missing or invalid';
	if (error instanceof Anthropic.RateLimitError) return 'Anthropic rate limit reached, try again shortly';
	if (error instanceof Anthropic.APIError) return `Anthropic ${error.status ?? ''}: ${error.message}`;
	return error instanceof Error ? error.message : String(error);
}
