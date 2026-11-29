import { error, json } from '@sveltejs/kit';
import { describeError } from '#lib/server/claude.ts';
import { readSource } from '#lib/server/intake/extract.ts';
import { removeSource, requireSource } from '#lib/server/intake/sources.ts';
import type { RequestHandler } from './$types';

/** Removes a source and its files. */
export const DELETE: RequestHandler = async ({ params }) => {
	try {
		await removeSource(params.id);
	} catch (e) {
		error(404, describeError(e));
	}
	return json({ ok: true });
};

/** Reads a source again (after a failure, or after its reader changed). */
export const POST: RequestHandler = async ({ params, url }) => {
	try {
		await requireSource(params.id);
	} catch (e) {
		error(404, describeError(e));
	}
	void readSource(params.id, url.origin);
	return json({ ok: true });
};
