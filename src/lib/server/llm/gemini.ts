// Gemini through Google's OpenAI-compatible chat endpoint, with plain fetch. Every call streams, so
// a long answer never waits on one response and the first words can be passed on as they come.
//
// Wire facts, checked against gemini-4-neon in the cloud session:
// - Every assistant message that calls tools carries `extra_content.google.thought_signature` on
//   its first tool call (parallel calls: only the first has one). It must come back exactly there,
//   or the next request is refused with 400 "Function call is missing a thought_signature".
// - A text answer carries one on the message itself; when streamed, it arrives in the last chunk,
//   next to `finish_reason`. It is kept as well, as Google advises.
// - Streamed tool calls arrive whole, one per chunk, without an `index`; a streamed turn with tool
//   calls still ends with `finish_reason: "stop"`.
// - Error bodies are a list: `[{ "error": { "code", "message", "status" } }]`.
// - `max_completion_tokens` counts the thinking too; usage is sent with every chunk, cumulatively.
import { GEMINI_API_KEY, GEMINI_MODEL } from '$app/env/private';
import { GeminiError, LlmError, geminiErrorText } from './errors.ts';
import { carryOver, geminiParts, geminiResult, pendingCalls, type GeminiCall, type GeminiExtra, type GeminiMessage } from './history.ts';
import { sseData } from './sse.ts';
import type { AskJsonRequest, AskRequest, Content, ConverseEvent, ConverseRequest, History, Stop, ToolCall } from './types.ts';

export const GEMINI_DEFAULT_MODEL = 'gemini-4-neon';
const ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/openai/';
/** Retries for a busy or failing server, before any of the answer has arrived. */
const RETRIES = 2;

export const geminiModel = () => GEMINI_MODEL?.trim() || GEMINI_DEFAULT_MODEL;

