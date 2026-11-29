import { embeddedFonts, fontItem, themeItem } from '../../export.ts';
import { brandUrl } from '../../links.ts';
import { slug, type ExportContext } from '../index.ts';
import { contentOf, type Content } from '../react/content.ts';
import { inlineLogo } from '../react/logo.ts';
import { ITEMS, contentModule, type ItemName } from '../react/registry.ts';

/**
 * The brand as a shadcn-style registry for a framework other than React: shadcn-svelte under
 * `svelte/`, shadcn-vue under `vue/`. The items and their names are the React registry's
 * (`r/`), so `brand-hero` is the same block in all three: the theme, the brand's words as a small
 * module, the logo as a component, and the blocks on the framework's standard shadcn components.
 * What differs per framework is only how an item describes its files and how one component
 * imports another; that is a `Framework` (`svelte.ts`, `vue.ts`).
 *
 * As in React, the code of a block is fixed (the templates beside this file) and never holds
 * anything from outside; the brand's words are data in `brand-content.ts`, and the one place a
 * drawing is inlined is the logo, after it passed `checkedSvg` again (`inlineLogo`).
 *
 * Item names are a contract: the build MCP serves them by name (`svelte/<name>.json`,
 * `vue/<name>.json`, through `exporterFor`).
 */

export { ITEMS, type ItemName };

/** The items that are a component of their own (everything but the theme and the words). */
/** The font items of the first exports, one per role. */
const FONT_FILES = ['font-sans.json', 'font-heading.json', 'font-mono.json'];

export type ComponentName = Exclude<ItemName, 'brand-theme' | 'brand-content'>;

/** A file as a registry item carries it. Which keys a framework's CLI wants differs (see `Framework`). */
export type RegistryFile = { path?: string; type: string; target?: string; content: string };

export type Item = {
	$schema: string;
	name: string;
	type: string;
	title: string;
	description: string;
	dependencies?: string[];
	registryDependencies: string[];
	files?: RegistryFile[];
	docs?: string;
	categories?: string[];
	meta?: Record<string, unknown>;
	[key: string]: unknown;
};

export type Framework = {
	/** The folder under `/brand/export/`, with its slash: `svelte/`. */
	prefix: string;
	/** "Svelte", as the titles say it. */
	title: string;
	/** The shadcn port the blocks are written on, as people call it. */
	ui: string;
	/** The CLI command that adds items, without the address. */
	cli: string;
	/** Whether the CLI installs `registry:font` items (shadcn-svelte does, shadcn-vue 2.9 does not). */
	fontItems: boolean;
	itemSchema: string;
	registrySchema: string;
	/** The template of each component, with `__LOGO__` in the logo's. */
	templates: Record<ComponentName, string>;
	/** The file a component is written to. */
	componentFile(name: ComponentName, content: string): RegistryFile;
	/** The file of the brand's words. */
	contentFile(content: string): RegistryFile;
	/** Where a file lands in a project with the CLI's default aliases, for the zip and the index. */
	projectPath(file: RegistryFile): string;
	/** A file's content as it reads in such a project (the CLI's placeholders filled in). */
	projectContent(content: string): string;
	/** How a block is used, for its docs: `name` is the component's import name. */
	usage(name: ComponentName, component: string): string;
	/** The component's import name, `BrandHero`. */
	component(name: ComponentName): string;
};

/** What each block is and which standard shadcn components it is written on. The same as React's. */
export const BLOCKS: Record<
	Exclude<ComponentName, 'brand-logo'>,
	{ title: string; what: (c: Content) => string; ui: string[]; uses: ComponentName[] }
