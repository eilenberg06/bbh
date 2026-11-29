import { browser, page } from './pw.mjs';
import { BRANDS } from './lib.mjs';
const b = await browser();
const only = process.argv.slice(2);
for (const { slug } of BRANDS.filter((x) => !only.length || only.includes(x.slug))) for (const [name, path] of [['kit-overview', '/kit'], ['kit-components', '/kit/components'], ['kit-logos', '/kit/logos'], ['kit-colors', '/kit/colors'], ['kit-typography', '/kit/typography']]) {
	const p = await page(b);
	const bad = [];
	p.on('response', (r) => r.status() >= 400 && bad.push(`${r.status()} ${r.url().slice(0, 140)}`));
	p.on('requestfailed', (r) => bad.push(`failed ${r.url().slice(0, 140)}`));
	await p.goto(`${process.env.BASE_URL}/b/${slug}${path}`, { waitUntil: 'networkidle' });
	await p.evaluate(() => document.fonts.ready);
	await p.waitForTimeout(800);
	const fonts = await p.evaluate(() => [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family.replace(/"/g, '')).filter((v, i, a) => a.indexOf(v) === i));
	const broken = await p.evaluate(() => [...document.images].filter((i) => i.complete && !i.naturalWidth).map((i) => i.src.slice(0, 120)));
	const h = await p.evaluate(() => document.documentElement.scrollHeight);
	await p.screenshot({ path: `${process.env.DEMO}/shots/${slug}-${name}.png`, fullPage: true });
	await p.screenshot({ path: `${process.env.DEMO}/shots/${slug}-${name}-top.png` });
	console.log(slug, name, 'height', h, 'fonts loaded:', fonts.join(', '), '| broken images:', broken.length, broken.slice(0, 3).join(' '), '| bad:', bad.slice(0, 4).join(' ; '));
	await p.context().close();
}
await b.close();
