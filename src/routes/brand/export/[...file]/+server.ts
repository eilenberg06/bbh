import { createHash } from 'node:crypto';
import { maybeBrand } from '#lib/server/brands/context.ts';
import { loadDraft } from '#lib/server/draft.ts';
import { NotAvailable, exportFile, logoVersion, storedLogoVersion } from '#lib/server/export.ts';
import { RETRY_AFTER, RenderBusy } from '#lib/server/render.ts';
import type { RequestHandler } from './$types';

/**
 * The exports of the brand, each under its file name: brand.json, theme.json, theme.css, logo.svg,
 * logo.png, logo-animated.svg and brand.html, and every format of `exports/formats/`. One that does
 * not exist, or cannot be had yet (no brand, no chosen logo, no approved animation), answers 404
 * with the reason as text. A render that cannot start because too many wait answers 503 with
 * `Retry-After`.
 *
 * Every file carries an ETag of its bytes and is sent `private, no-cache`, so a page that shows a
 * dozen logo versions asks again and gets 304 instead of the bytes. `logo.svg?v=<version>` (see
 * `logoHref`) is the one address that never changes its content: when `v` is the logo's version
 * it may be kept for a year (by anyone only for the public's view of a signed-off brand).
 */
export const GET: RequestHandler = async ({ params, url, fetch, request }) => {
	try {
		const asked = params.file === 'logo.svg' ? url.searchParams.get('v') : null;
		// The version pages ask with is that of the stored drawing (`logoHref`, the kit's `logoAddress`).
		const stored = asked ? await storedLogoVersion((await loadDraft()) ?? ({ chosen: {} } as never)) : undefined;
		return await revalidated(await exportFile(params.file, url.origin, fetch), request, asked !== null && asked === stored);
	} catch (e) {
		if (e instanceof NotAvailable) return new Response(e.message, { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8' } });
		if (e instanceof RenderBusy)
			return new Response(e.message, { status: 503, headers: { 'content-type': 'text/plain; charset=utf-8', 'retry-after': String(RETRY_AFTER) } });
		throw e;
	}
};

/** The response with an ETag and the caching above; 304 when the client has these bytes already. */
async function revalidated(response: Response, request: Request, fixed: boolean): Promise<Response> {
	// Font files keep their own headers (CORS, a short public cache); errors are not cached.
	if (response.status !== 200 || response.headers.has('access-control-allow-origin')) return response;
	const bytes = new Uint8Array(await response.arrayBuffer());
	const hash = createHash('sha1').update(bytes).digest('hex');
	const headers = new Headers(response.headers);
	const etag = `"${hash.slice(0, 20)}"`;
	headers.set('etag', etag);
	headers.set('cache-control', fixed ? `${maybeBrand()?.access === 'public' ? 'public' : 'private'}, max-age=31536000, immutable` : 'private, no-cache');
	const known = request.headers.get('if-none-match');
	if (known && known.split(',').some((tag) => tag.trim().replace(/^W\//, '') === etag)) return new Response(null, { status: 304, headers });
	return new Response(bytes as BodyInit, { status: 200, headers });
}