> = {
	'brand-hero': {
		title: 'Hero',
		what: (c) => `The opening of a landing page for ${c.name}: logo, values, headline, paragraph and call to action.`,
		ui: ['badge', 'button'],
		uses: ['brand-logo']
	},
	'brand-feature-grid': {
		title: 'Feature grid',
		what: (c) => `${c.name}'s values as a grid of cards, each with what it means and its keywords; or features of your own.`,
		ui: ['badge', 'card'],
		uses: []
	},
	'brand-pricing-card': {
		title: 'Pricing card',
		what: (c) => `A plan or product of ${c.name} as a card, with price, what it includes and the call to action.`,
		ui: ['badge', 'button', 'card', 'separator'],
		uses: []
	},
	'brand-sign-in': {
		title: 'Sign in',
		what: (c) => `A sign-in form on a card with ${c.name}'s logo and a line in its voice.`,
		ui: ['button', 'card', 'input', 'label'],
		uses: ['brand-logo']
	},
	'brand-footer': {
		title: 'Footer',
		what: (c) => `The foot of a page for ${c.name}: logo and name, purpose, links and copyright.`,
		ui: ['separator'],
		uses: ['brand-logo']
	},
	'brand-kitchen-sink': {
		title: 'Kitchen sink',
		what: (c) =>
			`Every component of ${c.name} on one page, in every variant and state: colours, type, logo, buttons, badges, fields, card and all blocks.`,
		ui: ['badge', 'button', 'card', 'input', 'label', 'separator'],
		uses: ['brand-logo', 'brand-hero', 'brand-feature-grid', 'brand-pricing-card', 'brand-sign-in', 'brand-footer']
	}
};

/** The absolute address of one of a framework's items, which is how a CLI names a dependency outside its own registry. */
export const itemUrl = (framework: Framework, origin: string, name: string) =>
	brandUrl(origin, `/brand/export/${framework.prefix}${name}.json`);

/** The one command that installs an item with the brand's look: the theme by name, so the CLI applies it. */
export const installOf = (framework: Framework, origin: string, name: ItemName) =>
	`${framework.cli} ${itemUrl(framework, origin, 'brand-theme')}${name === 'brand-theme' ? '' : ` ${itemUrl(framework, origin, name)}`}`;

/**
 * The logo as the JavaScript value a component template holds, or `null`. `<` is written as an
 * escape so that nothing in the drawing can end the `<script>` block the value sits in.
 */
export function logoValue(context: ExportContext): { value: string; inlined: boolean } {
	const logo = context.logo ? inlineLogo(context.logo.svg, context.draft.name) : undefined;
	if (!logo) return { value: 'null', inlined: false };
	return { value: JSON.stringify(logo, null, 2).replace(/</g, '\\u003c'), inlined: true };
}

export type Registry = { content: Content; items: Record<ItemName, Item> };

/**
 * Every item of a framework's registry, complete with its files, for one brand. Async because the
 * theme puts the brand's own font files in as `data:` addresses when they are small enough, so a
 * project needs nothing from this server once it is installed (`embeddedFonts`).
 */
