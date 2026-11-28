import type { Browser, BrowserContextOptions, Page } from 'playwright';
import { launchBrowser } from './capture/crawl/crawl.ts';
import { currentBrand, keepBrand } from './brands/context.ts';
import { brandPrefix, brandUrl, selfFetch } from './links.ts';

/**
 * The server's own pictures of its pages (the kit printed as a PDF, the applications as PNGs):
 * Chromium opens a page of the current brand, and every request it makes for the brand's pages,
 * exports and files is answered in-process through `selfFetch`, as the visitor who asked for the
 * render. So a brand that is not public renders without a hole: no token, no session, nothing
 * on the network that anyone else could open. A public visitor's render sees the public kit.
 *
 * What is not the brand's (the built stylesheets and assets of this app) is fetched from the
 * server where it listens on this machine; Google's font files are fetched by the server itself
 * (through the machine's proxy where there is one). Everything else is refused, and the page's
 * scripts are not run: the pages are whole without them, and a still picture needs none.
 */

const FONT_HOSTS = new Set(['fonts.googleapis.com', 'fonts.gstatic.com']);
const LOOPBACK = /^(localhost|127(?:\.\d+){3}|\[::1\])$/;

/**
 * Where this server's own assets (`/_app/...`, and in dev Vite's module paths) are fetched from:
 * the request's own address on this machine, else where the server listens here. Behind a proxy
 * (Railway) the public address would be a detour out and back in.
 */
export function assetBase(origin: string): string {
	const url = new URL(origin);
	return LOOPBACK.test(url.hostname) ? url.origin : `http://127.0.0.1:${process.env.PORT || 3000}`;
}

export type BrandPageOptions = Pick<BrowserContextOptions, 'viewport' | 'deviceScaleFactor'> & {
	/** Starts Chromium; the capture's launcher unless given. */
	launch?: () => Promise<Browser>;
};

/**
 * Makes `page` get the current brand's pages from this server in-process (see above). Call it
 * inside the brand, before the page opens anything. Returns the address to open a path of the
 * brand at: `address('/kit/print')`.
 */
export async function serveBrand(page: Page): Promise<(path: string) => string> {
	// Resolved now: the route handler runs in the browser connection's context, not the brand's.
	const { origin } = currentBrand();
	const prefix = brandPrefix();
	const assets = assetBase(origin);
	const fromBrand = keepBrand((path: string) => selfFetch(path));
	await page.route('**/*', async (route) => {
		const request = route.request();
		if (request.resourceType() === 'script') return route.abort();
		let url: URL;
		try {
			url = new URL(request.url());
		} catch {
			return route.abort();
		}
		try {
			let response: Response | undefined;
			if (url.origin === origin) {
				const own = url.pathname === prefix || url.pathname.startsWith(`${prefix}/`);
				response = own ? await fromBrand(`${url.pathname.slice(prefix.length)}${url.search}`) : await fetch(new URL(`${url.pathname}${url.search}`, assets));
			} else if (url.protocol === 'https:' && FONT_HOSTS.has(url.hostname)) {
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
	return (path) => brandUrl(origin, path);
}

/**
 * Starts Chromium, opens a page served as `serveBrand` says, hands it to `use` with the address
 * maker, and closes the browser again whatever happens. Call it inside the brand.
 */
export async function withBrandPage<T>(options: BrandPageOptions, use: (page: Page, address: (path: string) => string) => Promise<T>): Promise<T> {
	const { launch = launchBrowser, ...context } = options;
	let browser: Browser | undefined;
	try {
		browser = await launch();
		const page = await browser.newPage(context);
		const address = await serveBrand(page);
		return await use(page, address);
	} finally {
		await browser?.close().catch(() => undefined);
	}
}
