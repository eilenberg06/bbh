import { STEPS, type Palette, type Step } from '#lib/brand.ts';
import { updateDraft } from '../draft.ts';
import { hex } from '../preview/html.ts';
import { object, type Tool } from '../tool.ts';

/**
 * Answers the person gives about what is already decided, recorded without proposing three
 * options again: setting aside options still on the table for a decided step, and what the
 * colours of an existing brand are for (which one leads, which are accents, which two are one)
 * and which mode its pages open in.
 */

/**
 * What the person said the brand's colours are for. Kept on the palette beside the tokens, which
 * it does not change: the theme still carries one brand colour, and these are the brand's word
 * on the rest. (Not yet a field of `Palette` in `src/lib/brand.ts`; it is stored there as written.)
 */
export type ColorRoles = { lead?: string; accents: string[]; merged: { from: string; into: string }[] };
type WithRoles = Palette & { roles?: ColorRoles };

const HEX = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i;

function hexOf(value: unknown, field: string): string {
	const text = typeof value === 'string' ? value.trim() : '';
	if (!HEX.test(text)) throw new Error(`${field} must be a hex colour such as "#B4472B", not ${JSON.stringify(value)}.`);
	return hex(text.startsWith('#') ? text : `#${text}`).toUpperCase();
}

export const answersTools: Tool[] = [
	{
		name: 'dismiss_options',
		description:
			'Set aside the options still on the table for a step that is already decided, keeping the decision as it is: for example options read from the material, or a proposal the person looked at and did not want. Call it when the person says the decision stays. It changes nothing else.',
		input_schema: object({ step: { type: 'string', enum: STEPS, description: 'The decided step whose open options go.' } }),
		run: ({ step }: { step: Step }) =>
			updateDraft((draft) => {
				if (draft.chosen[step] === undefined)
					throw new Error(`${step} is not decided yet, so its options are the decision still to make: show them and record the pick with choose${step === 'values' ? ' (set_values for the values)' : ''}.`);
				const open = step === 'values' ? draft.candidates.length : (draft.options[step]?.length ?? 0);
				if (!open) return { text: `Nothing is on the table for ${step}; the decision stays as it is.` };
				if (step === 'values') draft.candidates = [];
				else delete draft.options[step];
				return { text: `Set aside ${open} option${open === 1 ? '' : 's'} for ${step}; the decision stays as it is.` };
			})
	},
	{
		name: 'set_colors',
		description:
			"Record what the person says about the brand's colours, without building the palette again: which colour leads (lead), which are accents for illustrations, charts and campaigns (accents), which two near-identical colours are one (merge: the first into the second), and which mode the brand's pages open in (own_mode, for a brand that appears dark throughout). Only what the person said; fields left out stay as they are. To change the brand colour itself, propose three palettes with propose_colors instead. Needs the colours to be decided.",
		input_schema: object(
			{
				lead: { type: 'string', description: 'The colour that leads, as hex, when the person named it.' },
				accents: { type: 'array', items: { type: 'string' }, description: 'The colours that are accents, as hex. The whole list is replaced.' },
				merge: {
					type: 'array',
					description: 'Pairs of colours that are meant to be one: from is folded into into.',
					items: object({ from: { type: 'string', description: 'The colour that goes, as hex.' }, into: { type: 'string', description: 'The colour it is meant to be, as hex.' } })
				},
				own_mode: { type: 'string', enum: ['light', 'dark'], description: "The mode the brand's own pages open in." }
			},
			['lead', 'accents', 'merge', 'own_mode']
		),
		run: (input: { lead?: string; accents?: string[]; merge?: { from: string; into: string }[]; own_mode?: 'light' | 'dark' }) =>
			updateDraft((draft) => {
				const palette = draft.chosen.colors as WithRoles | undefined;
				if (!palette) throw new Error('The colours are not decided yet: propose_colors first, or adopt_brand for a brand with material.');
				if (input.lead === undefined && input.accents === undefined && input.merge === undefined && input.own_mode === undefined)
					throw new Error('Nothing to record: give lead, accents, merge or own_mode.');
				const roles: ColorRoles = { accents: [], merged: [], ...palette.roles };
				const said: string[] = [];
				if (input.lead !== undefined) {
					roles.lead = hexOf(input.lead, 'lead');
					said.push(`${roles.lead} leads`);
				}
				if (input.accents !== undefined) {
					roles.accents = input.accents.map((value, index) => hexOf(value, `accents[${index}]`));
					said.push(roles.accents.length ? `accents: ${roles.accents.join(', ')}` : 'no accents');
				}
				if (input.merge !== undefined) {
					const pairs = input.merge.map((pair, index) => ({ from: hexOf(pair.from, `merge[${index}].from`), into: hexOf(pair.into, `merge[${index}].into`) }));
					roles.merged = [...roles.merged.filter((old) => !pairs.some((pair) => pair.from === old.from)), ...pairs];
					said.push(...pairs.map((pair) => `${pair.from} is ${pair.into}`));
				}
				if (input.own_mode) {
					palette.ownMode = input.own_mode;
					said.push(`pages open in ${input.own_mode} mode`);
				}
				if (roles.lead !== undefined || roles.accents.length || roles.merged.length) palette.roles = roles;
				const primary = hex(palette.light.primary).toUpperCase();
				const off = roles.lead && roles.lead !== primary ? ` The theme's brand colour is ${primary}, not ${roles.lead}: if ${roles.lead} should be on the buttons and links, propose_colors with it as the anchor.` : '';
				return { text: `Recorded as the person said: ${said.join('; ')}.${off}` };
			})
	}
];
