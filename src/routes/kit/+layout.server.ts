import type { Mode } from '#lib/components/brand/kit.ts';
import { audit } from '#lib/server/audit/index.ts';
import { file } from '#lib/server/board.ts';
import { loadDraft } from '#lib/server/draft.ts';
import { listExports } from '#lib/server/export.ts';
import { listSources } from '#lib/server/intake/sources.ts';
import { open } from '#lib/audit.ts';
import { gateStates, isComplete, readyToSignOff, workLeft } from '#lib/gates.ts';
import type { Source } from '#lib/intake.ts';
import type { FindingLine } from '#lib/components/kit/shell/nav.ts';
import type { LayoutServerLoad } from './$types';

/**
 * What every page of the kit gets (a page reads it from its own `data`): the brand, its logo, its
 * sources, the exports, whether the design system is complete and what is still open on the way.
 * Light unless the address says `?mode=dark`.
 *
 * It is rendered into every page, so it carries only what the pages read: the sources without
 * their words (a website's pages can be tens of thousands of characters; the Voice and
 * Applications pages, which read them, load the whole sources themselves), and the findings as
 * the lines the draft banner counts.
 */

/** A source without its text: everything else (facts, colours, fonts, logos, pictures, copy) stays. */
function withoutText(source: Source): Source {
	const { text: _text, ...rest } = source;
	if (!rest.extract) return rest;
	const { text: _words, ...extract } = rest.extract;
	return { ...rest, extract };
}

const line = ({ id, rule, area, severity, title, accepted }: FindingLine): FindingLine => ({ id, rule, area, severity, title, ...(accepted ? { accepted } : {}) });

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
		/** Without their words; a page that reads them loads them (`voice`, `applications`). */
		sources: sources.map(withoutText),
		exports: draft ? await listExports(draft, url.origin, fetch) : [],
		/** True when every gate is passed and the design system is signed off. Until then the kit says it is a draft. */
		complete: draft ? isComplete(gates) : false,
		/** True when nothing is left but the sign-off. */
		ready: draft ? readyToSignOff(gates) : false,
		published: draft?.published ?? null,
		/** The findings nobody has accepted yet, of every severity, most severe first, as one line each. The draft banner counts them. */
		findings: open(findings, 'nice').map(line),
		/** Every gate in order, with what it still needs besides the sign-off (the banner says that one itself). */
		gates: gates.map((state) => ({ id: state.gate.id, title: state.gate.title, passed: state.passed, missing: workLeft(state) })),
		/** When this was loaded, for the footer's date while the kit is a draft. */
		asOf: new Date().toISOString()
	};
};
