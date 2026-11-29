// The render helper's own rules: renders take the process's browser turns with a bounded queue, and what a render for
// a public visitor may ask the brand for.
import { describe, expect, it } from 'vitest';
import { RENDER_QUEUE, RenderBusy, inRenderTurn, publicRenderMay, rendersPending } from './render.ts';

describe('inRenderTurn', () => {
	it('runs at most the process\'s renders at once, in order, and refuses beyond the queue', async () => {
		let running = 0;
		let most = 0;
		const order: number[] = [];
		let release!: () => void;
		const gate = new Promise<void>((done) => (release = done));
		const job = (n: number) =>
			inRenderTurn(async () => {
				running++;
				most = Math.max(most, running);
				if (n < 2) await gate;
				await new Promise((done) => setTimeout(done, 1));
				order.push(n);
				running--;
				return n;
			});
		const jobs = Array.from({ length: RENDER_QUEUE + 2 }, (_, n) => job(n));
		await new Promise((done) => setTimeout(done, 5));
		await expect(job(99)).rejects.toBeInstanceOf(RenderBusy);
		expect(rendersPending()).toBe(RENDER_QUEUE + 2);
		release();
		expect(await Promise.all(jobs)).toEqual([...order].sort((a, b) => a - b));
		expect(order.slice(2)).toEqual([...order.slice(2)].sort((a, b) => a - b));
		expect(most).toBe(2);
		expect(rendersPending()).toBe(0);
	});

	it('goes on after a render that fails', async () => {
		await expect(inRenderTurn(async () => Promise.reject(new Error('broken')))).rejects.toThrow('broken');
		expect(await inRenderTurn(async () => 'next')).toBe('next');
	});
});

describe('publicRenderMay', () => {
	it('lets a public render reach the kit, the exports and the files only', () => {
		for (const path of ['/kit/print?scale=1', '/kit/applications?only=post', '/kit', '/brand/export/fonts/a.woff2', '/sources/web-1/fonts/a.woff2', '/llms.txt'])
			expect(publicRenderMay(path), path).toBe(true);
		for (const path of ['/studio/api/state', '/brand/standalone', '/brand', '/capture/abc', '/team', '/mcp/key', '/kitchen', '/kit/../studio', '/sources'])
			expect(publicRenderMay(path), path).toBe(false);
	});
});
