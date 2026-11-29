import { strToU8, zipSync } from 'fflate';
import type { AiBrand } from './brand.ts';
import { llmsFullTxt, rulesBody, yamlLine } from './write.ts';

/**
 * `brand-skill.zip`: the brand as a Claude skill folder. It unpacks to `<slug>-brand/` with a
 * `SKILL.md` (frontmatter `name` and `description`, as a skill loader wants them, and the rules as
 * its instructions) and the files it points at by relative path: the theme, the tokens, the logo
 * and the whole brand as `reference.md`. A skill travels without our server, so it carries the
 * files themselves; the addresses on our server are given beside them.
 */

/** The files the skill may carry, beside SKILL.md, and what each is for. */
export const SKILL_FILES: Record<string, string> = {
	'theme.css': 'the shadcn/ui theme for Tailwind 4 (colours light and dark, radius, fonts, shadows, motion)',
	'tokens.css': 'every token as plain CSS custom properties, dark mode on `.dark`, hex fallbacks',
	'tokens.json': 'the tokens in the W3C Design Tokens format (light mode)',
	'tokens.dark.json': 'the dark mode at the same paths as tokens.json',
	'logo/logo.svg': 'the logo for light backgrounds',
	'logo/logo-on-light.svg': 'the logo for light backgrounds',
	'logo/logo-on-dark.svg': 'the logo for dark backgrounds and dark mode',
	'logo/logo-on-primary.svg': 'the logo on the brand colour',
	'logo/logo-mono-black.svg': 'the logo in black only',
	'logo/logo-mono-white.svg': 'the logo in white only',
	'logo/favicon.svg': 'the browser tab icon'
};

/** A skill's name: lower case letters, digits and hyphens, at most 64 characters. */
export const skillName = (slug: string) => `${slug.replace(/[^a-z0-9-]/g, '').slice(0, 58).replace(/-+$/, '') || 'brand'}-brand`;

/** The skill's one-line description: what it does and when to use it, under 1,024 characters. */
export function skillDescription(b: AiBrand): string {
	return yamlLine(
		`${b.isDraft ? 'Draft brand. ' : ''}How to build interfaces, pages, emails and copy that are on brand for ${b.name}, with its colour roles, typefaces, radius, shadows, motion, logo files and tone of voice. Use whenever you write UI code, styles or text a person reads for ${b.name}.`
	).slice(0, 1000);
}

export function skillMd(b: AiBrand, present: string[]): string {
	const has = (file: string) => present.includes(file);
	const logo = (file: string) => (has(`logo/${file}`) ? `logo/${file}` : undefined);
	const body = rulesBody(b, { theme: has('theme.css') ? 'theme.css' : undefined, tokens: has('tokens.css') ? 'tokens.css' : undefined, logo });
	return `${[
		'---',
		`name: ${skillName(b.slug)}`,
		`description: ${skillDescription(b)}`,
		'---',
		'',
		`# Building on the ${b.name} brand${b.isDraft ? ' (DRAFT)' : ''}`,
		'',
		...body,
		'',
		'## Files in this skill',
		'Copy the ones the project needs into it (logos into its public or static folder); paths are relative to this file.',
		...Object.entries(SKILL_FILES)
			.filter(([file]) => has(file))
			.map(([file, what]) => `- [${file}](${file}): ${what}.`),
		'- [reference.md](reference.md): the whole brand in detail: strategy, values, every token in OKLCH and hex, contrast, the type scale, all files with their addresses. Read it when this page is not enough.'
	].join('\n')}\n`;
}

/** The zip: one folder named after the skill, with SKILL.md first. */
export function skillZip(b: AiBrand, files: Record<string, string>): Uint8Array {
	const folder = skillName(b.slug);
	const present = Object.keys(files).filter((file) => file in SKILL_FILES);
	const entries: Record<string, Uint8Array> = {
		[`${folder}/SKILL.md`]: strToU8(skillMd(b, present)),
		[`${folder}/reference.md`]: strToU8(llmsFullTxt(b, {}))
	};
	for (const file of present) entries[`${folder}/${file}`] = strToU8(files[file]);
	return zipSync(entries, { level: 9 });
}
