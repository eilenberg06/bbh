import type { Finding } from '#lib/audit.ts';
import { CONFIDENT, STEPS, missingStrategy, type Step } from '#lib/brand.ts';
import type { Rule } from '../index.ts';

/**
 * The plainest findings: a decision that is not made, one that is on the table, one that was made
 * before an earlier step changed, and one that was read from the material without much certainty.
 * The rules that look into a decision (is the colour readable, is the font licensed) are in the
 * other files of this folder.
 */

const PROPOSE: Record<Step, string> = {
	values: 'propose_values, then set_values with the five or six the person approves',
	fonts: 'propose_fonts',
	colors: 'propose_colors',
	roundness: 'propose_roundness',
	surface: 'propose_surface',
	motion: 'propose_motion',
	voice: 'propose_voice',
	imagery: 'propose_imagery'
};

export const rules: Rule[] = [
	{
		id: 'strategy-missing',
		area: 'strategy',
		check({ draft }) {
			const missing = missingStrategy(draft);
			if (!missing.length) return [];
			return [
				{
					id: 'strategy-missing',
					rule: 'strategy-missing',
					area: 'strategy',
					kind: 'missing',
					severity: 'blocker',
					title: `The strategy has ${missing.length} empty section${missing.length === 1 ? '' : 's'}`,
					detail: `Not written down yet: ${missing.join(', ')}. Everything visual is argued from the strategy, so it comes first.`,
					fix: 'Fill what the material answers and ask the person for the rest; record it with set_strategy.'
				}
			];
		}
	},
	{
		id: 'step-open',
		area: 'values',
		check({ draft }) {
			const findings: Finding[] = [];
			for (const step of STEPS) {
				const onTable = step === 'values' ? draft.candidates.length : (draft.options[step]?.length ?? 0);
				if (draft.chosen[step] === undefined)
					findings.push({
						id: `step-open:${step}`,
						rule: 'step-open',
						area: step,
						kind: onTable ? 'unclear' : 'missing',
						severity: 'blocker',
						title: onTable ? `${step}: options are on the table, none is picked` : `${step} is not decided`,
						detail: onTable
							? step === 'values'
								? `${onTable} candidates are waiting for the person to approve five or six.`
								: `${onTable} option${onTable === 1 ? ' is' : 's are'} waiting for the person to pick one.`
							: 'Nothing has been proposed or read for it yet.',
						fix: onTable
							? step === 'values'
								? 'Show the candidates, then record the approved ones with set_values.'
								: 'Show the options, then record the pick with choose.'
							: `Propose three options: ${PROPOSE[step]}.`,
						alternatives:
							step === 'values'
								? undefined
								: draft.options[step]?.map((option) => ({
										label: option.label,
										title: option.title,
										note: option.reason,
										action: { tool: 'choose', input: { step, label: option.label } }
									}))
					});
				else if (draft.stale.includes(step))
					findings.push({
						id: `step-stale:${step}`,
						rule: 'step-open',
						area: step,
						kind: 'unclear',
						severity: 'should',
						title: `${step} was decided before an earlier step changed`,
						detail: 'It may no longer fit what was decided before it.',
						fix: 'Ask the person: keep it as it is (keep), or propose again.',
						alternatives: [
							{ label: 'A', title: 'Keep it', note: 'It still fits; leave the decision as it is.', action: { tool: 'keep', input: { step } } }
						]
					});
			}
			if (draft.chosen.logo === undefined)
				findings.push({
					id: 'step-open:logo',
					rule: 'step-open',
					area: 'logo',
					kind: 'missing',
					severity: 'blocker',
					title: 'No final logo is chosen',
					detail: 'The brand has no logo on record yet.',
					fix: 'Show three ideas with show_ideas, draw the one the person picks with draw_logo, and record the final one with choose_logo. For a brand that has a logo: add it as a source with add_source and call adopt_brand.'
				});
			return findings;
		}
	},
	{
		id: 'captured-unsure',
		area: 'sources',
		check({ draft }) {
			return Object.entries(draft.origins ?? {}).flatMap(([area, origin]) =>
				origin && origin.from === 'captured' && origin.confidence < CONFIDENT
					? [
							{
								id: `captured-unsure:${area}`,
								rule: 'captured-unsure',
								area: area as Finding['area'],
								kind: 'unclear' as const,
								severity: 'should' as const,
								title: `${area} was read from the material, but not with certainty`,
								detail: `${origin.note ?? 'The material was not clear.'} (confidence ${Math.round(origin.confidence * 100)}%)`,
								fix: 'Show the person what was read and ask whether it is right. If it is, accept this finding with accept_finding; if not, propose again.'
							}
						]
					: []
			);
		}
	}
];
