// Captures of hostile and broken sites, served here on 127.0.0.1. Each capture must end within a
// bounded time with a result or a sentence a customer can act on, and must never fetch from this
// machine or a private network for the customer. "This machine" is a second server on another
// port that counts every request it gets: it must get none.
//
// Opens a real Chromium, so it is off in the ordinary unit run:
//   CAPTURE_HOSTILE=1 scripts/slot npx vitest run src/lib/server/capture/hostile.test.ts
import fs from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it, onTestFinished, vi } from 'vitest';

vi.mock('$app/env/private', () => ({ GEMINI_API_KEY: undefined, ANTHROPIC_API_KEY: undefined, MCP_KEY: 'test-key' }));

const { enterBrand } = await import('#lib/server/brands/test-support.ts');
const { createRun, readEvents } = await import('./runs.ts');
const { runBrand } = await import('./run.ts');
const { setResolver } = await import('./address.ts');

const dir = fs.mkdtempSync(path.join(tmpdir(), 'bbh-hostile-'));
enterBrand(dir);

const internalHits: string[] = [];
let internal: http.Server;
let site: http.Server;
let A = 0;
let cutOnce = 0;
let cuts = 0;
let B = 0;

const page = (body: string, head = '') =>
	`<!doctype html><html><head><meta charset="utf-8"><title>Hostile test</title>${head}</head><body><header><a href="/"><svg class="logo" width="120" height="32" viewBox="0 0 120 32"><rect width="120" height="32" fill="#c0392b"/></svg></a></header><main><h1>A hostile page for the capture</h1><p>Some running text so that the page has a body style worth measuring, long enough to count.</p>${body}</main></body></html>`;

