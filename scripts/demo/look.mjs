// usage: shot.mjs WxH name=path ...
import { launchChromium } from './lib/chromium.mjs';
const [size, ...items] = process.argv.slice(2);
const [width, height] = size.split('x').map(Number);
const b = await launchChromium();
const c = await b.newContext({ viewport: { width, height }, ignoreHTTPSErrors: true });
const [n, ...v] = process.env.AUTH_COOKIE.split('=');
await c.addCookies([{ name: n, value: v.join('='), url: process.env.BASE_URL }]);
for (const item of items) {
  const [name, p] = item.split('=');
  const page = await c.newPage();
  await page.goto(process.env.BASE_URL + p, { waitUntil: 'networkidle' }).catch(e => console.log(e.message));
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` });
  console.log(name, page.url(), await page.locator('h1').allTextContents());
  console.log('  inputs:', await page.locator('input:visible').evaluateAll(els => els.map(e => `${e.id}|${e.type}|${e.placeholder}|${e.getAttribute('aria-label')}`)));
  console.log('  buttons:', (await page.locator('button:visible, a[href]:visible').evaluateAll(els => els.map(e => (e.innerText||e.getAttribute('aria-label')||'').trim().slice(0,40)))).join(' | '));
  await page.close();
}
await b.close();
