import { AREAS, type DecisionArea } from '#lib/brand.ts';
import { object, type Tool } from '../tool.ts';
import { adoptBrand } from './index.ts';

/** The tool that turns what the sources say into the decisions of the brand. */

export const adoptTools: Tool[] = [
	{
		name: 'adopt_brand',
		description:
			"Turn what has been read from the brand's own material (website, PDFs, social profiles, texts, files added with add_source) into the brand's decisions: strategy, values, fonts, colours, roundness, surface, motion, voice, imagery and logo. Call it once the sources are read (list_sources shows their status). What the material answers clearly is decided and marked as captured; what it answers unclearly is put on the table as options A, B, C for the person to pick with choose; what it does not answer stays open. Decisions that already exist are left alone unless their area is named in redo. If no brand has been started yet, this starts one from the name the sources give. Afterwards call review_brand to see what is missing, unclear or wrong.",
		input_schema: object(
			{
				name: {
					type: 'string',
					description: 'The name of the company or product, exactly as it is written. Only needed if no brand is started yet and the sources do not say it.'
				},
				redo: {
					type: 'array',
					description: 'Areas to read again from the material even though they are decided. Only after the person asked for it.',
					items: { type: 'string', enum: [...AREAS] }
				}
			},
			['name', 'redo']
		),
		async run({ name, redo }: { name?: string; redo?: DecisionArea[] }) {
			const { draft, lines, pending } = await adoptBrand({ name, redo });
			const waiting = pending.length
				? [
						`Not in this reading: ${pending.join(', ')} ${pending.length === 1 ? 'is' : 'are'} still being read. Once list_sources shows ${pending.length === 1 ? 'it' : 'them'} as read, call adopt_brand again with redo naming the areas ${pending.length === 1 ? 'it' : 'they'} may change.`
					]
				: [];
			return {
				text: [`${draft.name}, adopted from its material:`, ...lines.map((line) => `- ${line.area}: ${line.text}`), ...waiting].join('\n')
			};
		}
	}
];
