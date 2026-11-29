import { open, restatesRequirement, type Area, type Finding, type Severity } from './audit.ts';
import { missingStrategy, type Draft, type Step } from './brand.ts';
import type { Source } from './intake.ts';

/**
 * The gated onboarding: the way from "we have something" to "the design system is signed off" is
 * cut into gates, and a gate only opens when the one before it is passed. A gate is passed when all
 * it needs is there. Pure functions over the brand, its sources and the audit; nothing is stored.
 *
 * The list in `GATES` came from the product owner: collecting first, then one gate per decision in
 * the order of the work, the brand's own pictures and material, and a person's sign-off at the
 * end. It may grow. To change it, edit only `GATES`: the evaluator, the tools (`get_gates`,
 * `publish_brand`), the studio's stepper and review, and the kit read this list and nothing else.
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
	| { kind: 'audit'; areas?: Area[]; atLeast: Severity }
	/** A person has confirmed the whole design system (`publish_brand`, kept as `draft.published`). */
	| { kind: 'signoff' };

export type Gate = {
	id: string;
	title: string;
	/** What this gate is about, in a sentence for the person. */
	note: string;
	needs: Requirement[];
};

/** A gate for one decision: it is made, not marked for a second look, and nothing blocks in its area. */
const decision = (id: Step, title: string, note: string): Gate => ({
	id,
	title,
	note,
	needs: [
		{ kind: 'steps', steps: [id] },
		{ kind: 'audit', areas: [id], atLeast: 'blocker' }
	]
});

export const GATES: Gate[] = [
	{
		id: 'collect',
		title: 'Collect',
		note: 'Everything the brand already has is on the table and read: website, documents, profiles, files. Or it is settled that the brand starts from an idea alone.',
		needs: [{ kind: 'material' }]
	},
	{
		id: 'strategy',
		title: 'Strategy',
		note: 'Why the brand exists, for whom, against whom, and what it promises: all seven sections.',
		needs: [
			{ kind: 'strategy' },
			{ kind: 'audit', areas: ['strategy'], atLeast: 'blocker' }
		]
	},
	decision('values', 'Values', 'Five or six values that everything else follows from, each with what it means for this brand.'),
	decision('fonts', 'Typography', 'The faces for headings, text and code, and how they are used.'),
	decision('colors', 'Colour', 'The palette for light and dark, with every text readable on its background.'),
	decision('roundness', 'Roundness', 'How round the corners are, from buttons to cards.'),
	decision('surface', 'Surface', 'How surfaces are set apart: borders, shadows, depth.'),
	decision('motion', 'Motion', 'How things move: how fast, on which curve, and when not at all.'),
	decision('voice', 'Voice', 'How the brand speaks, with lines that show it.'),
	decision('imagery', 'Imagery', 'What the pictures of the brand look like.'),
	{
		id: 'logo',
		title: 'Logo',
		note: 'The final logo, readable small and on a dark background.',
		needs: [
			{ kind: 'logo' },
			{ kind: 'audit', areas: ['logo'], atLeast: 'blocker' }
		]
	},
	{
		id: 'assets',
		title: 'Assets',
		note: 'The brand has real pictures and its material is in order, not only a description of them.',
		needs: [{ kind: 'audit', areas: ['assets', 'sources'], atLeast: 'should' }]
	},
	{
		id: 'signoff',
		title: 'Sign-off',
		note: 'A person looks at the whole design system and confirms it. Only then is the brand kit public and the server for building with it out of draft.',
		needs: [{ kind: 'audit', atLeast: 'blocker' }, { kind: 'signoff' }]
	}
];

/** What a gate lists while the sign-off is not given. Never counted as work left before signing off. */
export const SIGN_OFF_MISSING = 'a person signs off the whole design system';

export type GateState = {
	gate: Gate;
	/** The gates before it are passed, so this one can be worked on. */
	reached: boolean;
	passed: boolean;
	/** What is still needed, each as a short phrase. Empty when passed. */
	missing: string[];
	/**
	 * Where the gate stands, in one word the pages show as they are, so no page makes up its own:
	 * `passed`; `current` (reached, work left); `ready` (not reached, but its own work is done, as
	 * when an existing brand brings its look before its strategy); `later` (not reached, and either
	 * work left or nothing that could be done yet, like the Assets gate of an empty brand).
	 */
	status?: GateStatus;
};

