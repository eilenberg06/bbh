import { error } from '@sveltejs/kit';
import { STEPS, type Step } from '#lib/brand.ts';
import type { Mode } from '#lib/components/brand/kit.ts';
import { file } from '#lib/server/board.ts';
import { loadDraft } from '#lib/server/draft.ts';
import { listExports } from '#lib/server/export.ts';

/**
 * What the brand pages need from the server. The normal pages and their standalone twins show the
 * same things, so both load through here.
 */

/** Light unless the address says `?mode=dark`. */
const modeOf = (url: URL): Mode => (url.searchParams.get('mode') === 'dark' ? 'dark' : 'light');

/** The chosen logo as a `data:` address for an `<img>`, the only way an SVG from outside is shown. */
async function logoOf(n: number | undefined): Promise<string | null> {
	if (n === undefined) return null;
	try {
		const svg = await file(`logo-${n}.svg`);
		return svg ? `data:image/svg+xml,${encodeURIComponent(svg)}` : null;
	} catch {
		// A broken board must not take the whole brand page down with it.
		return null;
	}
}

export async function brandData(url: URL) {
	const draft = (await loadDraft()) ?? null;
	return {
		draft,
		mode: modeOf(url),
		origin: url.origin,
		logo: await logoOf(draft?.chosen.logo),
		// Every format there is, with why it cannot be had yet, as export_brand lists them.
		exports: draft ? await listExports(draft, url.origin) : []
	};
}

export async function optionsData(url: URL, step: string) {
	if (!(STEPS as readonly string[]).includes(step)) error(404, `There is no step called "${step}".`);
	return { draft: (await loadDraft()) ?? null, mode: modeOf(url), step: step as Step };
}
