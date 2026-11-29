import { chromium } from '/home/user/bbh/node_modules/playwright/index.mjs';
import { existsSync } from 'node:fs';
export async function browser() {
	const p = process.env.CHROMIUM_PATH || '/opt/pw-browsers/chromium';
	const exe = p;
	return chromium.launch(exe ? { executablePath: exe, args: ['--no-sandbox'] } : { args: ['--no-sandbox'] });
}
export async function page(b, w = 1920, h = 1080) {
	const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
	const [name, value] = process.env.AUTH_COOKIE.split('=');
	await ctx.addCookies([{ name, value, url: process.env.BASE_URL }]);
	return ctx.newPage();
}
