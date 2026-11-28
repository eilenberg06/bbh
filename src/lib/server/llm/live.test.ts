// One real round of each call against Gemini, skipped unless LLM_LIVE=1. In the cloud sandbox the
// proxy puts the real key in:
//   LLM_LIVE=1 NODE_USE_ENV_PROXY=1 scripts/slot npx vitest run src/lib/server/llm/live.test.ts
// Six small calls; keep it that way.
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Resvg } from '@resvg/resvg-js';
import { describe, expect, it, vi } from 'vitest';

vi.mock('$app/env/private', () => ({
	GEMINI_API_KEY: 'proxy-injected',
	GEMINI_MODEL: undefined,
	ANTHROPIC_API_KEY: undefined,
	GRADIUM_API_KEY: undefined,
	ESPRESSO_API_KEY: undefined,
	MCP_KEY: undefined,
	DATA_DIR: mkdtempSync(path.join(tmpdir(), 'bbh-llm-live-'))
}));

const { ask, askJson, converse, describeError, modelName, provider } = await import('./index.ts');
type Done = Extract<import('./types.ts').ConverseEvent, { type: 'done' }>;

const live = describe.skipIf(!process.env.LLM_LIVE);

async function turn(request: Parameters<typeof converse>[0]) {
	const texts: string[] = [];
	let done: Done | undefined;
	for await (const event of converse(request)) {
		if (event.type === 'text') texts.push(event.delta);
		if (event.type === 'done') done = event;
	}
	return { texts, done: done! };
}

live('gemini, for real', () => {
	it('answers JSON that follows the schema', { timeout: 120_000 }, async () => {
		expect(provider()).toBe('gemini');
		expect(modelName()).toBe('gemini-4-neon');
		const answer = await askJson<{ colours: { name: string; hex: string }[] }>({
			label: 'live json',
			system: 'You answer with data only.',
			content: 'Name the three colours of the French flag, with their usual hex values.',
			effort: 'low',
			schema: {
				type: 'object',
				additionalProperties: false,
				required: ['colours'],
				properties: {
					colours: {
						type: 'array',
						items: {
							type: 'object',
							additionalProperties: false,
							required: ['name', 'hex'],
							properties: { name: { type: 'string' }, hex: { type: 'string', description: 'Like #0055A4' } }
						}
					}
				}
			}
		});
		console.log('json:', JSON.stringify(answer));
		expect(answer.colours).toHaveLength(3);
		expect(answer.colours.every((colour) => /^#[0-9a-f]{6}$/i.test(colour.hex))).toBe(true);
	});

	it('describes a picture', { timeout: 120_000 }, async () => {
		const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#fff"/><path d="M32 8 L58 56 H6 Z" fill="#1d4ed8"/></svg>';
		const data = Buffer.from(new Resvg(svg, { fitTo: { mode: 'width', value: 256 } }).render().asPng()).toString('base64');
		let started = false;
		const text = await ask({
			label: 'live picture',
			content: [{ type: 'image', mediaType: 'image/png', data }, { type: 'text', text: 'What shape and colour is shown? One short sentence.' }],
			effort: 'low',
			maxTokens: 64000,
			onStart: () => (started = true)
		});
		console.log('picture:', text);
		expect(started).toBe(true);
		expect(text.toLowerCase()).toMatch(/triangle/);
		expect(text.toLowerCase()).toMatch(/blue/);
	});

	it('holds a two-step tool conversation with the real tool list', { timeout: 180_000 }, async () => {
		const { toolList } = await import('../call.ts');
		const tools = toolList();
		const system = 'You help a person build their brand with the tools. Use them rather than guessing.';
		const first = await turn({
			label: 'live converse',
			system,
			tools,
			input: 'What is my brand called right now? Look it up with get_brand.',
			effort: 'low'
		});
		console.log(`turn 1 (${tools.length} tools):`, first.done.stop, first.done.calls.map((call) => `${call.name}(${JSON.stringify(call.input)})`), first.texts.join(''));
		expect(first.done.stop).toBe('tool_calls');
		const call = first.done.calls.find((entry) => entry.name === 'get_brand');
		expect(call).toBeTruthy();
		const signed = (first.done.history.messages.at(-1) as { tool_calls: { extra_content?: { google?: { thought_signature?: string } } }[] })
			.tool_calls[0].extra_content?.google?.thought_signature;
		expect(signed?.length).toBeGreaterThan(20);

		const second = await turn({
			label: 'live converse',
			system,
			tools,
			history: first.done.history,
			input: { results: first.done.calls.map((entry) => ({ id: entry.id, text: entry === call ? 'The brand is called "Lumen & Rye", a bakery. Path: existing.' : 'Not needed.' })) },
			effort: 'low'
		});
		console.log('turn 2:', second.done.stop, second.texts.join(''));
		expect(second.done.stop).toBe('end');
		expect(second.done.text).toMatch(/Lumen/);
		expect(second.texts.length).toBeGreaterThan(0);
	});

	it('reads with the largest schema the app has (reading the words)', { timeout: 180_000 }, async () => {
		const { SCHEMA, SYSTEM } = await import('../adopt/words/prompt.ts');
		const answer = await askJson<{ language: string; strategy: { purpose: { basis: string } } }>({
			label: 'live words',
			system: SYSTEM,
			content: 'Material, source S1 (leaflet): "Lumen & Rye bakes slow bread before sunrise in Leipzig, because the bread we grew up with disappeared from our street."',
			effort: 'low',
			schema: SCHEMA
		});
		console.log('words:', JSON.stringify(answer).slice(0, 400));
		expect(answer.language).toMatch(/English/i);
		expect(answer.strategy.purpose.basis).toBeTruthy();
	});

	it('says plainly when a model is refused', { timeout: 60_000 }, async () => {
		// The model comes from $app/env/private, fixed for this file, so the old id goes in a request of its own.
		const response = await fetch('https://generativelanguage.googleapis.com/v1beta/openai/chat/completions', {
			method: 'POST',
			headers: { 'content-type': 'application/json', authorization: 'Bearer proxy-injected' },
			body: JSON.stringify({ model: 'gemini-2.5-flash', messages: [{ role: 'user', content: 'hi' }] })
		});
		const { geminiErrorText } = await import('./errors.ts');
		const sentence = geminiErrorText(response.status, await response.text());
		console.log('refused model:', sentence);
		expect(sentence).toMatch(/^Gemini 404: This model .* is no longer available/);
		expect(describeError(new (await import('./errors.ts')).GeminiError(404, sentence))).toBe(sentence);
	});
});
