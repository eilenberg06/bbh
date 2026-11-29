// The studio object's refresh: a change that arrives while a refresh runs is not lost, and requests
// go through `at()`.
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { StudioState } from '../studio.ts';

vi.mock('$app/state', () => ({ page: { url: new URL('http://brand.test/b/lumen/studio') } }));

const { Studio, batches, firstSentence } = await import('./client.svelte.ts');

const state = (n: number) => ({ draft: null, n }) as unknown as StudioState;

/** A fetch whose answers the test hands out one at a time. */
function slowFetch() {
	const calls: { url: string; body?: string; answer: (n: number) => void }[] = [];
	const fetch = vi.fn((url: string, init?: RequestInit) => {
		return new Promise<Response>((resolve) => {
			calls.push({ url, body: init?.body as string | undefined, answer: (n) => resolve(new Response(JSON.stringify(state(n)))) });
		});
	});
	vi.stubGlobal('fetch', fetch);
	return calls;
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

afterEach(() => vi.unstubAllGlobals());

describe('refresh', () => {
	it('fetches once more when a change arrives during a refresh, and shares the request otherwise', async () => {
		const calls = slowFetch();
		const studio = new Studio(state(0));
		const first = studio.refresh();
		const second = studio.refresh();
		const third = studio.refresh();
		expect(second).toBe(first);
		expect(third).toBe(first);
		await tick();
		expect(calls).toHaveLength(1);
		expect(calls[0].url).toBe('/b/lumen/studio/api/state');
		calls[0].answer(1);
		await tick();
		// The answer to the first request may predate the change: one more, not two.
		expect(calls).toHaveLength(2);
		calls[1].answer(2);
		await first;
		expect((studio.state as unknown as { n: number }).n).toBe(2);
		expect(calls).toHaveLength(2);
	});

	it('fetches once when nothing arrives meanwhile', async () => {
		const calls = slowFetch();
		const studio = new Studio(state(0));
		const done = studio.refresh();
		await tick();
		calls[0].answer(5);
		await done;
		expect(calls).toHaveLength(1);
		expect((studio.state as unknown as { n: number }).n).toBe(5);
	});
});

describe('send', () => {
	it('says a turn was spoken only when it was', async () => {
		const bodies: string[] = [];
		vi.stubGlobal(
			'fetch',
			vi.fn(async (url: string, init?: RequestInit) => {
				if (url.endsWith('/chat')) {
					bodies.push(init?.body as string);
					return new Response('data: {"type":"text","delta":"Hi."}\n\n');
				}
				return new Response(JSON.stringify(state(1)));
			})
		);
		const studio = new Studio(state(0));
		await studio.send('Hello', { spoken: true });
		await studio.send('Hello again');
		expect(bodies.map((body) => JSON.parse(body))).toEqual([{ text: 'Hello', spoken: true }, { text: 'Hello again' }]);
		expect(studio.messages.at(-1)?.text).toBe('Hi.');
	});
});

describe('uploads in batches', () => {
	const file = (mb: number) => new File([new Uint8Array(mb * 1024 * 1024)], 'f.bin');

	it('keeps each request under the count and the size the server takes, in order', () => {
		expect(batches(Array.from({ length: 85 }, () => file(0))).map((group) => group.length)).toEqual([40, 40, 5]);
		const big = [file(60), file(60), file(60), file(10)];
		expect(batches(big, 40, 150 * 1024 * 1024).map((group) => group.length)).toEqual([2, 2]);
		expect(batches([])).toEqual([]);
	});
});

describe('what the person reads of a reply', () => {
	it('is its first sentence, never a raw error body', () => {
		expect(firstSentence('Colours come after fonts. Next: propose_fonts with three systems.')).toBe('Colours come after fonts.');
		expect(firstSentence('{"status":413,"message":"Payload Too Large"}')).toBe('Something went wrong on the server. Try again.');
	});
});
