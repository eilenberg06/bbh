import type { Finding } from '#lib/audit.ts';
import type { Mode } from '#lib/components/brand/kit.ts';
import type { FontFace } from '#lib/brand.ts';
import type { ExportEntry } from '#lib/exports.ts';
import type { Look } from '#lib/theme.ts';

/**
 * What the kit's shell works out without drawing anything: the addresses of its links (the mode
 * lives in the address), when a page is shown bare, how much is still open, the date in the
 * footer, which faces load from where. Kept apart from the components so it can be tested.
 */

/** The parts of an address the shell reads; `page.url` and a plain `URL` both have them. */
export type Address = { pathname: string; search: string; hash: string; searchParams: { has(name: string): boolean } };

/**
 * The same address in the other mode, with everything else of it kept: other query parameters
 * (`?sides=both`), the hash. Light is the default and is written by leaving `mode` out.
 */
export function modeHref(url: Address, mode: Mode): string {
	const params = new URLSearchParams(url.search);
	if (mode === 'dark') params.set('mode', 'dark');
	else params.delete('mode');
	const search = params.toString();
	return `${url.pathname}${search ? `?${search}` : ''}${url.hash}`;
}

/** A link to another kit page in the mode that is open. Other parameters belong to the page they were set on. */
export const pageHref = (path: string, mode: Mode) => (mode === 'dark' ? `${path}?mode=dark` : path);

/**
 * True for the pages other packages render without the site around them: the printed kit
 * (`/kit/print`) and a single piece for a picture (`?only=<name>`). `printPath` is `/kit/print`
 * as it stands under the brand's prefix.
 */
export const isBare = (url: Address, printPath: string) =>
	url.pathname.replace(/\/$/, '') === printPath || url.searchParams.has('only');

/** True if `path` is the page open at `pathname`; a trailing slash does not count. */
export const isCurrent = (pathname: string, path: string) => pathname.replace(/\/$/, '') === path.replace(/\/$/, '');

/** What still stands between the draft and a complete design system, as the banner tells it. */
export type Open = {
	/** Open findings that block completion. */
	blocking: Finding[];
	/** Open findings that are worth a look but block nothing. */
	remarks: number;
	/** What the gates still need that no finding says (sources still being read, for example). */
	other: string[];
	/** How many things to name in the banner's line. */
	count: number;
};

export type GateSummary = { id: string; title: string; passed: boolean; missing: string[] };

/**
 * Counts what is open: every blocking finding is one thing. A gate's need that is not a finding
 * (the audit lists most of them, but not, say, a source that is still being read) counts once too.
 */
export function openThings(findings: Finding[], gates: GateSummary[]): Open {
	const standing = findings.filter((finding) => !finding.accepted);
	const blocking = standing.filter((finding) => finding.severity === 'blocker');
	// The gates name audit findings as "<area>: <title>"; those are already counted above. An
	// undecided step, an empty strategy section and a missing logo are each a blocking finding of
	// their own (`audit/rules/decisions.ts`), so the gates' line for them would count them twice.
	const named = new Set(blocking.map((finding) => `${finding.area}: ${finding.title}`));
	const decisions = blocking.some((finding) => finding.rule === 'step-open' || finding.rule === 'strategy-missing');
	const other = [...new Set(gates.filter((gate) => !gate.passed).flatMap((gate) => gate.missing))].filter(
		(need) => !named.has(need) && !(decisions && /^(not decided: |strategy sections missing: |no final logo)/.test(need))
	);
	return { blocking, remarks: standing.length - blocking.length, other, count: blocking.length + other.length };
}

/**
 * True when the design system waits only for its sign-off: not signed off, and no gate needs
 * anything else. The layout gives each gate's needs without the sign-off itself.
 */
export const signOffReady = (gates: GateSummary[], published: { at: string } | null) =>
	!published && gates.length > 0 && gates.every((gate) => gate.missing.length === 0);

/** "1 thing is", "3 things are". */
export const things = (count: number) => (count === 1 ? '1 thing is' : `${count} things are`);

/** A date as the footer writes it: 28 November 2026. In UTC, so the server and the page agree. */
export function longDate(iso: string): string {
	const date = new Date(iso);
	if (Number.isNaN(date.getTime())) return '';
	return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(date);
}

/** The faces of a look, each once (a system may use one family for heading and body). */
function faces(look: Look): FontFace[] {
	const seen = new Map<string, FontFace>();
	for (const face of [look.fonts.heading, look.fonts.body, look.fonts.mono]) {
		const known = seen.get(face.family);
		if (known) seen.set(face.family, { ...known, weights: [...new Set([...known.weights, ...face.weights])] });
		else seen.set(face.family, face);
	}
	return [...seen.values()];
}

/**
 * The Google Fonts stylesheet for the faces Google serves, or `undefined` if none of them is
 * there. A face from the brand's own files, or one installed on the reader's machine, would only
 * make the request fail.
 */
export function googleFontsHref(look: Look): string | undefined {
	const google = faces(look).filter((face) => (face.source ?? 'google') === 'google');
	if (!google.length) return undefined;
	const families = google.map(
		(face) => `family=${face.family.replaceAll(' ', '+')}:wght@${[...face.weights].sort((a, b) => a - b).join(';')}`
	);
	return `https://fonts.googleapis.com/css2?${families.join('&')}&display=swap`;
}

/** The files of the faces that load from the brand's own files, ready for the `FontFace` API. */
export function fileFaces(look: Look): { family: string; url: string; weight: string; style: string }[] {
	return faces(look)
		.filter((face) => face.source === 'files')
		.flatMap((face) => (face.files ?? []).map((file) => ({ family: face.family, url: file.url, weight: file.weight, style: file.style })));
}

/** The exports offered on the overview, in this order, as far as they can be had. */
const QUICK = ['brand-kit.zip', 'logos.zip', 'brand-guidelines.pdf', 'theme.css', 'tokens.css', 'brand.json', 'logo.svg'];

/** Up to `max` exports worth taking straight from the overview. */
export function quickDownloads(exports: ExportEntry[], max = 4): ExportEntry[] {
	const ready = exports.filter((entry) => !entry.unavailable);
	const picked = QUICK.map((file) => ready.find((entry) => entry.file === file)).filter((entry) => entry !== undefined);
	// A zip of the logos makes the single logo file redundant.
	const shown = picked.some((entry) => entry.file === 'logos.zip') ? picked.filter((entry) => entry.file !== 'logo.svg') : picked;
	return shown.slice(0, max);
}

/** The address of the logo drawn for dark backgrounds, if the logo pack has one. */
export const onDarkLogo = (exports: ExportEntry[]) =>
	exports.find((entry) => entry.file === 'logo-on-dark.svg' && !entry.unavailable)?.href;
