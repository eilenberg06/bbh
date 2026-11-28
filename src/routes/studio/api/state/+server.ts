import { json } from '@sveltejs/kit';
import { studioState } from '#lib/server/studio/state.ts';
import type { RequestHandler } from './$types';

/** The whole state of the studio (`StudioState`). */
export const GET: RequestHandler = async () => json(await studioState(), { headers: { 'cache-control': 'no-store' } });
