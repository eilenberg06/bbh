// Captures take turns: two at a time on the server, one at a time per brand, a few waiting per brand.
import { describe, expect, it } from 'vitest';
import { MAX_WAITING_PER_BRAND, queueState, roomFor, takeTurn } from './queue.ts';

describe('the capture queue', () => {
	it('runs two at once, one per brand, and starts the next in order when one ends', async () => {
		const waits: string[] = [];
		const a1 = await takeTurn('a', () => waits.push('a1'));
		const b1 = await takeTurn('b', () => waits.push('b1'));
		expect(queueState()).toEqual({ running: 2, waiting: 0 });
		let a2Started = false;
		let c1Started = false;
		const a2 = takeTurn('a', (ahead) => waits.push(`a2 ${ahead}`)).then((r) => ((a2Started = true), r));
		const c1 = takeTurn('c', (ahead) => waits.push(`c1 ${ahead}`)).then((r) => ((c1Started = true), r));
		expect(waits).toEqual(['a2 0', 'c1 1']);
		b1(); // a still runs one, so c goes first
		await new Promise((r) => setTimeout(r, 0));
		expect([a2Started, c1Started]).toEqual([false, true]);
		a1();
		a1(); // giving a turn back twice changes nothing
		await new Promise((r) => setTimeout(r, 0));
		expect(a2Started).toBe(true);
		(await a2)();
		(await c1)();
		expect(queueState()).toEqual({ running: 0, waiting: 0 });
	});

	it('tells a brand with a full queue to wait', async () => {
		const first = await takeTurn('busy');
		const queued = Array.from({ length: MAX_WAITING_PER_BRAND }, () => takeTurn('busy'));
		expect(roomFor('busy')).toMatchObject({ ok: false, reason: expect.stringMatching(/already has a capture running and 3 waiting/) });
		expect(roomFor('other')).toEqual({ ok: true });
		first();
		for (const q of queued) (await q)();
		expect(roomFor('busy')).toEqual({ ok: true });
	});
});
