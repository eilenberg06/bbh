import type { Finding } from '#lib/audit.ts';
import type { Mode } from '#lib/components/brand/kit.ts';
import type { ExportEntry } from '#lib/exports.ts';
import type { Look } from '#lib/theme.ts';
import { missingLine } from '#lib/gates.ts';

/**
 * What the kit's shell works out without drawing anything: the addresses of its links (the mode
 * lives in the address), when a page is shown bare, how much is still open, the date in the
 * footer. Kept apart from the components so it can be tested.
 */

/** What the shell reads of a finding: the layout sends only this much. */
export type FindingLine = Pick<Finding, 'id' | 'rule' | 'area' | 'severity' | 'title' | 'accepted'>;

/** The parts of an address the shell reads; `page.url` and a plain `URL` both have them. */
export type Address = { pathname: string; search: string; hash: string; searchParams: { has(name: string): boolean } };

/**
 * The mode the brand itself appears in (`Palette.ownMode`, set where its material shows a site
 * that is dark throughout): the kit opens in it when the address names no mode. Light otherwise.
 */
export const ownModeOf = (draft: { chosen: { colors?: { ownMode?: Mode } } } | null | undefined): Mode =>
	draft?.chosen.colors?.ownMode === 'dark' ? 'dark' : 'light';

/**
 * The same address in the other mode, with everything else of it kept: other query parameters
 * (`?sides=both`), the hash. The brand's own mode (`home`, light unless the brand is dark-first)
 * is the default and is written by leaving `mode` out; the other one is named.
 */
export function modeHref(url: Address, mode: Mode, home: Mode = 'light'): string {
	const params = new URLSearchParams(url.search);
	if (mode === home) params.delete('mode');
	else params.set('mode', mode);
	const search = params.toString();
	return `${url.pathname}${search ? `?${search}` : ''}${url.hash}`;
}

/**
 * A link to another kit page in the mode that is open: plain in the brand's own mode (`home`),
 * with `?mode=` in the other. Other parameters belong to the page they were set on.
 */
export const pageHref = (path: string, mode: Mode, home: Mode = 'light') => (mode === home ? path : `${path}?mode=${mode}`);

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
	blocking: FindingLine[];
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
export function openThings(findings: FindingLine[], gates: GateSummary[]): Open {
	const standing = findings.filter((finding) => !finding.accepted);
	const blocking = standing.filter((finding) => finding.severity === 'blocker');
	// The gates name audit findings as "<area>: <title>"; those are already counted above. An
	// undecided step, an empty strategy section and a missing logo are each a blocking finding of
	// their own (`audit/rules/decisions.ts`), so the gates' line for them would count them twice.
	const named = new Set(blocking.map(missingLine));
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
