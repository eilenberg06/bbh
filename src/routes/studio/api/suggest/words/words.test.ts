// The endpoint behind "Write three for me", against a stand-in model: refused without a model,
// one at a time per brand, remembered for a while, and values put on the table as candidates.
import { createServer, type ServerResponse } from 'node:http';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { enterBrand } from '#lib/server/brands/test-support.ts';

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
	DATA_DIR: mkdtempSync(path.join(tmpdir(), 'bbh-write-three-'))
}));

const { POST } = await import('./+server.ts');
const { callTool } = await import('#lib/server/call.ts');
const { loadDraft, deleteDraft } = await import('#lib/server/draft.ts');

enterBrand(mkdtempSync(path.join(tmpdir(), 'bbh-write-three-brand-')));

const ORIGIN = 'http://localhost:5173';

/** A model that answers each request with the next scripted JSON, and can be made to wait. */
const model = {
	url: '',
	seen: [] as any[],
	replies: [] as unknown[],
	waiting: [] as (() => void)[],
	hold: false,
	close: async () => {}
};

function answer(response: ServerResponse) {
	const content = JSON.stringify(model.replies.shift() ?? {});
	response.writeHead(200, { 'content-type': 'text/event-stream' });
	response.end(`data: ${JSON.stringify({ choices: [{ delta: { role: 'assistant', content }, index: 0, finish_reason: 'stop' }] })}\n\n`);
}

