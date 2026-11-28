// The Claude side against a stand-in that speaks the Messages API's streamed wire format: the
// request keeps what the app's calls send today (fallback, effort, structured output, cache points,
// strict tools), and thinking blocks survive in the history.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { standIn, type StandIn } from './standin.ts';

vi.mock('$app/env/private', () => ({ GEMINI_API_KEY: undefined, GEMINI_MODEL: undefined, ANTHROPIC_API_KEY: 'test' }));

const { ask, askJson, converse, describeError, provider } = await import('./index.ts');
type ConverseEvent = import('./types.ts').ConverseEvent;
type Done = Extract<ConverseEvent, { type: 'done' }>;

let server: StandIn;
beforeAll(async () => {
	server = await standIn();
	process.env.ANTHROPIC_BASE_URL = server.url;
});
afterAll(() => server.close());
beforeEach(() => void (server.seen.length = 0));

type Block =
	| { type: 'text'; text: string }
	| { type: 'thinking'; signature: string }
	| { type: 'tool_use'; id: string; name: string; input: unknown };

/** The events of one streamed message, as the API sends them. */
function message(blocks: Block[], stop_reason: string) {
	const events: { event: string; data: unknown }[] = [
		{
			event: 'message_start',
			data: {
				type: 'message_start',
				message: {
					id: 'msg_1',
					type: 'message',
					role: 'assistant',
					model: 'claude-opus-5-5',
					content: [],
					stop_reason: null,
					stop_sequence: null,
					usage: { input_tokens: 12, output_tokens: 1, cache_read_input_tokens: 900, cache_creation_input_tokens: 40 }
				}
			}
		}
	];
	blocks.forEach((block, index) => {
		const start =
			block.type === 'text'
				? { type: 'text', text: '' }
				: block.type === 'thinking'
					? { type: 'thinking', thinking: '', signature: '' }
					: { type: 'tool_use', id: block.id, name: block.name, input: {} };
		events.push({ event: 'content_block_start', data: { type: 'content_block_start', index, content_block: start } });
		const deltas =
			block.type === 'text'
				? block.text.split(/(?<= )/).map((text) => ({ type: 'text_delta', text }))
				: block.type === 'thinking'
					? [{ type: 'signature_delta', signature: block.signature }]
					: [{ type: 'input_json_delta', partial_json: JSON.stringify(block.input) }];
		for (const delta of deltas) events.push({ event: 'content_block_delta', data: { type: 'content_block_delta', index, delta } });
		events.push({ event: 'content_block_stop', data: { type: 'content_block_stop', index } });
	});
	events.push(
		{ event: 'message_delta', data: { type: 'message_delta', delta: { stop_reason, stop_sequence: null }, usage: { output_tokens: 30 } } },
		{ event: 'message_stop', data: { type: 'message_stop' } }
	);
	return { events };
}

async function collect(source: AsyncGenerator<ConverseEvent>) {
	const events: ConverseEvent[] = [];
	for await (const event of source) events.push(event);
	return { events, done: events.at(-1) as Done };
}

const schema = { type: 'object', properties: { clean: { type: 'boolean' } }, required: ['clean'], additionalProperties: false };
const TOOLS = [
	{
		name: 'get_weather',
		description: 'Weather for a city',
		input_schema: { type: 'object', properties: { city: { type: 'string' } }, required: ['city'], additionalProperties: false },
		strict: true
	},
	{ name: 'get_brand', description: 'The brand', input_schema: { type: 'object', properties: {}, required: [], additionalProperties: false } }
];

