// A conversation in each vendor's own wire shape, and how one becomes the other when the vendor or
// the model changes between turns (a key was added or removed): the words, pictures, tool calls and
// tool results carry over, the vendor's own fields (thinking blocks, thought signatures) cannot.
import type Anthropic from '@anthropic-ai/sdk';
import type { ImageType, Part, ToolCall, ToolResult } from './types.ts';

type ClaudeMessage = Anthropic.Beta.BetaMessageParam;

/** Gemini's own data on a message or tool call. The thought signature must go back as it came. */
export type GeminiExtra = { google?: { thought_signature?: string; [key: string]: unknown }; [key: string]: unknown };

export type GeminiPart = { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } };

export type GeminiCall = {
	id: string;
	type: 'function';
	function: { name: string; arguments: string };
	extra_content?: GeminiExtra;
};

/** A message of the OpenAI-compatible chat format, as Gemini takes and gives it. */
export type GeminiMessage =
	| { role: 'system'; content: string }
	| { role: 'user'; content: string | GeminiPart[] }
	| { role: 'assistant'; content?: string | null; tool_calls?: GeminiCall[]; extra_content?: GeminiExtra }
	| { role: 'tool'; tool_call_id: string; content: string };

/**
 * Google's documented stand-in for a signature that the API did not produce (a call carried over
 * from another model). Without one, a carried-over call in the current turn is refused with a 400.
 */
export const SKIP_SIGNATURE = 'skip_thought_signature_validator';

/** Gemini has no error flag on a tool result, so an error says so in its first word. */
export const ERROR_PREFIX = 'Error: ';

/** A turn without any vendor's fields. */
type Turn =
	| { role: 'user'; parts: Part[] }
	| { role: 'assistant'; text: string; calls: Omit<ToolCall, 'invalid'>[] }
	| { role: 'tool'; results: ToolResult[] };

const IMAGE_TYPES: ImageType[] = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];

const textOfBlocks = (content: unknown): string =>
	typeof content === 'string'
		? content
		: Array.isArray(content)
			? content
					.filter((block) => block?.type === 'text')
					.map((block) => block.text as string)
					.join('\n')
			: '';

function fromClaude(messages: ClaudeMessage[]): Turn[] {
	const turns: Turn[] = [];
	for (const message of messages) {
		const blocks = typeof message.content === 'string' ? [{ type: 'text' as const, text: message.content }] : (message.content ?? []);
		if (message.role === 'assistant') {
			const text = blocks.flatMap((block) => (block.type === 'text' ? [block.text] : [])).join('');
			const calls = blocks.flatMap((block) =>
				block.type === 'tool_use' ? [{ id: block.id, name: block.name, input: (block.input ?? {}) as Record<string, unknown> }] : []
			);
			turns.push({ role: 'assistant', text, calls });
			continue;
		}
		const results: ToolResult[] = [];
		const parts: Part[] = [];
		for (const block of blocks) {
			if (block.type === 'tool_result')
				results.push({ id: block.tool_use_id, text: textOfBlocks(block.content), isError: Boolean(block.is_error) });
			else if (block.type === 'text') parts.push({ type: 'text', text: block.text });
			else if (block.type === 'image' && block.source.type === 'base64')
				parts.push({ type: 'image', mediaType: block.source.media_type, data: block.source.data });
		}
		if (results.length) turns.push({ role: 'tool', results });
		if (parts.length) turns.push({ role: 'user', parts });
	}
	return turns;
}

function fromGemini(messages: GeminiMessage[]): Turn[] {
	const turns: Turn[] = [];
	for (const message of messages) {
		if (message.role === 'system') continue;
		if (message.role === 'assistant') {
			const calls = (message.tool_calls ?? []).map((call) => {
				let input: Record<string, unknown> = {};
				try {
					input = JSON.parse(call.function.arguments || '{}');
				} catch {}
				return { id: call.id, name: call.function.name, input };
			});
			turns.push({ role: 'assistant', text: message.content ?? '', calls });
		} else if (message.role === 'tool') {
			const isError = message.content.startsWith(ERROR_PREFIX);
			const result = { id: message.tool_call_id, text: isError ? message.content.slice(ERROR_PREFIX.length) : message.content, isError };
			const last = turns.at(-1);
			if (last?.role === 'tool') last.results.push(result);
			else turns.push({ role: 'tool', results: [result] });
		} else {
			const parts: Part[] =
				typeof message.content === 'string'
					? [{ type: 'text', text: message.content }]
					: message.content.flatMap((part): Part[] => {
							if (part.type === 'text') return [{ type: 'text', text: part.text }];
							const found = part.image_url.url.match(/^data:([^;,]+);base64,(.*)$/s);
							const mediaType = found?.[1] as ImageType | undefined;
							return found && mediaType && IMAGE_TYPES.includes(mediaType) ? [{ type: 'image', mediaType, data: found[2] }] : [];
						});
			turns.push({ role: 'user', parts });
		}
	}
	return turns;
}

