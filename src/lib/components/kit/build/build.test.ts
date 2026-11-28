// Tests for what the Downloads and Build with AI pages work out: featured files, groups and
// families, the filter, commands with the real address, tool summaries and starter prompts.
import { describe, expect, it } from 'vitest';
import type { Draft } from '#lib/brand.ts';
import type { ExportEntry } from '#lib/exports.ts';
import { KEY_PLACEHOLDER, bridgeJson, claudeCodeCommand, isLocal, mcpJson, ordered, serverName, starters, summarise } from './connect.ts';
import { absolute, featured, fileCount, grouped, installCommand, narrowed, sentence } from './downloads.ts';

const entry = (file: string, group: ExportEntry['group'], extra: Partial<ExportEntry> = {}): ExportEntry => ({
	file,
	title: file,
	what: `The ${file} file.`,
	group,
	href: `/brand/export/${file}`,
	...extra
});

const EXPORTS: ExportEntry[] = [
	entry('brand.json', 'data'),
	entry('theme.json', 'theme', { title: 'shadcn/ui theme', install: 'npx shadcn@latest add {url}' }),
	entry('theme.css', 'theme'),
	entry('logo.svg', 'logo'),
	entry('logos.zip', 'logo', { title: 'Logo pack' }),
	entry('tokens.json', 'tokens', { title: 'Design tokens (W3C)', install: 'curl -fsSLO {url}' }),
	entry('tokens.studio.json', 'tokens', { title: 'Tokens Studio for Figma' }),
	entry('r/registry.json', 'components', { title: 'React registry' }),
	entry('r/brand-theme.json', 'components', { install: 'npx shadcn@latest add {url}' }),
	entry('r/brand-hero.json', 'components', { install: 'npx shadcn@latest add {url}', unavailable: 'no logo is chosen yet' }),
	entry('react.zip', 'components'),
	entry('svelte/brand-hero.json', 'components')
];

describe('featured', () => {
	it('puts the most wanted files first and fills in where one is missing', () => {
		expect(featured(EXPORTS).map((e) => e.file)).toEqual(['logos.zip', 'theme.json', 'brand.json', 'theme.css']);
	});
	it('keeps a featured file that is not ready, with its reason', () => {
		const list = [entry('brand-kit.zip', 'kit', { unavailable: 'no logo yet' }), ...EXPORTS];
		expect(featured(list)[0]).toMatchObject({ file: 'brand-kit.zip', unavailable: 'no logo yet' });
	});
	it('is empty without exports', () => {
		expect(featured([])).toEqual([]);
	});
});

describe('grouped', () => {
	const groups = grouped(EXPORTS);
	it('keeps the order of the groups and leaves empty ones out', () => {
		expect(groups.map((g) => g.group)).toEqual(['data', 'theme', 'tokens', 'components', 'logo']);
	});
	it('folds files of one folder into a family, index first, and leaves a lone file in a folder alone', () => {
		const components = groups.find((g) => g.group === 'components')!;
		expect(components.rows.map((row) => (row.kind === 'file' ? row.entry.file : `${row.folder}/`))).toEqual(['r/', 'react.zip', 'svelte/brand-hero.json']);
		const family = components.rows[0];
		expect(family.kind === 'family' && family.title).toBe('React registry');
		expect(family.kind === 'family' && family.members.map((m) => m.file)[0]).toBe('r/registry.json');
		expect(fileCount(components.rows)).toBe(5);
	});
	it('counts what is ready', () => {
		const components = groups.find((g) => g.group === 'components')!;
		expect([components.ready, components.total]).toEqual([4, 5]);
	});
});

describe('narrowed', () => {
	const groups = grouped(EXPORTS);
	it('matches every word in file, title, what and group', () => {
		expect(narrowed(groups, 'figma').flatMap((g) => g.rows)).toHaveLength(1);
		expect(narrowed(groups, 'design tokens').map((g) => g.group)).toEqual(['tokens']);
	});
	it('keeps only the matching members of a family, or all when its name matches', () => {
		const hero = narrowed(groups, 'hero').find((g) => g.group === 'components')!;
		const family = hero.rows.find((row) => row.kind === 'family');
		expect(family?.kind === 'family' && family.members.map((m) => m.file)).toEqual(['r/brand-hero.json']);
		const all = narrowed(groups, 'react registry').find((g) => g.group === 'components')!;
		const whole = all.rows.find((row) => row.kind === 'family');
		expect(whole?.kind === 'family' && whole.members).toHaveLength(3);
	});
	it('narrows to one group', () => {
		expect(narrowed(groups, '', 'logo').map((g) => g.group)).toEqual(['logo']);
	});
	it('finds nothing for a word nowhere', () => {
		expect(narrowed(groups, 'zebra')).toEqual([]);
	});
});

