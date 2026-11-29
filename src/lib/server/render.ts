import type { Browser, BrowserContextOptions, Page } from 'playwright';
import { launchBrowser } from './capture/crawl/crawl.ts';
import { browserLoad, withBrowser } from './browsers.ts';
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

/**
 * What a render started by a public visitor may ask the brand for: the pages it renders (the kit,
 * its printed form), the exports and the brand's public files. The hook decides access, but a
 * render's own requests inherit the visitor's, so this keeps them to what a public page needs
 * whatever the hook allows: a kit page that came to embed a studio address shows a hole instead.
 */
export function publicRenderMay(path: string): boolean {
	const pathname = path.split(/[?#]/)[0];
	if (pathname.split('/').some((part) => part === '..' || part === '.')) return false;
	return /^\/(kit(\/|$)|brand\/export\/|llms\.txt$|sources\/[^/]+\/)/.test(pathname);
}

// ---------- turns for the browser ----------

/** Thrown when too many renders wait already: the caller answers 503 with `Retry-After`. */
export class RenderBusy extends Error {
	constructor() {
		super('The server is busy drawing other pictures. Try again in a moment.');
	}
}

/** How many renders may wait for a browser, across every brand and kind. */
export const RENDER_QUEUE = 24;
/** Seconds a client is told to wait when the queue is full. */
export const RETRY_AFTER = 20;

/**
 * Runs `work` holding one of the process's render turns (`browsers.ts`: a few Chromiums at most,
 * from launch to close, released however the work ends), in the order asked. Refuses at once with
 * `RenderBusy` when `RENDER_QUEUE` renders wait already, so a visitor asking for every brand's PDF
 * gets a plain answer instead of a queue that never ends.
 */
export async function inRenderTurn<T>(work: () => Promise<T>): Promise<T> {
	if (browserLoad('render').waiting >= RENDER_QUEUE) throw new RenderBusy();
	return withBrowser('render', work);
}

/** How many renders run or wait now. */
export const rendersPending = () => {
	const { running, waiting } = browserLoad('render');
	return running + waiting;
};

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
	const { origin, access } = currentBrand();
	const prefix = brandPrefix();
	const visitor = access === 'public';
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
				const path = `${url.pathname.slice(prefix.length)}${url.search}`;
				if (own && visitor && !publicRenderMay(path)) return route.abort('accessdenied');
				response = own ? await fromBrand(path) : await fetch(new URL(`${url.pathname}${url.search}`, assets));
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
 * maker, and closes the browser again whatever happens. Call it inside the brand. Renders take
 * turns (`inRenderTurn`); a full queue throws `RenderBusy` without starting anything.
 */
export function withBrandPage<T>(options: BrandPageOptions, use: (page: Page, address: (path: string) => string) => Promise<T>): Promise<T> {
	const { launch = launchBrowser, ...context } = options;
	// Resolved now: the queue may run `work` after the asking request's context is gone.
	return inRenderTurn(
		keepBrand(async () => {
			let browser: Browser | undefined;
			try {
				browser = await launch();
				const page = await browser.newPage(context);
				const address = await serveBrand(page);
				return await use(page, address);
			} finally {
				await browser?.close().catch(() => undefined);
			}
		})
	);
}
