import { standalone } from '../../document.server.ts';
import type { RequestHandler } from './$types';

/** The options of one step as one self-contained HTML document. `?mode=dark` gives the dark version. */
export const GET: RequestHandler = ({ fetch, url, params }) =>
	standalone(fetch, `/brand/standalone/source/options/${encodeURIComponent(params.step)}${url.search}`);
