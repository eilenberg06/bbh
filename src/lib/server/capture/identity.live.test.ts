// What the capture's real browser says of itself, seen from the other side: a local server notes
// the headers of the page request, and the page is asked what `navigator` says. The two must tell
// one story (an ordinary Chrome of the launched version on this platform), in the full browser
// and in the headless shell where that is installed.
//
// Opens a real Chromium, so it is off in the ordinary unit run:
//   CAPTURE_IDENTITY=1 scripts/slot npx vitest run src/lib/server/capture/identity.live.test.ts
// With IDENTITY_SITE=https://www.example.com it also opens that address and prints how it answered.
import fs from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { launchGuardedBrowser, Session } from './crawl/crawl.ts';
import { majorOf, platformName, platformToken } from './identity.ts';

const SHELL = '/opt/pw-browsers/chromium_headless_shell';
const browsers: [string, string | undefined][] = [['the browser a capture launches', undefined]];
if (fs.existsSync(SHELL)) browsers.push(['the headless shell', SHELL]);

let server: http.Server;
let url = '';
let seen: http.IncomingHttpHeaders = {};
const given = process.env.CHROMIUM_PATH;

beforeAll(async () => {
	server = http.createServer((req, res) => {
		if (req.url === '/') seen = req.headers;
		res.writeHead(200, { 'content-type': 'text/html' }).end('<!doctype html><title>Echo</title><p>hello</p>');
	});
	await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
	url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
	process.env.CAPTURE_ALLOW_LOCAL = '1';
});
afterAll(async () => {
	delete process.env.CAPTURE_ALLOW_LOCAL;
	if (given === undefined) delete process.env.CHROMIUM_PATH;
	else process.env.CHROMIUM_PATH = given;
	await new Promise((resolve) => server.close(resolve));
});

describe.skipIf(!process.env.CAPTURE_IDENTITY)('the identity a site sees', () => {
	it.each(browsers)('%s tells one story in its headers and in the page', async (name, executable) => {
		if (executable) process.env.CHROMIUM_PATH = executable;
		const dir = fs.mkdtempSync(path.join(tmpdir(), 'bbh-identity-'));
		const guarded = await launchGuardedBrowser(undefined, [url]);
		try {
			const session = new Session(guarded.browser, dir, [url]);
			await session.init();
			const page = await session.newPage();
			await page.goto(url);
			const inPage = await page.evaluate(() => {
				const data = (navigator as unknown as { userAgentData?: { brands: { brand: string; version: string }[]; platform: string } }).userAgentData;
				return { userAgent: navigator.userAgent, brands: data?.brands, hintPlatform: data?.platform, platform: navigator.platform, webdriver: navigator.webdriver, languages: [...navigator.languages] };
			});
			const major = majorOf(guarded.browser.version());
			console.log(`${name} (${guarded.browser.version()})\n` + ['user-agent', 'sec-ch-ua', 'sec-ch-ua-platform', 'accept-language'].map((h) => `  ${h}: ${seen[h]}`).join('\n') + `\n  in the page: ${JSON.stringify(inPage)}`);

			expect(seen['user-agent']).toBe(inPage.userAgent);
			expect(seen['user-agent']).toContain(`Chrome/${major}.0.0.0`);
			expect(seen['user-agent']).toContain(platformToken());
			expect(String(seen['sec-ch-ua'])).toContain(`"Chromium";v="${major}"`);
			expect(seen['sec-ch-ua-platform']).toBe(`"${platformName()}"`);
			expect(inPage.hintPlatform).toBe(platformName());
			expect(inPage.platform).toMatch(process.platform === 'darwin' ? /^Mac/ : process.platform === 'win32' ? /^Win/ : /^Linux/);
			expect(inPage.brands?.map((b) => `"${b.brand}";v="${b.version}"`).join(', ')).toBe(seen['sec-ch-ua']);
			expect(inPage.webdriver).toBe(false);
			expect(String(seen['accept-language']).split(/[,;]/)[0]).toBe(inPage.languages[0]);
			expect(JSON.stringify([seen['user-agent'], seen['sec-ch-ua'], inPage])).not.toMatch(/headless/i);

			const outside = process.env.IDENTITY_SITE;
			if (outside) {
				delete process.env.CAPTURE_ALLOW_LOCAL;
				const answer = await page.goto(outside, { waitUntil: 'domcontentloaded', timeout: 30_000 }).then(
					async (res) => `HTTP ${res?.status()} at ${page.url()}, “${await page.title()}”`,
					(e) => String((e as Error).message).split('\n')[0]
				);
				console.log(`  ${outside}: ${answer}`);
				process.env.CAPTURE_ALLOW_LOCAL = '1';
			}
			await session.close();
		} finally {
			await guarded.close();
			fs.rmSync(dir, { recursive: true, force: true });
			if (given === undefined) delete process.env.CHROMIUM_PATH;
			else process.env.CHROMIUM_PATH = given;
		}
	}, 90_000);
});
