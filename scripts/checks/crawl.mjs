// Part 1, the crawl (docs/plan-brands.md, section 8): breadth first through one brand in a signed-in
// browser, from the given start pages. On every page it notes every request the page makes and
// every address in its DOM (href, src, action, formaction, poster, srcset, url()), and fails the
// page for an address of this server outside the brand's prefix, for any 404 or 5xx of this
// server (the page itself, a request, or an address it names, which is fetched once), and for
// any console or page error. Links inside the brand that lead to HTML are followed.
import { domAddresses, watch } from './browser.mjs';
import { addressProblem, answerCache, isBad, sameOrigin, TOOLING } from './lib.mjs';

const keyOf = (url) => {
	const u = new URL(url);
	u.hash = '';
	u.searchParams.sort();
	return u.href;
};

/** Runs `work` over `items`, `limit` at a time. */
async function pool(items, limit, work) {
	const out = new Array(items.length);
	let next = 0;
	await Promise.all(
		Array.from({ length: Math.min(limit, items.length) }, async () => {
			while (next < items.length) {
				const i = next++;
				out[i] = await work(items[i]);
			}
		})
	);
	return out;
}

/**
 * Crawls the brand at `brandUrl` (`http://.../b/demo`) in `context` (signed in), starting from
 * `starts` (addresses inside the brand), and adds one row per page to `results`.
 * `cookie` is used for the answer checks done outside the browser.
 */
export async function crawl({ context, base, brandUrl, cookie, starts, results, maxPages = 220, perPath = 3, label = '' }) {
	const origin = new URL(base).origin;
	const prefix = new URL(brandUrl).pathname.replace(/\/$/, '');
	const answer = answerCache(cookie);
	const queue = [];
	const queued = new Set();
	const variants = new Map();
	const misses = new Map();
	const enqueue = (url, forced = false) => {
		const key = keyOf(url);
		if (queued.has(key)) return;
		const pathOnly = new URL(url).pathname;
		const count = variants.get(pathOnly) ?? 0;
		if (!forced && (count >= perPath || queued.size >= maxPages)) return;
		variants.set(pathOnly, count + 1);
		queued.add(key);
		queue.push(url);
	};
	for (const start of starts) enqueue(start, true);

	const page = await context.newPage();
	const watcher = watch(page, { origin, prefix });
	for (let i = 0; i < queue.length; i++) {
		const url = queue[i];
		const where = `${label}${new URL(url).pathname.slice(prefix.length) || '/'}${new URL(url).search}`;
		watcher.reset();
		const problems = [];
		let response;
		try {
			response = await page.goto(url, { waitUntil: 'load', timeout: 90_000 });
			await watcher.settled();
		} catch (e) {
			problems.push(`could not load: ${e.message.split('\n')[0]}`);
		}
		const status = response?.status() ?? 0;
		if (response && isBad(status)) problems.push(`the page answers ${status}`);
		let addresses = [];
		try {
			addresses = await domAddresses(page);
		} catch (e) {
			problems.push(`could not read the page: ${e.message.split('\n')[0]}`);
		}
		const checks = [];
		const seenHere = new Set();
		for (const found of addresses) {
			const target = new URL(found.url);
			const short = `${target.pathname}${target.search}`;
			const why = addressProblem(found.url, { origin, prefix, kind: found.kind, reload: found.reload });
			if (why && !seenHere.has(`p ${short}`)) {
				seenHere.add(`p ${short}`);
				problems.push(`${found.attr} ${short}: ${why}`);
				misses.set(short, (misses.get(short) ?? 0) + 1);
			}
			if (!sameOrigin(target, origin) || seenHere.has(`a ${keyOf(found.url)}`)) continue;
			if (TOOLING.test(target.pathname)) continue;
			seenHere.add(`a ${keyOf(found.url)}`);
			checks.push(found);
		}
		const answers = await pool(checks, 6, async (found) => ({ found, got: await answer(found.url) }));
		for (const { found, got } of answers) {
			const target = new URL(found.url);
			if (isBad(got.status)) problems.push(`${found.attr} ${target.pathname}${target.search} answers ${got.status || got.error}`);
			else if (
				found.kind === 'link' &&
				found.attr === 'href' &&
				(target.pathname === prefix || target.pathname.startsWith(`${prefix}/`)) &&
				/text\/html/.test(got.type ?? '') &&
				!got.attachment &&
				sameOrigin(new URL(got.url), origin) &&
				new URL(got.url).pathname.startsWith(prefix)
			)
				enqueue(found.url);
		}
		for (const problem of watcher.problems) problems.push(`${problem.what}: ${problem.detail}`);
		const unique = [...new Set(problems)];
		results.add(where, `${watcher.state.requests.length} requests, ${addresses.length} addresses`, unique.length === 0, unique.join(' | '));
	}
	await page.close();
	return { pages: queue.length, misses };
}
