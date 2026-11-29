// Scene 3: the same three brands, read and not yet adopted: each pane wears what its site showed.
import * as config from '../config.mjs';
import { brandUrl, cutHere, openPanes, scrollTogether, show, sleep, withMode } from '../lib/stage.mjs';

export const stage = 1;

export default async function read(length) {
	const panes = await openPanes('03');
	await Promise.all(panes.map((pane) => show(pane.page, withMode(brandUrl(pane.brand.slug, config.readPage), pane.brand))));
	await sleep(500);
	const cut = cutHere(panes, length);
	await sleep(1200);
	await scrollTogether(panes, config.readScroll, (length - 2) * 1000);
	await sleep(1100);
	return [cut];
}
