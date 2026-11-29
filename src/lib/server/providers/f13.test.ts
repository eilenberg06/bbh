// F13's failures in words a person can read: down or failing on its side is one sentence
// (`DRAWING_SERVICE_DOWN`), whatever the wire said; a subject it cannot draw says so.
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('$app/env/private', () => ({ ESPRESSO_API_KEY: 'test' }));
const { f13Svg, DrawingServiceDown, DRAWING_SERVICE_DOWN } = await import('./f13.ts');

const reply = (status: number, body: unknown) => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });

describe('f13Svg', () => {
	afterEach(() => vi.restoreAllMocks());
	const fetches = (...responses: (Response | Error)[]) => {
		const spy = vi.spyOn(globalThis, 'fetch');
		for (const response of responses) response instanceof Error ? spy.mockRejectedValueOnce(response) : spy.mockResolvedValueOnce(response);
		vi.spyOn(console, 'error').mockImplementation(() => {});
	};

	it('says the drawing service is not answering for generation_failed, a 5xx, a gateway page and no connection', async () => {
		fetches(
			reply(502, { error: { code: 'generation_failed', message: 'The picture could not be made. Please try again.' } }),
			reply(503, { error: { code: 'unavailable', message: 'busy' } }),
			reply(502, '<html>Bad gateway</html>'),
			Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNRESET' } })
		);
		for (let i = 0; i < 4; i++) {
			const error = await f13Svg('a fox').catch((e) => e);
			expect(error).toBeInstanceOf(DrawingServiceDown);
			expect(error.message).toBe(DRAWING_SERVICE_DOWN);
		}
	});

	it('tells a subject it cannot draw, a bad key, and an answer without SVG apart', async () => {
		fetches(
			reply(422, { error: { code: 'unsupported_request', message: 'no' } }),
			reply(401, { error: { code: 'unauthorized', message: 'no' } }),
			reply(200, { choices: [{ message: { content: 'sorry' } }] }),
			reply(200, { choices: [{ message: { content: '<svg xmlns="http://www.w3.org/2000/svg"/>' } }] })
		);
		await expect(f13Svg('a logo for X')).rejects.toThrow('F13 could not draw that');
		await expect(f13Svg('a fox')).rejects.toThrow('The F13 key is missing, invalid or expired');
		await expect(f13Svg('a fox')).rejects.toThrow('F13 returned no SVG');
		await expect(f13Svg('a fox')).resolves.toMatch(/^<svg/);
	});
});
