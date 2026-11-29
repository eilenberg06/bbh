// The studio's agent against a stand-in Gemini that speaks the wire format gemini-4-neon sends
// (tool calls whole, the thought signature on the first call): a turn with two tool calls streams
// text, tool, tool_result and done, really changes the brand, and is stored with the model's
// history, which goes back unchanged on the next turn.
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { enterBrand } from '#lib/server/brands/test-support.ts';
import type { ChatEvent } from '#lib/studio/chat.ts';
import { standIn, type StandIn } from '../llm/standin.ts';

const env = vi.hoisted(() => ({ GEMINI_API_KEY: 'test' as string | undefined }));
vi.mock('$app/env/private', () => ({
	get GEMINI_API_KEY() {
		return env.GEMINI_API_KEY;
	},
	ANTHROPIC_API_KEY: undefined,
	GEMINI_MODEL: undefined,
	GRADIUM_API_KEY: undefined,
	ESPRESSO_API_KEY: undefined,
	MCP_KEY: undefined,
	DATA_DIR: mkdtempSync(path.join(tmpdir(), 'bbh-studio-brain-'))
}));

const { startTurn, answering } = await import('./brain.ts');
const { loadConversation, forgetConversation } = await import('./history.ts');
const { SYSTEM, TOOLS } = await import('./prompt.ts');
const { loadDraft, deleteDraft } = await import('../draft.ts');

enterBrand(mkdtempSync(path.join(tmpdir(), 'bbh-studio-brain-brand-')));

let server: StandIn;
beforeAll(async () => {
	server = await standIn();
	process.env.GEMINI_BASE_URL = `${server.url}/v1beta/openai/`;
});
afterAll(() => server.close());
beforeEach(async () => {
	server.seen.length = 0;
	env.GEMINI_API_KEY = 'test';
	await forgetConversation();
	await deleteDraft();
});

const chunk = (delta: Record<string, unknown>, finish?: string) => ({
	choices: [{ delta: { role: 'assistant', ...delta }, index: 0, ...(finish ? { finish_reason: finish } : {}) }],
	usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 }
});
const call = (id: string, name: string, args: unknown, signature?: string) => ({
	...(signature ? { extra_content: { google: { thought_signature: signature } } } : {}),
	function: { arguments: JSON.stringify(args), name },
	id,
	type: 'function'
});
const says = (...words: string[]) => ({
	events: [...words.map((content) => chunk({ content })), chunk({ extra_content: { google: { thought_signature: 'end' } } }, 'stop')]
});

async function run(text: string, spoken = false) {
	const turn = startTurn({ text, spoken, origin: 'http://localhost:5173' });
	if (!turn) throw new Error('busy');
	const events: ChatEvent[] = [];
	for await (const event of turn) events.push(event);
	return events;
}

describe('what the agent is given', () => {
	it('has the method and none of the tools meant for outside clients', () => {
		for (const name of ['brand-onboarding', 'existing-brand', 'brand-review', 'fresh-brand', 'brand-colors']) expect(SYSTEM).toContain(`<guide name="${name}">`);
		expect(SYSTEM).not.toContain('<guide name="building-on-brand">');
		const names = TOOLS.map((tool) => tool.name);
		for (const name of ['add_source', 'adopt_brand', 'review_brand', 'apply_fix', 'accept_finding', 'choose', 'draw_logo', 'publish_brand'])
			expect(names).toContain(name);
		for (const name of ['get_preview', 'get_upload_link', 'capture_brand', 'export_claude_design', 'get_design_system', 'get_guide'])
			expect(names).not.toContain(name);
	});
});

