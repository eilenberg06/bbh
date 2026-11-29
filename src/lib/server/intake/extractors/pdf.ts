import type { Extractor } from '../extract.ts';
import { MAX_TEXT } from '../extract.ts';
import { readPdf } from '../pdf/read.ts';
import { sourceBytes } from '../sources.ts';

/**
 * An uploaded PDF: brand guidelines, a deck, a leaflet. Its text, typefaces, colours, pages,
 * pictures and logos are read by `pdf/read.ts`; what they mean for the brand is decided later,
 * when the brand is adopted from its sources.
 */

export const extractor: Extractor = {
	kinds: ['pdf'],
	async read(source, context) {
		const bytes = await sourceBytes(source);
		if (!/^\s*%PDF-/.test(bytes.subarray(0, 1024).toString('latin1')))
			throw new Error(`${source.name} is not a PDF: it does not start the way every PDF does.`);
		return readPdf(new Uint8Array(bytes), context.dir, { upload: source.file?.path, maxText: MAX_TEXT });
	}
};
