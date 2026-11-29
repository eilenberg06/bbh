import { tally } from '#lib/audit.ts';
import { CONFIDENT, STEPS, STRATEGY_FIELDS, missingStrategy, type Competitor, type DecisionArea, type Draft, type Origin, type Step, type Value } from '#lib/brand.ts';
import type { Source } from '#lib/intake.ts';
import { FONT_SYSTEMS, MOTIONS, ROUNDNESS, SURFACES } from '#lib/presets.ts';
import { audit } from '../audit/index.ts';
import { currentBrand } from '../brands/context.ts';
import { reset } from '../board.ts';
import { describeError } from '../claude.ts';
import { listSources, resetSources } from '../intake/sources.ts';
import { brandUrl } from '../links.ts';
import { CONFIRM_PROPERTY, confirm } from './confirm.ts';
import { assertReady, loadDraft, newDraft, saveDraft, setValues, updateDraft } from '../draft.ts';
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

/** Where a decision came from, in a few words, or nothing for a decision proposed and picked here. */
function originOf(draft: Draft, area: DecisionArea): string | undefined {
	const origin = draft.origins?.[area];
	if (!origin || origin.from === 'generated') return undefined;
	if (origin.from === 'person') return `stated by the person${origin.note ? `: ${origin.note}` : ''}`;
	const from = origin.sources.length ? ` from ${origin.sources.join(', ')}` : '';
	return `captured${from}, ${Math.round(origin.confidence * 100)}% sure${origin.note ? `: ${origin.note}` : ''}`;
}

/** The sources in a line: how many, and how far reading is. */
function sourcesLine(sources: Source[]): string {
	if (!sources.length) return 'Sources: none';
	const counts = (['read', 'reading', 'queued', 'failed'] as const)
		.map((status) => [sources.filter((source) => source.status === status).length, status] as const)
		.filter(([n]) => n)
		.map(([n, status]) => `${n} ${status}`);
	return `Sources: ${sources.length} (${counts.join(', ')}); list_sources shows them`;
}

/** The open findings of the audit in a line. A broken audit must not break get_brand. */
async function findingsLine(draft: Draft): Promise<string> {
	try {
		const count = tally(await audit(draft));
		const total = count.blocker + count.should + count.nice;
		if (!total) return 'Audit: nothing open.';
		const parts = (['blocker', 'should', 'nice'] as const).filter((severity) => count[severity]).map((severity) => `${count[severity]} ${severity}`);
		return `Audit: ${total} open finding${total === 1 ? '' : 's'} (${parts.join(', ')}); review_brand lists them.`;
	} catch (e) {
		return `Audit: could not be worked out (${describeError(e)}).`;
	}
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
	const origin = originOf(draft, step);
	if (origin && draft.chosen[step] !== undefined) parts.push(origin);
	if (draft.stale.includes(step)) parts.push('decided before an earlier step changed');
	return `- ${step}: ${parts.join(' | ')}`;
}

/** The language the brand speaks to its customers, as a tag. */
const LANGUAGE_PROPERTY = {
	type: 'string',
	description:
		"The language the brand speaks to its customers, as a language tag: 'de', 'da', 'fr', 'en-GB'. Set it when that is not English (the person writes another language, or the brand will speak one); the strategy, the values and the voice samples are then written in it. Leave it out for English."
};

/** A plain language tag ("de", "pt-BR"), or nothing if the value is not one. */
export function languageTag(value: unknown): string | undefined {
	const tag = typeof value === 'string' ? value.trim() : '';
	if (!tag) return undefined;
	if (!/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/i.test(tag)) throw new Error(`"${tag}" is not a language tag. Give one such as "de", "da" or "en-GB".`);
	const [first, ...rest] = tag.split('-');
	return [first.toLowerCase(), ...rest.map((part) => (part.length === 2 ? part.toUpperCase() : part))].join('-');
}

const LISTS = ['Stated in the material', 'Read between the lines, to confirm', 'Not answered by the material', 'Left out because no line of the material backs it'];
const namedList = (fields: string[]) => (fields.length > 1 ? `${fields.slice(0, -1).join(', ')} and ${fields[fields.length - 1]}` : (fields[0] ?? ''));
const READ_BETWEEN = 'Read between the lines, to confirm';

/**
 * The strategy's origin once sections of it were written in the conversation: those sections
 * leave the lists of what the material stated or implied (an adoption wrote them as "Stated in the
 * material: purpose and mission."), and are named as the person's. When nothing read between the
 * lines is left, the reading needs no confirmation any more; when no section from the material is
 * left at all, the strategy is the person's.
 */
