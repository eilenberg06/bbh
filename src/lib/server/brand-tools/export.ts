import { EXPORT_GROUPS, EXPORT_GROUP_NAMES, type ExportEntry } from '#lib/exports.ts';
import { screen } from '../board.ts';
import { requireDraft, saveDraft } from '../draft.ts';
import { chosenLogo, listExports, undecided } from '../export.ts';
import { brandUrl } from '../links.ts';
import { object, type Tool } from '../tool.ts';

/** The last part of the way: settling on a logo, and taking the finished brand away. */

/**
 * "The whole brand as data." as it reads inside a line: "the whole brand as data". Only a plain
 * first word is put in lower case; "SwiftUI colours" stays as it is.
 */
const inline = (what: string) =>
	(/^(The|A|An|Every|Each|Plain|Same|One|All)\b/.test(what) ? `${what[0].toLowerCase()}${what.slice(1)}` : what).replace(/\.$/, '');

/**
 * Every export as lines of text, by group: what each is, its address, and its install command;
 * then what is not available yet, with the reason. Exports that wait for the same thing share a
 * line, so a long list (forty files, most waiting for the logo) stays short.
 */
export function exportLines(entries: ExportEntry[], origin: string): string[] {
	const url = (entry: ExportEntry) => brandUrl(origin, entry.href);
	const ready = entries.filter((entry) => !entry.unavailable);
	const waiting = new Map<string, string[]>();
	for (const entry of entries)
		if (entry.unavailable) waiting.set(entry.unavailable, [...(waiting.get(entry.unavailable) ?? []), entry.file]);
	const lines: string[] = [];
	for (const group of EXPORT_GROUPS) {
		const inGroup = ready.filter((entry) => entry.group === group);
		if (!inGroup.length) continue;
		lines.push(`${EXPORT_GROUP_NAMES[group]}:`);
		for (const entry of inGroup) {
			lines.push(`- ${entry.file} (${inline(entry.what)}): ${url(entry)}`);
			// The theme's command already stands at the top.
			if (entry.install && entry.file !== 'theme.json') lines.push(`  Install: ${entry.install.replaceAll('{url}', url(entry))}`);
		}
	}
	if (waiting.size)
		lines.push('Not available yet:', ...[...waiting].map(([reason, files]) => `- ${files.join(', ')}: ${reason.replace(/\.$/, '')}.`));
	return lines;
}

export const exportTools: Tool[] = [
	{
		name: 'choose_logo',
		description:
			"Record which logo is the brand's final one. Call it when the person has settled on one of the logos drawn with draw_logo; draw_logo names each logo by a number, and that number goes here. From then on the brand page and the logo exports show this logo, and the animation approved for it with approve_animation becomes the animated export. Calling it again with another number changes the pick. A logo that is not drawn is refused.",
		input_schema: object({
			logo: { type: 'integer', description: 'Number of the logo, as draw_logo reported it ("Logo 2 is ready").' }
		}),
		async run({ logo }) {
			const draft = await requireDraft();
			const { ready } = await screen();
			if (!ready.includes(logo))
				throw new Error(
					ready.length
						? `Logo ${logo} is not drawn. Drawn so far: ${ready.join(', ')}.`
						: `Logo ${logo} is not drawn. No logo is drawn yet: show ideas with show_ideas and draw one with draw_logo.`
				);
			draft.chosen.logo = logo;
			await saveDraft(draft);
			const animation = (await chosenLogo(draft))?.animation;
			return {
				text:
					`Logo ${logo} is the final logo of ${draft.name}.` +
					(animation
						? ` Its animation ${animation.label} is approved and is exported with it.`
						: ' No animation of it is approved; if the person wants one: show_animation_ideas, animate_logo, approve_animation.')
			};
		}
	},
	{
		name: 'export_brand',
		description:
			'List where the brand can be seen and taken away: the address of the brand page and the brand kit, and every export file by group with its address (the brand as brand.json, the shadcn/ui theme as a registry item and as CSS, the logo files, the page as a single HTML file, and every further format this server has: tokens, components, logo pack, files for agents), with the command that installs the theme and any other install command. It takes no input and changes nothing, so it can be called at any time: it also says which exports are not available yet and what is missing for each. Pass the addresses and the commands on to the person exactly as given.',
		input_schema: object({}),
		async run(_input, { origin }) {
			const draft = await requireDraft();
			const entries = await listExports(draft, origin);
			const theme = entries.find((entry) => entry.file === 'theme.json');
			const open = undecided(draft);
			const ready = entries.filter((entry) => !entry.unavailable).length;
			return {
				text: [
					`Brand page of ${draft.name}: ${brandUrl(origin, '/brand')}`,
					`Brand kit: ${brandUrl(origin, '/kit')}`,
					theme && !theme.unavailable
						? `Install the theme into a shadcn/ui project: npx shadcn@latest add ${brandUrl(origin, theme.href)}`
						: '',
					open.length
						? `Not decided yet, so the theme still has the shadcn default there: ${open.join(', ')}.`
						: '',
					`Exports (${ready} of ${entries.length} available):`,
					...exportLines(entries, origin)
				]
					.filter(Boolean)
					.join('\n')
			};
		}
	}
];
