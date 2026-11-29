/** Unit tests for the files for agents: each file's format, the draft mark, the size of the rules, and the skill folder. */
import { readFileSync } from 'node:fs';
import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { enterBrand } from '#lib/server/brands/test-support.ts';
import type { Draft } from '#lib/brand.ts';
import type { ExportEntry } from '#lib/exports.ts';
import { lookOf } from '#lib/theme.ts';
import type { ExportContext } from '../index.ts';
import { brandTokens } from '../tokens/model.ts';
import { tidy, type AiBrand } from './brand.ts';
import { SKILL_FILES, skillName, skillZip } from './skill.ts';
import { brandRulesMd, cursorRulesMdc, llmsFullTxt, llmsTxt, yamlLine } from './write.ts';

enterBrand();

const ORIGIN = 'http://localhost:5173';
const fresh = () => JSON.parse(readFileSync('fixtures/fresh/draft.json', 'utf8')) as Draft;

const entry = (file: string, group: ExportEntry['group'], unavailable?: string): ExportEntry & { url: string } => ({
	file,
	title: file,
	what: `The file ${file}.`,
	group,
	href: `/brand/export/${file}`,
	url: `${ORIGIN}/brand/export/${file}`,
	...(unavailable ? { unavailable } : {})
});

const EXPORTS = [
	entry('brand.json', 'data'),
	entry('theme.json', 'theme'),
	entry('theme.css', 'theme'),
	entry('tokens.css', 'tokens'),
	entry('Brand.swift', 'tokens'),
	entry('logo.svg', 'logo'),
	entry('logo-on-dark.svg', 'logo'),
	entry('logo-animated.svg', 'logo', 'no animation is approved yet'),
	entry('llms.txt', 'ai')
];

function brandOf(draft: Draft, over: Partial<AiBrand> = {}): AiBrand {
	const context: ExportContext = { draft, look: lookOf(draft), origin: ORIGIN, logo: undefined, fetch: globalThis.fetch };
	const tokens = brandTokens(context);
	return {
		draft,
		look: context.look,
		tokens,
		name: tokens.name,
		slug: tokens.slug,
		isDraft: true,
		open: [],
		exports: EXPORTS,
		stated: [],
		checks: { code: false, copy: false },
		urls: { origin: ORIGIN, kit: `${ORIGIN}/kit`, team: `${ORIGIN}/team`, exportBase: `${ORIGIN}/brand/export/` },
		...over
	};
}

describe('brand-rules.md', () => {
	it('fits into a CLAUDE.md and holds the real values', () => {
		const b = brandOf(fresh(), { stated: ['Never say artisanal.', 'Always write the name in full.'], open: ['not decided: voice'] });
		const text = brandRulesMd(b);
		expect(text.split('\n').length).toBeLessThan(120);
		const primary = b.tokens.colors.find((c) => c.token === 'primary')!;
		expect(text).toContain(primary.light.hex);
		expect(text).toContain(primary.dark.hex);
		expect(text).toContain('Bricolage Grotesque');
		expect(text).toContain(b.tokens.motion.duration);
		expect(text).toContain(`${ORIGIN}/brand/export/theme.json`);
		expect(text).toContain(`${ORIGIN}/team`);
		expect(text).not.toContain('/mcp/');
		expect(text).toContain("From the brand's guidelines: Never say artisanal.");
		expect(text).toContain('Still open: not decided: voice.');
		expect(text).toContain(b.draft.chosen.voice!.samples.headline);
		// Nothing that only makes sense on our server.
		expect(text).not.toMatch(/studio|adopt_brand|choose_logo|draft\.json|\/brand\/options/);
	});

	it('says DRAFT at the top while the brand is not complete, and nothing of the kind once published', () => {
		const draft = brandOf(fresh());
		for (const text of [brandRulesMd(draft), llmsTxt(draft), llmsFullTxt(draft, {})]) {
			expect(text.split('\n').slice(0, 5).join('\n')).toMatch(/draft/i);
		}
		const done = brandOf(fresh(), { isDraft: false, published: '2026-11-01' });
		expect(brandRulesMd(done)).not.toMatch(/draft/i);
		expect(brandRulesMd(done)).toContain('published on 2026-11-01');
	});

	it('tells a flat brand to use no shadows, and a brand without a logo to set its name', () => {
		const draft = fresh();
		const b = brandOf(draft, { exports: EXPORTS.filter((e) => e.group !== 'logo') });
		const text = brandRulesMd(b);
		expect(text).toContain('No shadows: this brand is flat.');
		expect(text).toContain('set the name "Halde" as text in the heading face');
	});

	it('names the shadows of a brand that has them, with resolved colours', () => {
		const draft = fresh();
		draft.chosen.surface = { id: 'soft', title: 'Soft', note: 'Soft.', borderWidth: '1px', shadow: { sm: '0 1px 2px 0 rgb(0 0 0 / 0.05)', md: '0 4px 6px -1px rgb(0 0 0 / 0.1)', lg: '0 10px 15px -3px rgb(0 0 0 / 0.1)' } };
		const text = brandRulesMd(brandOf(draft));
		expect(text).toContain('`shadow-sm` `0 1px 2px 0 rgba(0, 0, 0, 0.05)`');
		expect(text).toContain('Depth only through `shadow-sm`');
	});

	it('marks steps that are still the neutral default', () => {
		const draft = fresh();
		delete draft.chosen.colors;
		expect(brandRulesMd(brandOf(draft))).toContain('## Colours (not decided yet');
	});
});

