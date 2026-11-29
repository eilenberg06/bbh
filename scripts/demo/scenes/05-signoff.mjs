// Scene 5: the sign-off click in all three panes, then each pane on its kit overview. The guide
// is first walked to the sign-off screen without being recorded, so this scene stands alone.
import * as config from '../config.mjs';
import { brandUrl, clickTogether, cutHere, headingEverywhere, openPanes, play, scrollTogether, show, sleep, withMode } from '../lib/stage.mjs';

export const stage = 2;

export default async function signOff(length) {
	const panes = await openPanes('05');
	await Promise.all(panes.map((pane) => show(pane.page, withMode(brandUrl(pane.brand.slug, '/guide'), pane.brand))));
	await play(panes, config.guideSteps, { fast: true });
	await headingEverywhere(panes, config.signOff.heading);
	await sleep(900);

	const first = cutHere(panes, 0);
	const began = Date.now();
	await sleep(1600);
	await clickTogether(panes, config.signOff);
	await headingEverywhere(panes, config.signedOff);
	await sleep(2000);
	first.seconds = (Date.now() - began) / 1000;

	await Promise.all(panes.map((pane) => pane.page.evaluate(() => window.__demo.hide())));
	await Promise.all(panes.map((pane) => show(pane.page, withMode(brandUrl(pane.brand.slug, '/kit'), pane.brand))));
	await sleep(500);
	const rest = length - first.seconds;
	const kit = cutHere(panes, rest);
	await sleep(700);
	await scrollTogether(panes, 380, Math.max(500, (rest - 1.2) * 1000));
	await sleep(800);
	return [first, kit];
}
