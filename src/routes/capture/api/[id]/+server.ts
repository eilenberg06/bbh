import fs from 'node:fs';
import path from 'node:path';
import { json } from '@sveltejs/kit';
import { runDir } from '#lib/server/capture/runs.ts';
import type { RequestHandler } from './$types';

/** A finished capture's brand.json. */
export const GET: RequestHandler = ({ params }) => {
	try {
		const f = path.join(runDir(params.id), 'brand.json');
		if (!fs.existsSync(f)) return json({ error: 'not ready' }, { status: 404 });
		return new Response(fs.readFileSync(f), { headers: { 'content-type': 'application/json' } });
	} catch {
		return json({ error: 'not found' }, { status: 404 });
	}
};
