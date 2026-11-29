import { listRuns } from '#lib/server/capture/runs.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = () => ({ runs: listRuns().filter((r) => r.done).slice(0, 6) });
