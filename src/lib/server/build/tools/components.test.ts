import { describe, expect, it } from 'vitest';
import { enterBrand } from '#lib/server/brands/test-support.ts';
import type { ExportEntry } from '#lib/exports.ts';
import { componentsOf, itemText } from './components.ts';

enterBrand();

const ORIGIN = 'http://localhost:5173';
const entry = (file: string, group: ExportEntry['group'] = 'components'): ExportEntry => ({
	file,
	title: file,
	what: `what ${file} is`,
	group,
	href: `/brand/export/${file}`
});

const entries = [
	entry('theme.json', 'theme'),
	entry('r/registry.json'),
	entry('r/brand-hero.json'),
	entry('r/brand-logo.json'),
	entry('svelte/brand-hero.json'),
	entry('brand.css'),
	entry('brand-logo.js'),
	entry('react.zip')
];

describe('componentsOf', () => {
	it('finds a registry’s items, without its index', () => {
		expect(componentsOf('react', entries).map((e) => e.file)).toEqual(['r/brand-hero.json', 'r/brand-logo.json']);
		expect(componentsOf('svelte', entries).map((e) => e.file)).toEqual(['svelte/brand-hero.json']);
		expect(componentsOf('vue', entries)).toEqual([]);
	});

	it('takes the plain files for html, not archives or registries', () => {
		expect(componentsOf('html', entries).map((e) => e.file)).toEqual(['brand.css', 'brand-logo.js']);
	});
});

describe('itemText', () => {
	const item = {
		name: 'brand-hero',
		type: 'registry:block',
		description: 'The hero.',
		dependencies: ['lucide-react'],
		registryDependencies: ['button', `${ORIGIN}/brand/export/theme.json`, `${ORIGIN}/brand/export/font-sans.json`],
		files: [{ path: 'components/brand-hero.tsx', content: 'export const Hero = () => null;\n' }]
	};

	it('gives the install command, what it needs and the code', () => {
		const text = itemText('react', 'r/brand-hero.json', item, ORIGIN);
		expect(text).toContain(`npx shadcn@latest add ${ORIGIN}/b/test/brand/export/r/brand-hero.json`);
		expect(text).toContain('copy by hand: button.');
		expect(text).toContain('Needs these packages: lucide-react.');
		expect(text).toContain('```tsx\nexport const Hero = () => null;\n```');
	});

	it('names the files of a large item instead of showing them', () => {
		const large = { ...item, files: [{ path: 'a.tsx', content: 'x'.repeat(40_000) }] };
		const text = itemText('vue', 'vue/brand-hero.json', large, ORIGIN);
		expect(text).toContain('npx shadcn-vue@latest add');
		expect(text).toContain('Its file is 39 KB');
		expect(text).not.toContain('xxxx');
	});
});