describe('Claude, when only an Anthropic key is set', () => {
	it('is the one that answers', () => expect(provider()).toBe('claude'));

	it('asks with the fallback, the effort and a picture, and logs usage as before', async () => {
		const log = vi.spyOn(console, 'log').mockImplementation(() => {});
		server.script(message([{ type: 'thinking', signature: 'th' }, { type: 'text', text: '<svg>a</svg>' }], 'end_turn'));
		let started = 0;
		const text = await ask({
			label: 'animate',
			content: [
				{ type: 'image', mediaType: 'image/png', data: 'AAAA' },
				{ type: 'text', text: 'Rules' },
				{ type: 'text', text: 'Source', cache: true },
				{ type: 'text', text: 'Task' }
			],
			effort: 'medium',
			maxTokens: 64000,
			onStart: () => started++
		});
		expect(text).toBe('<svg>a</svg>');
		expect(started).toBe(1);
		const { path, headers, body } = server.seen[0];
		expect(path).toBe('/v1/messages');
		expect(headers['anthropic-beta']).toContain('server-side-fallback-2026-07-01');
		expect(body).toMatchObject({ model: 'claude-opus-5-5', max_tokens: 64000, stream: true, fallbacks: 'default', output_config: { effort: 'medium' } });
		expect(body).not.toHaveProperty('system');
		expect(body.messages).toEqual([
			{
				role: 'user',
				content: [
					{ type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'AAAA' } },
					{ type: 'text', text: 'Rules' },
					{ type: 'text', text: 'Source', cache_control: { type: 'ephemeral' } },
					{ type: 'text', text: 'Task' }
				]
			}
		]);
		expect(log).toHaveBeenCalledWith('[claude] animate: cache read 900, cache written 40, uncached 12, output 30');
		log.mockRestore();
	});

	it('sends a plain prompt as a string, with 16,000 tokens when no limit is given', async () => {
		server.script(message([{ type: 'text', text: 'ok' }], 'end_turn'));
		await ask({ label: 'design', system: 'S', content: 'Design a mark.' });
		expect(server.seen[0].body).toMatchObject({ max_tokens: 16000, system: 'S', messages: [{ role: 'user', content: 'Design a mark.' }] });
		expect(server.seen[0].body).not.toHaveProperty('output_config');
	});

	it('asks for structured output through output_config.format', async () => {
		server.script(message([{ type: 'text', text: '{"clean": true}' }], 'end_turn'));
		expect(await askJson({ label: 'review', content: 'Clean?', schema, effort: 'low' })).toEqual({ clean: true });
		expect(server.seen[0].body.output_config).toEqual({ effort: 'low', format: { type: 'json_schema', schema } });
	});

	it('tells a refusal, a cut-off and a malformed answer apart', async () => {
		server.script(message([], 'refusal'), message([{ type: 'text', text: '{"cle' }], 'max_tokens'), message([{ type: 'text', text: 'no' }], 'end_turn'));
		await expect(askJson({ label: 't', content: 'x', schema })).rejects.toMatchObject({ kind: 'refused', message: 'Claude declined to answer' });
		await expect(askJson({ label: 't', content: 'x', schema })).rejects.toMatchObject({ kind: 'cut_off', message: "Claude's answer was cut off" });
		await expect(askJson({ label: 't', content: 'x', schema })).rejects.toMatchObject({ kind: 'malformed', message: 'Claude did not answer in the expected form' });
	});

	it('says what went wrong in one sentence', async () => {
		server.script(
			{ status: 401, json: { type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } } },
			{ status: 400, json: { type: 'error', error: { type: 'invalid_request_error', message: 'tools.0: bad schema' } } }
		);
		expect(describeError(await ask({ label: 't', content: 'x' }).catch((e) => e))).toBe('Anthropic API key is missing or invalid');
		expect(describeError(await ask({ label: 't', content: 'x' }).catch((e) => e))).toMatch(/^Anthropic 400: .*tools\.0: bad schema/);
	});
});

