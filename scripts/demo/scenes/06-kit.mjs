// Scene 6: one brand's public kit, full screen: overview, Logos, Colours, Typography, each
// scrolled a little, with a cut from page to page.
import * as config from '../config.mjs';
import { brandUrl, cutHere, openPane, show, sleep, withMode } from '../lib/stage.mjs';

export const stage = 3;

export default async function kit() {
	const brand = config.brands.find((b) => b.slug === config.hero);
	const pane = await openPane('06-kit', config.full);
	const cuts = [];
	for (const stop of config.kitTour) {
		await show(pane.page, withMode(brandUrl(brand.slug, stop.path), brand));
		await sleep(500);
		cuts.push(cutHere([pane], stop.seconds));
		await sleep(700);
		await pane.page.evaluate(([dy, ms]) => window.__demo.scroll(dy, ms), [stop.scroll, (stop.seconds - 1.3) * 1000]);
		await sleep(900);
	}
	return cuts;
}
