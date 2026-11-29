// Opens the guide of one brand and prints what is on the screen.
import { browser, page } from './pw.mjs';
const [slug] = process.argv.slice(2);
const b = await browser();
const p = await page(b);
p.on('console', (m) => m.type() === 'error' && console.log('console error:', m.text().slice(0, 200)));
await p.goto(`${process.env.BASE_URL}/b/${slug}/guide`, { waitUntil: 'networkidle' });
await p.waitForTimeout(1500);
console.log('h1:', await p.locator('h1').allInnerTexts());
for (const role of ['radio', 'button', 'link']) console.log(role + ':', (await p.getByRole(role).allInnerTexts()).map((t) => t.replace(/\s+/g, ' ').slice(0, 90)));
await p.screenshot({ path: `${process.env.DEMO}/shots/look-${slug}.png` });
await b.close();
