/** The turns for browsers: never more than the limit at once, in order, and a turn is given back once. */
import { describe, expect, it } from 'vitest';
import { acquireBrowser, browserLoad, withBrowser } from './browsers.ts';

const tick = () => new Promise((done) => setTimeout(done, 0));

describe('browser turns', () => {
	it('lets two run and makes the third wait until one ends', async () => {
		const first = await acquireBrowser('render');
		const second = await acquireBrowser('render');
		let third: (() => void) | undefined;
		void acquireBrowser('render').then((release) => (third = release));
		await tick();
		expect(third).toBeUndefined();
		expect(browserLoad('render')).toEqual({ running: 2, waiting: 1 });

		first();
		await tick();
		expect(third).toBeDefined();
		expect(browserLoad('render')).toEqual({ running: 2, waiting: 0 });

		first(); // a second call must not free another turn
		expect(browserLoad('render').running).toBe(2);
		second();
		third!();
		expect(browserLoad('render')).toEqual({ running: 0, waiting: 0 });
	});

	it('keeps captures and renders apart', async () => {
		const a = await acquireBrowser('capture');
		const b = await acquireBrowser('capture');
		const render = await acquireBrowser('render');
		expect(browserLoad('capture').running).toBe(2);
		a();
		b();
		render();
	});

	it('gives the turn back when the work throws', async () => {
		await expect(withBrowser('capture', async () => Promise.reject(new Error('no')))).rejects.toThrow('no');
		expect(browserLoad('capture')).toEqual({ running: 0, waiting: 0 });
	});
});
