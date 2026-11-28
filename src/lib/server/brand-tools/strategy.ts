import { STEPS, STRATEGY_FIELDS, missingStrategy, type Competitor, type Draft, type Step, type Value } from '#lib/brand.ts';
import { FONT_SYSTEMS, MOTIONS, ROUNDNESS, SURFACES } from '#lib/presets.ts';
import { reset } from '../board.ts';
import { assertReady, loadDraft, newDraft, requireDraft, saveDraft, setValues } from '../draft.ts';
import { object, type Tool } from '../tool.ts';
import { summary } from './steps.ts';

/**
 * The tools for the first part of the way: starting a brand, its strategy and its values, and the
 * two that only read (the state, and the fixed sets the later steps pick from).
 */

const VALUE = object({
	value: {
		type: 'string',
		description: "The value in one or two words, as a noun or adjective. Example: 'Premium'."
	},
	meaning: {
		type: 'string',
		description:
			"One sentence on what the value means for this brand and how it shows, not a dictionary definition. Example: 'The brand signals quality through restraint and care in every detail.'"
	},
	keywords: {
		type: 'array',
		description:
			"Three to five adjectives that describe how the value looks and feels. The later steps (fonts, colours, shape) are chosen from these, so prefer words with a visual or tonal sense. Example: ['selective', 'refined', 'understated', 'considered'].",
		items: { type: 'string' }
	}
});

const trimmed = (value: unknown) => (typeof value === 'string' ? value.trim() : '');

/** Tidies a list of values and throws if one is incomplete or named twice. */
function checkedValues(list: Value[]): Value[] {
	const values = list.map((entry) => ({
		value: trimmed(entry.value),
		meaning: trimmed(entry.meaning),
		keywords: (entry.keywords ?? []).map(trimmed).filter(Boolean)
	}));
	const seen = new Set<string>();
	for (const { value, meaning, keywords } of values) {
		if (!value) throw new Error('Every value needs a name.');
		if (!meaning) throw new Error(`"${value}" needs a meaning: one sentence on what it means for this brand.`);
		if (!keywords.length) throw new Error(`"${value}" needs keywords: three to five adjectives.`);
		if (seen.has(value.toLowerCase())) throw new Error(`"${value}" is listed twice.`);
		seen.add(value.toLowerCase());
	}
	return values;
}

const valueLine = ({ value, meaning, keywords }: Value) => `${value}: ${meaning} (${keywords.join(', ')})`;

const competitorLine = ({ name, colors, note }: Competitor) => [name, colors, note].filter(Boolean).join('; ');

/** One strategy section as text, or nothing if it is empty. */
function section(draft: Draft, field: (typeof STRATEGY_FIELDS)[number]): string | undefined {
	const { strategy } = draft;
	if (field === 'competitors')
		return strategy.competitors?.length ? strategy.competitors.map(competitorLine).join(' | ') : undefined;
	if (field === 'personality') return strategy.personality?.length ? strategy.personality.join(', ') : undefined;
	return strategy[field] || undefined;
}

/** The state of one step in a line: the decision, what is on the table, and whether it is stale. */
function stepLine(draft: Draft, step: Step): string {
	const parts: string[] = [];
	if (step === 'values') {
		const values = draft.chosen.values;
		parts.push(values ? values.map((entry) => `${entry.value} (${entry.keywords.join(', ')})`).join('; ') : 'not decided');
		if (draft.candidates.length)
			parts.push(`candidates on the table: ${draft.candidates.map((entry) => entry.value).join(', ')}`);
	} else {
		const chosen = draft.chosen[step];
		parts.push(chosen ? summary(step, chosen) : 'not decided');
		const open = draft.options[step];
		if (open?.length)
			parts.push(`options on the table: ${open.map((option) => `${option.label} ${option.title}`).join(', ')}`);
	}
	if (draft.stale.includes(step)) parts.push('decided before an earlier step changed');
	return `- ${step}: ${parts.join(' | ')}`;
}

