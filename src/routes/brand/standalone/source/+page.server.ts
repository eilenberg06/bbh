import { brandData } from '../../loads.server.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ url }) => brandData(url);
