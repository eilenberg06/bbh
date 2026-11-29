// Claude through the shared client in `claude.ts`, with the same settings the app has always used:
// the refusal fallback, effort in `output_config`, structured output through
// `output_config.format`, streaming for every call, and prompt caching in a conversation (a fixed
// point after tools + system, and automatic caching for the growing history).
import type Anthropic from '@anthropic-ai/sdk';
import { MODEL, cached, client, fallback, logUsage } from '../claude.ts';
import { LlmError } from './errors.ts';
import { carryOver, claudeBlocks, claudeResult, pendingCalls } from './history.ts';
import type { AskJsonRequest, AskRequest, ConverseEvent, ConverseRequest, History, Stop, ToolCall } from './types.ts';

type Message = Anthropic.Beta.BetaMessage;
type MessageParam = Anthropic.Beta.BetaMessageParam;
type StreamParams = Parameters<ReturnType<typeof client>['beta']['messages']['stream']>[0];

/** Without a limit of the caller's, as the app's calls had it (64,000 for an animation). */
const DEFAULT_MAX_TOKENS = 16000;

/**
 * Streams one request: yields each piece of text as it arrives, returns the whole message. Usage is
 * logged as before (`[claude] <label>: cache read ...`).
 */
async function* stream(
	label: string,
	params: StreamParams,
	options: { onStart?: () => void; signal?: AbortSignal }
): AsyncGenerator<string, Message> {
	const running = client().beta.messages.stream(params, { signal: options.signal });
	let started = false;
	for await (const event of running) {
		if (!started) (started = true), options.onStart?.();
		if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') yield event.delta.text;
	}
	const message = await running.finalMessage();
	logUsage(label, message);
	return message;
}

async function whole<T>(source: AsyncGenerator<string, T>): Promise<T> {
	for (;;) {
		const next = await source.next();
		if (next.done) return next.value;
	}
}

const textOf = (message: Message) =>
	message.content
		.filter((block) => block.type === 'text')
		.map((block) => block.text)
		.join('');

async function single(request: AskRequest, format?: AskJsonRequest['schema']): Promise<string> {
	const message = await whole(
		stream(
			request.label,
			{
				model: MODEL,
				max_tokens: request.maxTokens ?? DEFAULT_MAX_TOKENS,
				...fallback,
				...(request.system ? { system: request.system } : {}),
				...(request.effort || format
					? {
							output_config: {
								...(request.effort ? { effort: request.effort } : {}),
								...(format ? { format: { type: 'json_schema' as const, schema: format } } : {})
							}
						}
					: {}),
				messages: [{ role: 'user', content: typeof request.content === 'string' ? request.content : claudeBlocks(request.content) }]
			},
			request
		)
	);
	if (message.stop_reason === 'refusal') throw new LlmError('refused', 'Claude declined to answer');
	if (message.stop_reason === 'max_tokens') throw new LlmError('cut_off', "Claude's answer was cut off");
	return textOf(message);
}

export const askClaude = (request: AskRequest) => single(request);

/** The answer's text, still to be parsed. */
export const askClaudeJson = (request: AskJsonRequest) => single(request, request.schema);

/** The history's messages for this model, with tool calls that were never answered closed off. */
function prepare(history: History | null | undefined, input: ConverseRequest['input']): MessageParam[] {
	// Thinking blocks of another Claude model are dropped by the API itself, so only another vendor needs carrying over.
	const messages: MessageParam[] = !history
		? []
		: history.vendor === 'claude'
			? [...(history.messages as MessageParam[])]
			: (carryOver(history, 'claude') as MessageParam[]);
	const given = typeof input === 'object' && !Array.isArray(input) ? input.results : [];
	const pending = pendingCalls('claude', messages);
	const results = [
		...pending.map((id) => given.find((entry) => entry.id === id) ?? { id, text: 'This tool call was not run.', isError: true }),
		...given.filter((entry) => !pending.includes(entry.id))
	];
	const words = typeof input === 'string' ? [{ type: 'text' as const, text: input }] : Array.isArray(input) ? claudeBlocks(input) : [];
	// All results of one turn in one user message, as the API expects; words after them.
	if (results.length || words.length) messages.push({ role: 'user', content: [...results.map(claudeResult), ...words] });
	return messages;
}

const STOPS: Record<string, Stop> = { tool_use: 'tool_calls', refusal: 'refused', max_tokens: 'cut_off', model_context_window_exceeded: 'cut_off' };

export async function* converseClaude(request: ConverseRequest): AsyncGenerator<ConverseEvent> {
	const messages = prepare(request.history, request.input);
	const source = stream(
		request.label,
		{
			model: MODEL,
			max_tokens: request.maxTokens ?? DEFAULT_MAX_TOKENS,
			// A fixed cache point after tools + system (identical on every turn), and automatic caching
			// that moves to the end of the conversation, so each turn reads all earlier ones.
			system: [{ type: 'text', text: request.system, ...cached }],
			...(request.tools.length
				? {
						tools: request.tools.map((tool) => ({
							name: tool.name,
							description: tool.description,
							input_schema: tool.input_schema as Anthropic.Beta.BetaTool.InputSchema,
							...(tool.strict ? { strict: true } : {})
						}))
					}
				: {}),
			...(request.effort ? { output_config: { effort: request.effort } } : {}),
			...cached,
			...fallback,
			messages
		},
		request
	);
	let next = await source.next();
	while (!next.done) {
		yield { type: 'text', delta: next.value };
		next = await source.next();
	}
	const message = next.value;
	const stop = STOPS[message.stop_reason ?? ''] ?? 'end';
	const calls: ToolCall[] =
		stop === 'tool_calls'
			? message.content.flatMap((block) =>
					block.type === 'tool_use' ? [{ id: block.id, name: block.name, input: (block.input ?? {}) as Record<string, unknown> }] : []
				)
			: [];
	// The content goes back unchanged: it holds the thinking blocks the next turn needs.
	if (stop === 'end' || stop === 'tool_calls') messages.push({ role: 'assistant', content: message.content });
	for (const call of calls) yield { type: 'tool', call };
	yield { type: 'done', stop, text: textOf(message), calls, history: { vendor: 'claude', model: MODEL, messages } };
}
