import type { Browser } from 'playwright';
import { APPLICATIONS, parsePngFile, pixels, pngFile, slug, type Application } from '#lib/components/kit/applications/applications.ts';
import { fontFaceCss } from '#lib/theme.ts';
import { launchBrowser } from '../../capture/crawl/crawl.ts';
import { onDraftChange } from '../../draft.ts';
import { brandPrefix, brandUrl } from '../../links.ts';
import type { ExportContext, Exporter } from '../index.ts';

/**
 * The kit's Applications as pictures: each piece (`/kit/applications?only=<name>`) opened in
 * Chromium at its real size and taken as a PNG, `applications/<name>.png` (and `-dark.png` for the
 * dark version). A render takes seconds, so they run one at a time and each picture is kept until
 * the brand changes.
 *
 * The browser never goes to the network for this server's pages: every request for them is
 * answered through the request's own fetch (SvelteKit's), so the picture is of exactly what this
 * server would show and works behind any proxy. Google's font files are fetched by the server
 * itself. Scripts are not run: the page is whole without them, and a still picture needs none.
 */

/** Pictures made since the brand last changed, by file name. */
const shared = globalThis as { __bbhApplicationPngs?: Map<string, Promise<Uint8Array>>; __bbhApplicationWatch?: () => void };
const made = (shared.__bbhApplicationPngs ??= new Map());
// One listener for the life of the server, even when this module is loaded again in dev.
shared.__bbhApplicationWatch ??= onDraftChange(() => made.clear());

/** The render running now: the next one waits for it. */
let queue: Promise<unknown> = Promise.resolve();

const FONT_HOSTS = new Set(['fonts.googleapis.com', 'fonts.gstatic.com']);
/** Paths of this app that SvelteKit's own fetch answers: pages, exports, sources' files. Anything else is a built asset. */
const ROUTED = /^\/(kit|brand|sources)(\/|$)/;
const TIMEOUT = 45_000;

/** Opens the piece in Chromium at its real size and takes it as a PNG. */
async function render(context: ExportContext, app: Application, mode: 'light' | 'dark'): Promise<Uint8Array> {
	const origin = context.origin;
	let browser: Browser | undefined;
	try {
		browser = await launchBrowser();
		const page = await browser.newPage({
			viewport: { width: Math.ceil(app.width), height: Math.ceil(app.height) },
			deviceScaleFactor: app.scale
		});
		page.setDefaultTimeout(TIMEOUT);
		await page.route('**/*', async (route) => {
			const request = route.request();
			if (request.resourceType() === 'script') return route.abort();
			const url = new URL(request.url());
			try {
				let response: Response | undefined;
				if (url.origin === origin) {
					const path = `${url.pathname}${url.search}`;
					// The page and what it links to through SvelteKit; built assets (stylesheets) from the server's address.
					response = ROUTED.test(url.pathname.slice(brandPrefix().length)) ? await context.fetch(path) : await fetch(url);
				} else if (FONT_HOSTS.has(url.hostname)) {
					response = await fetch(url, { headers: { 'user-agent': request.headers()['user-agent'] ?? 'Mozilla/5.0' } });
				}
				if (!response) return route.abort();
				const body = Buffer.from(await response.arrayBuffer());
				return route.fulfill({
					status: response.status,
					body,
					headers: { 'content-type': response.headers.get('content-type') ?? 'application/octet-stream', 'access-control-allow-origin': '*' }
				});
			} catch {
				return route.abort();
			}
		});
		const address = brandUrl(origin, `/kit/applications?only=${encodeURIComponent(app.name)}${mode === 'dark' ? '&mode=dark' : ''}`);
		const response = await page.goto(address, { waitUntil: 'load' });
		if (!response?.ok()) throw new Error(`the page of the piece answered ${response?.status() ?? 'nothing'}`);
		// The brand's own font files: written as CSS here because the page loads them with a script.
		const faces = fontFaceCss([context.look], (url) => brandUrl(origin, url));
		if (faces) await page.addStyleTag({ content: faces });
		const piece = page.locator('[data-application]');
		await piece.waitFor({ state: 'attached' });
		await page.evaluate(async () => {
			await document.fonts.ready;
			await Promise.all(
				[...document.images].map((image) => (image.complete ? undefined : new Promise((done) => ((image.onload = done), (image.onerror = done)))))
			);
		});
		// Clipped to the real size rather than the element's box, which a printed piece has in fractions of a pixel.
		const png = await page.screenshot({
			type: 'png',
			animations: 'disabled',
			timeout: TIMEOUT,
			clip: { x: 0, y: 0, width: app.width, height: app.height }
		});
		return new Uint8Array(png);
	} finally {
		await browser?.close().catch(() => undefined);
	}
}

/** The picture of a piece: the one made since the brand last changed, or a new one when the renders before it are done. */
function pictureOf(context: ExportContext, app: Application, mode: 'light' | 'dark'): Promise<Uint8Array> {
	const file = pngFile(app.name, mode);
	const known = made.get(file);
	if (known) return known;
	const next = queue.then(() => render(context, app, mode));
	queue = next.catch(() => undefined);
	made.set(file, next);
	// A failed render is not kept: the next request tries again.
	next.catch(() => {
		if (made.get(file) === next) made.delete(file);
	});
	return next;
}

export const exporters: Exporter[] = [
	{
		file: pngFile(APPLICATIONS[0].name),
		title: 'Applications',
		what: 'The brand at work as pictures at their real size: landing page, product card, app screen, email signature, post, story, slide and business card.',
		group: 'kit',
		match: (name) => parsePngFile(name) !== undefined,
		entries: () =>
			APPLICATIONS.map((app) => {
				const { width, height } = pixels(app);
				return { file: pngFile(app.name), title: `${app.title} (PNG)`, what: `${app.what} ${app.size}, ${width} × ${height} px. Add -dark to the name for the dark version.` };
			}),
		async build(context, name) {
			const wanted = parsePngFile(name);
			if (!wanted) return new Response(`There is no export called ${name}.`, { status: 404 });
			try {
				const png = await pictureOf(context, wanted.app, wanted.mode);
				return new Response(png as BodyInit, {
					headers: {
						'content-type': 'image/png',
						'content-disposition': `inline; filename="${slug(context.draft.name)}-${name.slice('applications/'.length)}"`,
						'cache-control': 'no-store'
					}
				});
			} catch (e) {
				const why = e instanceof Error ? e.message.split('\n')[0] : String(e);
				return new Response(`The ${wanted.app.title.toLowerCase()} could not be drawn as a picture: ${why}`, {
					status: 503,
					headers: { 'content-type': 'text/plain; charset=utf-8' }
				});
			}
		}
	}
];
