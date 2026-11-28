import { strToU8, zipSync } from 'fflate';
import { themeCss } from '../../export.ts';
import { brandUrl } from '../../links.ts';
import { download, jsonFile, slug, type ExportContext, type Exporter } from '../index.ts';
import { ITEMS, registryIndex, registryOf, standardComponents, type Framework, type ItemName, type Registry } from './registry.ts';

/**
 * The exports of one framework's registry, the same set as React's: `registry.json`, one file per
 * item, and a zip with the same components as plain files, the theme as CSS and a README.
 */

const WHAT: Record<ItemName, (f: Framework) => { title: string; what: string }> = {
	'brand-theme': (f) => ({
		title: `${f.title}: theme`,
		what: `The theme as an item of the ${f.title} registry, with its fonts. Add it by name, first or in the same command as a component: the ${f.ui} CLI only changes a project's colours and fonts for a theme it is asked for.`
	}),
	'brand-content': (f) => ({
		title: `${f.title}: brand words`,
		what: "The brand's own words as a small module the components take their texts from."
	}),
	'brand-logo': (f) => ({
		title: `${f.title}: logo component`,
		what: `The logo as a ${f.title} component with the drawing inline, in its colours or in one colour, with or without the name.`
	}),
	'brand-hero': (f) => ({
		title: `${f.title}: hero`,
		what: `A landing page hero on ${f.ui}: logo, values, headline, paragraph and call to action.`
	}),
	'brand-feature-grid': (f) => ({ title: `${f.title}: feature grid`, what: `The brand's values as a grid of cards on ${f.ui}.` }),
	'brand-pricing-card': (f) => ({
		title: `${f.title}: pricing card`,
		what: `A plan or product as a card on ${f.ui}, with price, what it includes and the call to action.`
	}),
	'brand-sign-in': (f) => ({ title: `${f.title}: sign-in`, what: `A sign-in form on a card on ${f.ui}, with the logo.` }),
	'brand-footer': (f) => ({
		title: `${f.title}: footer`,
		what: `A page footer on ${f.ui} with the logo, purpose, links and copyright.`
	}),
	'brand-kitchen-sink': (f) => ({
		title: `${f.title}: kitchen sink`,
		what: 'Every brand component on one page, in every variant and state, light and dark.'
	})
};

/** The README of the zip: what is in it and the steps to use it. */
function readme(framework: Framework, context: ExportContext, registry: Registry): string {
	const { content, items } = registry;
	const hero = brandUrl(context.origin, `/brand/export/${framework.prefix}brand-hero.json`);
	const theme = brandUrl(context.origin, `/brand/export/${framework.prefix}brand-theme.json`);
	const files = ITEMS.filter((name) => name !== 'brand-theme').flatMap((name) =>
		(items[name].files ?? []).map((file) => `- \`${framework.projectPath(file)}\`: ${items[name].description}`)
	);
	const sink = framework.component('brand-kitchen-sink');
	return `# ${content.name}: ${framework.title} components

The components of ${content.name} for a ${framework.title} project with ${framework.ui} on Tailwind 4,
as plain files. They are the same as the items of the registry at
${brandUrl(context.origin, `/brand/export/${framework.prefix}registry.json`)}, which installs them in one step:

    ${framework.cli} ${theme} ${hero}

## What is in here

- \`theme.css\`: the theme (colours light and dark, radius, fonts, shadows, motion).
${files.join('\n')}

The paths are where the files go in a project set up by \`${framework.cli.replace(/ add$/, ' init')}\` with its
default aliases.

## By hand

1. In a project with ${framework.ui} set up, add the components the brand components are written on:

       ${framework.cli} ${standardComponents(registry).join(' ')}

2. Copy the files to the paths above (or change the imports to your own aliases).
3. Put \`theme.css\` into your main CSS file in place of its \`:root\`, \`.dark\` and
   \`@theme inline\` blocks, with its \`@import url(...)\` as the very first line.

Then render \`<${sink} />\` on a page to see everything at once.

Every rule of the brand: ${content.kit}
`;
}

export function exportersOf(framework: Framework): Exporter[] {
	const install = `${framework.cli} {url}`;
	const item = (name: ItemName): Exporter => ({
		file: `${framework.prefix}${name}.json`,
		...WHAT[name](framework),
		group: 'components',
		install,
		build: async (context) => jsonFile((await registryOf(framework, context)).items[name])
	});

	const index: Exporter = {
		file: `${framework.prefix}registry.json`,
		title: `${framework.title} registry`,
		what: `The index of the ${framework.title} components as a ${framework.ui} registry: every item with its address and dependencies.`,
		group: 'components',
		build: async (context) => jsonFile(registryIndex(framework, context, await registryOf(framework, context)))
	};

	const zip: Exporter = {
		file: `${framework.prefix.replace(/\/$/, '')}.zip`,
		title: `${framework.title} components (zip)`,
		what: `The same ${framework.title} components as plain files, with the theme as CSS and a README, for projects that do not use the ${framework.ui} CLI.`,
		group: 'components',
		async build(context) {
			const registry = await registryOf(framework, context);
			const files: Record<string, Uint8Array> = {};
			for (const name of ITEMS)
				for (const file of registry.items[name].files ?? [])
					files[framework.projectPath(file)] = strToU8(framework.projectContent(file.content));
			files['theme.css'] = strToU8(themeCss(context.draft, context.origin));
			files['README.md'] = strToU8(readme(framework, context, registry));
			const folder = `${slug(context.draft.name)}-${framework.prefix.replace(/\/$/, '')}`;
			const named = Object.fromEntries(Object.entries(files).map(([path, bytes]) => [`${folder}/${path}`, bytes]));
			return download(zipSync(named, { level: 9 }), 'application/zip', `${folder}.zip`);
		}
	};

	return [index, ...ITEMS.map(item), zip];
}
