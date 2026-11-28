import type { ExportContext } from '../../index.ts';
import { logoValue } from '../registry.ts';
import TEMPLATE from './brand-logo.js.txt?raw';

/**
 * `brand-logo.js`: the logo as a custom element (`<brand-logo>`), a classic script so it works
 * from `<script src>` on any page and from a file opened on the disk, where browsers refuse
 * modules. The drawing is the one the components inline (`inlineLogo`: checked again, ids
 * renamed with a marker each instance replaces); it lives in the element's shadow root, so the
 * page's styles cannot reach it and its ids cannot clash with the page's.
 */

/** A text as a JavaScript string that can also sit inside an HTML `<script>`. */
const jsString = (text: string) => JSON.stringify(text).replace(/</g, '\\u003c');

export function logoScript(context: ExportContext): string {
	// The name in the comment at the top: nothing that ends the comment or reads as a tag.
	const title = context.draft.name.replace(/\*\//g, '* /').replace(/[<>\r\n]+/g, ' ');
	return TEMPLATE.replace('__TITLE__', () => title)
		.replace('__NAME__', () => jsString(context.draft.name))
		.replace('__LOGO__', () => logoValue(context).value);
}
