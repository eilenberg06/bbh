// Scene 7: the kitchen sink of one brand in a steady scroll, then the same page for all three
// brands side by side.
import * as config from '../config.mjs';
import { brandUrl, cutHere, openPane, openPanes, scrollTogether, show, sleep, withMode } from '../lib/stage.mjs';

export const stage = 3;

export default async function sink(length) {
	const { path, scroll, split, splitFrom, splitScroll } = config.sink;
	const brand = config.brands.find((b) => b.slug === config.hero);
	const [pane, panes] = await Promise.all([openPane('07-sink', config.full), openPanes('07')]);
	await Promise.all([pane, ...panes].map((p) => show(p.page, withMode(brandUrl((p.brand ?? brand).slug, path), p.brand ?? brand))));
	await scrollTogether(panes, splitFrom, 50);
	await sleep(800);

	const alone = length - split;
	const first = cutHere([pane], alone);
	await sleep(600);
	await pane.page.evaluate(([dy, ms]) => window.__demo.scroll(dy, ms, true), [scroll, (alone - 0.6) * 1000]);
	const three = cutHere(panes, split);
	await scrollTogether(panes, splitScroll, split * 1000, true);
	await sleep(600);
	return [first, three];
}
