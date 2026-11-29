// Scene 4: the three panes walk the guide in step, as the click list of config.mjs says, and end
// on the sign-off screen.
import * as config from '../config.mjs';
import { brandUrl, cutHere, headingEverywhere, openPanes, play, show, sleep, withMode } from '../lib/stage.mjs';

export const stage = 2;

export default async function guide(length) {
	const panes = await openPanes('04');
	await Promise.all(panes.map((pane) => show(pane.page, withMode(brandUrl(pane.brand.slug, '/guide'), pane.brand))));
	await sleep(600);
	const cut = cutHere(panes, length);
	const began = Date.now();
	await sleep(1400);
	await play(panes, config.guideSteps);
	await headingEverywhere(panes, config.signOff.heading);
	console.log(`  scene 4: the clicks took ${((Date.now() - began) / 1000).toFixed(1)} s of ${length} s`);
	await sleep(Math.max(600, length * 1000 + 300 - (Date.now() - began)));
	return [cut];
}
