import { NotAvailable, exportFile } from '#lib/server/export.ts';
import type { RequestHandler } from './$types';

/**
 * The exports of the brand, each under its file name: brand.json, theme.json, theme.css, logo.svg,
 * logo.png, logo-animated.svg and brand.html. One that does not exist, or cannot be had yet (no
 * brand, no chosen logo, no approved animation), answers 404 with the reason as text.
 */
export const GET: RequestHandler = async ({ params, url, fetch }) => {
	try {
		return await exportFile(params.file, url.origin, fetch);
	} catch (e) {
		if (e instanceof NotAvailable) return new Response(e.message, { status: 404 });
		throw e;
	}
};
