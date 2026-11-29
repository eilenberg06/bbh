// The Gemini side against a stand-in that speaks the OpenAI-compatible wire format as gemini-4-neon
// sent it in the cloud session (tool calls whole and without `index`, signatures on the first call
// and on the last chunk of a text answer, errors as a list).
import { createServer } from 'node:http';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { standIn, type StandIn } from './standin.ts';

const env = vi.hoisted(() => ({ GEMINI_API_KEY: 'test' as string | undefined, ANTHROPIC_API_KEY: undefined as string | undefined }));
vi.mock('$app/env/private', () => ({
	get GEMINI_API_KEY() {
		return env.GEMINI_API_KEY;
	},
	get ANTHROPIC_API_KEY() {
		return env.ANTHROPIC_API_KEY;
	},
	GEMINI_MODEL: undefined
}));

const { ask, askJson, converse, describeError, llmAvailable, LlmError, modelName, provider } = await import('./index.ts');
type ConverseEvent = import('./types.ts').ConverseEvent;
type Done = Extract<ConverseEvent, { type: 'done' }>;

let server: StandIn;
beforeAll(async () => {
	server = await standIn();
	process.env.GEMINI_BASE_URL = `${server.url}/v1beta/openai/`;
});
afterAll(() => server.close());
beforeEach(() => {
	server.seen.length = 0;
	env.GEMINI_API_KEY = 'test';
	env.ANTHROPIC_API_KEY = undefined;
});

const usage = { completion_tokens: 5, prompt_tokens: 10, total_tokens: 17, prompt_tokens_details: { cached_tokens: 3 } };
const chunk = (delta: Record<string, unknown>, finish?: string) => ({
	choices: [{ delta: { role: 'assistant', ...delta }, index: 0, ...(finish ? { finish_reason: finish } : {}) }],
	model: 'gemini-4-neon',
	object: 'chat.completion.chunk',
	usage
});
const signature = (value: string) => ({ google: { thought_signature: value } });
const call = (id: string, name: string, args: unknown, sig?: string) => ({
	...(sig ? { extra_content: signature(sig) } : {}),
	function: { arguments: JSON.stringify(args), name },
	id,
	type: 'function'
});

async function collect(source: AsyncGenerator<ConverseEvent>) {
	const events: ConverseEvent[] = [];
	for await (const event of source) events.push(event);
	return { events, done: events.at(-1) as Done };
}

const TOOLS = [
	{
		name: 'get_weather',
		description: 'Weather for a city',
		input_schema: { type: 'object', properties: { city: { type: 'string' } }, required: ['city'], additionalProperties: false }
	}
];

describe('which model answers', () => {
	it('prefers Gemini, then Claude, else none', () => {
		env.ANTHROPIC_API_KEY = 'a';
		expect(provider()).toBe('gemini');
		expect(modelName()).toBe('gemini-4-neon');
		env.GEMINI_API_KEY = '';
		expect(provider()).toBe('claude');
		expect(modelName()).toBe('claude-opus-5-5');
		env.ANTHROPIC_API_KEY = '  ';
		expect(provider()).toBe(null);
		expect(llmAvailable()).toBe(false);
	});

	it('says so plainly without a key, for every call', async () => {
		env.GEMINI_API_KEY = undefined;
		await expect(ask({ label: 't', content: 'hi' })).rejects.toMatchObject({ kind: 'unavailable' });
		await expect(askJson({ label: 't', content: 'hi', schema: {} })).rejects.toThrow(/no model key/);
		await expect(collect(converse({ label: 't', system: 's', tools: [], input: 'hi' }))).rejects.toBeInstanceOf(LlmError);
		expect(server.seen).toHaveLength(0);
	});
});

