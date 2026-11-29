// The logo pipeline's model calls through the layer, against a Gemini stand-in: the stylised
// designer's SVG goes through `checkedSvg`, the reviewer gets PNG renders and answers a verdict, a
// refused review keeps the drawing, and the animator's failures read as they always did.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { standIn, type StandIn } from './llm/standin.ts';

const env = vi.hoisted(() => ({ GEMINI_API_KEY: 'test' as string | undefined }));
vi.mock('$app/env/private', () => ({
	get GEMINI_API_KEY() {
		return env.GEMINI_API_KEY;
	},
	ANTHROPIC_API_KEY: undefined,
	GEMINI_MODEL: undefined,
	ESPRESSO_API_KEY: undefined
}));

const f13 = vi.hoisted(() => vi.fn<(subject: string) => Promise<string>>());
vi.mock('./providers/f13.ts', () => ({ f13Svg: f13 }));

const { animate, drawReviewed } = await import('./logo.ts');

let server: StandIn;
beforeAll(async () => {
	server = await standIn();
	process.env.GEMINI_BASE_URL = `${server.url}/v1beta/openai/`;
	vi.spyOn(console, 'log').mockImplementation(() => {});
});
afterAll(() => server.close());
beforeEach(() => {
	server.seen.length = 0;
	env.GEMINI_API_KEY = 'test';
});

const MARK = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="32" r="26" fill="#c2410c"/></svg>';
const answer = (content: string, finish = 'stop') => ({ events: [{ choices: [{ delta: { role: 'assistant', content }, index: 0, finish_reason: finish }] }] });

describe('F13 drawing', () => {
	it('is checked like a model\'s SVG: a hostile first drawing fails, a hostile redraw keeps the first', async () => {
		f13.mockResolvedValueOnce('<svg xmlns="http://www.w3.org/2000/svg"><desc><iframe srcdoc="x"/></desc></svg>');
		await expect(drawReviewed('a fox', 'Foxly', false)).rejects.toThrow(/F13 drawing contained scripts/);

		f13.mockResolvedValueOnce(MARK).mockResolvedValueOnce('<svg xmlns="http://www.w3.org/2000/svg"><a href="javascript:x"/></svg>');
		server.script(answer(JSON.stringify({ clean: false, problems: 'busy', better_request: 'a red fox, simple' })));
		const result = await drawReviewed('a fox', 'Foxly', false);
		expect(result.svg).toBe(MARK);
		expect(result.attempts[1]).toMatchObject({ subject: 'a red fox, simple', drawn: false });
		expect(result.attempts[1].problems).toMatch(/could not be drawn \(The F13 drawing contained scripts/);
	});
});

describe('stylised mark', () => {
	it('designs, reviews from two PNG renders, and stops when clean', async () => {
		server.script(answer('Here it is:\n' + MARK), answer(JSON.stringify({ clean: true, problems: 'none', better_request: 'a sun' })));
		const result = await drawReviewed('a sun', 'Sunly', true);
		expect(result.svg).toBe(MARK);
		expect(result.shown).toBe(0);
		expect(result.attempts).toEqual([{ subject: 'a sun', drawn: true, clean: true, problems: 'none' }]);
		const review = server.seen[1].body;
		expect(review.response_format.json_schema.schema.required).toEqual(['clean', 'problems', 'better_request']);
		const images = review.messages[0].content.filter((part: { type: string }) => part.type === 'image_url');
		expect(images).toHaveLength(2);
		expect(images[0].image_url.url).toMatch(/^data:image\/png;base64,/);
		// Gemini designs at low effort (medium took 98 s for a few shapes); the review stays at medium.
		expect(server.seen[0].body.reasoning_effort).toBe('low');
		expect(server.seen[1].body.reasoning_effort).toBe('medium');
	});

	it('redraws with the problems, and a refused review keeps the drawing', async () => {
		server.script(
			answer(MARK),
			answer(JSON.stringify({ clean: false, problems: 'too small', better_request: 'a sun' })),
			answer(MARK),
			answer('', 'content_filter')
		);
		const result = await drawReviewed('a sun', 'Sunly', true);
		expect(server.seen[2].body.messages[0].content).toContain('avoid them: too small');
		expect(result.shown).toBe(1);
		expect(result.attempts.map((attempt) => attempt.problems)).toEqual(['too small', 'not reviewed']);
	});

	it('refuses an SVG with a script', async () => {
		server.script(answer('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'));
		await expect(drawReviewed('a sun', 'Sunly', true)).rejects.toThrow(/scripts or external references/);
	});

	it('says plainly that there is no model', async () => {
		env.GEMINI_API_KEY = undefined;
		await expect(drawReviewed('a sun', 'Sunly', true)).rejects.toThrow(/no model key/);
		expect(server.seen).toHaveLength(0);
	});
});

describe('animation', () => {
	it('sends the render, rules and source and checks the answer', async () => {
		const moving = MARK.replace('</svg>', '<style>@keyframes s{to{transform:rotate(1turn)}}circle{animation:s 3s infinite}</style></svg>');
		server.script(answer(moving));
		expect(await animate(MARK, 'it turns')).toBe(moving);
		const body = server.seen[0].body;
		expect(body.max_completion_tokens).toBe(64000);
		expect(body.messages[0].content.map((part: { type: string }) => part.type)).toEqual(['image_url', 'text', 'text', 'text']);
	});

	it('reads a cut-off and a refusal as before', async () => {
		server.script(answer('<svg', 'length'), answer('', 'content_filter'));
		await expect(animate(MARK, 'it turns')).rejects.toThrow('This logo is too detailed to animate');
		await expect(animate(MARK, 'it turns')).rejects.toThrow('Gemini declined to animate this logo');
	});
});
