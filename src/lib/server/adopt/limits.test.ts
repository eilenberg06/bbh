/** Adoption never waits without end: each adopter has a time limit, and a raster logo's browser has one too. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { browserLoad } from '../browsers.ts';
import { rasterToPng } from './adopters/logo.ts';
import { ADOPTER_LIMIT_MS, readWithin, TooLong, type Adopter, type Evidence } from './index.ts';

afterEach(() => {
	vi.useRealTimers();
});

describe('an adopter that never answers', () => {
	it('is given up after five minutes with a sentence that says what to do', async () => {
		vi.useFakeTimers();
		const stuck: Adopter = { area: 'logo', read: () => new Promise(() => {}) };
		const reading = readWithin(stuck, {} as Evidence);
		const caught = reading.catch((e: unknown) => e);
		await vi.advanceTimersByTimeAsync(ADOPTER_LIMIT_MS - 1);
		let settled = false;
		void reading.then(
			() => (settled = true),
			() => (settled = true)
		);
		await Promise.resolve();
		expect(settled).toBe(false);
		await vi.advanceTimersByTimeAsync(1);
		const error = await caught;
		expect(error).toBeInstanceOf(TooLong);
		expect((error as Error).message).toBe('reading the logo took too long and was given up; read it again (adopt_brand with redo ["logo"])');
	});

	it('does not touch one that answers in time', async () => {
		const quick: Adopter = { area: 'colors', read: async () => undefined };
		await expect(readWithin(quick, {} as Evidence)).resolves.toBeUndefined();
	});
});

describe('turning a raster logo into PNG', () => {
	it('gives up at its bound, closes the browser and gives back the render turn', async () => {
		const close = vi.fn(async () => {});
		const launch = async () => ({ newPage: () => new Promise<never>(() => {}), close }) as never;
		await expect(rasterToPng(Buffer.from('not a picture'), { launch, limit: 50 })).rejects.toThrow(/took longer than/);
		expect(close).toHaveBeenCalledTimes(1);
		expect(browserLoad('render').running).toBe(0);
	});
});
