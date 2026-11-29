/**
 * The brand's name as a file name, one spelling for every export. A module of its own so that
 * any export can import it at load time without a cycle through the registry (`index.ts`).
 */

/**
 * A file name from a brand name: lower case, dashes, accents dropped and `&` spelt out, so
 * "Bäckerei & Co" is `backerei-and-co`, the same in every export (zip names, registry names,
 * `brand.json`'s id, the token files). A name with nothing usable in it gives `brand`.
 */
export const slug = (name: string) =>
	name
		.normalize('NFKD')
		.replace(/[\u0300-\u036f]/g, '')
		.replace(/ß/g, 'ss')
		.toLowerCase()
		.replace(/&/g, ' and ')
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '') || 'brand';
