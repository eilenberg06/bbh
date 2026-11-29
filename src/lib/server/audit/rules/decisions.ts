import type { Finding } from '#lib/audit.ts';
import { CONFIDENT, STEPS, missingStrategy, type DecisionArea, type Step } from '#lib/brand.ts';
import { STEP_WORDS } from '#lib/gates.ts';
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

/** A decision as a person names it, for the start of a sentence: "The colours", "The logo". */
const THE: Record<DecisionArea, string> = {
	strategy: 'The strategy',
	logo: 'The logo',
	...(Object.fromEntries(STEPS.map((step) => [step, `The ${STEP_WORDS[step]}`])) as Record<Step, string>)
};

/** Areas whose name takes a plural verb ("the values are"). */
const PLURAL = new Set<DecisionArea>(['values', 'colors']);
const is = (area: DecisionArea) => (PLURAL.has(area) ? 'are' : 'is');
const was = (area: DecisionArea) => (PLURAL.has(area) ? 'were' : 'was');

/** Option steps: adopt_brand decides one only when its reading is sure, otherwise it goes on the table. */
const pickedFromTable = (area: string) => area !== 'values' && (STEPS as readonly string[]).includes(area);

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
					fix: 'Fill what the material answers and ask the person for the rest; record it with set_strategy.',
					todo: `Write down ${missing.length === 1 ? 'the missing section' : 'the missing sections'} of the strategy: ${missing.join(', ')}.`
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
						title: onTable
							? step === 'values'
								? 'Candidate values are on the table, none is approved yet'
								: `Options for the ${STEP_WORDS[step]} are on the table, none is picked`
							: `${THE[step]} ${is(step)} not decided`,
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
						todo: onTable
							? step === 'values'
								? 'Pick five or six of the candidate values, reworded as you like.'
								: `Pick one of the options for the ${STEP_WORDS[step]}.`
							: `Ask for three options for the ${STEP_WORDS[step]} and pick one.`,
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
				// The order is not enforced for a brand that exists (its steps are read from its material each on
				// its own), so a later step is not "stale" when an earlier one is decided again.
				else if (draft.stale.includes(step) && draft.path !== 'existing')
					findings.push({
						id: `step-stale:${step}`,
						rule: 'step-open',
						area: step,
						kind: 'unclear',
						severity: 'should',
						title: `${THE[step]} ${was(step)} decided before an earlier step changed`,
						detail: `A step before ${PLURAL.has(step) ? 'them' : 'it'} was decided again afterwards, so ${PLURAL.has(step) ? 'they' : 'it'} may no longer fit.`,
						fix: 'Ask the person: keep it as it is (keep), or propose again.',
						todo: `Look at the ${STEP_WORDS[step]} again: keep ${PLURAL.has(step) ? 'them' : 'it'} as ${PLURAL.has(step) ? 'they are' : 'it is'}, or ask for new options.`,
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
					fix: 'Show three ideas with show_ideas, draw the one the person picks with draw_logo, and record the final one with choose_logo. For a brand that has a logo: add it as a source with add_source and call adopt_brand.',
					todo:
						draft.path === 'existing'
							? 'Upload the logo the brand uses, or have a new one drawn, and make it the final logo.'
							: 'Look at three logo ideas, have the one you like drawn, and make it the final logo.'
				});
			return findings;
		}
	},
	{
		id: 'captured-unsure',
		area: 'sources',
		check({ draft }) {
			return Object.entries(draft.origins ?? {}).flatMap(([area, origin]) =>
				origin &&
				origin.from === 'captured' &&
				origin.confidence < CONFIDENT &&
				// adopt_brand decides an option step only when it is sure; an unsure reading goes on the
				// table, so an unsure option step that is decided was picked there by the person.
				!pickedFromTable(area)
					? [
							{
								id: `captured-unsure:${area}`,
								rule: 'captured-unsure',
								area: area as Finding['area'],
								kind: 'unclear' as const,
								severity: 'should' as const,
								title: `${THE[area as DecisionArea] ?? area} ${was(area as DecisionArea)} read from the material, but not with certainty`,
								detail: `${origin.note ?? 'The material was not clear.'} (confidence ${Math.round(origin.confidence * 100)}%)`,
								fix: 'Show the person what was read and ask whether it is right. If it is, accept this finding with accept_finding; if not, propose again.',
								todo: `Check what was read for ${(THE[area as DecisionArea] ?? area).toLowerCase()}. If it is right, keep it as it is; if not, ask for new options.`
							}
						]
					: []
			);
		}
	},
	{
		id: 'origin-removed',
		area: 'sources',
		check({ draft, sources }) {
			const present = new Set(sources.map((source) => source.id));
			return Object.entries(draft.origins ?? {}).flatMap(([key, origin]): Finding[] => {
				const area = key as DecisionArea;
				if (!origin || origin.from !== 'captured' || !origin.sources.length) return [];
				if (origin.sources.some((id) => present.has(id))) return [];
				// A step's decision exists only when chosen; the strategy and the logo are always there once read.
				const decided = area === 'strategy' ? true : area === 'logo' ? draft.chosen.logo !== undefined : (draft.chosen as Record<string, unknown>)[area] !== undefined;
				if (!decided) return [];
				const subject = THE[area] ?? area;
				return [
					{
						id: `origin-removed:${area}`,
						rule: 'origin-removed',
						area,
						kind: 'unclear',
						severity: 'should',
						title: `${subject} ${was(area)} read from material that has since been removed`,
						detail: `${origin.note ? `Read as: ${origin.note.replace(/\.$/, '')}. ` : ''}Every source ${subject.toLowerCase()} ${was(area)} read from is off the list now. Material is removed when it is wrong, outdated or not the brand's, so the decision may be too.`,
						fix: `Ask the person whether ${subject.toLowerCase()} still ${PLURAL.has(area) ? 'stand' : 'stands'}. If so, accept this finding with accept_finding; if not, read it again from the remaining material with adopt_brand (redo ["${area}"]) or decide it anew.`,
						todo: `Say whether ${subject.toLowerCase()} still ${PLURAL.has(area) ? 'stand' : 'stands'}: keep ${PLURAL.has(area) ? 'them' : 'it'}, or have ${PLURAL.has(area) ? 'them' : 'it'} read again from what is left.`,
						alternatives: [
							{
								label: 'A',
								title: 'Read it again from what is left',
								note: `Replaces the decision with what the remaining sources say about ${subject.toLowerCase()}; if they say nothing, it stays as it is.`,
								action: { tool: 'adopt_brand', input: { redo: [area] } }
							},
							{ label: 'B', title: 'Keep it', note: 'It is still right, whatever happened to the file: accept this finding.' }
						]
					}
				];
			});
		}
	}
];
