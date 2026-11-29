import { SEVERITY_RANK, restatesRequirement, type Area, type Finding, type FindingKind, type Severity } from '#lib/audit.ts';
import { STEPS } from '#lib/brand.ts';
import { STATUS_WORDS, missingLine, type Gate, type GateState } from '#lib/gates.ts';
import { VIEW_NAMES, type View } from '#lib/studio.ts';

/**
 * What the review panel works out from the studio's state, kept apart from the markup so it can be
 * tested: which gate a finding belongs to, the filters, the line that sums a gate up, the panel a
 * finding is fixed in, and what changed after the person acted. Pure functions; nothing is fetched.
 *
 * The gates come from `studio.state.gates` and nothing here names one, so the panel follows when
 * `GATES` changes (today one gate per decision, with collecting, the assets and the sign-off).
 */

export const SEVERITY_NAMES: Record<Severity, string> = { blocker: 'Blocking', should: 'Worth fixing', nice: 'Remark' };

export const SEVERITY_PLURAL: Record<Severity, string> = { blocker: 'blocking', should: 'worth fixing', nice: 'remarks' };

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** Does this gate look at the findings of this area? */
const auditsArea = (gate: Gate, area: Area) => gate.needs.some((need) => need.kind === 'audit' && need.areas?.includes(area));

/** Does this gate ask for the decision this area is about? */
const asksFor = (gate: Gate, area: Area) =>
	gate.needs.some(
		(need) =>
			(need.kind === 'steps' && (need.steps as readonly string[]).includes(area)) ||
			(need.kind === 'logo' && area === 'logo') ||
			(need.kind === 'strategy' && area === 'strategy') ||
			(need.kind === 'material' && area === 'sources')
	);

/**
 * The gate a finding of this area belongs to: the first gate whose audit looks at the area, else
 * the first that asks for that decision, else the gate that looks at everything, else the last.
 * The same order as `gateOf` on the server, with one more step so a gate of a single step that
 * leaves its audit out still gets its findings.
 */
export function gateOfArea(area: Area, gates: Gate[]): string | undefined {
	const gate =
		gates.find((gate) => auditsArea(gate, area)) ??
		gates.find((gate) => asksFor(gate, area)) ??
		gates.find((gate) => gate.needs.some((need) => need.kind === 'audit' && !need.areas)) ??
		gates[gates.length - 1];
	return gate?.id;
}

export type Filter = {
	kind: FindingKind | 'all';
	severity: Severity | 'all';
	/** Also show the findings the person accepted as they are. */
	accepted: boolean;
};

export const NO_FILTER: Filter = { kind: 'all', severity: 'all', accepted: false };

/** True when the filter hides open findings (showing the accepted ones hides nothing). */
export const narrowed = (filter: Filter) => filter.kind !== 'all' || filter.severity !== 'all';

export const matches = (finding: Finding, filter: Filter) =>
	(filter.kind === 'all' || finding.kind === filter.kind) &&
	(filter.severity === 'all' || finding.severity === filter.severity) &&
	(filter.accepted || !finding.accepted);

export type GateGroup = {
	state: GateState;
	/** Its findings that the filter lets through, in the audit's order (open first, most serious first). */
	findings: Finding[];
	/** Its open findings, whatever the filter. */
	open: Finding[];
	/** What the gate needs that is not a finding of its own: a step not decided, the strategy, the logo. */
	besides: string[];
	/** How many findings of earlier gates hold this one (the last gate waits for all of them). */
	waitingOn: number;
};

/** How a finding appears among a gate's missing lines: the audit's own `missingLine`, never rebuilt here. */
const lineOf = (finding: Finding) => missingLine(finding);

/** The findings sorted into the gates, in the gates' order. A gate is there even when it has none. */
export function groupByGate(gates: GateState[], findings: Finding[], filter: Filter): GateGroup[] {
	const definitions = gates.map((state) => state.gate);
	const home = new Map(findings.map((finding) => [finding.id, gateOfArea(finding.area, definitions)]));
	const lines = new Set(findings.map(lineOf));
	return gates.map((state) => {
		const own = findings.filter((finding) => home.get(finding.id) === state.gate.id);
		const unmet = new Set(state.missing);
		return {
			state,
			findings: own.filter((finding) => matches(finding, filter)),
			open: own.filter((finding) => !finding.accepted),
			besides: state.missing.filter((missing) => !lines.has(missing)),
			waitingOn: findings.filter(
				(finding) => !finding.accepted && home.get(finding.id) !== state.gate.id && unmet.has(lineOf(finding))
			).length
		};
	});
}

