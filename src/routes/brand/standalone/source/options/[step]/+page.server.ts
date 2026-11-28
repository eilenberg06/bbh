import { optionsData } from '../../../../loads.server.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ url, params }) => optionsData(url, params.step);
