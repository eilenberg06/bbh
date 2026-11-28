import fs from 'node:fs';
import path from 'node:path';
import { error, fail, redirect } from '@sveltejs/kit';
import { runDir } from '#lib/server/capture/runs.ts';
import { captureState } from '#lib/server/capture/tools.ts';
import { describeError } from '#lib/server/claude.ts';
import { brandPath } from '#lib/server/links.ts';
import { isReading, readSource } from '#lib/server/intake/extract.ts';
import { addSource, listSources, patchSource } from '#lib/server/intake/sources.ts';
import type { Brand } from '#lib/brand-json.ts';
import type { Actions, PageServerLoad } from './$types';

/**
 * The board of one capture, and the way from it into the studio: "Continue with this brand in the
 * studio" makes the capture a website source of the brand (if it is not one already) and opens
 * the studio, where the source is read from this capture without opening the site again.
 */

type Input = { url: string; guidelineUrl?: string };

function captureInput(id: string): { dir: string; input: Input } {
	let dir: string;
	try {
		dir = runDir(id);
	} catch {
		error(404, 'No such capture');
	}
	if (!fs.existsSync(path.join(dir, 'input.json'))) error(404, 'No such capture');
	return { dir, input: JSON.parse(fs.readFileSync(path.join(dir, 'input.json'), 'utf8')) as Input };
}

/** The address without what does not change the page, to tell whether two sources are the same site. */
const plain = (url?: string) => (url ?? '').replace(/^https?:\/\/(www\.)?/i, '').replace(/[#?].*$/, '').replace(/\/(index\.html?)?$/i, '');

export const load: PageServerLoad = async ({ params }) => {
	const { dir, input } = captureInput(params.id);
	const f = path.join(dir, 'brand.json');
	const brand: Brand | null = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : null;
	const source = (await listSources()).find((entry) => entry.kind === 'website' && entry.captureId === params.id);
	return {
		id: params.id,
		url: input.url,
		guidelineUrl: input.guidelineUrl,
		brand,
		source: source ? { id: source.id, status: source.status } : null,
		state: captureState(params.id).state
	};
};

export const actions: Actions = {
	continue: async ({ params, url }) => {
		const { input } = captureInput(params.id);
		const state = captureState(params.id);
		if (state.state === 'failed' || state.state === 'gone')
			return fail(409, { message: 'This capture has no result to continue with. Start a new capture of the site.' });
		const sources = await listSources();
		if (!sources.some((entry) => entry.kind === 'website' && entry.captureId === params.id)) {
			try {
				// The same site added before from another capture: point it at this one rather than keep both
				// (unless that one is being read right now; then this becomes a source of its own).
				const same = sources.find((entry) => entry.kind === 'website' && !isReading(entry.id) && plain(entry.url) === plain(input.url) && plain(entry.guidelineUrl) === plain(input.guidelineUrl));
				const id = same?.id ?? (await addSource({ kind: 'website', url: input.url, guidelineUrl: input.guidelineUrl })).id;
				await patchSource(id, { captureId: params.id, extract: undefined, status: 'queued', error: undefined });
				void readSource(id, url.origin);
			} catch (e) {
				return fail(400, { message: describeError(e) });
			}
		}
		redirect(303, brandPath('/studio'));
	}
};
