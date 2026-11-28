import { updateDraft } from '../../draft.ts';
import { object, type Tool } from '../../tool.ts';

/**
 * Corrects the brand's name without starting again. The name is set when a brand is started, often
 * from what a website or a document calls the brand, and that is sometimes a tagline or a page
 * title. Everything that shows the name (the kit, the logo pages, the exports) reads it from the
 * brand, so changing it here changes it everywhere; the decisions stay as they are.
 */

/** How long a name may be: a name, not a sentence. */
const MAX = 60;

/** The name as it is stored: one line, spaces joined. Undefined if nothing is left. */
export function cleanName(name: unknown): string | undefined {
	if (typeof name !== 'string') return undefined;
	const clean = name.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
	return clean || undefined;
}

export const tools: Tool[] = [
	{
		name: 'rename_brand',
		description:
			"Correct the brand's name, as the person writes it. Call it when the name is wrong, for example when the audit finds that it reads like a tagline or that the material writes it differently, and only with a name the person confirmed or the audit offers as an alternative. Every decision stays as it is; the kit, the logo pages and the exports show the new name from now on. A logo that sets the old name in its drawing is not redrawn: draw a new one with draw_logo if it needs to change.",
		input_schema: object({
			name: { type: 'string', description: `The brand's name exactly as it is written, capitals included. At most ${MAX} characters.` }
		}),
		async run({ name }: { name: string }) {
			const clean = cleanName(name);
			if (!clean) return { text: 'The name is empty. Ask the person how the brand is written.', isError: true };
			if (clean.length > MAX)
				return { text: `"${clean.slice(0, 80)}" is ${clean.length} characters, longer than a name (at most ${MAX}). Ask the person for the name itself, without a tagline.`, isError: true };
			const before = await updateDraft((draft) => {
				const old = draft.name;
				draft.name = clean;
				return old;
			});
			if (before === clean) return { text: `The brand is already called "${clean}".` };
			return { text: `The brand is now called "${clean}" (it was "${before}").` };
		}
	}
];
