import { screen } from '../board.ts';
import { requireDraft, saveDraft } from '../draft.ts';
import { EXPORTS, chosenLogo, unavailable, undecided, type ExportName } from '../export.ts';
import { object, type Tool } from '../tool.ts';

/** The last part of the way: settling on a logo, and taking the finished brand away. */

const WHAT: Record<ExportName, string> = {
	'brand.json': 'the whole brand as data: strategy, values, colours, type, shape, motion, voice, imagery, logo',
	'theme.json': 'the theme as a shadcn/ui registry item: colours in light and dark, radius, fonts, shadows, motion',
	'theme.css': 'the same theme as CSS to paste into the globals.css of a shadcn/ui project on Tailwind 4',
	'logo.svg': 'the final logo as a vector file',
	'logo.png': 'the final logo as an image, 1024 pixels wide',
	'logo-animated.svg': 'the final logo with its approved animation',
	'brand.html': 'the brand page as one file that opens without this server; printing it gives a PDF'
};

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
			'List where the brand can be seen and taken away: the address of the brand page, the address of every export file (the brand as brand.json, the shadcn/ui theme as a registry item and as CSS, the logo as SVG and PNG, the animated logo, the page as a single HTML file), and the command that installs the theme into a shadcn/ui project. It takes no input and changes nothing, so it can be called at any time: it also says which exports are not available yet and what is missing for each. Pass the addresses and the command on to the person exactly as given.',
		input_schema: object({}),
		async run(_input, { origin }) {
			const draft = await requireDraft();
			const missing = unavailable(draft, await chosenLogo(draft));
			const address = (name: ExportName) => `${origin}/brand/export/${name}`;
			const open = undecided(draft);
			const ready = EXPORTS.filter((name) => !missing[name]);
			const absent = EXPORTS.filter((name) => missing[name]);
			return {
				text: [
					`Brand page of ${draft.name}: ${origin}/brand`,
					`Install the theme into a shadcn/ui project: npx shadcn@latest add ${address('theme.json')}`,
					open.length
						? `Not decided yet, so the theme still has the shadcn default there: ${open.join(', ')}.`
						: '',
					'Exports:',
					...ready.map((name) => `- ${name} (${WHAT[name]}): ${address(name)}`),
					...(absent.length ? ['Not available yet:', ...absent.map((name) => `- ${name}: ${missing[name]}.`)] : [])
				]
					.filter(Boolean)
					.join('\n')
			};
		}
	}
];