/** Counts of open findings by severity, in a phrase: "3 open: 2 blocking, 1 remark". */
export function tallyLine(findings: Finding[]): string {
	const open = findings.filter((finding) => !finding.accepted);
	if (!open.length) return 'Nothing open';
	const parts = (['blocker', 'should', 'nice'] as const)
		.map((severity) => [severity, open.filter((finding) => finding.severity === severity).length] as const)
		.filter(([, n]) => n > 0)
		.map(([severity, n]) => (severity === 'nice' ? plural(n, 'remark') : `${n} ${SEVERITY_PLURAL[severity]}`));
	return `${open.length} open: ${parts.join(', ')}`;
}

export type GateStatus = 'passed' | 'current' | 'reached' | 'waiting' | 'later';

/**
 * Where a gate stands: passed, the one being worked on, reached but not the current one, not
 * reached but with nothing of its own missing (an existing brand brings its look before its
 * strategy), or not reached.
 */
export function statusOf(state: GateState, gates: GateState[]): GateStatus {
	if (state.passed) return 'passed';
	// The audit's own word where it gives one: `ready` is done ahead of its turn.
	if (state.status === 'ready') return 'waiting';
	if (state.status === 'later') return 'later';
	if (!state.reached) return state.missing.length ? 'later' : 'waiting';
	return gates.find((other) => !other.passed) === state ? 'current' : 'reached';
}

/** The words beside a gate are the audit's (`STATUS_WORDS`), the same on every page. */
export const STATUS_NAMES: Record<GateStatus, string> = {
	passed: STATUS_WORDS.passed,
	current: STATUS_WORDS.current,
	reached: STATUS_WORDS.current,
	waiting: STATUS_WORDS.ready,
	later: STATUS_WORDS.later
};

/** The gate in one line for the person: what holds it, or that it is passed. */
export function summaryOf(group: GateGroup, gates: GateState[]): string {
	const { state, open, besides, waitingOn } = group;
	if (state.passed) {
		const remarks = open.length;
		return remarks ? `Passed. ${plural(remarks, 'remark')} left that ${remarks === 1 ? 'does' : 'do'} not block it.` : 'Passed. Nothing open.';
	}
	const holding = open.filter((finding) => state.missing.includes(lineOf(finding)));
	const parts = [
		...(holding.length ? [`${plural(holding.length, 'finding')} to resolve or accept`] : []),
		...besides,
		...(waitingOn ? [`${plural(waitingOn, 'blocking finding')} of the gates before it`] : [])
	];
	const before = gates.slice(0, gates.indexOf(state)).find((other) => !other.passed);
	const prefix = !state.reached && before ? `${before.gate.title} comes first. ` : '';
	if (!parts.length) return `${prefix}Nothing of its own is missing.`;
	const text = parts.join('; ');
	return `${prefix}Needs: ${text.charAt(0).toLowerCase()}${text.slice(1)}.`;
}

/** The name of an area for the person: the step's own name where it is one. */
export function areaName(area: Area): string {
	if (area === 'sources') return 'Sources';
	if (area === 'assets') return 'Assets';
	return VIEW_NAMES[area];
}

/** True when an open finding keeps some gate from passing: a gate's audit looks at its area at its severity. */
export const blocks = (finding: Finding, gates: GateState[]) =>
	!finding.accepted &&
	gates.some(({ gate }) =>
		gate.needs.some(
			(need) =>
				need.kind === 'audit' &&
				(!need.areas || need.areas.includes(finding.area)) &&
				SEVERITY_RANK[finding.severity] <= SEVERITY_RANK[need.atLeast]
		)
	);

