// step.mjs <slug> <tag> [action...]: opens the guide, does the actions (radio:N | button:Text), prints and shoots the screen after each.
import { browser, page } from './pw.mjs';
const [slug, tag, ...actions] = process.argv.slice(2);
const b = await browser();
const p = await page(b);
const show = async (n) => {
	await p.waitForTimeout(1800);
	console.log(`[${slug}] h1:`, JSON.stringify(await p.locator('h1').allInnerTexts()));
	console.log('  radio:', JSON.stringify((await p.getByRole('radio').allInnerTexts()).map((t) => t.replace(/\s+/g, ' ').slice(-110))));
	console.log('  button:', JSON.stringify((await p.getByRole('button').allInnerTexts()).map((t) => t.replace(/\s+/g, ' ').slice(0, 90))));
	console.log('  link:', JSON.stringify((await p.getByRole('link').allInnerTexts()).map((t) => t.replace(/\s+/g, ' ').slice(0, 60))));
	await p.screenshot({ path: `${process.env.DEMO}/shots/guide-${slug}-${tag}-${n}.png` });
};
await p.goto(`${process.env.BASE_URL}/b/${slug}/guide`, { waitUntil: 'networkidle' });
await show(0);
let n = 0;
for (const a of actions) {
	const [kind, ...rest] = a.split(':'); const arg = rest.join(':');
	const t = Date.now();
	if (kind === 'radio') await p.getByRole('radio').nth(Number(arg)).click();
	else await p.getByRole(kind, { name: arg }).first().click();
	await p.waitForLoadState('networkidle').catch(() => {});
	console.log(`-- did ${a} (${Date.now() - t} ms)`);
	await show(++n);
}
await b.close();
