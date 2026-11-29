import { visibleSources } from '#lib/server/public-view.ts';
import type { PageServerLoad } from './$types';

/**
 * The Voice page reads the words of the brand's material (the words to use and to avoid are
 * stated there), which the kit's layout leaves out of the sources it sends every page. So this
 * page loads the sources whole, under the same name; the public gets only the sentences the page
 * quotes (`public-view.ts`).
 */
export const load: PageServerLoad = async () => ({ sources: await visibleSources() });