export async function registryOf(framework: Framework, context: ExportContext): Promise<Registry> {
	const { draft, origin } = context;
	const content = contentOf(draft, brandUrl(origin, '/kit'));
	const url = (name: ItemName) => itemUrl(framework, origin, name);
	const base = { $schema: framework.itemSchema, categories: ['brand'] };

	const theme = themeItem(draft, origin, await embeddedFonts(draft, origin));
	// shadcn-svelte's CLI installs a font item's family but not its `selector`, so headings would
	// stay in the body font; the theme sets them itself, the way the shadcn CLI writes a selector.
	const css = (theme as { css?: Record<string, Record<string, unknown>> }).css ?? {};
	const headings = { 'h1, h2, h3, h4, h5, h6': { '@apply font-heading': {} } };
	const themeCss: Record<string, unknown> = { ...css, '@layer base': { ...headings, ...(css['@layer base'] ?? {}) } };
	// A CLI that does not install registry:font items gets the same fonts in the theme itself: the
	// Fontsource package as a dependency, its `@import` (a package, so it may stand after the
	// others, unlike an external stylesheet) and the font variable.
	let fonts: { registryDependencies: string[]; dependencies?: string[]; cssVars?: unknown } = { registryDependencies: theme.registryDependencies };
	if (!framework.fontItems) {
		const google = FONT_FILES.filter((file) => theme.registryDependencies.some((dependency) => dependency.endsWith(`/${file}`))).map(
			(file) => fontItem(draft, file as Parameters<typeof fontItem>[1]).font
		);
		for (const font of google) themeCss[`@import "${font.dependency}"`] = {};
		fonts = {
			registryDependencies: [],
			dependencies: [...new Set(google.map((font) => font.dependency))],
			cssVars: {
				...theme.cssVars,
				// Written with their dashes: shadcn-vue's CLI looks for "--font-heading" by that name and,
				// not finding it, sets the heading font to the body font.
				theme: { ...theme.cssVars.theme, ...Object.fromEntries(google.map((font) => [font.variable, font.family])) }
			}
		};
	}
	const logo = logoValue(context);
	const look = `The look of ${content.name} (colours, radius, fonts) is the item brand-theme. The ${framework.ui} CLI keeps a project's existing theme when it adds a component, so if the colours are still the default, add the theme by name once: ${framework.cli} ${url('brand-theme')}`;

	const items: Partial<Record<ItemName, Item>> = {
		'brand-theme': {
			...theme,
			...base,
			name: 'brand-theme',
			css: themeCss,
			// The font items are the React registry's (`font-*.json`): a registry:font item is the same
			// for every port of the CLI that reads it, and the theme names only the faces on Google.
			...fonts,
			meta: { ...theme.meta, brand: brandUrl(origin, '/kit') }
		},
		'brand-content': {
			...base,
			name: 'brand-content',
			type: 'registry:lib',
			title: `${content.name} words`,
			description: `The words of ${content.name} (headline, paragraph, button, purpose, mission, values) that the brand components are set in.`,
			registryDependencies: [],
			docs: look,
			files: [framework.contentFile(contentModule(content))]
		},
		'brand-logo': {
			...base,
			name: 'brand-logo',
			type: 'registry:component',
			title: `${content.name} logo`,
			description: logo.inlined
				? `The logo of ${content.name} as a component, with the drawing inline: in its colours, in one colour, or with the name beside it.`
				: `The name of ${content.name} set as its logo, in the heading font. No logo is chosen yet; installed again once one is, it carries the drawing.`,
			registryDependencies: [url('brand-theme'), url('brand-content')],
			files: [framework.componentFile('brand-logo', framework.templates['brand-logo'].replace('__LOGO__', () => logo.value))],
			meta: { install: installOf(framework, origin, 'brand-logo') },
			docs: `${framework.usage('brand-logo', framework.component('brand-logo'))} With showName it sets the name beside the mark; a height class sizes it (h-8 by default). variant "mono" draws it in the current text colour.${logo.inlined ? '' : ' No logo is chosen yet, so it shows the name.'}`
		}
	};

	for (const [name, block] of Object.entries(BLOCKS) as [keyof typeof BLOCKS, (typeof BLOCKS)[keyof typeof BLOCKS]][]) {
		items[name] = {
			...base,
			name,
			type: 'registry:block',
			title: `${content.name} ${block.title.toLowerCase()}`,
			description: block.what(content),
			registryDependencies: [...block.ui, url('brand-theme'), url('brand-content'), ...block.uses.map(url)],
			files: [framework.componentFile(name, framework.templates[name])],
			meta: { install: installOf(framework, origin, name) },
			docs: `${framework.usage(name, framework.component(name))} Its texts are ${content.name}'s own, from brand-content.ts; pass props to change them.`
		};
	}
	return { content, items: items as Record<ItemName, Item> };
}

/**
 * `registry.json`: the index of every item, as the framework's registry schema has it. Its files
 * are listed without their content, each with the path it is installed at in a project with the
 * CLI's default aliases.
 */
export function registryIndex(framework: Framework, context: ExportContext, registry: Registry) {
	return {
		$schema: framework.registrySchema,
		name: slug(registry.content.name),
		homepage: brandUrl(context.origin, '/kit'),
		items: ITEMS.map((name) => {
			const { $schema: _, files, ...item } = registry.items[name];
			return {
				...item,
				...(files ? { files: files.map((file) => ({ path: framework.projectPath(file), type: file.type })) } : {}),
				meta: { ...(item.meta ?? {}), url: itemUrl(framework, context.origin, name) }
			};
		})
	};
}

/** The standard shadcn components the brand's blocks are written on, for "add these first". */
export const standardComponents = (registry: Registry) =>
	[...new Set(ITEMS.flatMap((name) => registry.items[name].registryDependencies.filter((d) => !d.includes('/'))))].sort();
