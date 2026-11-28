import { slug, type Exporter } from '../index.ts';
import { brandCss } from '../frameworks/html/css.ts';
import { logoScript } from '../frameworks/html/logo.ts';
import { componentsPage } from '../frameworks/html/page.ts';

/**
 * The brand without any framework or build step: `brand.css` (the tokens, and classes for button,
 * badge, card, input, label, separator and the blocks), `brand-logo.js` (the logo as the custom
 * element `<brand-logo>`), and `components.html`, a page with both inside that shows every
 * component with its HTML and opens from the disk.
 */

const headers = (type: string, extra: Record<string, string> = {}) => ({
	'content-type': `${type}; charset=utf-8`,
	'cache-control': 'no-store',
	'x-content-type-options': 'nosniff',
	...extra
});

export const exporters: Exporter[] = [
	{
		file: 'brand.css',
		title: 'CSS for plain HTML',
		what: 'The brand as one stylesheet for a page without a framework: every token as a CSS variable, light and dark, the fonts, and classes for button, badge, card, input and the blocks.',
		group: 'components',
		install: 'curl -fsSL {url} -o brand.css',
		// Pages on other sites may link it, and a font in it may be read by their scripts.
		build: async (context) => new Response(await brandCss(context), { headers: headers('text/css', { 'access-control-allow-origin': '*' }) })
	},
	{
		file: 'brand-logo.js',
		title: 'Logo element',
		what: 'The logo as a custom element, <brand-logo>, in one script with the drawing inside: in its colours, in one colour, with or without the name. No build step.',
		group: 'components',
		install: 'curl -fsSL {url} -o brand-logo.js',
		build: (context) =>
			new Response(logoScript(context), { headers: headers('text/javascript', { 'access-control-allow-origin': '*' }) })
	},
	{
		file: 'components.html',
		title: 'Components page',
		what: 'Every component of brand.css and the logo element on one page, light and dark, each with its HTML to copy. One file that opens from the disk.',
		group: 'components',
		async build(context) {
			// A file to keep and open from the disk. Opened from this server instead, it runs in a
			// sandbox of its own, away from this server's pages.
			return new Response(await componentsPage(context), {
				headers: headers('text/html', {
					'content-disposition': `attachment; filename="${slug(context.draft.name)}-components.html"`,
					'content-security-policy': 'sandbox allow-scripts'
				})
			});
		}
	}
];
