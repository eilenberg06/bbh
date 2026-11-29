import { open, type Finding } from './audit.ts';
import { STEPS, STRATEGY_FIELDS, missingStrategy, type DecisionArea, type Draft, type OptionStep, type Step } from './brand.ts';
import type { Source } from './intake.ts';

/**
 * The order of the work: what is on the table, what is still undecided, whether the person has
 * touched an adopted brand yet, which findings come before the others. The server's "Next:" line
 * (`guide()` in `server/draft.ts`) and the guided route (`guide.ts`) both decide from these, so the
 * two cannot say different things about the same brand. Pure, and nothing here touches the server.
 */

/** Options on the table, by step; values count when candidates wait. */
export const onTable = (draft: Draft): Step[] =>
	STEPS.filter((step) => (step === 'values' ? draft.candidates.length > 0 : (draft.options[step]?.length ?? 0) > 0));

/** The steps on the table that have an option read from the brand's own material. */
export const readOnTable = (draft: Draft): OptionStep[] =>
	onTable(draft).filter((step): step is OptionStep => step !== 'values' && !!draft.options[step]?.some((option) => option.origin));

/** What is not decided yet, in the order of the work: the strategy (if a section is empty), steps, the logo. */
export const undecidedAreas = (draft: Draft): DecisionArea[] => [
	...(missingStrategy(draft).length ? (['strategy'] as const) : []),
	...STEPS.filter((step) => draft.chosen[step] === undefined),
	...(draft.chosen.logo === undefined ? (['logo'] as const) : [])
];

/** The same as words for a sentence, with the empty strategy sections named. */
export function undecided(draft: Draft): string[] {
	const missing = missingStrategy(draft);
	return undecidedAreas(draft).map((area) =>
		area !== 'strategy' ? area : missing.length === STRATEGY_FIELDS.length ? 'the strategy' : `strategy (${missing.join(', ')})`
	);
}

/**
 * True while an adopted brand is as the reading left it, so the person has seen nothing yet and
 * what was read comes before any decision. The brand cannot tell who picked a captured option, so
 * anything else counts as the person at work: an accepted finding, a decision or a strategy not
 * read from the material, an option proposed here.
 */
export function untouched(draft: Draft): boolean {
	const captured = (area: DecisionArea) => draft.origins?.[area]?.from === 'captured';
	return (
		!draft.accepted?.length &&
		STEPS.every((step) => draft.chosen[step] === undefined || captured(step)) &&
		(draft.chosen.logo === undefined || captured('logo')) &&
		(missingStrategy(draft).length === STRATEGY_FIELDS.length || captured('strategy')) &&
		!STEPS.some((step) => step !== 'values' && draft.options[step]?.some((option) => !option.origin))
	);
}

/** Open readings the audit calls uncertain: each stays open until the person has said it is right. */
export const unsure = (findings: Finding[]): Finding[] => open(findings, 'nice').filter((finding) => finding.rule === 'captured-unsure');

/** Decided steps opened again: options on the table although the step is not the next one. */
export const reopened = (draft: Draft, next: 'strategy' | Step | 'logo' | 'done'): OptionStep[] =>
	STEPS.filter((step): step is OptionStep => step !== 'values' && step !== next && !!draft.options[step]?.length);

/**
 * Whether a finding's area is already decided. Findings about the steps still ahead of a brand from
 * an idea are the steps themselves; those about what is decided are worth taking up.
 */
export const decidedArea = (draft: Draft, area: Finding['area']): boolean =>
	area === 'sources' ||
	area === 'assets' ||
	(area === 'strategy' ? missingStrategy(draft).length === 0 : area === 'logo' ? draft.chosen.logo !== undefined : draft.chosen[area] !== undefined);

/** The sources still waiting for a reader or being read. */
export const stillReading = (sources: Source[]): Source[] => sources.filter((source) => source.status === 'queued' || source.status === 'reading');