describe('ask', () => {
	it('sends the system prompt, text, a picture and the effort, and joins the streamed answer', async () => {
		const log = vi.spyOn(console, 'log').mockImplementation(() => {});
		server.script({ events: [chunk({ content: 'A blue ' }), chunk({ content: 'triangle.' }), chunk({ extra_content: signature('S') }, 'stop')] });
		let started = 0;
		const text = await ask({
			label: 'picture',
			system: 'Be brief.',
			content: [{ type: 'image', mediaType: 'image/png', data: 'AAAA' }, { type: 'text', text: 'What is it?', cache: true }],
			effort: 'medium',
			maxTokens: 64000,
			onStart: () => started++
		});
		expect(text).toBe('A blue triangle.');
		expect(started).toBe(1);
		const { path, headers, body } = server.seen[0];
		expect(path).toBe('/v1beta/openai/chat/completions');
		expect(headers.authorization).toBe('Bearer test');
		expect(body).toEqual({
			model: 'gemini-4-neon',
			stream: true,
			stream_options: { include_usage: true },
			reasoning_effort: 'medium',
			max_completion_tokens: 64000,
			messages: [
				{ role: 'system', content: 'Be brief.' },
				{
					role: 'user',
					content: [
						{ type: 'image_url', image_url: { url: 'data:image/png;base64,AAAA' } },
						{ type: 'text', text: 'What is it?' }
					]
				}
			]
		});
		expect(log).toHaveBeenCalledWith('[gemini] picture: cache read 3, uncached 7, output 5, thinking 2');
		log.mockRestore();
	});

	it('sends plain text as a string and leaves out what was not asked for', async () => {
		server.script({ events: [chunk({ content: 'ok' }, 'stop')] });
		expect(await ask({ label: 't', content: 'hi' })).toBe('ok');
		expect(server.seen[0].body.messages).toEqual([{ role: 'user', content: 'hi' }]);
		expect(server.seen[0].body).not.toHaveProperty('reasoning_effort');
		expect(server.seen[0].body).not.toHaveProperty('max_completion_tokens');
	});

	it('tells a refusal and a cut-off answer apart', async () => {
		server.script({ events: [chunk({}, 'content_filter')] }, { events: [chunk({ content: 'Once upon' }, 'length')] });
		await expect(ask({ label: 't', content: 'x' })).rejects.toMatchObject({ kind: 'refused', message: 'Gemini declined to answer' });
		await expect(ask({ label: 't', content: 'x' })).rejects.toMatchObject({ kind: 'cut_off' });
	});
});

describe('askJson', () => {
	const schema = { type: 'object', properties: { clean: { type: 'boolean' } }, required: ['clean'], additionalProperties: false };

	it('asks for the schema and answers the parsed object', async () => {
		server.script({ events: [chunk({ content: '{"clean":' }), chunk({ content: ' true}' }, 'stop')] });
		expect(await askJson({ label: 'review', content: 'Is it clean?', schema, name: 'verdict' })).toEqual({ clean: true });
		expect(server.seen[0].body.response_format).toEqual({ type: 'json_schema', json_schema: { name: 'verdict', schema, strict: true } });
	});

	it('takes off a fence, and says plainly when it is not JSON', async () => {
		server.script({ events: [chunk({ content: '```json\n{"clean":false}\n```' }, 'stop')] }, { events: [chunk({ content: 'Sure! Here' }, 'stop')] });
		expect(await askJson({ label: 't', content: 'x', schema })).toEqual({ clean: false });
		const error = await askJson({ label: 't', content: 'x', schema }).catch((e) => e);
		expect(error).toMatchObject({ kind: 'malformed' });
		expect(describeError(error)).toBe('Gemini did not answer in the expected form');
	});
});

