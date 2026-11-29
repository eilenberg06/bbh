// The voice agent's turn through the model layer, against stand-ins for both vendors: a tool call
// spoken alongside is answered without a second model call, its result reaches the next turn (not
// "not run"), a silent tool call gets a second round, and the history round-trips as plain JSON,
// as the page keeps it.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { standIn, type StandIn } from './llm/standin.ts';

const env = vi.hoisted(() => ({ GEMINI_API_KEY: 'test' as string | undefined, ANTHROPIC_API_KEY: undefined as string | undefined }));
vi.mock('$app/env/private', () => ({
	get GEMINI_API_KEY() {
		return env.GEMINI_API_KEY;
	},
	get ANTHROPIC_API_KEY() {
		return env.ANTHROPIC_API_KEY;
	},
	GEMINI_MODEL: undefined,
	GRADIUM_API_KEY: undefined,
	ESPRESSO_API_KEY: undefined,
	DATA_DIR: undefined,
	MCP_KEY: undefined
}));

const { chat, historyFrom, ON_IT, SAY_AGAIN } = await import('./brain.ts');

let server: StandIn;
beforeAll(async () => {
	server = await standIn();
	process.env.GEMINI_BASE_URL = `${server.url}/v1beta/openai/`;
	process.env.ANTHROPIC_BASE_URL = server.url;
	vi.spyOn(console, 'log').mockImplementation(() => {});
});
afterAll(() => server.close());
beforeEach(() => {
	server.seen.length = 0;
	env.GEMINI_API_KEY = 'test';
	env.ANTHROPIC_API_KEY = undefined;
});

const screen = () => ({ count: 0, ready: [], built: [] });
/** What the page does with the history: JSON out, JSON back. */
const page = (value: unknown) => JSON.parse(JSON.stringify(value));

const IDEAS = { ideas: [{ subject: 'a fox', pitch: 'quick', stylised: true }] };

