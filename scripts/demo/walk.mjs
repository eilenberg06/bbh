// A development aid: walks one brand's guide with a list of clicks (words of a tile or button,
// one per argument) and saves a picture and the controls of every screen it meets, to write the
// click list of config.mjs from. Run through with-server on a copy of a stage:
//   SHOTS=<dir> node scripts/with-server.mjs --build --data <copy> -- node scripts/demo/walk.mjs <slug> [WxH] "<words>" | tile:B | button:Choose | css:<selector> ...
import { launchChromium } from './lib/chromium.mjs';
import { target } from './lib/stage.mjs';
const [slug, size = '800x1350', ...clicks] = process.argv.slice(2);
const [width, height] = size.split('x').map(Number);
const browser = await launchChromium();
const context = await browser.newContext({ viewport: { width, height }, ignoreHTTPSErrors: true });
const [name, ...value] = process.env.AUTH_COOKIE.split('=');
await context.addCookies([{ name, value: value.join('='), url: process.env.BASE_URL }]);
const page = await context.newPage();
await page.goto(`${process.env.BASE_URL}/b/${slug}/guide`, { waitUntil: 'networkidle' });
for (let i = 0; i <= clicks.length; i++) {
	await page.waitForTimeout(1500);
	await page.screenshot({ path: `${process.env.SHOTS}/walk-${String(i).padStart(2, '0')}.png` });
	console.log(`\n#${i} ${page.url()}\n  h1: ${JSON.stringify(await page.locator('h1:visible').allTextContents())}`);
	const controls = await page.locator('main button:visible, main a:visible, main [role="radio"]:visible').evaluateAll((els) =>
		els.map((e) => `${e.getAttribute('role') || e.tagName.toLowerCase()}${e.disabled ? '(off)' : ''}: ${(e.innerText || e.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ').slice(0, 70)}`)
	);
	console.log('  ' + controls.join('\n  '));
	if (i === clicks.length) break;
	const [kind, ...rest] = clicks[i].split(':');
	const step = rest.length && ['tile', 'button', 'css', 'text'].includes(kind) ? { [kind]: rest.join(':') } : { text: clicks[i] };
	const it = target(page, step);
	const there = await it.and(page.locator(':not([disabled])')).waitFor({ timeout: 20000 }).then(() => true, () => false);
	if (!there) {
		console.log(`  !! "${clicks[i]}" is not on this screen; the walk stops here`);
		clicks.length = i;
		i--;
		continue;
	}
	await it.click();
	console.log(`  -> clicked "${clicks[i]}"`);
}
await browser.close();
