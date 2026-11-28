import fs from 'node:fs';
import path from 'node:path';
import { error } from '@sveltejs/kit';
import { runDir } from '#lib/server/capture/runs.ts';
import type { Brand } from '#lib/brand-json.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ params }) => {
	let dir: string;
	try {
		dir = runDir(params.id);
	} catch {
		error(404, 'No such capture');
	}
	if (!fs.existsSync(path.join(dir, 'input.json'))) error(404, 'No such capture');
	const input = JSON.parse(fs.readFileSync(path.join(dir, 'input.json'), 'utf8')) as { url: string; guidelineUrl?: string };
	const f = path.join(dir, 'brand.json');
	const brand: Brand | null = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : null;
	return { id: params.id, url: input.url, guidelineUrl: input.guidelineUrl, brand };
};
