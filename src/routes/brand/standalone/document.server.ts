/**
 * Turns a page rendered under /brand/standalone/source into a document that asks this server for
 * nothing. SvelteKit already leaves out the script (`csr = false`) and puts the CSS in a <style>
 * block (`inlineStyleThreshold`), but a build still adds a switched-off <link> to the stylesheet
 * file it has just inlined, as a marker for its own client code. Nothing loads through it, yet it
 * points back here, so it is taken out. What is left to fetch is the Google Fonts stylesheet.
 */

const MARKER = /[ \t]*<link\b(?=[^>]*\brel="stylesheet")(?=[^>]*\bdisabled\b)[^>]*>\n?/g;

/** Svelte's markers for its client code. No comment in these pages carries meaning. */
const COMMENTS = /<!--[\s\S]*?-->/g;

export async function standalone(fetch: typeof globalThis.fetch, source: string): Promise<Response> {
	const page = await fetch(source);
	// Without a script nothing reads the hydration comments either; they only add weight.
	const html = (await page.text()).replace(MARKER, '').replace(COMMENTS, '');
	return new Response(html, {
		status: page.status,
		// The brand changes with every step: a stored copy would show an old state.
		headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }
	});
}