describe('addresses and commands', () => {
	it('puts the origin in front of the path, once', () => {
		expect(absolute('https://kit.example/', '/brand/export/theme.json')).toBe('https://kit.example/brand/export/theme.json');
	});
	it('fills the install command with the address', () => {
		const theme = EXPORTS[1];
		expect(installCommand(theme, 'https://kit.example/brand/export/theme.json')).toBe('npx shadcn@latest add https://kit.example/brand/export/theme.json');
		expect(installCommand(EXPORTS[0], 'x')).toBeUndefined();
	});
	it('writes a reason as one sentence', () => {
		expect(sentence('no logo is chosen yet.')).toBe('No logo is chosen yet.');
	});
});

describe('connecting', () => {
	it('knows this machine from elsewhere', () => {
		expect(isLocal('http://localhost:5173')).toBe(true);
		expect(isLocal('http://127.0.0.1:3000')).toBe(true);
		expect(isLocal('http://[::1]:3000')).toBe(true);
		expect(isLocal('https://brand.example.com')).toBe(false);
		expect(isLocal('not an address')).toBe(false);
	});
	it('names the server after the brand', () => {
		expect(serverName({ name: 'Lumen & Rye' })).toBe('lumen-rye');
		expect(serverName({ name: '¡¡' })).toBe('brand');
		expect(serverName(null)).toBe('brand');
	});
	it('writes the command and the configuration with the address', () => {
		const url = `https://brand.example.com/mcp/${KEY_PLACEHOLDER}/build`;
		expect(claudeCodeCommand('halde', url)).toBe(`claude mcp add --transport http halde ${url}`);
		expect(JSON.parse(mcpJson('halde', url))).toEqual({ mcpServers: { halde: { type: 'http', url } } });
		expect(JSON.parse(bridgeJson('halde', url)).mcpServers.halde.args).toEqual(['-y', 'mcp-remote', url]);
		// The stand-in for the key must be safe to paste into a shell.
		expect(KEY_PLACEHOLDER).not.toMatch(/[<>&|;$`'"\s]/);
	});
});

describe('summarise', () => {
	it('takes what a tool gives and when to call it, and leaves out the lines for the model', () => {
		const summary = summarise({
			name: 'get_voice',
			description:
				'How the brand writes: its traits as rules. Call it before you write any text a person will read, e.g. buttons. It changes nothing. Next: get_design_system.'
		});
		expect(summary.what).toBe('How the brand writes: its traits as rules.');
		expect(summary.when).toBe('Call it before you write any text a person will read, e.g. buttons.');
		expect(summary.full).toContain('Next:');
	});
	it('orders the design system first and keeps unknown tools', () => {
		expect(ordered([{ name: 'zzz' }, { name: 'get_voice' }, { name: 'get_design_system' }]).map((t) => t.name)).toEqual(['get_design_system', 'get_voice', 'zzz']);
	});
});

describe('starters', () => {
	const draft = {
		name: 'Halde',
		strategy: {
			purpose: 'Good tools should be worked, not owned: every tool we keep in use is one that does not have to be built.',
			audience: 'Small trade businesses of one to ten people; practical, price-aware.'
		},
		chosen: {
			voice: { traits: [{ trait: 'Wry' }, { trait: 'Plain' }] },
			values: [{ value: 'Serviced' }, { value: 'Sturdy' }, { value: 'Thrifty' }]
		}
	} as unknown as Draft;

	it('speaks in the brand’s own terms', () => {
		const [landing, restyle, product] = starters(draft, { checkCode: true, checkCopy: false, components: true });
		expect(landing.text).toContain('for small trade businesses of one to ten people.');
		expect(landing.text).toContain('Good tools should be worked, not owned');
		expect(landing.text).toContain("Halde's voice (wry and plain)");
		expect(landing.text).not.toContain('check_copy');
		expect(restyle.text).toContain('check_on_brand');
		expect(product.text).toContain('serviced, sturdy and thrifty');
		expect(product.text).toContain("Halde's sign-in component");
	});
	it('leaves out what is not decided and what is not there', () => {
		const bare = { name: 'Nova', strategy: {}, chosen: {} } as unknown as Draft;
		const texts = starters(bare, { checkCode: false, checkCopy: false, components: false }).map((s) => s.text);
		expect(texts.join(' ')).not.toMatch(/undefined|\(\)|for \./);
		expect(texts[0]).toContain('standard shadcn/ui components');
		expect(texts[2]).not.toContain('sign-in component');
	});
});