beforeAll(async () => {
	const server = createServer(async (request, response) => {
		let raw = '';
		for await (const chunk of request) raw += chunk;
		model.seen.push(JSON.parse(raw));
		if (model.hold) model.waiting.push(() => answer(response));
		else answer(response);
	});
	await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
	const address = server.address();
	model.url = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`;
	model.close = () => new Promise((resolve) => server.close(() => resolve()));
	process.env.GEMINI_BASE_URL = `${model.url}/v1beta/openai/`;
});
afterAll(() => model.close());

beforeEach(async () => {
	env.GEMINI_API_KEY = 'test';
	model.seen.length = 0;
	model.replies.length = 0;
	model.hold = false;
	await deleteDraft();
	// A new idea each time, so one test's remembered answer is never another's.
	await callTool('start_brand', { name: 'Halde', idea: `Sauna huts on the lake, booked by the hour. ${Math.random()}`, material: '' }, ORIGIN);
});

async function post(body: unknown) {
	const request = new Request(`${ORIGIN}/b/test/studio/api/suggest/words`, { method: 'POST', body: JSON.stringify(body) });
	const response = (await (POST as unknown as (event: unknown) => Promise<Response>)({ request, url: new URL(request.url) })) as Response;
	return { status: response.status, body: (await response.json()) as any };
}

const three = (...texts: string[]) => ({ options: texts.map((text, index) => ({ angle: `Angle ${index + 1}`, text })) });
const until = async (done: () => boolean) => {
	for (let i = 0; i < 200 && !done(); i++) await new Promise((resolve) => setTimeout(resolve, 5));
};

const STRATEGY = {
	purpose: 'So that a cold lake is a reason to go out.',
	mission: 'Rents sauna huts on the lake by the hour.',
	vision: 'Every lake village has its bath house back.',
	audience: 'People in the villages round the lake who swim all year.',
	positioning: 'For year-round swimmers, Halde is the sauna that stands at the water, unlike the spa in town.',
	competitors: [
		{ name: 'Seebad', colors: 'unknown', note: 'a town spa' },
		{ name: 'Uferhaus', colors: 'unknown', note: 'a hotel sauna' }
	],
	personality: ['dry', 'warm', 'plain']
};

describe('write three', () => {
	it('refuses a section it does not know', async () => {
		const { status, body } = await post({ section: 'logo' });
		expect(status).toBe(400);
		expect(body.message).toContain('purpose, mission, vision, audience, positioning, competitors, personality, values');
	});

	it('says that the server has no model', async () => {
		env.GEMINI_API_KEY = undefined;
		const { status, body } = await post({ section: 'purpose' });
		expect(status).toBe(503);
		expect(body.message).toBe('This server has no model key (GEMINI_API_KEY or ANTHROPIC_API_KEY), so no model could be asked.');
		expect(model.seen).toHaveLength(0);
	});

	it('answers three drafts of a strategy section and stores nothing', async () => {
		model.replies.push(three('One.', 'Two.', 'Three.'));
		const { status, body } = await post({ section: 'purpose' });
		expect(status).toBe(200);
		expect(body).toEqual({ section: 'purpose', kind: 'text', options: three('One.', 'Two.', 'Three.').options });
		expect((await loadDraft())!.strategy.purpose).toBeUndefined();
		expect(model.seen[0].reasoning_effort).toBe('low');
		expect(model.seen[0].response_format.type).toBe('json_schema');
		expect(JSON.stringify(model.seen[0].messages)).toContain('Name: Halde');
	});

	it('remembers the answer until asked again or for others', async () => {
		model.replies.push(three('One.', 'Two.', 'Three.'), three('Four.', 'Five.', 'Six.'), three('Seven.', 'Eight.', 'Nine.'));
		const first = await post({ section: 'mission' });
		expect((await post({ section: 'mission' })).body).toEqual(first.body);
		expect(model.seen).toHaveLength(1);
		expect((await post({ section: 'mission', again: true })).body.options[0].text).toBe('Four.');
		const others = await post({ section: 'mission', avoid: ['Four.', 'Five.'] });
		expect(others.body.options[0].text).toBe('Seven.');
		expect(JSON.stringify(model.seen[2].messages)).toContain('- Four.');
		expect(model.seen).toHaveLength(3);
	});

	it("writes afresh for a note, passes it on fenced, and does not remember it", async () => {
		await callTool('set_strategy', { mission: STRATEGY.mission }, ORIGIN);
		model.replies.push(three('One.', 'Two.', 'Three.'), three('Four.', 'Five.', 'Six.'), three('Seven.', 'Eight.', 'Nine.'));
		expect((await post({ section: 'purpose' })).body.options[0].text).toBe('One.');
		const asked = await post({ section: 'purpose', note: 'Shorter, about the swimmers.' });
		expect(asked.body.options[0].text).toBe('Four.');
		expect(JSON.stringify(model.seen.at(-1))).toContain('Shorter, about the swimmers.');
		expect(JSON.stringify(model.seen.at(-1))).toContain('the owner');
		// The plain question still has its own answer, not the one the note asked for.
		expect((await post({ section: 'purpose' })).body.options[0].text).toBe('One.');
		expect(model.seen).toHaveLength(2);
	});

	it('writes one at a time for a brand', async () => {
		model.hold = true;
		model.replies.push(three('One.', 'Two.', 'Three.'));
		const first = post({ section: 'vision' });
		await until(() => model.waiting.length === 1);
		const second = await post({ section: 'audience' });
		expect(second.status).toBe(409);
		expect(second.body.message).toBe('Three are already being written.');
		model.waiting.shift()!();
		expect((await first).status).toBe(200);
		model.hold = false;
		model.replies.push(three('Four.', 'Five.', 'Six.'));
		expect((await post({ section: 'audience' })).status).toBe(200);
	});

	it('says in a sentence when the answer cannot be used', async () => {
		model.replies.push(three('Only one.'));
		const { status, body } = await post({ section: 'purpose' });
		expect(status).toBe(502);
		expect(body.message).toBe('The model did not write enough usable drafts; ask for three again.');
		// A failure is not remembered, and the brand is free again.
		model.replies.push(three('One.', 'Two.', 'Three.'));
		expect((await post({ section: 'purpose' })).status).toBe(200);
	});

	it('asks for the strategy before it writes values', async () => {
		const { status, body } = await post({ section: 'values' });
		expect(status).toBe(400);
		expect(body.message).toBe('The values are written from the strategy. Fill in its open sections first.');
		expect(model.seen).toHaveLength(0);
	});

	it('puts the values on the table as candidates and answers the state', async () => {
		const set = await callTool('set_strategy', STRATEGY, ORIGIN);
		expect(set.isError).toBeFalsy();
		const names = ['Heat', 'Quiet', 'Wood', 'Water', 'Time', 'Care', 'Dark', 'Salt', 'Smoke'];
		model.replies.push({ candidates: names.map((value) => ({ value, meaning: `${value} shows in every hut.`, keywords: ['plain', 'warm', 'slow'] })) });
		const { status, body } = await post({ section: 'values' });
		expect(status).toBe(200);
		expect(Object.keys(body)).toEqual(['state']);
		expect((await loadDraft())!.candidates.map((entry) => entry.value)).toEqual(names);
		expect(JSON.stringify(body.state)).toContain('Heat shows in every hut.');
		expect(JSON.stringify(model.seen[0].messages)).toContain('Purpose: So that a cold lake');
	});
});
