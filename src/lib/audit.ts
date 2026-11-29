import type { DecisionArea } from './brand.ts';

/**
 * The audit of a brand: what is missing, what is unclear, and what is wrong, each with a way out.
 * The server works the findings out fresh every time from the brand and its sources
 * (`src/lib/server/audit/`); nothing but the person's "accepted" marks is stored. Shared by the
 * server and the pages.
 */

/** Where a finding belongs: one of the decisions, or what the person brought along. */
export type Area = DecisionArea | 'assets' | 'sources';

/**
 * missing: nothing is there. unclear: something is there but the brand does not say which
 * (two blues, a guess with low confidence, a guideline that disagrees with the site).
 * wrong: it is there and does not work (text that cannot be read, a logo that is only a photo).
 */
export type FindingKind = 'missing' | 'unclear' | 'wrong';

/** blocker: the design system is not complete without it. should: worth fixing. nice: a remark. */
export type Severity = 'blocker' | 'should' | 'nice';

/** A tool call that applies a way out. Run through the same tools the MCP server offers. */
export type FixAction = { tool: string; input: Record<string, unknown> };

/** One ready-made way out of a finding, for the person to pick. */
export type Alternative = {
	/** A, B, C. */
	label: string;
	title: string;
	/** What picking it does and why it would be right, in a sentence. */
	note: string;
	/** Colours to show beside it, as hex. */
	swatches?: string[];
	/** Applies it. Without an action the alternative is advice the caller has to carry out. */
	action?: FixAction;
};

export type Finding = {
	/** Stable across runs as long as the cause is the same: `<rule>` or `<rule>:<what>`. */
	id: string;
	rule: string;
	area: Area;
	kind: FindingKind;
	severity: Severity;
	/** One line: what is the matter. */
	title: string;
	/** What was seen, with the numbers, in plain words. */
	detail: string;
	/** Where it was seen: "telli.com/pricing, button text", "brand-guide.pdf page 4". */
	evidence?: string[];
	/** What to do about it, naming the tool to call. Written for the calling model. */
	fix: string;
	/**
	 * What to do about it, in words for the person: no tool names, and worded for how the brand
	 * began (a brand from an idea has no "material"). Pages show this; `fix` is for models.
	 */
	todo?: string;
	/** Up to three ways out the person can choose between. */
	alternatives?: Alternative[];
	/** The person looked at it and keeps things as they are. An accepted finding blocks nothing. */
	accepted?: boolean;
};

export const SEVERITY_RANK: Record<Severity, number> = { blocker: 0, should: 1, nice: 2 };

export const KIND_NAMES: Record<FindingKind, string> = { missing: 'Missing', unclear: 'Unclear', wrong: 'Wrong' };

/** The findings that still stand in the way: not accepted, and at least as severe as asked. */
export const open = (findings: Finding[], atLeast: Severity = 'blocker') =>
	findings.filter((finding) => !finding.accepted && SEVERITY_RANK[finding.severity] <= SEVERITY_RANK[atLeast]);

/**
 * Findings that only restate a requirement of a gate: a step not decided or marked for a second
 * look, empty strategy sections, no final logo. The gate says it in its own line already, and
 * accepting one would not let the gate through.
 */
export const restatesRequirement = (finding: Pick<Finding, 'rule'>) => finding.rule === 'step-open' || finding.rule === 'strategy-missing';

/** How many open findings of each severity. */
export function tally(findings: Finding[]): Record<Severity, number> {
	const count = { blocker: 0, should: 0, nice: 0 };
	for (const finding of findings) if (!finding.accepted) count[finding.severity]++;
	return count;
}