describe('Gemini', () => {
	const usage = { completion_tokens: 5, prompt_tokens: 10, total_tokens: 17 };
	const chunk = (delta: Record<string, unknown>, finish?: string) => ({
		choices: [{ delta: { role: 'assistant', ...delta }, index: 0, ...(finish ? { finish_reason: finish } : {}) }],
		usage
	});
	const call = (id: string, name: string, args: unknown) => ({
		extra_content: { google: { thought_signature: 'SIG' } },
		function: { arguments: JSON.stringify(args), name },
		id,
		type: 'function'
	});

	it('answers a spoken tool call at once and hands its result to the next turn', async () => {
		server.script({
			events: [chunk({ content: 'Three ideas on screen. Which one?' }), chunk({ tool_calls: [call('c1', 'show_ideas', IDEAS)] }, 'stop')]
		});
		const first = await chat('A fox for Foxly', undefined, screen());
		expect(server.seen).toHaveLength(1);
		expect(first.reply).toBe('Three ideas on screen. Which one?');
		expect(first.actions).toEqual([{ type: 'ideas', ideas: IDEAS.ideas }]);
		const body = server.seen[0].body;
		expect(body.reasoning_effort).toBe('low');
		expect(body.tools.map((tool: { function: { name: string } }) => tool.function.name)).toContain('show_ideas');
		expect(first.history?.vendor).toBe('gemini');

		server.script({ events: [chunk({ content: 'Drawing it.' }, 'stop')] });
		const second = await chat('The first', page(first.history), screen());
		expect(second.reply).toBe('Drawing it.');
		const messages = server.seen[1].body.messages;
		expect(messages.slice(-3)).toEqual([
			expect.objectContaining({ role: 'assistant', tool_calls: [expect.objectContaining({ id: 'c1', extra_content: { google: { thought_signature: 'SIG' } } })] }),
			{ role: 'tool', tool_call_id: 'c1', content: 'Shown on screen as ideas 1 to 1.' },
			{ role: 'user', content: 'The first' }
		]);
		// The system prompt and tools are the same on both turns.
		expect(server.seen[1].body.messages[0]).toEqual(server.seen[0].body.messages[0]);
		expect(server.seen[1].body.tools).toEqual(server.seen[0].body.tools);
	});

	it('takes a second round when the model called a tool without a word', async () => {
		server.script(
			{ events: [chunk({ tool_calls: [call('c1', 'draw_logo', { name: 'Foxly', subject: 'a fox', stylised: false })] }, 'stop')] },
			{ events: [chunk({ content: 'Drawing logo one.' }, 'stop')] }
		);
		const turn = await chat('Draw it', undefined, screen());
		expect(server.seen).toHaveLength(2);
		expect(turn.reply).toBe('Drawing logo one.');
		expect(turn.actions).toEqual([{ type: 'draw', logo: 1, name: 'Foxly', subject: 'a fox', stylised: false }]);
		expect(server.seen[1].body.messages.at(-1)).toEqual({ role: 'tool', tool_call_id: 'c1', content: 'Drawing started as logo 1.' });
	});

	it('runs a call the model repeated in one answer only once', async () => {
		const draw = { name: 'Foxly', subject: 'a fox', stylised: false };
		server.script({
			events: [
				chunk({ content: 'Drawing it.' }),
				chunk({ tool_calls: [call('c1', 'draw_logo', draw)] }),
				chunk({ tool_calls: [{ ...call('c2', 'draw_logo', { stylised: false, subject: 'a fox', name: 'Foxly' }), extra_content: undefined }] }, 'stop')
			]
		});
		const turn = await chat('Draw it', undefined, screen());
		expect(turn.actions).toEqual([{ type: 'draw', logo: 1, ...draw }]);
		expect((turn.history?.messages ?? []).slice(-2)).toEqual([
			{ role: 'tool', tool_call_id: 'c1', content: 'Drawing started as logo 1.' },
			{ role: 'tool', tool_call_id: 'c2', content: 'Same as the call before it; done once.' }
		]);
	});

	it('answers a tool call it cannot read with an error, and an unknown tool too', async () => {
		server.script({
			events: [
				chunk({ content: 'Hm.' }),
				chunk({ tool_calls: [{ id: 'c1', type: 'function', function: { name: 'show_ideas', arguments: '{oops' } }] }, 'stop')
			]
		});
		// The model gets the error and a round to put it right; what it said beside the failed call is not spoken.
		server.script({ events: [chunk({ content: 'Sorry, one moment.' }, 'stop')] });
		const turn = await chat('Hi', undefined, screen());
		expect(turn.actions).toEqual([]);
		expect(turn.reply).toBe('Sorry, one moment.');
		expect(server.seen[1].body.messages.at(-1)).toEqual({ role: 'tool', tool_call_id: 'c1', content: 'Error: The arguments were not a JSON object.' });
	});

	it('gives a call that failed beside spoken words a round to put it right', async () => {
		// animate_logo for a logo that is not on screen is refused by the tool.
		server.script(
			{ events: [chunk({ content: 'Building A now.' }), chunk({ tool_calls: [call('c1', 'animate_logo', { logo: 3, options: [{ label: 'A', motion: 'spin' }] })] }, 'stop')] },
			{ events: [chunk({ content: 'Logo three is not ready yet.' }, 'stop')] }
		);
		const turn = await chat('Animate logo three', undefined, screen());
		expect(turn.actions).toEqual([]);
		expect(turn.reply).toBe('Logo three is not ready yet.');
		expect(server.seen).toHaveLength(2);
	});

	it('never stays silent: an empty or cut-off answer asks again', async () => {
		server.script({ events: [chunk({ content: '' }, 'stop')] });
		expect((await chat('Hi', undefined, screen())).reply).toBe(SAY_AGAIN);
		server.script({ events: [chunk({ content: 'Logo one is a fox wi' }, 'length')] });
		const cut = await chat('Hi', undefined, screen());
		expect(cut.reply).toBe(SAY_AGAIN);
		expect(cut.history?.messages.at(-1)).toEqual({ role: 'user', content: 'Hi' });
	});

	it('keeps what the tools did when the round after a silent call fails', async () => {
		server.script(
			{ events: [chunk({ tool_calls: [call('c1', 'show_ideas', IDEAS)] }, 'stop')] },
			{ status: 400, json: [{ error: { code: 400, message: 'Bad request.' } }] }
		);
		const turn = await chat('A fox', undefined, screen());
		expect(turn.actions).toEqual([{ type: 'ideas', ideas: IDEAS.ideas }]);
		expect(turn.reply).toBe(ON_IT);
		expect(turn.history?.messages.at(-1)).toEqual({ role: 'tool', tool_call_id: 'c1', content: 'Shown on screen as ideas 1 to 1.' });
	});

	it('fails a first round that fails, so the page keeps its history', async () => {
		server.script({ status: 400, json: [{ error: { code: 400, message: 'Bad request.' } }] });
		await expect(chat('Hi', undefined, screen())).rejects.toThrow('Gemini 400: Bad request');
	});
});