// `GEMINI_BASE_URL` points the calls at a stand-in, as `ANTHROPIC_BASE_URL` does for Claude.
const endpoint = () => (process.env.GEMINI_BASE_URL?.trim() || ENDPOINT).replace(/\/*$/, '/');

type Usage = { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number; prompt_tokens_details?: { cached_tokens?: number } };

type Chunk = {
	choices?: { delta?: { content?: string | null; tool_calls?: (Partial<GeminiCall> & { index?: number })[]; extra_content?: GeminiExtra }; finish_reason?: string | null }[];
	usage?: Usage;
	error?: { code?: number; message?: string };
};

/** One streamed answer, put together. */
type Answer = { text: string; calls: GeminiCall[]; extra?: GeminiExtra; finish: string | null };

/** Logs token use in the same form as `logUsage` in `claude.ts`. Thinking is what the total has beyond input and output. */
function logUsage(label: string, usage: Usage | undefined) {
	if (!usage) return;
	const input = usage.prompt_tokens ?? 0;
	const output = usage.completion_tokens ?? 0;
	const cached = usage.prompt_tokens_details?.cached_tokens ?? 0;
	const thinking = Math.max(0, (usage.total_tokens ?? 0) - input - output);
	console.log(`[gemini] ${label}: cache read ${cached}, uncached ${input - cached}, output ${output}, thinking ${thinking}`);
}

/** Merges Gemini's own data from a later chunk into what came before. */
function mergeExtra(into: GeminiExtra | undefined, more: GeminiExtra | undefined): GeminiExtra | undefined {
	if (!more) return into;
	return { ...into, ...more, google: { ...into?.google, ...more.google } };
}

const pause = (ms: number, signal?: AbortSignal) =>
	new Promise<void>((resolve, reject) => {
		const timer = setTimeout(resolve, ms);
		signal?.addEventListener('abort', () => (clearTimeout(timer), reject(signal.reason)), { once: true });
	});

async function post(body: Record<string, unknown>, signal?: AbortSignal): Promise<Response> {
	for (let attempt = 0; ; attempt++) {
		let response: Response;
		try {
			response = await fetch(`${endpoint()}chat/completions`, {
				method: 'POST',
				headers: { 'content-type': 'application/json', authorization: `Bearer ${GEMINI_API_KEY}` },
				body: JSON.stringify(body),
				signal
			});
		} catch (e) {
			if (signal?.aborted) throw e;
			if (attempt < RETRIES) {
				await pause(1000 * 2 ** attempt, signal);
				continue;
			}
			const cause = (e as { cause?: { code?: string; message?: string } }).cause;
			throw new GeminiError(0, `Could not reach Gemini (${cause?.code ?? cause?.message ?? (e as Error).message})`);
		}
		if (response.ok && response.body) return response;
		const text = await response.text().catch(() => '');
		const retry = response.status === 429 || response.status >= 500;
		if (retry && attempt < RETRIES) {
			const after = Number(response.headers.get('retry-after'));
			await pause(after > 0 ? Math.min(after, 10) * 1000 : 1000 * 2 ** attempt, signal);
			continue;
		}
		throw new GeminiError(response.status, geminiErrorText(response.status, text));
	}
}

/**
 * Sends one request and streams the answer: yields each piece of text as it arrives, and returns
 * the whole answer at the end. Tool calls are put together by `index` where one is sent (the
 * OpenAI way, arguments in pieces), otherwise by `id` (Gemini's way, each call whole).
 */
async function* stream(
	label: string,
	body: Record<string, unknown>,
	options: { onStart?: () => void; signal?: AbortSignal }
): AsyncGenerator<string, Answer> {
	const response = await post({ ...body, model: geminiModel(), stream: true, stream_options: { include_usage: true } }, options.signal);
	const answer: Answer = { text: '', calls: [], finish: null };
	const byIndex = new Map<number, GeminiCall>();
	let usage: Usage | undefined;
	let started = false;
	for await (const data of sseData(response.body!)) {
		let chunk: Chunk;
		try {
			chunk = JSON.parse(data);
		} catch {
			continue; // a keep-alive or something that is not ours
		}
		if (!started) (started = true), options.onStart?.();
		if (chunk.error) throw new GeminiError(chunk.error.code ?? 500, geminiErrorText(chunk.error.code ?? 500, JSON.stringify(chunk)));
		if (chunk.usage) usage = chunk.usage;
		const choice = chunk.choices?.[0];
		if (!choice) continue;
		if (choice.finish_reason) answer.finish = choice.finish_reason;
		const delta = choice.delta;
		if (!delta) continue;
		answer.extra = mergeExtra(answer.extra, delta.extra_content);
		if (delta.content) {
			answer.text += delta.content;
			yield delta.content;
		}
		for (const piece of delta.tool_calls ?? []) {
			const last = answer.calls.at(-1);
			let call =
				typeof piece.index === 'number' ? byIndex.get(piece.index) : piece.id && piece.id !== last?.id ? undefined : last;
			if (!call) {
				call = { id: piece.id ?? '', type: 'function', function: { name: '', arguments: '' } };
				answer.calls.push(call);
				if (typeof piece.index === 'number') byIndex.set(piece.index, call);
			}
			if (piece.id) call.id = piece.id;
			if (piece.function?.name) call.function.name += piece.function.name;
			if (piece.function?.arguments) call.function.arguments += piece.function.arguments;
			call.extra_content = mergeExtra(call.extra_content, piece.extra_content);
		}
	}
	logUsage(label, usage);
	answer.calls.forEach((call, index) => {
		if (!call.id) call.id = `call_${Date.now().toString(36)}_${index}`;
		if (!call.extra_content) delete call.extra_content;
	});
	return answer;
}

const userMessage = (content: Content): GeminiMessage => ({
	role: 'user',
	content: typeof content === 'string' ? content : geminiParts(content)
});

function settings(request: { effort?: AskRequest['effort']; maxTokens?: number }) {
	return {
		...(request.effort ? { reasoning_effort: request.effort } : {}),
		...(request.maxTokens ? { max_completion_tokens: request.maxTokens } : {})
	};
}

/** Throws for an answer that ended without being usable. */
function checkFinish(answer: Answer) {
	if (answer.finish === 'content_filter') throw new LlmError('refused', 'Gemini declined to answer');
	if (answer.finish === 'length') throw new LlmError('cut_off', "Gemini's answer was cut off");
}

/** Runs a stream to its end, for callers that only want the whole answer. */
async function whole<T>(source: AsyncGenerator<string, T>): Promise<T> {
	for (;;) {
		const next = await source.next();
		if (next.done) return next.value;
	}
}

async function single(request: AskRequest, extra: Record<string, unknown> = {}): Promise<string> {
	const messages: GeminiMessage[] = [
		...(request.system ? [{ role: 'system' as const, content: request.system }] : []),
		userMessage(request.content)
	];
	const answer = await whole(stream(request.label, { messages, ...settings(request), ...extra }, request));
	checkFinish(answer);
	return answer.text;
}

export const askGemini = (request: AskRequest) => single(request);

/** The answer's text, still to be parsed: `index.ts` parses it the same way for both vendors. */
export const askGeminiJson = (request: AskJsonRequest) =>
	single(request, {
		response_format: {
			type: 'json_schema',
			json_schema: { name: request.name ?? 'answer', schema: request.schema, strict: true }
		}
	});

/** The history's messages for this model, with tool calls that were never answered closed off. */
function prepare(history: History | null | undefined, model: string, input: ConverseRequest['input']): GeminiMessage[] {
	const messages: GeminiMessage[] = !history
		? []
		: history.vendor === 'gemini' && history.model === model
			? [...(history.messages as GeminiMessage[])]
			: (carryOver(history, 'gemini') as GeminiMessage[]);
	const given = typeof input === 'object' && !Array.isArray(input) ? input.results : [];
	const pending = pendingCalls('gemini', messages);
	// Results go in the order of the calls; a call the caller did not answer gets one that says so.
	for (const id of pending) {
		const result = given.find((entry) => entry.id === id);
		messages.push(geminiResult(result ?? { id, text: 'This tool call was not run.', isError: true }));
	}
	for (const result of given) if (!pending.includes(result.id)) messages.push(geminiResult(result));
	if (typeof input === 'string' || Array.isArray(input)) messages.push(userMessage(input));
	return messages;
}

export function toolCall(call: GeminiCall): ToolCall {
	try {
		const input = JSON.parse(call.function.arguments || '{}');
		if (input && typeof input === 'object' && !Array.isArray(input)) return { id: call.id, name: call.function.name, input };
	} catch {}
	return { id: call.id, name: call.function.name, input: {}, invalid: 'The arguments were not a JSON object.' };
}

export async function* converseGemini(request: ConverseRequest): AsyncGenerator<ConverseEvent> {
	const model = geminiModel();
	const messages = prepare(request.history, model, request.input);
	const body = {
		messages: [{ role: 'system', content: request.system }, ...messages],
		...(request.tools.length
			? {
					tools: request.tools.map((tool) => ({
						type: 'function',
						function: { name: tool.name, description: tool.description, parameters: tool.input_schema }
					}))
				}
			: {}),
		...settings(request)
	};
	const source = stream(request.label, body, request);
	let next = await source.next();
	while (!next.done) {
		yield { type: 'text', delta: next.value };
		next = await source.next();
	}
	const answer = next.value;
	const stop: Stop =
		answer.finish === 'content_filter' ? 'refused' : answer.finish === 'length' ? 'cut_off' : answer.calls.length ? 'tool_calls' : 'end';
	const calls = stop === 'tool_calls' ? answer.calls.map(toolCall) : [];
	if (stop === 'end' || stop === 'tool_calls')
		messages.push({
			role: 'assistant',
			content: answer.text || null,
			...(answer.calls.length ? { tool_calls: answer.calls } : {}),
			...(answer.extra ? { extra_content: answer.extra } : {})
		});
	for (const call of calls) yield { type: 'tool', call };
	yield { type: 'done', stop, text: answer.text, calls, history: { vendor: 'gemini', model, messages } };
}
