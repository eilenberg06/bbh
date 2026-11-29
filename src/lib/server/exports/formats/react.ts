import { strToU8, zipSync } from 'fflate';
import { themeCss } from '../../export.ts';
import { brandUrl } from '../../links.ts';
import { download, jsonFile, slug, type ExportContext, type Exporter } from '../index.ts';
import { ITEMS, registryIndex, registryOf, type ItemName, type Registry } from '../react/registry.ts';

/**
 * React components of the brand: a shadcn registry under `r/` (`registry.json` and one item per
 * file, each installable with `npx shadcn@latest add <address>`), and `react.zip`, the same
 * components as plain files with the theme as CSS, for a project that does not use the CLI.
 */

const INSTALL = 'npx shadcn@latest add {url}';

const TITLES: Record<ItemName, { title: string; what: string }> = {
	'brand-theme': {
		title: 'React: theme',
		what: 'The theme as an item of the React registry, with its fonts. Add it by name, first or in the same command as a component: the shadcn CLI only changes a project\'s colours and fonts for a theme it is asked for.'
	},
	'brand-content': {
		title: 'React: brand words',
		what: "The brand's own words as a small module the components take their texts from."
	},
	'brand-logo': {
		title: 'React: logo component',
		what: 'The logo as a React component with the drawing inline, in its colours or in one colour, with or without the name.'
	},
	'brand-hero': {
		title: 'React: hero',
		what: 'A landing page hero on shadcn/ui: logo, values, headline, paragraph and call to action.'
	},
	'brand-feature-grid': {
		title: 'React: feature grid',
		what: "The brand's values as a grid of cards on shadcn/ui."
	},
	'brand-pricing-card': {
		title: 'React: pricing card',
		what: 'A plan or product as a card on shadcn/ui, with price, what it includes and the call to action.'
	},
	'brand-sign-in': {
		title: 'React: sign-in',
		what: 'A sign-in form on a card on shadcn/ui, with the logo.'
	},
	'brand-footer': {
		title: 'React: footer',
		what: 'A page footer on shadcn/ui with the logo, purpose, links and copyright.'
	},
	'brand-kitchen-sink': {
		title: 'React: kitchen sink',
		what: 'Every brand component on one page, in every variant and state, light and dark.'
	}
};

const item = (name: ItemName): Exporter => ({
	file: `r/${name}.json`,
	...TITLES[name],
	group: 'components',
	install: INSTALL,
	build: async (context) => jsonFile((await registryOf(context)).items[name])
});

const index: Exporter = {
	file: 'r/registry.json',
	title: 'React registry',
	what: 'The index of the React components as a shadcn registry: every item with its address and dependencies.',
	group: 'components',
	build: async (context) => jsonFile(registryIndex(context, await registryOf(context)))
};

/** The README of `react.zip`: what is in it and the three steps to use it. */
function readme(context: ExportContext, { content, items }: Registry, ui: string[]): string {
	const hero = brandUrl(context.origin, '/brand/export/r/brand-hero.json');
	return `# ${content.name}: React components

The components of ${content.name} for a React project with shadcn/ui on Tailwind 4, as plain
files. They are the same as the items of the registry at
${brandUrl(context.origin, '/brand/export/r/registry.json')}, which installs them in one step:

    npx shadcn@latest add ${hero}

## What is in here

- \`theme.css\`: the theme (colours light and dark, radius, fonts, shadows, motion).
- \`lib/brand-content.ts\`: the brand's words, which every component takes its texts from.
${ITEMS.filter((name) => items[name].files && name !== 'brand-content')
	.map((name) => `- \`components/brand/${name}.tsx\`: ${items[name].description}`)
	.join('\n')}

## By hand

1. In a project with shadcn/ui set up (\`npx shadcn@latest init\`), add the components the brand
   components are written on:

       npx shadcn@latest add ${ui.join(' ')}

2. Copy \`components/brand/\` into your components folder and \`lib/brand-content.ts\` into your
   lib folder, so they import as \`@/components/brand/...\` and \`@/lib/brand-content\`.
3. Put \`theme.css\` into your \`globals.css\` (or \`index.css\`) in place of its \`:root\`,
   \`.dark\` and \`@theme inline\` blocks, with its \`@import url(...)\` as the very first line.

Then render \`<BrandKitchenSink />\` on a page to see everything at once.

Every rule of the brand: ${content.kit}
`;
}

const zip: Exporter = {
	file: 'react.zip',
	title: 'React components (zip)',
	what: 'The same React components as plain files, with the theme as CSS and a README, for projects that do not use the shadcn CLI.',
	group: 'components',
	async build(context) {
		const registry = await registryOf(context);
		const { items } = registry;
		const files: Record<string, Uint8Array> = {};
		const ui = new Set<string>();
		for (const name of ITEMS) {
			for (const file of items[name].files ?? []) files[file.path] = strToU8(file.content);
			for (const dependency of items[name].registryDependencies) if (!dependency.includes('/')) ui.add(dependency);
		}
		files['theme.css'] = strToU8(themeCss(context.draft, context.origin));
		files['README.md'] = strToU8(readme(context, registry, [...ui].sort()));
		const folder = `${slug(context.draft.name)}-react`;
		const named = Object.fromEntries(Object.entries(files).map(([path, bytes]) => [`${folder}/${path}`, bytes]));
		return download(zipSync(named, { level: 9 }), 'application/zip', `${folder}.zip`);
	}
};

export const exporters: Exporter[] = [index, ...ITEMS.map(item), zip];