export type GateStatus = 'passed' | 'current' | 'ready' | 'later';

/** The words for each status, as a person reads them beside a gate. */
export const STATUS_WORDS: Record<GateStatus, string> = {
	passed: 'Done',
	current: 'In progress',
	// Short, because the stepper's column is narrow; the gate's note says what it waits for.
	ready: 'Ready, waits',
	later: 'Later'
};

/** How a finding appears in a gate's `missing` list. Pages match findings to those lines with this. */
export const missingLine = (finding: Pick<Finding, 'area' | 'title'>) => `${finding.area}: ${finding.title}`;

/** A step as a person names it: British spelling, and "typography" rather than the id "fonts". */
export const STEP_WORDS: Record<Step, string> = {
	values: 'values',
	fonts: 'typography',
	colors: 'colours',
	roundness: 'roundness',
	surface: 'surface',
	motion: 'motion',
	voice: 'voice',
	imagery: 'imagery'
};

const named = (steps: Step[]) => steps.map((step) => STEP_WORDS[step]).join(', ');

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
			// Not for a brand that exists: its order is not enforced, so neither is a second look.
			const stale = draft.path === 'existing' ? [] : need.steps.filter((step) => draft.stale.includes(step));
			return [
				...(undecided.length ? [`not decided: ${named(undecided)}`] : []),
				...(stale.length ? [`worth a second look after an earlier change: ${named(stale)}`] : [])
			];
		}
		case 'logo':
			return draft.chosen.logo === undefined ? ['no final logo is chosen'] : [];
		case 'audit': {
			// A finding that restates an open step is said once, by the step's own line above.
			const standing = open(findings, need.atLeast).filter(
				(finding) => (!need.areas || need.areas.includes(finding.area)) && !restatesRequirement(finding)
			);
			return standing.map(missingLine);
		}
		case 'signoff':
			return draft.published ? [] : [SIGN_OFF_MISSING];
	}
}

/** Where the brand stands at every gate, in order. */
export function gateStates(draft: Draft, findings: Finding[], sources: Source[]): GateState[] {
	let reached = true;
	return GATES.map((gate) => {
		const missing = gate.needs.flatMap((need) => unmet(need, draft, findings, sources));
		const passed = reached && missing.length === 0;
		// Only a gate that asks for a decision can be done ahead of its turn; one that only looks at
		// findings has nothing to show before the work it looks at exists.
		const ownWork = gate.needs.some((need) => need.kind !== 'audit' && need.kind !== 'signoff');
		const status: GateStatus = passed ? 'passed' : reached ? 'current' : !missing.length && ownWork ? 'ready' : 'later';
		const state = { gate, reached, passed, missing, status };
		reached = passed;
		return state;
	});
}

/** The gate being worked on: the first that is not passed. `undefined` when all are. */
export const currentGate = (states: GateState[]) => states.find((state) => !state.passed);

/** True when every gate is passed, the sign-off included: the design system is complete and released. */
export const isComplete = (states: GateState[]) => states.length > 0 && states.every((state) => state.passed);

/** What a gate still needs besides the sign-off. */
export const workLeft = (state: GateState) => state.missing.filter((line) => line !== SIGN_OFF_MISSING);

/**
 * True when the design system is ready to be signed off: no gate needs anything but the sign-off
 * itself, and that is still to be given. Signing off before this would release a brand with
 * something open.
 */
export const readyToSignOff = (states: GateState[]) =>
	states.length > 0 &&
	states.every((state) => workLeft(state).length === 0) &&
	states.some((state) => state.missing.includes(SIGN_OFF_MISSING));

/** The share of gates with nothing missing, 0 to 100. Works on what `gateStates` gave, so a page can use it too. */
export const shareDone = (states: GateState[]) =>
	states.length ? Math.round((states.filter((state) => state.missing.length === 0).length / states.length) * 100) : 0;

/**
 * 0 to 100: the share of gates that have nothing missing, whether or not the gates before them are
 * passed yet (an existing brand may have its look before its strategy). Shown as progress, never
 * used to decide; it counts the same gates the stepper shows, so the two cannot disagree.
 */
export const completeness = (draft: Draft, findings: Finding[], sources: Source[]) => shareDone(gateStates(draft, findings, sources));
