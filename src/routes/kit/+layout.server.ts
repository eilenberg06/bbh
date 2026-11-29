import type { Mode } from '#lib/components/brand/kit.ts';
import { audit } from '#lib/server/audit/index.ts';
import { file } from '#lib/server/board.ts';
import { loadDraft } from '#lib/server/draft.ts';
import { listExports } from '#lib/server/export.ts';
import { brandPath } from '#lib/server/links.ts';
import type { Draft } from '#lib/brand.ts';
import type { ExportEntry } from '#lib/exports.ts';
import { lookOf } from '#lib/theme.ts';
import { ownModeOf } from '#lib/components/kit/shell/nav.ts';
import { frameLogos, logoAddress } from './logo-grounds.ts';
import { luminance } from './logos/measure.ts';
import { listSources } from '#lib/server/intake/sources.ts';
import { exportDraft, publicSources, viewer } from '#lib/server/public-view.ts';
import { open } from '#lib/audit.ts';
import { gateStates, isComplete, readyToSignOff, workLeft } from '#lib/gates.ts';
import type { Source } from '#lib/intake.ts';
import type { FindingLine } from '#lib/components/kit/shell/nav.ts';
import type { LayoutServerLoad } from './$types';

/**
 * What every page of the kit gets (a page reads it from its own `data`): the brand, its logo, its
 * sources, the exports, whether the design system is complete and what is still open on the way.
 * In the brand's own mode (`Palette.ownMode`, light unless it is a dark-first brand) unless the
 * address names one (`?mode=dark`, `?mode=light`).
 *
 * It is rendered into every page, so it carries only what the pages read: the sources without
 * their words (a website's pages can be tens of thousands of characters; the Voice and
 * Applications pages, which read them, load the whole sources themselves), and the findings as
 * the lines the draft banner counts.
 *
 * `viewer` says who is looking: `public` (anyone, on a published brand), `member` or `admin`. The
 * public gets the brand as the kit shows it and nothing behind it (`public-view.ts`): a trimmed
 * draft and trimmed sources, no findings, and the gates without what each still needs. The team
 * gets all of it.
 */

/** A source without its text: everything else (facts, colours, fonts, logos, pictures, copy) stays. */
function withoutText(source: Source): Source {
	const { text: _text, ...rest } = source;
	if (!rest.extract) return rest;
	const { text: _words, ...extract } = rest.extract;
	return { ...rest, extract };
}

/**
 * The file of the logo that reads on the kit's light and dark page, chosen as the Logos page
 * chooses (`logo-grounds.ts`): the logo itself and the logo pack's versions, measured.
 */
async function readableLogos(
	draft: Draft,
	logo: string,
	svg: string,
	exports: ExportEntry[],
	fetch: typeof globalThis.fetch
): Promise<Record<Mode, string | null>> {
	const files: Record<string, { address: string; svg: string }> = { 'logo.svg': { address: logo, svg } };
	// Every drawn version the logo pack lists (not icons or the animation), so a new one counts too.
	const versions = exports.filter(
		(item) => !item.unavailable && /^logo-[\w-]+\.svg$/.test(item.file) && item.file !== 'logo-animated.svg'
	);
	await Promise.all(
		versions.map(async (entry) => {
			const name = entry.file;
			const address = brandPath(entry.href);
			const response = await fetch(address).catch(() => undefined);
			if (response?.ok) files[name] = { address, svg: await response.text() };
		})
	);
	const look = lookOf(draft);
	const grounds = { light: look.colors.light.background, dark: look.colors.dark.background, brand: look.colors.light.primary };
	return frameLogos(files, grounds, (luminance(look.colors.light['primary-foreground']) ?? 1) > 0.4);
}

const line = ({ id, rule, area, severity, title, accepted }: FindingLine): FindingLine => ({ id, rule, area, severity, title, ...(accepted ? { accepted } : {}) });

export const load: LayoutServerLoad = async ({ url, fetch }) => {
	const who = viewer();
	const everyone = who === 'public';
	const whole = (await loadDraft()) ?? null;
	// The brand's own mode when the address names none; paper and the pictures of single pieces
	// are light unless asked (the exporters name dark when they want it).
	const home = ownModeOf(whole);
	const asked = url.searchParams.get('mode');
	const bare = url.pathname.replace(/\/$/, '').endsWith('/kit/print') || url.searchParams.has('only');
	const mode: Mode = asked === 'dark' || asked === 'light' ? asked : bare ? 'light' : home;
	const all = await listSources();
	let logo: string | null = null;
	let svg: string | undefined;
	if (whole?.chosen.logo !== undefined) {
		svg = await file(`logo-${whole.chosen.logo}.svg`).catch(() => undefined);
		// By address, not as a `data:` address, which made every kit page 200 KB to 1 MB heavier.
		logo = svg ? logoAddress(brandPath('/brand/export/logo.svg'), svg) : null;
	}
	const exports = whole ? await listExports(whole, url.origin, fetch) : [];
	const frameLogo = whole && logo && svg ? await readableLogos(whole, logo, svg, exports, fetch) : { light: null, dark: null };
	// Worked out on everything, so the public sees the same "complete" as the team does.
	const findings = whole ? await audit(whole) : [];
	const gates = whole ? gateStates(whole, findings, all) : [];
	// The public gets the draft as an export carries it for them (`exportDraft`): the public kit's,
	// and without the competitors or a reason that names them, which the page data would otherwise
	// carry to the browser even where no page shows them.
	const draft = whole && everyone ? exportDraft(whole) : whole;
	const sources = everyone ? publicSources(all) : all;
	return {
		/** Who is looking: `public` on a published kit, else `member` or `admin`. A page hides what only the team can use from the public. */
		viewer: who,
		draft,
		mode,
		/** The brand's own mode: links leave it out of the address, and name the other one. */
		home,
		origin: url.origin,
		/** The chosen logo's address (the `logo.svg` export, with the brand's prefix). Only ever the source of an `<img>` or a CSS background. */
		logo,
		/**
		 * The logo for the kit's own frame (sidebar, phone bar, the overview's cards) on a light and
		 * on a dark page: the file that reads on that ground, or null where none does (the name is
		 * set instead). Addresses with the brand's prefix.
		 */
		frameLogo,
		/** Without their words; a page that reads them loads them (`voice`, `applications`). */
		sources: sources.map(withoutText),
		exports,
		/** True when every gate is passed and the design system is signed off. Until then the kit says it is a draft. */
		complete: draft ? isComplete(gates) : false,
		/** True when nothing is left but the sign-off. */
		ready: draft ? readyToSignOff(gates) : false,
		published: draft?.published ?? null,
		/** The findings nobody has accepted yet, of every severity, most severe first, as one line each. The draft banner counts them. */
		findings: everyone ? [] : open(findings, 'nice').map(line),
		/** Every gate in order, with what it still needs besides the sign-off (the banner says that one itself; the public is not told). */
		gates: gates.map((state) => ({ id: state.gate.id, title: state.gate.title, passed: state.passed, missing: everyone ? [] : workLeft(state) })),
		/** When this was loaded, for the footer's date while the kit is a draft. */
		asOf: new Date().toISOString()
	};
};
