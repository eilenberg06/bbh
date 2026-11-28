import type { Mode } from '#lib/components/brand/kit.ts';
import { audit } from '#lib/server/audit/index.ts';
import { file } from '#lib/server/board.ts';
import { loadDraft } from '#lib/server/draft.ts';
import { listExports } from '#lib/server/export.ts';
import { listSources } from '#lib/server/intake/sources.ts';
import { gateStates, isComplete } from '#lib/gates.ts';
import type { LayoutServerLoad } from './$types';

/**
 * What every page of the kit gets (a page reads it from its own `data`): the brand, its logo, its
 * sources, the exports, and whether the design system is complete. Light unless the address says
 * `?mode=dark`.
 */
export const load: LayoutServerLoad = async ({ url, fetch }) => {
	const draft = (await loadDraft()) ?? null;
	const mode: Mode = url.searchParams.get('mode') === 'dark' ? 'dark' : 'light';
	const sources = await listSources();
	let logo: string | null = null;
	if (draft?.chosen.logo !== undefined) {
		const svg = await file(`logo-${draft.chosen.logo}.svg`).catch(() => undefined);
		logo = svg ? `data:image/svg+xml,${encodeURIComponent(svg)}` : null;
	}
	const findings = draft ? await audit(draft) : [];
	return {
		draft,
		mode,
		origin: url.origin,
		/** The chosen logo as a `data:` address. Only ever the source of an `<img>` or a CSS background. */
		logo,
		sources,
		exports: draft ? await listExports(draft, url.origin, fetch) : [],
		/** True when every gate is passed. Until then the kit says it is a draft. */
		complete: draft ? isComplete(gateStates(draft, findings, sources)) : false,
		published: draft?.published ?? null
	};
};
