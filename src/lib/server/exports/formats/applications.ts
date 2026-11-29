import { APPLICATIONS, parsePngFile, pixels, pngFile, type Application } from '#lib/components/kit/applications/applications.ts';
import { crc32 } from 'node:zlib';
import { slug } from '../slug.ts';
import { fontFaceCss } from '#lib/theme.ts';
import { currentBrand } from '../../brands/context.ts';
import { onAnyChange } from '../../draft.ts';
import { brandUrl } from '../../links.ts';
import { RETRY_AFTER, RenderBusy, withBrandPage } from '../../render.ts';
import type { ExportContext, Exporter } from '../index.ts';

/**
 * The kit's Applications as pictures: each piece (`/kit/applications?only=<name>`) opened in
 * Chromium at its real size and taken as a PNG, `applications/<name>.png` (and `-dark.png` for the
 * dark version). A render takes seconds, so renders take turns (`render.ts`) and each picture is
 * kept until its brand changes.
 *
 * The browser never goes to the network for this server's pages: `render.ts` answers every
 * request for the brand's pages through the request's own fetch, so the picture is of exactly
 * what this server would show, also for a brand that is not public, and works behind any proxy.
 */

/**
 * Pictures made since a brand last changed, per brand, by whom they were made for (the public
 * sees the public kit, so its pictures are kept apart from the team's), address and file name.
 */
const shared = globalThis as { __bbhApplicationPngs?: Map<string, Map<string, Promise<Uint8Array>>>; __bbhApplicationWatch?: () => void };
const pictures = (shared.__bbhApplicationPngs ??= new Map());
// One listener for the life of the server, even when this module is loaded again in dev: a
// change of one brand drops that brand's pictures only.
shared.__bbhApplicationWatch ??= onAnyChange((brand) => pictures.delete(brand));

/** The current brand's pictures. */
function madeHere(): Map<string, Promise<Uint8Array>> {
	const brand = currentBrand().brand.id;
	let mine = pictures.get(brand);
	if (!mine) pictures.set(brand, (mine = new Map()));
	return mine;
}

const TIMEOUT = 45_000;

/** Opens the piece in Chromium at its real size and takes it as a PNG. */
function render(context: ExportContext, app: Application, mode: 'light' | 'dark'): Promise<Uint8Array> {
	const viewport = { width: Math.ceil(app.width), height: Math.ceil(app.height) };
	return withBrandPage({ viewport, deviceScaleFactor: app.scale }, async (page, address) => {
		page.setDefaultTimeout(TIMEOUT);
		const response = await page.goto(address(`/kit/applications?only=${encodeURIComponent(app.name)}${mode === 'dark' ? '&mode=dark' : ''}`), {
			waitUntil: 'load'
		});
		if (!response?.ok()) throw new Error(`the page of the piece answered ${response?.status() ?? 'nothing'}`);
		// The brand's own font files once more, should the page's own rules not have loaded them.
		const faces = fontFaceCss([context.look], (url) => brandUrl(context.origin, url));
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
		return app.dpi ? withResolution(new Uint8Array(png), app.dpi) : new Uint8Array(png);
	});
}

/**
 * Writes the resolution into a PNG (a `pHYs` chunk right after the header), without touching its
 * pixels: a browser's picture says nothing about its size on paper, so a layout program would
 * place a 300 dpi business card three to four times too large.
 */
export function withResolution(png: Uint8Array, dpi: number): Uint8Array {
	// 8 bytes of signature, then IHDR: length, name, 13 bytes, CRC.
	const after = 33;
	const name = (at: number) => String.fromCharCode(...png.subarray(at + 4, at + 8));
	if (png.length < after + 12 || name(8) !== 'IHDR') return png;
	// A picture that already says its resolution keeps it.
	for (let at = after; at + 12 <= png.length; ) {
		const type = name(at);
		if (type === 'pHYs') return png;
		if (type === 'IDAT') break;
		at += 12 + new DataView(png.buffer, png.byteOffset + at, 4).getUint32(0);
	}
	const perMetre = Math.round(dpi / 0.0254);
	const chunk = new Uint8Array(21);
	const view = new DataView(chunk.buffer);
	view.setUint32(0, 9);
	chunk.set([0x70, 0x48, 0x59, 0x73], 4);
	view.setUint32(8, perMetre);
	view.setUint32(12, perMetre);
	// The unit: 1 is the metre.
	chunk[16] = 1;
	view.setUint32(17, crc32(chunk.subarray(4, 17)));
	const out = new Uint8Array(png.length + chunk.length);
	out.set(png.subarray(0, after), 0);
	out.set(chunk, after);
	out.set(png.subarray(after), after + chunk.length);
	return out;
}

/** The picture of a piece: the one made since the brand last changed, or a new one when the renders before it are done. */
function pictureOf(context: ExportContext, app: Application, mode: 'light' | 'dark'): Promise<Uint8Array> {
	const made = madeHere();
	const file = `${currentBrand().access === 'public' ? 'public' : 'team'}|${context.origin}|${pngFile(app.name, mode)}`;
	const known = made.get(file);
	if (known) return known;
	// Renders of every kind and brand take turns in `render.ts`.
	const next = render(context, app, mode);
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
				if (e instanceof RenderBusy)
					return new Response(e.message, { status: 503, headers: { 'content-type': 'text/plain; charset=utf-8', 'retry-after': String(RETRY_AFTER) } });
				const why = e instanceof Error ? e.message.split('\n')[0] : String(e);
				return new Response(`The ${wanted.app.title.toLowerCase()} could not be drawn as a picture: ${why}`, {
					status: 503,
					headers: { 'content-type': 'text/plain; charset=utf-8' }
				});
			}
		}
	}
];
