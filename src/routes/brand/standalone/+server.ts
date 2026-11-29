import { standalone } from './document.server.ts';
import type { RequestHandler } from './$types';

/** The brand page as one self-contained HTML document. `?mode=dark` gives the dark version. */
export const GET: RequestHandler = ({ url }) => standalone(`/brand/standalone/source${url.search}`);