describe('errors', () => {
	it('reads the list Google sends as one sentence', async () => {
		server.script({
			status: 400,
			json: [
				{
					error: {
						code: 400,
						message:
							'Function call is missing a thought_signature in functionCall parts. This is required for tools to work correctly. Please refer to https://aistudio.google.com/docs/thought-signatures for more details.',
						status: 'INVALID_ARGUMENT'
					}
				}
			]
		});
		const error = await ask({ label: 't', content: 'x' }).catch((e) => e);
		expect(describeError(error)).toBe('Gemini 400: Function call is missing a thought_signature in functionCall parts');
	});

	it('names a bad key and a rate limit in plain words', async () => {
		server.script({ status: 401, json: [{ error: { code: 401, message: 'API key not valid.' } }] });
		expect(describeError(await ask({ label: 't', content: 'x' }).catch((e) => e))).toBe('The Gemini API key is missing or invalid');
	});

	it('tries again when the server is busy, then gives up with the reason', async () => {
		server.script({ status: 503, json: [{ error: { code: 503, message: 'The model is overloaded.' } }] }, { events: [chunk({ content: 'fine' }, 'stop')] });
		expect(await ask({ label: 't', content: 'x' })).toBe('fine');
		expect(server.seen).toHaveLength(2);
		server.seen.length = 0;
		server.script(
			{ status: 429, json: [{ error: { code: 429, message: 'Quota.' } }], headers: { 'retry-after': '0' } },
			{ status: 429, json: [{ error: { code: 429, message: 'Quota.' } }] },
			{ status: 429, json: [{ error: { code: 429, message: 'Quota.' } }] }
		);
		const error = await ask({ label: 't', content: 'x' }).catch((e) => e);
		expect(server.seen).toHaveLength(3);
		expect(describeError(error)).toBe('Gemini rate limit reached, try again shortly');
	}, 15_000);

	it('says when Gemini cannot be reached', async () => {
		const before = process.env.GEMINI_BASE_URL;
		// A port that was free a moment ago, so nothing listens there.
		const closed = await standIn();
		await closed.close();
		process.env.GEMINI_BASE_URL = `${closed.url}/`;
		const error = await ask({ label: 't', content: 'x' }).catch((e) => e);
		process.env.GEMINI_BASE_URL = before;
		expect(describeError(error)).toMatch(/^Could not reach Gemini \(ECONNREFUSED\)$/);
	}, 15_000);

	it('gives up after its timeout, before the answer starts or in the middle of it', async () => {
		const before = process.env.GEMINI_BASE_URL;
		// One request is never answered; the other starts streaming and then stalls.
		const sockets = new Set<import('node:net').Socket>();
		const silent = createServer((request, response) => {
			if (request.url?.includes('stall')) {
				response.writeHead(200, { 'content-type': 'text/event-stream' });
				response.write(`data: ${JSON.stringify(chunk({ content: 'Logo one is' }))}\n\n`);
			}
		});
		silent.on('connection', (socket) => sockets.add(socket));
		await new Promise<void>((resolve) => silent.listen(0, '127.0.0.1', resolve));
		const { port } = silent.address() as import('node:net').AddressInfo;
		try {
			process.env.GEMINI_BASE_URL = `http://127.0.0.1:${port}/`;
			const started = Date.now();
			const error = await ask({ label: 't', content: 'x', timeout: 300 }).catch((e) => e);
			expect(error).toBeInstanceOf(LlmError);
			expect(error.kind).toBe('timeout');
			expect(describeError(error)).toBe('Gemini did not answer within 1 s');
			expect(Date.now() - started).toBeLessThan(3000);

			process.env.GEMINI_BASE_URL = `http://127.0.0.1:${port}/stall/`;
			const stalled = await collect(converse({ label: 't', system: 's', tools: [], input: 'x', timeout: 300 })).catch((e) => e);
			expect(stalled.kind).toBe('timeout');
			// A caller's own cancel still reads as a cancel, not a timeout.
			const controller = new AbortController();
			setTimeout(() => controller.abort(), 100);
			const cancelled = await ask({ label: 't', content: 'x', timeout: 5000, signal: controller.signal }).catch((e) => e);
			expect(describeError(cancelled)).toBe('The request was cancelled');
		} finally {
			process.env.GEMINI_BASE_URL = before;
			for (const socket of sockets) socket.destroy();
			await new Promise((resolve) => silent.close(resolve));
		}
	});

	it('stops at once when cancelled', async () => {
		const controller = new AbortController();
		controller.abort();
		const error = await ask({ label: 't', content: 'x', signal: controller.signal }).catch((e) => e);
		expect(describeError(error)).toBe('The request was cancelled');
	});
});

