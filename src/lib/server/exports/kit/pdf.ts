import { existsSync } from 'node:fs';
import { chromium, type Browser, type Page } from 'playwright';
import { CHAPTERS, pagesParam } from '../../../../routes/kit/print/chapters.ts';
import { openPdf } from '../../intake/pdf/document.ts';
import { brandUrl } from '../../links.ts';

/**
 * `brand-guidelines.pdf`: the printed kit (`/kit/print`) rendered by Chromium to A4.
 *
 * Chromium opens the page from this server itself, waits until every font and picture is in,
 * and prints it with its backgrounds, the fonts embedded and an outline (bookmarks) made from the
 * chapter headings. The outline says which page each chapter starts on; the page is then printed
 * a second time with those numbers in its contents. A browser can print the page the same way
 * by hand, only without the page numbers in the contents.
 *
 * Takes a few seconds and a browser; `cache.ts` makes sure it runs once per change of the brand.
 */

/** How much smaller than the screen the page is set: more of a line fits, type stays above 9 pt. */
export const PRINT_SCALE = 0.8;

/** Long enough for a slow font server, short enough that a request does not hang for ever. */
const LOAD_TIMEOUT = 60_000;

const LOOPBACK = /^(localhost|127(?:\.\d+){3}|\[::1\])$/;

/**
 * Where Chromium reaches this server. Behind a proxy (Railway) the brand's address is a public
 * one; Chromium then talks to the server where it listens on this machine instead, and the
 * forwarded headers tell the server the public address, so the page's own links stay right.
 */
export function localAddress(origin: string): { base: string; headers: Record<string, string> } {
	const url = new URL(origin);
	if (LOOPBACK.test(url.hostname)) return { base: url.origin, headers: {} };
	return {
		base: `http://127.0.0.1:${process.env.PORT || 3000}`,
		headers: { 'x-forwarded-host': url.host, 'x-forwarded-proto': url.protocol.replace(':', '') }
	};
}

/** Where Chromium is, when Playwright's own download is not there (the sandbox has one ready). */
const FALLBACK = () => process.env.CHROMIUM_PATH || '/opt/pw-browsers/chromium';

/** Whether a browser can be started here at all; checked without starting one. */
export function browserAvailable(): boolean {
	try {
		if (existsSync(chromium.executablePath())) return true;
	} catch {
		// Playwright knows no path for this platform.
	}
	return existsSync(FALLBACK());
}

/**
 * Starts Chromium as the capture does (`capture/crawl/crawl.ts`), and through the machine's HTTPS
 * proxy if it has one, so the page's web fonts load where only the proxy reaches the internet.
 */
async function launch(): Promise<Browser> {
	const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: 'localhost,127.0.0.1,[::1]' } : undefined;
	try {
		return await chromium.launch({ proxy });
	} catch {
		if (existsSync(FALLBACK())) return chromium.launch({ executablePath: FALLBACK(), proxy });
		throw new Error('Chromium is not installed on this server, so the guidelines cannot be printed (npx playwright install chromium).');
	}
}

/** Opens the printed kit and waits until it is complete: the page, its fonts and every picture. */
async function load(page: Page, url: string): Promise<void> {
	const response = await page.goto(url, { waitUntil: 'networkidle', timeout: LOAD_TIMEOUT });
	if (!response?.ok()) throw new Error(`The printed kit could not be opened: ${url} answered ${response?.status() ?? 'nothing'}.`);
	await page.emulateMedia({ media: 'print' });
	await page.evaluate(async () => {
		await document.fonts.ready;
		await Promise.all(
			[...document.images].map((image) => (image.complete ? undefined : image.decode().catch(() => undefined)))
		);
	});
}

const print = (page: Page) =>
	page.pdf({
		format: 'A4',
		printBackground: true,
		preferCSSPageSize: true,
		scale: PRINT_SCALE,
		outline: true,
		tagged: true
	});

/**
 * The page each chapter starts on, from the PDF's outline: the chapters are the page's only
 * `<h1>`s, so they are the outline's top level, found by their titles. Null where one is missing.
 */
export async function chapterPages(pdf: Uint8Array): Promise<(number | null)[]> {
	const doc = await openPdf(pdf);
	try {
		const outline = (await doc.getOutline()) ?? [];
		return await Promise.all(
			CHAPTERS.map(async (chapter) => {
				const item = outline.find((entry) => entry.title.trim() === chapter.title);
				if (!item?.dest) return null;
				const dest = typeof item.dest === 'string' ? await doc.getDestination(item.dest) : item.dest;
				const ref = dest?.[0];
				if (!ref || typeof ref !== 'object') return null;
				return (await doc.getPageIndex(ref as { num: number; gen: number })) + 1;
			})
		);
	} finally {
		await doc.loadingTask.destroy().catch(() => {});
	}
}

/** Renders the printed kit of the brand at `origin` to a PDF. */
export async function renderGuidelines(origin: string): Promise<Uint8Array> {
	const { base, headers } = localAddress(origin);
	const address = (query: string) => `${brandUrl(base, '/kit/print')}?${query}`;
	const browser = await launch();
	try {
		const context = await browser.newContext({ extraHTTPHeaders: headers });
		const page = await context.newPage();
		const scale = `scale=${PRINT_SCALE}`;
		await load(page, address(scale));
		const first = new Uint8Array(await print(page));
		const pages = await chapterPages(first);
		if (pages.every((n) => n === null)) return first;
		// The contents are one page either way, so the numbers found hold for the second print.
		await load(page, address(`${scale}&pages=${encodeURIComponent(pagesParam(pages))}`));
		return new Uint8Array(await print(page));
	} finally {
		await browser.close();
	}
}
