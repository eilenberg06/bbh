// Scene 10: the end card: the three brands' logos (their logo.svg exports, shown as pictures) in a
// row, and the product's name.
import * as config from '../config.mjs';
import { brandUrl, cutHere, fetchText, openPane, sleep } from '../lib/stage.mjs';
import { cardCss } from './01-title.mjs';

export const stage = 3;

export default async function end(length) {
	const logos = await Promise.all(
		config.brands.map(async (brand) => {
			const svg = await fetchText(brandUrl(brand.slug, '/brand/export/logo.svg')).catch(() => null);
			return { brand, src: svg ? `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}` : null };
		})
	);
	const tiles = logos
		.map(({ brand, src }, i) => `<div class="tile rise ${brand.logoGround === 'dark' ? 'dark' : ''}" style="animation-delay:${0.15 + i * 0.15}s">${src ? `<img src="${src}" alt="">` : `<b>${brand.name}</b>`}</div>`)
		.join('');
	const css = `${cardCss}
		.row{display:flex;gap:40px;justify-content:center;margin-bottom:84px}
		.tile{width:440px;height:230px;border-radius:22px;background:#f7f7f5;display:grid;place-items:center;color:#111;font-size:44px}
		.tile.dark{background:#000;border:1px solid #2c2c30;color:#fff}
		.tile img{max-width:300px;max-height:120px}
		h1{font-size:96px}`;
	const pane = await openPane('10-end', { signedIn: false });
	await pane.page.setContent(`<style>${css}</style><main><div class="row">${tiles}</div><h1 class="rise" style="animation-delay:.7s">${config.title.name}</h1></main>`);
	const cut = cutHere([pane], length);
	await sleep(length * 1000 + 300);
	return [cut];
}