describe('a turn', () => {
	it('streams text, tools and their results, changes the brand, and keeps the history', async () => {
		server.script(
			{
				events: [
					chunk({ content: 'Starting it now.' }),
					chunk({
						tool_calls: [
							call('c1', 'start_brand', { name: 'Halde', idea: 'Sauna huts on the lake, booked by the hour.', material: '' }, 'sig-1'),
							call('c2', 'get_brand', {})
						]
					}),
					chunk({}, 'stop')
				]
			},
			says('Halde is started. ', 'What is it for?')
		);
		const events = await run('We are Halde, sauna huts on the lake.');
		expect(events.map((event) => event.type)).toEqual(['text', 'tool', 'tool_result', 'tool', 'tool_result', 'text', 'text', 'done']);
		const results = events.filter((event) => event.type === 'tool_result');
		expect(results.map((event) => event.isError)).toEqual([false, false]);
		expect(events[5]).toEqual({ type: 'text', delta: '\n\nHalde is started. ' });
		expect((await loadDraft())?.name).toBe('Halde');

		// The second request carried the results, each with the "Next:" line, after the call with its signature.
		const second = server.seen[1].body.messages;
		const assistant = second.find((message: { role: string }) => message.role === 'assistant');
		expect(assistant.tool_calls[0].extra_content).toEqual({ google: { thought_signature: 'sig-1' } });
		const tool = second.filter((message: { role: string }) => message.role === 'tool');
		expect(tool.map((message: { tool_call_id: string }) => message.tool_call_id)).toEqual(['c1', 'c2']);
		expect(tool[0].content).toMatch(/Next:/);
		// The person's words come last in the first request, after where the brand stands.
		const first = server.seen[0].body.messages.at(-1).content;
		expect(first.at(-1)).toEqual({ type: 'text', text: 'We are Halde, sauna huts on the lake.' });
		expect(first[0].text).toMatch(/^\[studio\] The brand as it stands now/);

		const stored = await loadConversation();
		expect(stored.messages.map((message) => message.role)).toEqual(['user', 'assistant']);
		expect(stored.messages[1].text).toBe('Starting it now.\n\nHalde is started. What is it for?');
		expect(stored.messages[1].tools?.map((entry) => [entry.name, entry.isError])).toEqual([
			['start_brand', false],
			['get_brand', false]
		]);
		expect(stored.unreported).toBeUndefined();

		// The next turn sends the stored history back as it came, and a spoken turn says so.
		server.script(says('Got it.'));
		await run('For people who want quiet.', true);
		const third = server.seen[2].body.messages;
		expect(third.slice(1, 1 + stored.history!.messages.length)).toEqual(stored.history!.messages);
		const words = third.at(-1).content.map((part: { text: string }) => part.text);
		expect(words.some((text: string) => /said this aloud/.test(text))).toBe(true);
	});

	it('refuses a tool the studio does not offer, and a call it cannot read', async () => {
		server.script(
			{
				events: [
					chunk({ tool_calls: [call('c1', 'get_preview', { step: 'fonts' }, 's')] }),
					chunk({ tool_calls: [{ id: 'c2', type: 'function', function: { name: 'get_brand', arguments: '{not json' } }] }),
					chunk({}, 'stop')
				]
			},
			says('Sorry.')
		);
		const events = await run('Show me the fonts.');
		const results = events.filter((event) => event.type === 'tool_result');
		expect(results.map((event) => event.isError)).toEqual([true, true]);
		expect(results[0].text).toMatch(/no tool "get_preview"/);
		expect(events.at(-1)).toEqual({ type: 'done' });
	});

	it('runs one turn at a time', async () => {
		server.script(says('One.'));
		const first = startTurn({ text: 'Hello', origin: 'http://localhost' })!;
		const next = first.next();
		expect(answering()).toBe(true);
		expect(startTurn({ text: 'Hello again', origin: 'http://localhost' })).toBeNull();
		await next;
		for await (const _ of first);
		expect(answering()).toBe(false);
	});

	it('says what went wrong, and forgets words the model never took in', async () => {
		server.script({ status: 400, json: [{ error: { code: 400, message: 'Bad request. More text.' } }] });
		const events = await run('Hello');
		expect(events.at(-1)).toEqual({ type: 'error', message: 'The assistant could not answer: Gemini 400: Bad request.' });
		expect((await loadConversation()).messages).toEqual([]);
		expect(answering()).toBe(false);
	});

	it('tells the model next time about tools that ran in a turn that failed', async () => {
		server.script(
			{ events: [chunk({ tool_calls: [call('c1', 'get_brand', {}, 's')] }), chunk({}, 'stop')] },
			{ status: 400, json: [{ error: { code: 400, message: 'Broken.' } }] }
		);
		const events = await run('Where are we?');
		expect(events.at(-1)?.type).toBe('error');
		const stored = await loadConversation();
		expect(stored.messages).toHaveLength(2);
		expect(stored.unreported?.map((entry) => entry.name)).toEqual(['get_brand']);

		server.script(says('Here we are.'));
		await run('And now?');
		const words = server.seen.at(-1)!.body.messages.at(-1).content.map((part: { text: string }) => part.text);
		expect(words[0]).toMatch(/did run/);
		expect((await loadConversation()).unreported).toBeUndefined();
	});
});
