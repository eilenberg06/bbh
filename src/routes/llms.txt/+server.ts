import { NotAvailable, exportFile } from '#lib/server/export.ts';
import { brandUrl } from '#lib/server/links.ts';
import type { RequestHandler } from './$types';

/**
 * `/llms.txt`, where agents look for it by convention: the brand's `llms.txt` export. On a server
 * without a brand it still answers in the same format, saying there is nothing to build with yet,
 * so an agent does not make a brand up.
 */
export const GET: RequestHandler = async ({ url, fetch }) => {
	try {
		return await exportFile('llms.txt', url.origin, fetch);
	} catch (e) {
		if (!(e instanceof NotAvailable)) throw e;
		const body = [
			'# Brand server (no brand yet)',
			'',
			'> This server holds a brand design system for agents to build with, but no brand has been made here yet.',
			'',
			'Do not make up brand colours, fonts or a logo: build with neutral defaults and tell the person the brand is still to come.',
			'',
			'## Start',
			'',
			`- [Start a brand](${brandUrl(url.origin, '/start')}): where a person begins, with an existing brand or an idea.`
		].join('\n');
		return new Response(`${body}\n`, { headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } });
	}
};
