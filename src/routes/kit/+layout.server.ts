import type { Mode } from '#lib/components/brand/kit.ts';
import { audit } from '#lib/server/audit/index.ts';
import { file } from '#lib/server/board.ts';
import { loadDraft } from '#lib/server/draft.ts';
import { listExports } from '#lib/server/export.ts';
import { listSources } from '#lib/server/intake/sources.ts';
import { open } from '#lib/audit.ts';
import { gateStates, isComplete, readyToSignOff, workLeft } from '#lib/gates.ts';
import type { LayoutServerLoad } from './$types';

/**
 * What every page of the kit gets (a page reads it from its own `data`): the brand, its logo, its
 * sources, the exports, whether the design system is complete and what is still open on the way.
 * Light unless the address says `?mode=dark`.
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
	const gates = draft ? gateStates(draft, findings, sources) : [];
	return {
		draft,
		mode,
		origin: url.origin,
		/** The chosen logo as a `data:` address. Only ever the source of an `<img>` or a CSS background. */
		logo,
		sources,
		exports: draft ? await listExports(draft, url.origin, fetch) : [],
		/** True when every gate is passed and the design system is signed off. Until then the kit says it is a draft. */
		complete: draft ? isComplete(gates) : false,
		/** True when nothing is left but the sign-off. */
		ready: draft ? readyToSignOff(gates) : false,
		published: draft?.published ?? null,
		/** The findings nobody has accepted yet, of every severity, most severe first. The draft banner counts them. */
		findings: open(findings, 'nice'),
		/** Every gate in order, with what it still needs besides the sign-off (the banner says that one itself). */
		gates: gates.map((state) => ({ id: state.gate.id, title: state.gate.title, passed: state.passed, missing: workLeft(state) })),
		/** When this was loaded, for the footer's date while the kit is a draft. */
		asOf: new Date().toISOString()
	};
};