describe('cursor-rules.mdc', () => {
	it('starts with frontmatter Cursor reads', () => {
		const text = cursorRulesMdc(brandOf(fresh()));
		const [, front] = text.split('---\n');
		const fields = Object.fromEntries(front.trim().split('\n').map((line) => [line.slice(0, line.indexOf(':')), line.slice(line.indexOf(':') + 2)]));
		expect(Object.keys(fields)).toEqual(['description', 'globs', 'alwaysApply']);
		expect(fields.description).not.toMatch(/: | #/);
		expect(fields.description).toMatch(/^DRAFT/);
		expect(fields.globs).not.toMatch(/[{}\s]/);
		expect(fields.globs.split(',')).toContain('**/*.tsx');
		expect(fields.alwaysApply).toBe('false');
	});
});

describe('llms.txt', () => {
	it('follows the llms.txt format', () => {
		const text = llmsTxt(brandOf(fresh()));
		const lines = text.split('\n');
		expect(lines[0]).toBe('# Halde (draft)');
		expect(lines[2].startsWith('> ')).toBe(true);
		// Only one H1; sections are H2 with lists of links.
		expect(lines.filter((line) => line.startsWith('# '))).toHaveLength(1);
		for (const line of lines.filter((l) => l.startsWith('- '))) expect(line).toMatch(/^- \[[^\]]+\]\(https?:\/\/[^)\s]+\)(: .+)?$/);
		expect(text).toContain('## Optional');
		expect(text.indexOf('Brand.swift')).toBeGreaterThan(text.indexOf('## Optional'));
		// What cannot be had is not linked.
		expect(text).not.toContain('logo-animated.svg');
	});
});

describe('llms-full.txt', () => {
	it('holds every colour role and the files given', () => {
		const b = brandOf(fresh());
		const text = llmsFullTxt(b, { theme: ':root { --primary: red; }' });
		for (const c of b.tokens.colors) expect(text).toContain(`| \`${c.token}\` | \`${c.light.hex8}\``);
		expect(text).toContain('## theme.css (shadcn/ui on Tailwind 4)');
		expect(text).toContain('Hilti Fleet Management');
		// What cannot be had is not named: an agent would fetch it and get a 404.
		expect(text).not.toContain('logo-animated.svg');
	});

	it('names no logo file for a brand without a logo, here and in the skill', () => {
		const none = 'no logo is chosen yet';
		const exports = EXPORTS.map((e) => (e.group === 'logo' ? { ...e, unavailable: none } : e));
		const draft = fresh();
		delete draft.chosen.logo;
		const b = brandOf(draft, { exports });
		const full = llmsFullTxt(b, {});
		const reference = strFromU8(unzipSync(skillZip(b, {}))['halde-brand/reference.md']);
		for (const text of [full, reference, llmsTxt(b), brandRulesMd(b)]) expect(text).not.toMatch(/logo(-on-dark|-animated)?\.(svg|png)/);
		for (const text of [full, reference, brandRulesMd(b)]) expect(text).toContain('No logo file yet');
	});
});

describe('brand-skill.zip', () => {
	it('unpacks to one folder a skill loader accepts, every link resolving inside it', () => {
		const b = brandOf(fresh());
		const files = { 'tokens.css': ':root {}', 'theme.css': ':root {}', 'logo/logo.svg': '<svg xmlns="http://www.w3.org/2000/svg"/>' };
		const unzipped = unzipSync(skillZip(b, files));
		const names = Object.keys(unzipped);
		expect(new Set(names.map((name) => name.split('/')[0]))).toEqual(new Set(['halde-brand']));
		const skill = strFromU8(unzipped['halde-brand/SKILL.md']);
		const front = skill.match(/^---\nname: (.+)\ndescription: (.+)\n---\n/);
		expect(front).not.toBeNull();
		expect(front![1]).toMatch(/^[a-z0-9-]{1,64}$/);
		expect(front![1]).toBe('halde-brand');
		expect(front![2].length).toBeLessThan(1024);
		expect(front![2]).not.toMatch(/: | #|[<>]/);
		const links = [...skill.matchAll(/\]\(([^)]+)\)/g)].map((m) => m[1]).filter((link) => !/^https?:/.test(link));
		expect(links.length).toBeGreaterThan(2);
		for (const link of links) expect(names).toContain(`halde-brand/${link}`);
		expect(skill).toContain('`logo/logo.svg` or');
		expect(skill).not.toContain('logo/favicon.svg');
		expect(Object.keys(SKILL_FILES)).toContain('logo/favicon.svg');
	});

	it('makes a valid name from any brand name', () => {
		expect(skillName('lumen-and-rye')).toBe('lumen-and-rye-brand');
		expect(skillName('')).toBe('brand-brand');
		expect(skillName('a'.repeat(80)).length).toBeLessThanOrEqual(64);
	});
});

describe('helpers', () => {
	it('keeps a YAML line free of what would break it', () => {
		expect(yamlLine('Café: the #1 place <b>')).toBe('Café - the 1 place b');
		expect(yamlLine('& Co')).toBe('Co');
	});

	it('says each missing thing once', () => {
		const draft = fresh();
		delete draft.chosen.voice;
		draft.strategy = {};
		const said = tidy(
			['strategy sections missing: purpose, mission, vision, audience, positioning, competitors, personality', 'not decided: voice', 'voice: options are on the table', 'strategy: 7 empty sections', 'colors: primary too light'],
			draft
		);
		expect(said).toEqual(['no strategy is written down yet', 'not decided: voice', 'colors: primary too light']);
	});
});
