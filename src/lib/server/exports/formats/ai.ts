import { NotAvailable, exportFile } from '../../export.ts';
import { download, textFile, type ExportContext, type Exporter } from '../index.ts';
import { gatherBrand } from '../ai/brand.ts';
import { SKILL_FILES, skillName, skillZip } from '../ai/skill.ts';
import { brandRulesMd, cursorRulesMdc, llmsFullTxt, llmsTxt } from '../ai/write.ts';

/**
 * The brand for agents that build with it, as files: `llms.txt` (also served at `/llms.txt`),
 * `llms-full.txt`, `brand-rules.md` for a CLAUDE.md or AGENTS.md, `cursor-rules.mdc` for Cursor,
 * and `brand-skill.zip`, a Claude skill folder. Written in `../ai/`; each says DRAFT at the top
 * while the brand is not complete.
 */

/** Another export's text, or `undefined` when it cannot be had (no logo yet, a format not installed). */
async function otherExport(context: ExportContext, file: string): Promise<string | undefined> {
	try {
		const response = await exportFile(file, context.origin, context.fetch);
		return response.ok ? await response.text() : undefined;
	} catch (e) {
		if (e instanceof NotAvailable) return undefined;
		throw e;
	}
}

/** The files the skill carries, as far as they exist. The logo files sit in `logo/` in the skill. */
async function skillFiles(context: ExportContext): Promise<Record<string, string>> {
	const files: Record<string, string> = {};
	for (const file of Object.keys(SKILL_FILES)) {
		const text = await otherExport(context, file.replace(/^logo\//, ''));
		if (text !== undefined) files[file] = text;
	}
	return files;
}

const markdown = (body: string) => textFile(body, 'text/markdown');

export const exporters: Exporter[] = [
	{
		file: 'llms.txt',
		title: 'llms.txt',
		what: 'The brand for language models in the llms.txt format: what it is, its key values, and links to every file an agent builds with. Also at /llms.txt.',
		group: 'ai',
		build: async (context) => textFile(llmsTxt(await gatherBrand(context)))
	},
	{
		file: 'llms-full.txt',
		title: 'llms-full.txt',
		what: 'The whole brand in one Markdown file for a model to read: strategy, values, every token with its role, type, shape, motion, logo, voice, rules, and the theme and tokens as CSS.',
		group: 'ai',
		install: 'curl -fsSLO {url}',
		async build(context) {
			const brand = await gatherBrand(context);
			return textFile(llmsFullTxt(brand, { theme: await otherExport(context, 'theme.css'), tokens: await otherExport(context, 'tokens.css') }));
		}
	},
	{
		file: 'brand-rules.md',
		title: 'Brand rules for coding agents',
		what: 'The rules to build by in under 120 lines, to paste into a CLAUDE.md or AGENTS.md: the colour roles with their values, type, shape, motion, logo files, voice, and what never to do.',
		group: 'ai',
		install: 'curl -fsSL {url} >> AGENTS.md',
		build: async (context) => markdown(brandRulesMd(await gatherBrand(context)))
	},
	{
		file: 'cursor-rules.mdc',
		title: 'Cursor rules',
		what: 'The same rules as a Cursor project rule, attached when a UI file is open.',
		group: 'ai',
		install: 'mkdir -p .cursor/rules && curl -fsSL {url} -o .cursor/rules/brand.mdc',
		build: async (context) => markdown(cursorRulesMdc(await gatherBrand(context)))
	},
	{
		file: 'brand-skill.zip',
		title: 'Claude skill',
		what: 'The brand as a Claude skill: a folder with SKILL.md (the rules as instructions), the theme, the tokens, the logo and the whole brand as a reference. Unzip it into .claude/skills/ or upload it in Claude.',
		group: 'ai',
		install: 'curl -fsSLO {url} && unzip -o brand-skill.zip -d .claude/skills',
		async build(context) {
			const brand = await gatherBrand(context);
			const zip = skillZip(brand, await skillFiles(context));
			return download(zip, 'application/zip', `${skillName(brand.slug)}.zip`);
		}
	}
];