export const claudeBlocks = (parts: Part[]): Anthropic.Beta.BetaContentBlockParam[] =>
	parts.map((part) =>
		part.type === 'text'
			? { type: 'text', text: part.text, ...(part.cache ? { cache_control: { type: 'ephemeral' as const } } : {}) }
			: { type: 'image', source: { type: 'base64', media_type: part.mediaType, data: part.data } }
	);

export const claudeResult = (result: ToolResult): Anthropic.Beta.BetaToolResultBlockParam => ({
	type: 'tool_result',
	tool_use_id: result.id,
	// An empty result is refused, so it says that there was nothing.
	content: result.text || '(no output)',
	is_error: Boolean(result.isError)
});

function toClaude(turns: Turn[]): ClaudeMessage[] {
	return turns.flatMap((turn): ClaudeMessage[] => {
		if (turn.role === 'user') return turn.parts.length ? [{ role: 'user', content: claudeBlocks(turn.parts) }] : [];
		if (turn.role === 'tool') return [{ role: 'user', content: turn.results.map(claudeResult) }];
		const content: Anthropic.Beta.BetaContentBlockParam[] = [
			...(turn.text ? [{ type: 'text' as const, text: turn.text }] : []),
			...turn.calls.map((call) => ({ type: 'tool_use' as const, id: call.id, name: call.name, input: call.input }))
		];
		return content.length ? [{ role: 'assistant', content }] : [];
	});
}

export const geminiParts = (parts: Part[]): GeminiPart[] =>
	parts.map((part) =>
		part.type === 'text' ? { type: 'text', text: part.text } : { type: 'image_url', image_url: { url: `data:${part.mediaType};base64,${part.data}` } }
	);

export const geminiResult = (result: ToolResult): GeminiMessage => ({
	role: 'tool',
	tool_call_id: result.id,
	content: result.isError ? ERROR_PREFIX + result.text : result.text
});

function toGemini(turns: Turn[]): GeminiMessage[] {
	return turns.flatMap((turn): GeminiMessage[] => {
		if (turn.role === 'user') return turn.parts.length ? [{ role: 'user', content: geminiParts(turn.parts) }] : [];
		if (turn.role === 'tool') return turn.results.map(geminiResult);
		if (!turn.text && !turn.calls.length) return [];
		return [
			{
				role: 'assistant',
				content: turn.text || null,
				...(turn.calls.length
					? {
							tool_calls: turn.calls.map((call, index) => ({
								id: call.id,
								type: 'function' as const,
								function: { name: call.name, arguments: JSON.stringify(call.input) },
								// Gemini puts the signature on the first call of a response; so does the stand-in.
								...(index === 0 ? { extra_content: { google: { thought_signature: SKIP_SIGNATURE } } } : {})
							}))
						}
					: {})
			}
		];
	});
}

/** The messages of a history from one vendor, in the shape the other one (or another model) takes. */
export function carryOver(from: { vendor: 'gemini' | 'claude'; messages: unknown[] }, to: 'gemini' | 'claude'): unknown[] {
	const turns = from.vendor === 'claude' ? fromClaude(from.messages as ClaudeMessage[]) : fromGemini(from.messages as GeminiMessage[]);
	return to === 'claude' ? toClaude(turns) : toGemini(turns);
}

/** The ids of tool calls in the last assistant message that have no result after it yet. */
export function pendingCalls(vendor: 'gemini' | 'claude', messages: unknown[]): string[] {
	if (vendor === 'gemini') {
		const list = messages as GeminiMessage[];
		let at = list.length - 1;
		const answered = new Set<string>();
		while (at >= 0 && list[at].role === 'tool') answered.add((list[at] as { tool_call_id: string }).tool_call_id), at--;
		const last = list[at];
		if (last?.role !== 'assistant') return [];
		return (last.tool_calls ?? []).map((call) => call.id).filter((id) => !answered.has(id));
	}
	const list = messages as ClaudeMessage[];
	const last = list.at(-1);
	if (last?.role !== 'assistant' || typeof last.content === 'string' || !last.content) return [];
	return last.content.flatMap((block) => (block.type === 'tool_use' ? [block.id] : []));
}