/** The studio's panel where a finding of this area is worked on. */
export function viewOf(area: Area): View {
	if (area === 'sources' || area === 'assets') return 'collect';
	if (area === 'strategy' || area === 'logo' || (STEPS as readonly string[]).includes(area)) return area as View;
	return 'collect';
}

export type Snapshot = { findings: Finding[]; gates: GateState[] };

export type Outcome = {
	/** The finding acted on is no longer found. */
	resolved: boolean;
	/** It is still found, and accepted. */
	accepted: boolean;
	/** Findings that were not there before (and are not accepted). */
	fresh: Finding[];
	/** Other findings that went away with it. */
	alsoResolved: Finding[];
	passed: string[];
	lost: string[];
};

/** What changed between two moments of the audit, for the finding the person acted on. */
export function outcomeOf(id: string, before: Snapshot, after: Snapshot): Outcome {
	const still = after.findings.find((finding) => finding.id === id);
	const known = new Set(before.findings.map((finding) => finding.id));
	const now = new Set(after.findings.map((finding) => finding.id));
	const was = new Map(before.gates.map((state) => [state.gate.id, state.passed]));
	return {
		resolved: !still,
		accepted: still?.accepted === true,
		fresh: after.findings.filter((finding) => !known.has(finding.id) && !finding.accepted),
		alsoResolved: before.findings.filter((finding) => finding.id !== id && !now.has(finding.id)),
		passed: after.gates.filter((state) => state.passed && was.get(state.gate.id) === false).map((state) => state.gate.title),
		lost: after.gates.filter((state) => !state.passed && was.get(state.gate.id) === true).map((state) => state.gate.title)
	};
}

/** The outcome as short sentences. */
export function outcomeLines(outcome: Outcome): string[] {
	const lines: string[] = [];
	if (outcome.alsoResolved.length)
		lines.push(`Also resolved: ${outcome.alsoResolved.map((finding) => finding.title).join('; ')}.`);
	if (outcome.passed.length) lines.push(`Now passed: ${outcome.passed.join(', ')}.`);
	if (outcome.lost.length) lines.push(`No longer passed: ${outcome.lost.join(', ')}.`);
	if (outcome.fresh.length)
		lines.push(`New because of it: ${outcome.fresh.map((finding) => finding.title).join('; ')}.`);
	return lines;
}

/** A finding's detail longer than this (about three lines of the card) folds behind "Show what was read". */
export const LONG_DETAIL = 280;

/**
 * How a finding's detail is shown: whole when it is short, else its start (cut at a word, about
 * three lines) with the rest behind a disclosure, which also holds where it was seen. Nothing is
 * left out; only what is quoted from the material waits for a click.
 */
export function foldDetail(detail: string, limit = LONG_DETAIL): { start: string; rest: string } {
	const text = detail.trim();
	if (text.length <= limit) return { start: text, rest: '' };
	const cut = text.lastIndexOf(' ', limit);
	const at = cut > limit / 2 ? cut : limit;
	return { start: `${text.slice(0, at).trimEnd()}…`, rest: text };
}

/**
 * The gates the review shows: only those with findings to show, in the gates' order; with
 * `blockingOnly`, only the findings that keep a gate from passing (`blocks`). The stepper beside
 * the panel shows every gate, so a gate with nothing here is not repeated as an empty card.
 */
export function shownGroups(groups: GateGroup[], gates: GateState[], blockingOnly = false): GateGroup[] {
	return groups
		.map((group) => (blockingOnly ? { ...group, findings: group.findings.filter((finding) => blocks(finding, gates)) } : group))
		.filter((group) => group.findings.length > 0);
}

/** Findings no one can keep as they are, as the server has them (`UNACCEPTABLE` in `server/audit/apply.ts`). */
const NEVER_ACCEPTED = new Set(['logo-vector:gone', 'logo-vector:broken']);

/**
 * Whether "Accept as it is" is offered: not where `accept_finding` would refuse (`refusesAccept`
 * on the server). A finding that restates an open step or the empty strategy is work still to be
 * done, and without a logo that opens there is nothing to keep.
 */
export const canAccept = (finding: Pick<Finding, 'id' | 'rule'>) => !restatesRequirement(finding) && !NEVER_ACCEPTED.has(finding.id);
