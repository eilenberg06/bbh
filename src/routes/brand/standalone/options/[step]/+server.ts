import { error } from '@sveltejs/kit';
import { STEPS } from '#lib/brand.ts';
import { standalone } from '../../document.server.ts';
import type { RequestHandler } from './$types';

/** The options of one step as one self-contained HTML document. `?mode=dark` gives the dark version. */
export const GET: RequestHandler = ({ url, params }) => {
	if (!(STEPS as readonly string[]).includes(params.step)) error(404, `There is no step called "${params.step}".`);
	return standalone(`/brand/standalone/source/options/${params.step}${url.search}`);
};
