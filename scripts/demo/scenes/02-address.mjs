// Scene 2: three panes on the start page; each brand's address is typed into the website field,
// letter by letter in all three at once, and "Add" is pressed. Nothing is waited for.
import * as config from '../config.mjs';
import { brandUrl, clickTogether, cutHere, openPanes, show, sleep, withMode } from '../lib/stage.mjs';

export const stage = 1;
const FIELD = { css: 'input[placeholder="yourcompany.com"]' };

export default async function address(length) {
	const panes = await openPanes('02');
	await Promise.all(panes.map((pane) => show(pane.page, withMode(brandUrl(pane.brand.slug, '/start'), pane.brand))));
	// The field sits in the upper half, clear of the caption.
	await Promise.all(panes.map((pane) => pane.page.locator(FIELD.css).first().evaluate((el) => window.scrollTo(0, el.getBoundingClientRect().top + scrollY - innerHeight * 0.42))));
	await sleep(300);
	const cut = cutHere(panes, length);
	const began = Date.now();
	await sleep(900);
	await clickTogether(panes, FIELD);
	await sleep(350);
	const longest = Math.max(...panes.map((pane) => pane.brand.address.length));
	for (let i = 0; i < longest; i++) {
		await Promise.all(panes.map((pane) => (pane.brand.address[i] ? pane.page.keyboard.type(pane.brand.address[i]) : null)));
		await sleep(125);
	}
	await sleep(500);
	await clickTogether(panes, { button: 'Add', exact: true });
	await sleep(Math.max(0, length * 1000 + 300 - (Date.now() - began)));
	return [cut];
}
