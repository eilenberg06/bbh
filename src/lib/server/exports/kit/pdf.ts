import { existsSync } from 'node:fs';
import { chromium, type Page } from 'playwright';
import { CHAPTERS, pagesParam } from '../../../../routes/kit/print/chapters.ts';
import { openPdf } from '../../intake/pdf/document.ts';
import { withBrandPage } from '../../render.ts';

/**
 * `brand-guidelines.pdf`: the printed kit (`/kit/print`) rendered by Chromium to A4.
 *
 * Chromium gets the page from this server in-process (`render.ts`), waits until every font and picture is in,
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

/**
 * Renders the printed kit of the current brand to a PDF. Chromium gets the page in-process, as
 * the visitor who asked (`render.ts`): an unpublished brand prints for its team, and a public
 * visitor gets the public kit.
 */
export async function renderGuidelines(): Promise<Uint8Array> {
	return withBrandPage({}, async (page, at) => {
		const address = (query: string) => `${at('/kit/print')}?${query}`;
		const scale = `scale=${PRINT_SCALE}`;
		await load(page, address(scale));
		const first = new Uint8Array(await print(page));
		// The page numbers are an extra: where the print cannot be read back, it goes out without them.
		let pages: (number | null)[];
		try {
			pages = await chapterPages(first);
		} catch (e) {
			console.error('[kit pdf] the page numbers of the contents could not be read:', e);
			return first;
		}
		if (pages.every((n) => n === null)) return first;
		// The contents are one page either way, so the numbers found hold for the second print.
		await load(page, address(`${scale}&pages=${encodeURIComponent(pagesParam(pages))}`));
		return new Uint8Array(await print(page));
	});
}
