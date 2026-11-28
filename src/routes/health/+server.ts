import type { RequestHandler } from './$types';

/** Liveness check for the host (Railway's healthcheckPath). */
export const GET: RequestHandler = () => new Response('ok');
