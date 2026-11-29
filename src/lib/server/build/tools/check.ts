import type { Draft } from '#lib/brand.ts';
import { finished } from '../../board.ts';
import { object, type Reply, type Tool } from '../../tool.ts';
import { referenceOf } from '../check/brand.ts';
import { checkCode, report } from '../check/code.ts';
import { checkCopy, copyReport, type CopyKind } from '../check/copy.ts';
import { answer, brandFor, guidelineRules, statusLine } from './design-system.ts';

/**
 * The two checks a coding agent runs before it finishes: `check_on_brand` for code (what is not a
 * token, and what to write instead) and `check_copy` for text (what breaks the voice). Both are
 * plain measurements against the stored brand; no model is called.
 */

/** More than this is not a file an agent wrote by hand; the rest is not read. */
const MOST = 300_000;

const textOf = (value: unknown) => (typeof value === 'string' ? value : value === undefined || value === null ? '' : undefined);

/** Runs a check so that nothing a caller sends can make it throw: odd input is an answer, not an error. */
async function safely(work: () => Promise<string>): Promise<Reply> {
	try {
		return await answer(work);
	} catch (e) {
		console.error('[check]', e);
		return { text: `The check could not be finished (${e instanceof Error ? e.message : String(e)}). Send the code again as plain text in "code".`, isError: true };
	}
}

async function logoSvg(draft: Draft): Promise<string | undefined> {
	if (draft.chosen.logo === undefined) return undefined;
	return (await finished(draft.chosen.logo).catch(() => undefined))?.svg;
}

export const tools: Tool[] = [
	{
		name: 'check_on_brand',
		description:
			"Checks code you wrote against the brand and says, most important first, what is off and exactly what to write instead: colours that are not the brand's roles (hex, rgb, hsl, oklch, Tailwind palette classes like bg-blue-500, arbitrary values like bg-[#fff]) with the nearest role and how far off they are, text that cannot be read on its background, radii that are not a step of the brand's scale, shadows, durations, easing and fonts of your own, and CSS that redefines the brand's tokens. Reads Tailwind classes, inline styles in HTML and JSX, <style> blocks and CSS files (CSS, HTML, JSX, TSX, Svelte, Vue). Token utilities (bg-primary, rounded-md, shadow-sm), var(--...), currentColor and an inline copy of the logo pass. Call it on every file you created or changed before you finish, fix what it reports, and call it again until it says nothing is off brand. It changes nothing.",
		input_schema: object(
			{
				code: { type: 'string', description: "The file's code as it is." },
				file: { type: 'string', description: 'The file name, such as PricingCard.tsx or globals.css (optional; helps tell a stylesheet from markup).' }
			},
			['file']
		),
		run: (input: { code?: unknown; file?: unknown }, { origin }) =>
			safely(async () => {
				const draft = await brandFor(origin);
				const code = textOf(input?.code);
				const file = (textOf(input?.file) ?? '').trim().slice(0, 200);
				if (code === undefined) return `${statusLine(draft)}\nNothing was checked: "code" must be the file's code as text.`;
				if (!code.trim()) return `${statusLine(draft)}\nNothing was checked: "code" is empty. Send the file's code as it is.`;
				const reference = referenceOf(draft, await logoSvg(draft));
				const checked = checkCode(code.slice(0, MOST), reference, file);
				return [
					statusLine(draft),
					...(reference.colorsDecided ? [] : ['The brand colours are not decided yet: colours are compared with the neutral placeholder theme; use the roles so they follow once they are.']),
					report(checked, file),
					...(code.length > MOST ? [`Only the first ${MOST.toLocaleString('en')} characters were read; send long files in parts.`] : [])
				].join('\n');
			})
	},
	{
		name: 'check_copy',
		description:
			"Checks text a person will read (a headline, a paragraph, a button, an empty state, an email) against the brand's voice and says what breaks which trait: exclamation marks in a calm voice, hype in a modest one, words the voice or the brand's guidelines rule out, sentences much longer than the voice's samples, emoji, \"we\" where the voice speaks to \"you\", placeholder text and empty words (seamless, unlock, elevate). Call it on the copy you wrote before you finish, rewrite what it reports, and call it again. It changes nothing; it measures, without a model, so it cannot judge tone beyond these rules: read get_voice for that.",
		input_schema: object(
			{
				text: { type: 'string', description: 'The copy, as the person will read it. Several lines may go together, one per line.' },
				kind: { type: 'string', enum: ['headline', 'body', 'button', 'any'], description: 'What the text is (optional, default any): headlines and buttons are also checked for length, each line on its own, so several labels can go in one call, one to a line.' }
			},
			['kind']
		),
		run: (input: { text?: unknown; kind?: unknown }, { origin }) =>
			safely(async () => {
				const draft = await brandFor(origin);
				const text = textOf(input?.text);
				if (text === undefined || !text.trim()) return `${statusLine(draft)}\nNothing was checked: "text" must be the copy as text.`;
				const kind: CopyKind = ['headline', 'body', 'button', 'any'].includes(String(input?.kind)) ? (input.kind as CopyKind) : 'any';
				const issues = checkCopy(text.slice(0, 50_000), draft, await guidelineRules().catch(() => []), kind);
				return [statusLine(draft), copyReport(issues, Boolean(draft.chosen.voice))].join('\n');
			})
	}
];