describe('a conversation with Claude', () => {
	it('caches tools + system and the history, and hands the thinking blocks back unchanged', async () => {
		server.script(
			message(
				[
					{ type: 'thinking', signature: 'SIG-1' },
					{ type: 'text', text: 'Checking the weather.' },
					{ type: 'tool_use', id: 'toolu_1', name: 'get_weather', input: { city: 'Paris' } },
					{ type: 'tool_use', id: 'toolu_2', name: 'get_brand', input: {} }
				],
				'tool_use'
			)
		);
		const first = await collect(converse({ label: 'chat', system: 'You help.', tools: TOOLS, input: 'Weather?', effort: 'low' }));
		expect(first.events.filter((event) => event.type === 'text').map((event) => event.type === 'text' && event.delta)).toEqual(['Checking ', 'the ', 'weather.']);
		expect(first.done.stop).toBe('tool_calls');
		expect(first.done.calls).toEqual([
			{ id: 'toolu_1', name: 'get_weather', input: { city: 'Paris' } },
			{ id: 'toolu_2', name: 'get_brand', input: {} }
		]);
		const body = server.seen[0].body;
		expect(body.system).toEqual([{ type: 'text', text: 'You help.', cache_control: { type: 'ephemeral' } }]);
		expect(body.cache_control).toEqual({ type: 'ephemeral' });
		expect(body.output_config).toEqual({ effort: 'low' });
		expect(body.fallbacks).toBe('default');
		expect(body.tools).toEqual([
			{ name: 'get_weather', description: 'Weather for a city', input_schema: TOOLS[0].input_schema, strict: true },
			{ name: 'get_brand', description: 'The brand', input_schema: TOOLS[1].input_schema }
		]);
		expect(body.messages).toEqual([{ role: 'user', content: [{ type: 'text', text: 'Weather?' }] }]);

		server.script(message([{ type: 'text', text: 'Rain.' }], 'end_turn'));
		const stored = JSON.parse(JSON.stringify(first.done.history));
		const second = await collect(
			converse({ label: 'chat', system: 'You help.', tools: TOOLS, history: stored, input: { results: [{ id: 'toolu_1', text: 'rain', isError: false }] } })
		);
		const sent = server.seen[1].body.messages;
		expect(sent[1].content[0]).toMatchObject({ type: 'thinking', signature: 'SIG-1' });
		expect(sent[2]).toEqual({
			role: 'user',
			content: [
				{ type: 'tool_result', tool_use_id: 'toolu_1', content: 'rain', is_error: false },
				{ type: 'tool_result', tool_use_id: 'toolu_2', content: 'This tool call was not run.', is_error: true }
			]
		});
		expect(second.done).toMatchObject({ stop: 'end', text: 'Rain.', calls: [] });
		expect(second.done.history.messages).toHaveLength(4);
	});

	it('does not keep a refused answer', async () => {
		server.script(message([{ type: 'text', text: 'I' }], 'refusal'));
		const { done } = await collect(converse({ label: 'chat', system: 's', tools: [], input: 'x' }));
		expect(done.stop).toBe('refused');
		expect(done.history.messages).toEqual([{ role: 'user', content: [{ type: 'text', text: 'x' }] }]);
		expect(server.seen[0].body).not.toHaveProperty('tools');
	});

	it('carries a Gemini conversation over, without its signatures', async () => {
		const history = {
			vendor: 'gemini' as const,
			model: 'gemini-4-neon',
			messages: [
				{ role: 'user', content: 'Weather?' },
				{
					role: 'assistant',
					content: null,
					tool_calls: [
						{
							id: 'call_1',
							type: 'function',
							function: { name: 'get_weather', arguments: '{"city":"Rome"}' },
							extra_content: { google: { thought_signature: 'gem-sig' } }
						}
					]
				},
				{ role: 'tool', tool_call_id: 'call_1', content: 'Error: down' }
			]
		};
		server.script(message([{ type: 'text', text: 'Sorry.' }], 'end_turn'));
		await collect(converse({ label: 'chat', system: 's', tools: TOOLS, history, input: [{ type: 'text', text: 'And now?' }] }));
		expect(server.seen[0].body.messages).toEqual([
			{ role: 'user', content: [{ type: 'text', text: 'Weather?' }] },
			{ role: 'assistant', content: [{ type: 'tool_use', id: 'call_1', name: 'get_weather', input: { city: 'Rome' } }] },
			{ role: 'user', content: [{ type: 'tool_result', tool_use_id: 'call_1', content: 'down', is_error: true }] },
			{ role: 'user', content: [{ type: 'text', text: 'And now?' }] }
		]);
		expect(JSON.stringify(server.seen[0].body)).not.toContain('gem-sig');
	});
});