export const strategyTools: Tool[] = [
	{
		name: 'start_brand',
		description:
			'Start a new brand for a fresh idea. Call it once, after the person has told you the idea and you have read whatever material they brought. It creates the one brand this server works on; every other brand tool needs it. If a brand is already in progress the call is refused and names it: then ask the person whether to continue with that brand (get_brand shows its state) or to discard it.',
		input_schema: object(
			{
				name: {
					type: 'string',
					description:
						'The name of the company or product, exactly as it should be written. A working name is fine if the final one is not decided.'
				},
				idea: {
					type: 'string',
					description:
						'What it is, for whom, and why it should exist, in two to four sentences in your own words. Written so that someone who was not in the conversation understands the idea.'
				},
				material: {
					type: 'string',
					description:
						'Your summary of what the person brought along (notes, a pitch deck, images, a PDF): the facts and wording that matter for the brand, such as the audience, competitors, claims, tone, existing colours or names. The server never sees the files, only this text. Empty string if they brought nothing.'
				},
				replace: {
					type: 'boolean',
					description:
						'True discards the brand in progress, with its strategy and every decision, and starts over. Pass it only after the person has confirmed, by name, that the existing brand may be discarded.'
				}
			},
			['replace']
		),
		async run({ name, idea, material, replace }) {
			name = trimmed(name);
			idea = trimmed(idea);
			if (!name) throw new Error('The brand needs a name. A working name is fine.');
			if (!idea) throw new Error('Describe the idea in two to four sentences.');
			const existing = await loadDraft();
			if (existing && replace !== true)
				throw new Error(
					`A brand is already in progress: "${existing.name}". Nothing was changed. Ask the person whether to continue with it or to discard it; only if they confirm discarding "${existing.name}", call start_brand again with replace set to true.`
				);
			// A new brand starts without the logos of the one before it.
			if (existing) await reset();
			await saveDraft(newDraft(name, idea, trimmed(material)));
			return {
				text: existing
					? `Started "${name}". The earlier brand "${existing.name}" and its logos were discarded.`
					: `Started "${name}".`
			};
		}
	},
	{
		name: 'set_strategy',
		description:
			'Record sections of the brand strategy. Pass only the sections you have an answer for; a section you leave out stays as it is, and a section you pass replaces what was recorded for it. Fill what the material and the conversation already answer, ask the person only for the gaps, and call this as often as needed. All seven sections must be filled before values can be proposed. Write each text section as one or two plain sentences specific to this brand.',
		input_schema: object(
			{
				purpose: {
					type: 'string',
					description: 'Why the brand exists beyond making money: the change it wants for its people.'
				},
				mission: {
					type: 'string',
					description: 'What the company does, for whom, and how, today.'
				},
				vision: {
					type: 'string',
					description: 'The future it works towards: what is different if it succeeds.'
				},
				audience: {
					type: 'string',
					description:
						'Who it is for: the core group, their situation and what they need or are frustrated by. One clear group is better than everyone.'
				},
				positioning: {
					type: 'string',
					description:
						'What sets it apart from the alternatives. A useful shape: for [audience] who [need], [name] is the [category] that [difference], unlike [alternative].'
				},
				competitors: {
					type: 'array',
					description:
						'The two to five closest competitors or alternatives. The whole list is replaced. The colours step uses it to place the brand close to the category or apart from it.',
					items: object({
						name: { type: 'string', description: 'Name of the competitor.' },
						colors: {
							type: 'string',
							description:
								"Their main brand colours, in words with hex values if you know them. Example: 'deep green #00704A on white'. Say 'unknown' rather than guessing."
						},
						note: {
							type: 'string',
							description: 'How they come across and where this brand differs, in a few words.'
						}
					})
				},
				personality: {
					type: 'array',
					description:
						"Three to five adjectives for the brand as if it were a person. Example: ['warm', 'direct', 'curious']. The whole list is replaced.",
					items: { type: 'string' }
				}
			},
			[...STRATEGY_FIELDS]
		),
		async run(input) {
			const draft = await requireDraft();
			const recorded: string[] = [];
			for (const field of STRATEGY_FIELDS) {
				if (input[field] === undefined) continue;
				if (field === 'competitors') {
					const competitors: Competitor[] = (input.competitors as Competitor[])
						.map((entry) => ({ name: trimmed(entry.name), colors: trimmed(entry.colors), note: trimmed(entry.note) }))
						.filter((entry) => entry.name);
					if (!competitors.length) continue;
					draft.strategy.competitors = competitors;
				} else if (field === 'personality') {
					const personality = (input.personality as string[]).map(trimmed).filter(Boolean);
					if (!personality.length) continue;
					draft.strategy.personality = personality;
				} else {
					const value = trimmed(input[field]);
					if (!value) continue;
					draft.strategy[field] = value;
				}
				recorded.push(field);
			}
			if (!recorded.length)
				throw new Error(`Nothing to record: pass at least one filled section (${STRATEGY_FIELDS.join(', ')}).`);
			await saveDraft(draft);
			const complete = missingStrategy(draft).length === 0;
			return { text: `Recorded: ${recorded.join(', ')}.${complete ? ' All seven sections of the strategy are filled.' : ''}` };
		}
	},
	{
		name: 'propose_values',
		description:
			'Put candidate brand values on the table for the person to pick from. Give eight to ten, more than will be kept, derived from the strategy and clearly different from each other, so the choice is a real one; avoid values every company claims (quality, innovation) unless the meaning makes them specific. They replace earlier candidates. Needs the complete strategy. Afterwards show the person the table (value, meaning, keywords) or the preview page and let them pick five or six, reword or add their own; nothing is decided until set_values.',
		input_schema: object({
			candidates: { type: 'array', description: 'Eight to ten candidate values.', items: VALUE }
		}),
		async run({ candidates }, { origin }) {
			const draft = await requireDraft();
			assertReady(draft, 'values');
			const values = checkedValues(candidates);
			if (values.length < 8 || values.length > 10)
				throw new Error(`Give eight to ten candidates, so the person has a real choice. You gave ${values.length}.`);
			draft.candidates = values;
			await saveDraft(draft);
			return {
				text: [
					`${values.length} candidate values are on the table:`,
					...values.map((entry, index) => `${index + 1}. ${valueLine(entry)}`),
					`Preview: ${origin}/brand/options/values`
				].join('\n')
			};
		}
	},
	{
		name: 'set_values',
		description:
			'Record the brand values the person approved: five or six, usually picked from the candidates of propose_values, in the wording they agreed to (they may have edited a candidate or added their own). Call it only after the person has explicitly approved the list; this is the first sign-off, and every later step builds on these values and their keywords. It deletes the candidates. Calling it again later replaces the values and marks the steps decided after it for a second look.',
		input_schema: object({
			values: { type: 'array', description: 'The five or six approved values, complete.', items: VALUE }
		}),
		async run({ values }) {
			const draft = await requireDraft();
			assertReady(draft, 'values');
			const approved = checkedValues(values);
			if (approved.length < 5 || approved.length > 6)
				throw new Error(`A brand keeps five or six values. You gave ${approved.length}.`);
			const candidates = draft.candidates.length;
			setValues(draft, approved);
			await saveDraft(draft);
			return {
				text: [
					`${approved.length} values are recorded${candidates ? ' and the candidates were deleted' : ''}:`,
					...approved.map((entry) => `- ${valueLine(entry)}`)
				].join('\n')
			};
		}
	},
	{
		name: 'get_brand',
		description:
			'Read the state of the brand: name, idea, the strategy with its gaps, the decision of every step, what is on the table, and which steps are worth a second look. Changes nothing. Call it when you join a conversation or are unsure where things stand, and before proposing options if you no longer have the values and earlier decisions in view.',
		input_schema: object({}),
		async run(_input, { origin }) {
			const draft = await loadDraft();
			if (!draft) return { text: 'No brand has been started yet.' };
			const missing = missingStrategy(draft);
			return {
				text: [
					`Brand: ${draft.name}`,
					`Idea: ${draft.idea}`,
					`Material: ${draft.material || 'none'}`,
					missing.length ? `Strategy (missing: ${missing.join(', ')}):` : 'Strategy (complete):',
					...STRATEGY_FIELDS.map((field) => `- ${field}: ${section(draft, field) ?? 'missing'}`),
					'Steps:',
					...STEPS.map((step) => stepLine(draft, step)),
					`- logo: ${draft.chosen.logo === undefined ? 'not decided' : `logo ${draft.chosen.logo}`}`,
					draft.stale.length ? `Worth a second look: ${draft.stale.join(', ')}` : '',
					`Page: ${origin}/brand`
				]
					.filter(Boolean)
					.join('\n')
			};
		}
	},
	{
		name: 'get_presets',
		description:
			'List the fixed sets that four steps pick from: the thirteen font systems (heading, body and mono typeface that work together) and the roundness, surface and motion presets, each with its id. Changes nothing and needs no brand. Call it before propose_fonts, propose_roundness, propose_surface or propose_motion; those tools only accept these ids.',
		input_schema: object({}),
		async run() {
			return {
				text: [
					'Font systems, as id: heading / body / mono; character; moods. Match the moods to the keywords of the brand values.',
					...FONT_SYSTEMS.map(
						(fonts) =>
							`- ${fonts.id}: ${summary('fonts', fonts)}; ${fonts.character}; ${fonts.moods.join(', ')}. ${fonts.note}`
					),
					'',
					'Roundness, as id: title (corner radius).',
					...ROUNDNESS.map((preset) => `- ${preset.id}: ${preset.title} (${preset.radius}). ${preset.note}`),
					'',
					'Surface, as id: title (border width).',
					...SURFACES.map((preset) => `- ${preset.id}: ${preset.title} (${preset.borderWidth} border). ${preset.note}`),
					'',
					'Motion, as id: title (duration).',
					...MOTIONS.map((preset) => `- ${preset.id}: ${preset.title} (${preset.duration}). ${preset.note}`)
				].join('\n')
			};
		}
	}
];