export function writtenBy(origin: Origin, fields: string[]): Origin {
	if (origin.from === 'person') return origin;
	let note = origin.note ?? '';
	const earlier = /Written with the person: ([^.]+)\./.exec(note)?.[1].split(/, | and /) ?? [];
	const fromMaterial: string[] = [];
	for (const label of LISTS) {
		const found = new RegExp(`${label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}: ([^.]+)\\.`).exec(note);
		if (!found) continue;
		const left = found[1].split(/, | and /).filter((field) => !fields.includes(field));
		if (label === LISTS[0] || label === READ_BETWEEN) fromMaterial.push(...left);
		note = note.replace(found[0], left.length ? `${label}: ${namedList(left)}.` : '');
	}
	const written = [...new Set([...earlier, ...fields])];
	note = `${note.replace(/ ?Written with the person: [^.]+\./, '').replace(/\s+/g, ' ').trim()} Written with the person: ${namedList(written)}.`.trim();
	if (!fromMaterial.length) return { from: 'person', sources: [], confidence: 1, note };
	const unsure = note.includes(`${READ_BETWEEN}:`);
	return { ...origin, note, confidence: unsure ? origin.confidence : Math.max(origin.confidence, CONFIDENT) };
}

export const strategyTools: Tool[] = [
	{
		name: 'start_brand',
		description:
			'Start a new brand for a fresh idea. Call it once, after the person has told you the idea and you have read whatever material they brought. It creates the one brand this server works on; every other brand tool needs it. For a brand that already exists (a website, guidelines, a logo, documents), do not call this: add the material with add_source and call adopt_brand, which starts the brand from it with its own colours, fonts and words. If a brand is already in progress the call is refused and names it: then ask the person whether to continue with that brand (get_brand shows its state) or to discard it. Discarding it then takes a confirmation word that the person writes themselves (see confirm).',
		input_schema: object(
			{
				name: {
					type: 'string',
					description:
						'The name of the company or product, exactly as it should be written. A working name is fine if the final one is not decided. Leave it out to keep the name the brand was given when it was made.'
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
						'True discards the brand in progress, with its strategy, every decision, its logos and every source collected for it, and starts over. Pass it only after the person has confirmed, by name, that the existing brand may be discarded.'
				},
				language: LANGUAGE_PROPERTY,
				confirm: CONFIRM_PROPERTY
			},
			['name', 'replace', 'language', 'confirm']
		),
		async run({ name, idea, material, replace, language, confirm: word }, context) {
			const tag = languageTag(language);
			// The name typed when the brand was made is the default; the person may give another.
			name = trimmed(name) || currentBrand().brand.name?.trim() || '';
			idea = trimmed(idea);
			if (!name) throw new Error('The brand needs a name. A working name is fine.');
			if (!idea) throw new Error('Describe the idea in two to four sentences.');
			const existing = await loadDraft();
			if (existing && replace !== true)
				throw new Error(
					`A brand is already in progress: "${existing.name}". Nothing was changed. Ask the person whether to continue with it or to discard it; only if they confirm discarding "${existing.name}", call start_brand again with replace set to true.`
				);
			// A new brand starts without the logos and the material of the one before it.
			const discarded = existing ? (await listSources()).length : 0;
			if (existing) {
				const decided = Object.keys(existing.chosen).length;
				const asked = await confirm(
					`start_brand:${existing.name}`,
					`starting "${name}" discards the brand "${existing.name}" for good: its strategy, ${decided} decision${decided === 1 ? '' : 's'}, its logos and ${discarded} source${discarded === 1 ? '' : 's'}${existing.published ? ', and its signed-off brand kit' : ''}. It cannot be undone.`,
					word,
					context
				);
				if (!asked.ok) return { text: asked.text, isError: true };
			}
			if (existing) await Promise.all([reset(), resetSources()]);
			await saveDraft({ ...newDraft(name, idea, trimmed(material)), ...(tag && !/^en\b/i.test(tag) ? { language: tag } : {}) });
			// Sources collected before any brand was started belong to no one yet, so they stay.
			const kept = existing ? 0 : (await listSources()).length;
			const sources = discarded ? `, its logos and its ${discarded} source${discarded === 1 ? '' : 's'}` : ' and its logos';
			return {
				text: [
					existing ? `Started "${name}". The earlier brand "${existing.name}"${sources} were discarded.` : `Started "${name}".`,
					kept
						? `${kept} source${kept === 1 ? ' is' : 's are'} already collected and kept. If this brand should be built from that material, adopt_brand reads it in; list_sources shows it.`
						: ''
				]
					.filter(Boolean)
					.join(' ')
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
		run: (input) => updateDraft((draft) => {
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
			const before = draft.origins?.strategy;
			if (before) draft.origins = { ...draft.origins, strategy: writtenBy(before, recorded) };
			// The audit's question about an uncertain reading goes away with it; say so, so nobody accepts a finding that is gone.
			const settled = before && before.from === 'captured' && before.confidence < CONFIDENT && (draft.origins?.strategy?.confidence ?? 0) >= CONFIDENT;
			const complete = missingStrategy(draft).length === 0;
			return {
				text: `Recorded: ${recorded.join(', ')}.${complete ? ' All seven sections of the strategy are filled.' : ''}${settled ? ' What was read between the lines is now written with the person, so the strategy needs no further confirmation (captured-unsure:strategy is resolved).' : ''}`
			};
		})
	},
	{
		name: 'propose_values',
		description:
			'Put candidate brand values on the table for the person to pick from. Give eight to ten, more than will be kept, derived from the strategy and clearly different from each other, so the choice is a real one; avoid values every company claims (quality, innovation) unless the meaning makes them specific. They replace earlier candidates. Needs the complete strategy. Afterwards show the person the table (value, meaning, keywords) or the preview page and let them pick five or six, reword or add their own; nothing is decided until set_values.',
		input_schema: object({
			candidates: { type: 'array', description: 'Eight to ten candidate values.', items: VALUE }
		}),
		run: ({ candidates }, { origin }) => updateDraft((draft) => {
			assertReady(draft, 'values');
			const values = checkedValues(candidates);
			if (values.length < 8 || values.length > 10)
				throw new Error(`Give eight to ten candidates, so the person has a real choice. You gave ${values.length}.`);
			draft.candidates = values;
			return {
				text: [
					`${values.length} candidate values are on the table:`,
					...values.map((entry, index) => `${index + 1}. ${valueLine(entry)}`),
					`Preview: ${brandUrl(origin, '/brand/options/values')}`
				].join('\n')
			};
		})
	},
	{
		name: 'set_values',
		description:
			'Record the brand values the person approved: five or six, usually picked from the candidates of propose_values, in the wording they agreed to (they may have edited a candidate or added their own). Call it only after the person has explicitly approved the list; this is the first sign-off, and every later step builds on these values and their keywords. It deletes the candidates. Calling it again later replaces the values and marks the steps decided after it for a second look.',
		input_schema: object({
			values: { type: 'array', description: 'The five or six approved values, complete.', items: VALUE }
		}),
		run: ({ values }) => updateDraft((draft) => {
			assertReady(draft, 'values');
			const approved = checkedValues(values);
			if (approved.length < 5 || approved.length > 6)
				throw new Error(`A brand keeps five or six values. You gave ${approved.length}.`);
			const candidates = draft.candidates.length;
			setValues(draft, approved);
			return {
				text: [
					`${approved.length} values are recorded${candidates ? ' and the candidates were deleted' : ''}:`,
					...approved.map((entry) => `- ${valueLine(entry)}`)
				].join('\n')
			};
		})
	},
	{
		name: 'get_brand',
		description:
			"Read the state of the brand: name, idea, whether it was built from existing material or from an idea, the strategy with its gaps, the decision of every step and where it came from (captured from a source, or proposed here), what is on the table, which steps are worth a second look, the sources, and how many audit findings are open. Changes nothing. Call it when you join a conversation or are unsure where things stand, and before proposing options if you no longer have the values and earlier decisions in view.",
		input_schema: object({}),
		async run(_input, { origin }) {
			const [draft, sources] = await Promise.all([loadDraft(), listSources()]);
			if (!draft)
				return {
					text: sources.length
						? `No brand has been started yet. ${sourcesLine(sources)}. adopt_brand starts the brand from them once they are read; start_brand starts a fresh one from an idea instead.`
						: 'No brand has been started yet.'
				};
			const missing = missingStrategy(draft);
			const strategyOrigin = originOf(draft, 'strategy');
			const logoOrigin = draft.chosen.logo === undefined ? undefined : originOf(draft, 'logo');
			return {
				text: [
					`Brand: ${draft.name}`,
					`Idea: ${draft.idea}`,
					`Path: ${draft.path === 'existing' ? "existing (built from the brand's own material)" : 'fresh (built from an idea)'}`,
					`Language of the brand's words: ${draft.language ?? 'en'}${draft.language ? '' : ' (English)'}`,
					`Material: ${draft.material || 'none'}`,
					sourcesLine(sources),
					(missing.length ? `Strategy (missing: ${missing.join(', ')})` : 'Strategy (complete)') + (strategyOrigin ? `, ${strategyOrigin}:` : ':'),
					...STRATEGY_FIELDS.map((field) => `- ${field}: ${section(draft, field) ?? 'missing'}`),
					'Steps:',
					...STEPS.map((step) => stepLine(draft, step)),
					`- logo: ${draft.chosen.logo === undefined ? 'not decided' : `logo ${draft.chosen.logo}${logoOrigin ? ` | ${logoOrigin}` : ''}`}`,
					draft.stale.length ? `Worth a second look: ${draft.stale.join(', ')}` : '',
					await findingsLine(draft),
					draft.accepted?.length ? `Accepted as they are: ${draft.accepted.length} finding${draft.accepted.length === 1 ? '' : 's'}` : '',
					draft.published ? `Signed off: ${draft.published.at}` : 'Signed off: not yet',
					`Page: ${brandUrl(origin, '/brand')}`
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