describe('Claude, with only an Anthropic key', () => {
	beforeEach(() => {
		env.GEMINI_API_KEY = undefined;
		env.ANTHROPIC_API_KEY = 'test';
	});

	type Block = { type: 'text'; text: string } | { type: 'tool_use'; id: string; name: string; input: unknown };
	function message(blocks: Block[], stop_reason: string) {
		const events: { event: string; data: unknown }[] = [
			{
				event: 'message_start',
				data: {
					type: 'message_start',
					message: { id: 'm', type: 'message', role: 'assistant', model: 'claude-opus-5-5', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } }
				}
			}
		];
		blocks.forEach((block, index) => {
			const start = block.type === 'text' ? { type: 'text', text: '' } : { type: 'tool_use', id: block.id, name: block.name, input: {} };
			events.push({ event: 'content_block_start', data: { type: 'content_block_start', index, content_block: start } });
			const delta = block.type === 'text' ? { type: 'text_delta', text: block.text } : { type: 'input_json_delta', partial_json: JSON.stringify(block.input) };
			events.push({ event: 'content_block_delta', data: { type: 'content_block_delta', index, delta } });
			events.push({ event: 'content_block_stop', data: { type: 'content_block_stop', index } });
		});
		events.push(
			{ event: 'message_delta', data: { type: 'message_delta', delta: { stop_reason, stop_sequence: null }, usage: { output_tokens: 3 } } },
			{ event: 'message_stop', data: { type: 'message_stop' } }
		);
		return { events };
	}

	it('keeps effort, strict tools, cache points and fallback, and the tool result reaches the next turn', async () => {
		server.script(message([{ type: 'text', text: 'On screen.' }, { type: 'tool_use', id: 't1', name: 'show_ideas', input: IDEAS }], 'tool_use'));
		const first = await chat('A fox', undefined, screen());
		expect(first.reply).toBe('On screen.');
		const body = server.seen[0].body;
		expect(body.output_config).toEqual({ effort: 'low' });
		expect(body.cache_control).toEqual({ type: 'ephemeral' });
		expect(body.system[0].cache_control).toEqual({ type: 'ephemeral' });
		expect(body.fallbacks).toBe('default');
		expect(body.tools.every((tool: { strict?: boolean }) => tool.strict)).toBe(true);

		server.script(message([{ type: 'text', text: 'Nice.' }], 'end_turn'));
		await chat('The first', page(first.history), screen());
		const messages = server.seen[1].body.messages;
		expect(messages.slice(-2)).toEqual([
			{ role: 'user', content: [{ type: 'tool_result', tool_use_id: 't1', content: 'Shown on screen as ideas 1 to 1.', is_error: false }] },
			{ role: 'user', content: [{ type: 'text', text: 'The first' }] }
		]);
	});

	it('puts a failed call right in a second round, asks again after a cut-off, and says a refusal', async () => {
		server.script(
			message([{ type: 'text', text: 'Approved.' }, { type: 'tool_use', id: 't1', name: 'approve_animation', input: { logo: 1, label: 'B' } }], 'tool_use'),
			message([{ type: 'text', text: 'Logo one is not ready yet.' }], 'end_turn')
		);
		const fixed = await chat('B is final', undefined, screen());
		expect(fixed.reply).toBe('Logo one is not ready yet.');
		expect(server.seen[1].body.messages.at(-1).content[0]).toEqual({ type: 'tool_result', tool_use_id: 't1', content: 'Logo 1 is not on screen yet.', is_error: true });

		server.script(message([{ type: 'text', text: 'Logo one is a fo' }], 'max_tokens'));
		expect((await chat('Hi', undefined, screen())).reply).toBe(SAY_AGAIN);
		server.script(message([], 'refusal'));
		expect((await chat('Hi', undefined, screen())).reply).toBe('Sorry, I cannot help with that.');
	});

	it('reads a history the page kept from before the model layer (a list of Claude messages)', async () => {
		const old = [
			{ role: 'user', content: 'Hello' },
			{ role: 'assistant', content: [{ type: 'text', text: 'Existing or fresh?' }] }
		];
		expect(historyFrom(old)).toEqual({ vendor: 'claude', model: 'claude-opus-5-5', messages: old });
		server.script(message([{ type: 'text', text: 'Name?' }], 'end_turn'));
		const turn = await chat('Fresh', old, screen());
		expect(turn.reply).toBe('Name?');
		expect(server.seen[0].body.messages.slice(0, 2)).toEqual(old);
	});
});

describe('historyFrom', () => {
	it('starts over for anything that is not a history', () => {
		expect(historyFrom(undefined)).toBe(null);
		expect(historyFrom([])).toBe(null);
		expect(historyFrom({ vendor: 'other', model: 'x', messages: [] })).toBe(null);
		expect(historyFrom('text')).toBe(null);
		const kept = { vendor: 'gemini', model: 'gemini-4-neon', messages: [{ role: 'user', content: 'hi' }] };
		expect(historyFrom(kept)).toEqual(kept);
	});
});
