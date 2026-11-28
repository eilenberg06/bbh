import { open, type Area, type Finding, type Severity } from './audit.ts';
import { STEPS, missingStrategy, type Draft, type Step } from './brand.ts';
import type { Source } from './intake.ts';

/**
 * The gated onboarding: the way from "we have something" to "the design system is complete" is cut
 * into gates, and a gate only opens when the one before it is passed. A gate is passed when all it
 * needs is there. Pure functions over the brand, its sources and the audit; nothing is stored.
 *
 * TODO(gates): `GATES` below is a PLACEHOLDER. The real gate definitions exist with the product
 * owner and have not been handed over yet. To change them, edit only `GATES`: the evaluator, the
 * tools (`get_gates`, `publish_brand`), the studio's stepper and the kit read this list and nothing
 * else.
 */

export type Requirement =
	/** At least one source is read, or the brand started fresh from an idea. */
	| { kind: 'material' }
	/** All seven strategy sections are filled. */
	| { kind: 'strategy' }
	/** These steps are decided and not marked for a second look. */
	| { kind: 'steps'; steps: Step[] }
	/** A final logo is chosen. */
	| { kind: 'logo' }
	/** No open finding of this severity (or worse) in these areas. Without `areas`: anywhere. */
	| { kind: 'audit'; areas?: Area[]; atLeast: Severity };

export type Gate = {
	id: string;
	title: string;
	/** What this gate is about, in a sentence for the person. */
	note: string;
	needs: Requirement[];
};

export const GATES: Gate[] = [
	{
		id: 'collect',
		title: 'Collect',
		note: 'Everything the brand already has is on the table: website, documents, profiles, files. Or it is settled that there is nothing yet.',
		needs: [{ kind: 'material' }]
	},
	{
		id: 'foundation',
		title: 'Foundation',
		note: 'Why the brand exists, for whom, against whom, and the values everything else follows from.',
		needs: [
			{ kind: 'strategy' },
			{ kind: 'steps', steps: ['values'] },
			{ kind: 'audit', areas: ['strategy', 'values'], atLeast: 'blocker' }
		]
	},
	{
		id: 'look',
		title: 'Look',
		note: 'Typography, colour, roundness, surface and motion are decided and work: readable, consistent, in light and dark.',
		needs: [
			{ kind: 'steps', steps: ['fonts', 'colors', 'roundness', 'surface', 'motion'] },
			{ kind: 'audit', areas: ['fonts', 'colors', 'roundness', 'surface', 'motion'], atLeast: 'blocker' }
		]
	},
	{
		id: 'expression',
		title: 'Expression',
		note: 'How the brand speaks, what its pictures look like, and its logo.',
		needs: [
			{ kind: 'steps', steps: ['voice', 'imagery'] },
			{ kind: 'logo' },
			{ kind: 'audit', areas: ['voice', 'imagery', 'logo', 'assets'], atLeast: 'blocker' }
		]
	},
	{
		id: 'complete',
		title: 'Complete',
		note: 'Nothing that blocks is left open. The design system can be released: brand kit, exports, and the MCP server for building with it.',
		needs: [{ kind: 'audit', atLeast: 'blocker' }]
	}
];

export type GateState = {
	gate: Gate;
	/** The gates before it are passed, so this one can be worked on. */
	reached: boolean;
	passed: boolean;
	/** What is still needed, each as a short phrase. Empty when passed. */
	missing: string[];
};

function unmet(need: Requirement, draft: Draft, findings: Finding[], sources: Source[]): string[] {
	switch (need.kind) {
		case 'material': {
			if (draft.path === 'fresh' || (draft.path === undefined && !sources.length)) return [];
			if (!sources.length) return ['no source has been added yet'];
			const pending = sources.filter((source) => source.status === 'queued' || source.status === 'reading');
			if (pending.length) return [`still reading: ${pending.map((source) => source.name).join(', ')}`];
			return sources.some((source) => source.status === 'read') ? [] : ['none of the sources could be read'];
		}
		case 'strategy': {
			const gaps = missingStrategy(draft);
			return gaps.length ? [`strategy sections missing: ${gaps.join(', ')}`] : [];
		}
		case 'steps': {
			const undecided = need.steps.filter((step) => draft.chosen[step] === undefined);
			const stale = need.steps.filter((step) => draft.stale.includes(step));
			return [
				...(undecided.length ? [`not decided: ${undecided.join(', ')}`] : []),
				...(stale.length ? [`worth a second look after an earlier change: ${stale.join(', ')}`] : [])
			];
		}
		case 'logo':
			return draft.chosen.logo === undefined ? ['no final logo is chosen'] : [];
		case 'audit': {
			const standing = open(findings, need.atLeast).filter((finding) => !need.areas || need.areas.includes(finding.area));
			return standing.map((finding) => `${finding.area}: ${finding.title}`);
		}
	}
}

/** Where the brand stands at every gate, in order. */
export function gateStates(draft: Draft, findings: Finding[], sources: Source[]): GateState[] {
	let reached = true;
	return GATES.map((gate) => {
		const missing = gate.needs.flatMap((need) => unmet(need, draft, findings, sources));
		const state = { gate, reached, passed: reached && missing.length === 0, missing };
		reached = state.passed;
		return state;
	});
}

/** The gate being worked on: the first that is not passed. `undefined` when all are. */
export const currentGate = (states: GateState[]) => states.find((state) => !state.passed);

/** True when every gate is passed: the design system is complete. */
export const isComplete = (states: GateState[]) => states.every((state) => state.passed);

/** 0 to 100: how much of all that the gates need is there. Shown as progress, never used to decide. */
export function completeness(draft: Draft, findings: Finding[], sources: Source[]): number {
	const parts = [
		missingStrategy(draft).length === 0,
		...STEPS.map((step) => draft.chosen[step] !== undefined && !draft.stale.includes(step)),
		draft.chosen.logo !== undefined,
		open(findings, 'blocker').length === 0,
		unmet({ kind: 'material' }, draft, findings, sources).length === 0
	];
	return Math.round((parts.filter(Boolean).length / parts.length) * 100);
}
