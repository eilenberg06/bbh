// The browser side of the crawl and the click-through: Chromium signed in with a cookie, and a
// watcher on a page that notes every request it makes, every answer this server gives, console
// errors and page errors, and says which of them break the brand rule (lib.mjs).
import { chromium } from 'playwright';
import { addressProblem, cssUrls, isBad, sameOrigin, srcsetAddresses, waitFor } from './lib.mjs';

/** Chromium (the project's own, as the rules say) with `cookie` ("name=value") set for `base`. */
export async function openBrowser({ base, cookie }) {
	const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/opt/pw-browsers/chromium' });
	const context = await browser.newContext({ acceptDownloads: true });
	if (cookie) {
		const at = cookie.indexOf('=');
		await context.addCookies([{ name: cookie.slice(0, at), value: cookie.slice(at + 1), url: base }]);
	}
	await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: base });
	return { browser, context };
}

/** Requests that stay open on purpose (server-sent events) and so never "finish". */
const streaming = (request) => request.resourceType() === 'eventsource' || /\/events\/?(\?|$)/.test(new URL(request.url()).pathname);

/**
 * Watches a page. `problems` collects what fails the brand rule: a request on this origin outside
 * the brand's prefix, an answer of this origin that is a 404 or a 5xx, a console error, a page
 * error. `settled()` waits until no request of this origin is in flight (streams excepted).
 */
export function watch(page, { origin, prefix }) {
	const state = { requests: [], problems: [], inflight: new Set(), lastChange: 0 };
	const note = (what, detail) => state.problems.push({ what, detail });
	page.on('request', (request) => {
		const url = request.url();
		state.requests.push({ url, method: request.method() });
		state.lastChange++;
		let parsed;
		try {
			parsed = new URL(url);
		} catch {
			return;
		}
		if (!sameOrigin(parsed, origin)) return;
		const why = addressProblem(url, { origin, prefix });
		if (why) note('request', `${request.method()} ${parsed.pathname}${parsed.search}: ${why}`);
		if (!streaming(request)) state.inflight.add(request);
	});
	const done = (request) => {
		state.inflight.delete(request);
		state.lastChange++;
	};
	page.on('requestfinished', done);
	page.on('requestfailed', (request) => {
		done(request);
		const failure = request.failure()?.errorText ?? '';
		// A navigation away cancels what the page was still loading; that is not a fault.
		if (/ERR_ABORTED|NS_BINDING_ABORTED|cancelled/i.test(failure)) return;
		try {
			if (sameOrigin(new URL(request.url()), origin)) note('request failed', `${new URL(request.url()).pathname}: ${failure}`);
		} catch {}
	});
	page.on('response', (response) => {
		try {
			const url = new URL(response.url());
			if (sameOrigin(url, origin) && isBad(response.status())) note(`answer ${response.status()}`, `${response.request().method()} ${url.pathname}${url.search}`);
		} catch {}
	});
	page.on('console', (message) => {
		if (message.type() !== 'error') return;
		const text = message.text();
		// The 404s are noted above with their address; the browser's own line adds nothing.
		if (/^Failed to load resource: the server responded with a status of (404|5\d\d)/.test(text)) return;
		note('console error', text.slice(0, 300));
	});
	page.on('pageerror', (error) => note('page error', String(error?.message ?? error).slice(0, 300)));
	return {
		state,
		get problems() {
			return state.problems;
		},
		reset() {
			state.problems = [];
			state.requests = [];
		},
		/** Waits until nothing of this origin is loading, checked twice in a row with nothing new in between. */
		async settled(timeout = 60_000) {
			let seen = -1;
			await waitFor(
				() => {
					const quiet = state.inflight.size === 0 && seen === state.lastChange;
					seen = state.lastChange;
					return quiet;
				},
				{ timeout, what: 'the page to finish loading' }
			);
		}
	};
}

/**
 * Every address the page's DOM names: href (also on SVG), src, action, formaction, poster,
 * srcset, and url() in style attributes and style elements, made absolute against the page.
 * `kind` is `link` for things a person follows (a, area, form) and `resource` otherwise.
 */
export async function domAddresses(page) {
	const raw = await page.evaluate(() => {
		const out = [];
		const base = document.baseURI;
		const attrs = ['href', 'xlink:href', 'src', 'action', 'formaction', 'poster', 'srcset', 'style'];
		for (const el of document.querySelectorAll('*')) {
			for (const name of attrs) {
				const value = el.getAttribute(name);
				if (value === null || value === '') continue;
				const tag = el.tagName.toLowerCase();
				out.push({ name, value, tag, link: ['a', 'area', 'form', 'button', 'input'].includes(tag) && name !== 'style', reload: Boolean(el.closest('[data-sveltekit-reload]')) });
			}
		}
		for (const style of document.querySelectorAll('style')) out.push({ name: 'css', value: style.textContent ?? '', tag: 'style', link: false, reload: false });
		return { base, out };
	});
	const found = [];
	const add = (value, entry) => {
		if (!value || value.startsWith('#') || /^(javascript|data|blob|mailto|tel|about):/i.test(value)) return;
		try {
			found.push({ url: new URL(value, raw.base).href, attr: entry.name, tag: entry.tag, kind: entry.link ? 'link' : 'resource', reload: entry.reload });
		} catch {}
	};
	for (const entry of raw.out) {
		if (entry.name === 'srcset') for (const value of srcsetAddresses(entry.value)) add(value, entry);
		else if (entry.name === 'style' || entry.name === 'css') for (const value of cssUrls(entry.value)) add(value, entry);
		else add(entry.value, entry);
	}
	return found;
}