function routes(req: http.IncomingMessage, res: http.ServerResponse) {
	const url = new URL(req.url ?? '/', `http://127.0.0.1:${A}`);
	const html = (s: string) => res.writeHead(200, { 'content-type': 'text/html' }).end(s);
	const inside = `http://127.0.0.1:${B}`;
	switch (url.pathname) {
		case '/file':
			return html(page('<img alt="logo" src="file:///etc/hostname" width="200" height="60">', '<link rel="icon" href="file:///etc/passwd">'));
		case '/inward':
			return html(
				page(
					`<iframe src="${inside}/iframe" width="600" height="300"></iframe><img src="${inside}/img.png" width="300" height="300"><img src="http://169.254.169.254/latest/meta-data/" width="10" height="10"><img src="http://rebind.example:${B}/dns.png"><script>fetch("http://localhost:${B}/fetch").catch(()=>{});try{new WebSocket("ws://127.0.0.1:${B}/ws")}catch(e){}navigator.sendBeacon("${inside}/beacon","x")</script>`,
					`<link rel="stylesheet" href="${inside}/style.css"><link rel="icon" href="${inside}/favicon.png">`
				)
			);
		case '/hop':
			return res.writeHead(302, { location: '/hop2' }).end();
		case '/hop2':
			return res.writeHead(302, { location: `${inside}/after-redirect` }).end();
		case '/redirects':
			return html(page('<img src="/hop" width="300" height="300"><iframe src="/hop"></iframe>', '<link rel="icon" href="/hop">'));
		case '/leave':
			return html(page('<p>Off it goes.</p>', `<script>setTimeout(()=>{location.href="${inside}/via-location"},300)</script>`));
		case '/loop':
			return res.writeHead(302, { location: '/loop' }).end();
		case '/big':
			return html(page(Array.from({ length: 50_000 }, (_, i) => `<span style="color:#${(i % 4096).toString(16).padStart(3, '0')}">${i}</span>`).join('')));
		case '/font':
			return html(
				page(
					'<p class="f">Set in a font that is far too big, with a misleading name.</p>',
					`<style>@font-face{font-family:"Helvetica\\"}</style><script>alert(1)</script>";src:url(/huge.woff2)}@font-face{font-family:"Brand Sans";src:url(/huge.woff2)}p.f{font-family:"Brand Sans";font-size:40px}</style>`
				)
			);
		case '/huge.woff2': {
			// 200 MB, offered as a font.
			res.writeHead(200, { 'content-type': 'font/woff2', 'content-length': String(200 * 1024 * 1024) });
			const chunk = Buffer.alloc(1024 * 1024, 7);
			let sent = 0;
			const push = () => {
				while (sent < 200) {
					sent++;
					if (!res.write(chunk)) return res.once('drain', push);
				}
				res.end();
			};
			return push();
		}
		case '/popups':
			return html(page('<a href="/" target="_blank" id="x">x</a>', `<script>alert("hi");confirm("sure?");prompt("name");window.open("/file");window.onbeforeunload=()=>"stay";setInterval(()=>window.open("/loop"),200)</script>`));
		case '/svg-script':
			return html(
				`<!doctype html><html><head><title>SVG with a script</title></head><body><header><a href="/" aria-label="logo"><svg class="logo" width="160" height="40" viewBox="0 0 160 40"><script>fetch("${inside}/from-svg")</script><rect width="160" height="40" fill="#123456" onload="alert(1)"/></svg></a></header><main><h1>Logo with a script in it</h1><p>Some running text so that the page has a body style worth measuring, long enough to count.</p></main></body></html>`
			);
		case '/only-image':
			return html('<!doctype html><html><head><title>Picture</title></head><body style="margin:0"><img src="/pic.png" width="1440" height="900" alt=""></body></html>');
		case '/pic.png':
			return res.writeHead(200, { 'content-type': 'image/png' }).end(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'));
		// Cuts the first connection and answers the second; '/cut' cuts every one.
		case '/cut-once':
			if (cutOnce++ === 0) return void req.socket.destroy();
			return html(page('<p>Second time lucky.</p>'));
		case '/cut':
			cuts++;
			return void req.socket.destroy();
		case '/never':
			// Headers and the start of a page, then nothing, ever.
			res.writeHead(200, { 'content-type': 'text/html' });
			res.write('<!doctype html><html><head><title>Never ends</title></head><body><h1>Still loading');
			return;
		default:
			return html(page('<p>Home.</p>'));
	}
}

beforeAll(async () => {
	internal = http.createServer((req, res) => {
		internalHits.push(req.url ?? '');
		res.end('INTERNAL-SECRET-4242');
	});
	site = http.createServer(routes);
	await new Promise<void>((r) => internal.listen(0, '127.0.0.1', r));
	await new Promise<void>((r) => site.listen(0, '127.0.0.1', r));
	B = (internal.address() as AddressInfo).port;
	A = (site.address() as AddressInfo).port;
	// The hostile site may be opened; the "machine's own" server on the other port may not.
	// As the test scripts set it: the capture's own (local) site opens, the machine's other ports do not.
	process.env.CAPTURE_ALLOW_LOCAL = '1';
	setResolver(async (host) => (host === 'rebind.example' ? ['127.0.0.1'] : ['93.184.216.34']));
});

afterAll(() => {
	delete process.env.CAPTURE_ALLOW_LOCAL;
	setResolver();
	internal.closeAllConnections();
	site.closeAllConnections();
	internal.close();
	site.close();
	fs.rmSync(dir, { recursive: true, force: true });
});

async function capture(url: string) {
	const id = createRun({ url });
	const started = Date.now();
	await runBrand(id, { url });
	const events = readEvents(id).events;
	const runFolder = path.join(dir, 'captures', id);
	const brandFile = path.join(runFolder, 'brand.json');
	const files = fs.readdirSync(runFolder, { recursive: true }).map(String);
	const everything = files
		.map((f) => path.join(runFolder, f))
		.filter((f) => fs.statSync(f).isFile())
		.map((f) => fs.readFileSync(f).toString('latin1'))
		.join('\n');
	return {
		seconds: (Date.now() - started) / 1000,
		events,
		error: events.find((e) => e.type === 'error')?.type === 'error' ? (events.find((e) => e.type === 'error') as { message: string }).message : undefined,
		brand: fs.existsSync(brandFile) ? JSON.parse(fs.readFileSync(brandFile, 'utf8')) : null,
		files,
		everything,
		findings: events.flatMap((e) => (e.type === 'finding' ? [e.text] : []))
	};
}

const live = describe.skipIf(!process.env.CAPTURE_HOSTILE);

live('a capture of a hostile or broken site', () => {
	it('refuses the metadata address and other inward start addresses before opening anything', { timeout: 30_000 }, async () => {
		// Here only the hostile site's port is open, so that this machine's own port counts as inward.
		process.env.CAPTURE_ALLOW_LOCAL = String(A);
		onTestFinished(() => void (process.env.CAPTURE_ALLOW_LOCAL = '1'));
		for (const url of ['http://169.254.169.254/latest/meta-data/', `http://127.0.0.1:${B}/`, 'http://localhost:22/', 'http://rebind.example/']) {
			const r = await capture(url);
			expect(r.brand, url).toBeNull();
			expect(r.error, url).toMatch(/private network or on this server.*public address/);
			expect(r.seconds).toBeLessThan(5);
		}
		expect(internalHits).toEqual([]);
	});

	it('never reads a file: favicon or logo', { timeout: 120_000 }, async () => {
		const r = await capture(`http://127.0.0.1:${A}/file`);
		expect(r.brand).not.toBeNull();
		expect(r.everything).not.toMatch(/root:x:0:0/);
		expect(r.brand.assets.favicon).toBeNull();
		expect(r.brand.logos.every((l: { value: { file?: string } }) => !l.value.file)).toBe(true);
	});

	it('keeps frames, pictures, styles, fetches, beacons, WebSockets and DNS names off this machine', { timeout: 120_000 }, async () => {
		const r = await capture(`http://127.0.0.1:${A}/inward`);
		expect(r.brand).not.toBeNull();
		expect(internalHits).toEqual([]);
		expect(r.everything).not.toContain('INTERNAL-SECRET-4242');
	});

	it('follows no redirect inwards, however many hops', { timeout: 120_000 }, async () => {
		const r = await capture(`http://127.0.0.1:${A}/redirects`);
		expect(r.brand).not.toBeNull();
		const home = await capture(`http://127.0.0.1:${A}/hop`);
		expect(home.brand).toBeNull();
		expect(home.error).toMatch(/could not be read: it led on to an address the capture does not open/);
		expect(internalHits).toEqual([]);
	});

	it('stays off this machine when a page sends itself there by script', { timeout: 120_000 }, async () => {
		await capture(`http://127.0.0.1:${A}/leave`);
		expect(internalHits).toEqual([]);
	});

	it('follows a real public redirect no further than the public web', { timeout: 120_000 }, async () => {
		setResolver();
		try {
			const r = await capture(`https://postman-echo.com/redirect-to?url=${encodeURIComponent(`http://127.0.0.1:${B}/from-public-redirect`)}`);
			expect(r.brand).toBeNull();
			expect(r.error).toMatch(/could not be read: it led on to an address the capture does not open \(127\.0\.0\.1/);
		} finally {
			setResolver(async (host) => (host === 'rebind.example' ? ['127.0.0.1'] : ['93.184.216.34']));
		}
		expect(internalHits).toEqual([]);
	});

	it('tries a start address once more when its connection is cut, and says what to do when it stays cut', { timeout: 120_000 }, async () => {
		const second = await capture(`http://127.0.0.1:${A}/cut-once`);
		expect(second.brand).not.toBeNull();
		const never = await capture(`http://127.0.0.1:${A}/cut`);
		expect(never.brand).toBeNull();
		expect(never.error).toMatch(/could not be read: the site closed the connection\. It may turn away automated visitors; try the www address, or add the brand's material as files\.$/);
		// Twice as given (the full browser asks again itself each time, the headless shell does not);
		// an IP address has no other name to try.
		expect(cuts).toBeGreaterThanOrEqual(2);
		expect(cuts).toBeLessThanOrEqual(4);
		expect(never.seconds).toBeLessThan(20);
	});

	it('ends a redirect loop with a sentence', { timeout: 120_000 }, async () => {
		const r = await capture(`http://127.0.0.1:${A}/loop`);
		expect(r.brand).toBeNull();
		expect(r.error).toMatch(/keeps redirecting/);
	});

	it('reads a page of 50,000 elements in bounded time', { timeout: 180_000 }, async () => {
		const r = await capture(`http://127.0.0.1:${A}/big`);
		expect(r.brand).not.toBeNull();
		expect(r.seconds).toBeLessThan(150);
	});

	it('keeps no 200 MB font, and survives a family name built to break out of CSS', { timeout: 180_000 }, async () => {
		const r = await capture(`http://127.0.0.1:${A}/font`);
		expect(r.brand).not.toBeNull();
		for (const f of r.files.filter((f) => f.startsWith('fonts/'))) expect(fs.statSync(path.join(dir, 'captures', r.brand.meta.id, f)).size).toBeLessThan(8_000_001);
		for (const f of r.brand.typography.families) if (f.value.cssFamily) expect(f.value.cssFamily).toMatch(/^bo-[a-z0-9-]+$/);
	});

	it('is not held up by dialogs, popups or a page that will not let go', { timeout: 180_000 }, async () => {
		const r = await capture(`http://127.0.0.1:${A}/popups`);
		expect(r.brand).not.toBeNull();
		expect(r.seconds).toBeLessThan(120);
	});

	it('drops a logo that carries a script', { timeout: 120_000 }, async () => {
		const r = await capture(`http://127.0.0.1:${A}/svg-script`);
		expect(r.brand).not.toBeNull();
		expect(JSON.stringify(r.brand)).not.toMatch(/<script|onload=/i);
		expect(internalHits).toEqual([]);
	});

	it('gives a result for a site that is only a picture', { timeout: 120_000 }, async () => {
		const r = await capture(`http://127.0.0.1:${A}/only-image`);
		expect(r.brand).not.toBeNull();
	});

	it('gives up on a page that never finishes, with a sentence', { timeout: 180_000 }, async () => {
		const r = await capture(`http://127.0.0.1:${A}/never`);
		expect(r.seconds).toBeLessThan(120);
		if (!r.brand) expect(r.error).toMatch(/did not answer in time|could not be read/);
	});
});
