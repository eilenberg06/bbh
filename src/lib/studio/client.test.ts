// The studio object's refresh: a change that arrives while a refresh runs is not lost, and requests
// go through `at()`.
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { StudioState } from '../studio.ts';

vi.mock('$app/state', () => ({ page: { url: new URL('http://brand.test/b/lumen/studio') } }));

const { Studio, batches, firstSentence, NO_ANSWER, NO_ANSWER_MS } = await import('./client.svelte.ts');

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

describe('the change stream and many tabs', () => {
	/** A page whose visibility the test sets, and a fake EventSource that counts what is open. */
	function fakePage() {
		const listeners: (() => void)[] = [];
		const page = {
			visibilityState: 'visible' as 'visible' | 'hidden',
			addEventListener: (_: string, listener: () => void) => listeners.push(listener),
			removeEventListener: (_: string, listener: () => void) => listeners.splice(listeners.indexOf(listener), 1),
			show(state: 'visible' | 'hidden') {
				page.visibilityState = state;
				for (const listener of [...listeners]) listener();
			}
		};
		const sources: { url: string; closed: boolean }[] = [];
		class FakeEventSource {
			entry = { url: '', closed: false };
			constructor(url: string) {
				this.entry.url = url;
				sources.push(this.entry);
			}
			addEventListener() {}
			close() {
				this.entry.closed = true;
			}
		}
		vi.stubGlobal('document', page);
		vi.stubGlobal('EventSource', FakeEventSource);
		const open = () => sources.filter((source) => !source.closed).length;
		return { page, sources, open };
	}

	it('closes the stream while the page is hidden, and reopens it and refreshes once when it shows', async () => {
		const { page, sources, open } = fakePage();
		const fetch = vi.fn(async (_url: string) => new Response(JSON.stringify(state(1))));
		vi.stubGlobal('fetch', fetch);
		const studio = new Studio(state(0));
		const stop = studio.listen();
		expect(open()).toBe(1);
		expect(sources[0].url).toBe('/b/lumen/studio/api/events');

		page.show('hidden');
		expect(open()).toBe(0);
		expect(fetch).not.toHaveBeenCalled();

		page.show('visible');
		page.show('visible');
		expect(open()).toBe(1);
		await tick();
		expect(fetch).toHaveBeenCalledTimes(1);
		expect(fetch.mock.calls[0][0]).toBe('/b/lumen/studio/api/state');

		stop();
		expect(open()).toBe(0);
		page.show('visible');
		expect(open()).toBe(0);
	});

	it('does not open a stream for a page that starts in the background', async () => {
		const { page, open } = fakePage();
		// Showing the page fetches the state once; without a stand-in the real `fetch` would be asked for a relative address.
		const fetch = vi.fn(async (_url: string) => new Response(JSON.stringify(state(1))));
		vi.stubGlobal('fetch', fetch);
		page.visibilityState = 'hidden';
		const stop = new Studio(state(0)).listen();
		expect(open()).toBe(0);
		expect(fetch).not.toHaveBeenCalled();
		page.show('visible');
		expect(open()).toBe(1);
		await tick();
		expect(fetch).toHaveBeenCalledTimes(1);
		stop();
	});

	it('leaves no unhandled rejection when the refresh on showing fails', async () => {
		const { page } = fakePage();
		vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('Failed to fetch'))));
		page.visibilityState = 'hidden';
		const studio = new Studio(state(0));
		const stop = studio.listen();
		page.show('visible');
		await tick();
		expect((studio.state as unknown as { n: number }).n).toBe(0);
		stop();
	});
});

describe('a call that gets no answer', () => {
	afterEach(() => vi.useRealTimers());

	it('is given up on after the limit, with a sentence that says what to do', async () => {
		vi.useFakeTimers();
		let aborted = false;
		vi.stubGlobal(
			'fetch',
			vi.fn(
				(_: string, init?: RequestInit) =>
					new Promise<Response>((_resolve, reject) => {
						init?.signal?.addEventListener('abort', () => {
							aborted = true;
							reject(new DOMException('aborted', 'AbortError'));
						});
					})
			)
		);
		const studio = new Studio(state(0));
		const call = studio.act('adopt_brand');
		await vi.advanceTimersByTimeAsync(NO_ANSWER_MS - 1000);
		expect(studio.isBusy('adopt_brand')).toBe(true);
		await vi.advanceTimersByTimeAsync(2000);
		expect(await call).toBeUndefined();
		expect(aborted).toBe(true);
		expect(studio.isBusy()).toBe(false);
		expect(studio.error).toBe(NO_ANSWER);
	});

	it('gives up on a chat reply that never starts, the same way', async () => {
		vi.useFakeTimers();
		vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>(() => {})));
		const studio = new Studio(state(0));
		const sent = studio.send('Take it all in.');
		await vi.advanceTimersByTimeAsync(NO_ANSWER_MS + 1000);
		await sent;
		expect(studio.isBusy('chat')).toBe(false);
		expect(studio.error).toBe(NO_ANSWER);
	});
});