describe('converse', () => {
	it('keeps the thought signatures through a two-step tool conversation', async () => {
		server.script({
			events: [
				chunk({ content: 'Let me check.' }),
				chunk({ tool_calls: [call('c1', 'get_weather', { city: 'Paris' }, 'SIG-A')] }),
				chunk({ tool_calls: [call('c2', 'get_weather', { city: 'London' })] }),
				chunk({}, 'stop')
			]
		});
		const first = await collect(converse({ label: 'chat', system: 'You help.', tools: TOOLS, input: 'Weather in Paris and London?', effort: 'low' }));
		expect(first.events.filter((event) => event.type === 'text')).toEqual([{ type: 'text', delta: 'Let me check.' }]);
		expect(first.events.filter((event) => event.type === 'tool').map((event) => event.type === 'tool' && event.call)).toEqual([
			{ id: 'c1', name: 'get_weather', input: { city: 'Paris' } },
			{ id: 'c2', name: 'get_weather', input: { city: 'London' } }
		]);
		expect(first.done.stop).toBe('tool_calls');
		expect(server.seen[0].body.tools).toEqual([
			{ type: 'function', function: { name: 'get_weather', description: 'Weather for a city', parameters: TOOLS[0].input_schema } }
		]);
		expect(server.seen[0].body.messages[0]).toEqual({ role: 'system', content: 'You help.' });
		expect(first.done.history.vendor).toBe('gemini');
		expect(first.done.history.messages).toEqual([
			{ role: 'user', content: 'Weather in Paris and London?' },
			{
				role: 'assistant',
				content: 'Let me check.',
				tool_calls: [
					{ id: 'c1', type: 'function', function: { name: 'get_weather', arguments: '{"city":"Paris"}' }, extra_content: signature('SIG-A') },
					{ id: 'c2', type: 'function', function: { name: 'get_weather', arguments: '{"city":"London"}' } }
				]
			}
		]);

		// The caller answers one call; the other is closed off, in the order of the calls.
		const stored = JSON.parse(JSON.stringify(first.done.history));
		server.script({ events: [chunk({ content: 'Rain in Paris.' }), chunk({ extra_content: signature('SIG-B') }, 'stop')] });
		const second = await collect(
			converse({ label: 'chat', system: 'You help.', tools: TOOLS, history: stored, input: { results: [{ id: 'c1', text: 'rain, 12 C' }] } })
		);
		expect(server.seen[1].body.messages.slice(1)).toEqual([
			...first.done.history.messages,
			{ role: 'tool', tool_call_id: 'c1', content: 'rain, 12 C' },
			{ role: 'tool', tool_call_id: 'c2', content: 'Error: This tool call was not run.' }
		]);
		expect(second.done).toMatchObject({ stop: 'end', text: 'Rain in Paris.', calls: [] });
		expect(second.done.history.messages.at(-1)).toEqual({ role: 'assistant', content: 'Rain in Paris.', extra_content: signature('SIG-B') });

		server.script({ events: [chunk({ content: 'Bye.' }, 'stop')] });
		await collect(converse({ label: 'chat', system: 'You help.', tools: TOOLS, history: second.done.history, input: 'Thanks' }));
		const sent = JSON.stringify(server.seen[2].body.messages);
		expect(sent).toContain('SIG-A');
		expect(sent).toContain('SIG-B');
	});

	it('puts together calls streamed the OpenAI way, by index and in pieces', async () => {
		server.script({
			events: [
				chunk({ tool_calls: [{ index: 0, id: 'x1', type: 'function', function: { name: 'get_weather', arguments: '{"ci' } }] }),
				chunk({ tool_calls: [{ index: 1, id: 'x2', type: 'function', function: { name: 'get_weather', arguments: '' } }] }),
				chunk({ tool_calls: [{ index: 0, function: { arguments: 'ty":"Rome"}' } }] }),
				chunk({ tool_calls: [{ index: 1, function: { arguments: '{"city":"Oslo"}' } }] }),
				chunk({}, 'tool_calls')
			]
		});
		const { done } = await collect(converse({ label: 't', system: 's', tools: TOOLS, input: 'go' }));
		expect(done.calls).toEqual([
			{ id: 'x1', name: 'get_weather', input: { city: 'Rome' } },
			{ id: 'x2', name: 'get_weather', input: { city: 'Oslo' } }
		]);
	});

	it('marks arguments it cannot read instead of guessing', async () => {
		server.script({ events: [chunk({ tool_calls: [call('b1', 'get_weather', 'x', 'S')].map((c) => ({ ...c, function: { ...c.function, arguments: '{"city":' } })) }, 'stop')] });
		const { done } = await collect(converse({ label: 't', system: 's', tools: TOOLS, input: 'go' }));
		expect(done.calls[0]).toMatchObject({ id: 'b1', input: {}, invalid: 'The arguments were not a JSON object.' });
	});

	it('keeps the input but not a refused answer, and a failed request changes nothing', async () => {
		server.script({ events: [chunk({ content: 'I' }, 'content_filter')] });
		const { done } = await collect(converse({ label: 't', system: 's', tools: [], input: 'something' }));
		expect(done.stop).toBe('refused');
		expect(done.history.messages).toEqual([{ role: 'user', content: 'something' }]);
		expect(server.seen[0].body).not.toHaveProperty('tools');

		server.script({ status: 400, json: [{ error: { code: 400, message: 'Bad.' } }] });
		const history = { vendor: 'gemini' as const, model: 'gemini-4-neon', messages: [{ role: 'user', content: 'a' }] };
		await expect(collect(converse({ label: 't', system: 's', tools: [], history, input: 'b' }))).rejects.toThrow('Gemini 400: Bad');
		expect(history.messages).toHaveLength(1);
	});

	it('carries a Claude conversation over, with a stand-in signature for its calls', async () => {
		const history = {
			vendor: 'claude' as const,
			model: 'claude-opus-5-5',
			messages: [
				{ role: 'user', content: 'Weather?' },
				{
					role: 'assistant',
					content: [
						{ type: 'thinking', thinking: '', signature: 'claude-sig' },
						{ type: 'text', text: 'Checking.' },
						{ type: 'tool_use', id: 'toolu_1', name: 'get_weather', input: { city: 'Bern' } }
					]
				},
				{ role: 'user', content: [{ type: 'tool_result', tool_use_id: 'toolu_1', content: 'snow', is_error: false }] },
				{ role: 'assistant', content: [{ type: 'text', text: 'Snow in Bern.' }] }
			]
		};
		server.script({ events: [chunk({ content: 'Yes.' }, 'stop')] });
		await collect(converse({ label: 't', system: 's', tools: TOOLS, history, input: 'Sure?' }));
		expect(server.seen[0].body.messages.slice(1)).toEqual([
			{ role: 'user', content: [{ type: 'text', text: 'Weather?' }] },
			{
				role: 'assistant',
				content: 'Checking.',
				tool_calls: [
					{
						id: 'toolu_1',
						type: 'function',
						function: { name: 'get_weather', arguments: '{"city":"Bern"}' },
						extra_content: signature('skip_thought_signature_validator')
					}
				]
			},
			{ role: 'tool', tool_call_id: 'toolu_1', content: 'snow' },
			{ role: 'assistant', content: 'Snow in Bern.' },
			{ role: 'user', content: 'Sure?' }
		]);
		expect(JSON.stringify(server.seen[0].body)).not.toContain('claude-sig');
	});
});
