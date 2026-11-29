import { embeddedFonts, themeItem } from '../../export.ts';
import { brandUrl } from '../../links.ts';
import { slug, type ExportContext } from '../index.ts';
import { contentOf, type Content } from './content.ts';
import { inlineLogo } from './logo.ts';
import LOGO from './templates/brand-logo.tsx.txt?raw';
import HERO from './templates/brand-hero.tsx.txt?raw';
import FEATURES from './templates/brand-feature-grid.tsx.txt?raw';
import PRICING from './templates/brand-pricing-card.tsx.txt?raw';
import SIGN_IN from './templates/brand-sign-in.tsx.txt?raw';
import FOOTER from './templates/brand-footer.tsx.txt?raw';
import SINK from './templates/brand-kitchen-sink.tsx.txt?raw';

/**
 * The brand as a shadcn registry for React: the theme, the brand's words as a small module, the
 * logo as a component, and blocks written on the standard shadcn components. The blocks' code is
 * fixed (the templates beside this file); what makes them this brand's is the theme they depend
 * on, the logo, and `brand-content.ts`, which carries the brand's own words. So the code of a
 * block never holds anything from outside, and the one place a drawing is inlined is the logo,
 * after it passed `checkedSvg` again.
 *
 * Item names are a contract: the build MCP serves them by name (`r/<name>.json`), and the
 * components import one another under these file names.
 */

export const ITEMS = [
	'brand-theme',
	'brand-content',
	'brand-logo',
	'brand-hero',
	'brand-feature-grid',
	'brand-pricing-card',
	'brand-sign-in',
	'brand-footer',
	'brand-kitchen-sink'
] as const;
export type ItemName = (typeof ITEMS)[number];

const SCHEMA = 'https://ui.shadcn.com/schema/registry-item.json';

/** The absolute address of one of our items, which is how shadcn names a dependency outside its own registry. */
export const itemUrl = (origin: string, name: string) => brandUrl(origin, `/brand/export/r/${name}.json`);

/** The one command that installs an item with the brand's look: the theme by name, so the CLI applies it. */
export const installOf = (origin: string, name: ItemName) =>
	`npx shadcn@latest add ${itemUrl(origin, 'brand-theme')}${name === 'brand-theme' ? '' : ` ${itemUrl(origin, name)}`}`;

type File = { path: string; type: string; target: string; content: string };

export type Item = {
	$schema: string;
	name: string;
	type: string;
	title: string;
	description: string;
	dependencies?: string[];
	registryDependencies: string[];
	files?: File[];
	docs?: string;
	categories?: string[];
	meta?: Record<string, unknown>;
	[key: string]: unknown;
};

/** What each block is, how it is used, and which standard shadcn components it is written on. */
const BLOCKS: Record<
	Exclude<ItemName, 'brand-theme' | 'brand-content' | 'brand-logo'>,
	{ title: string; what: (c: Content) => string; code: string; ui: string[]; uses: ItemName[]; component: string }
> = {
	'brand-hero': {
		title: 'Hero',
		what: (c) => `The opening of a landing page for ${c.name}: logo, values, headline, paragraph and call to action.`,
		code: HERO,
		ui: ['badge', 'button'],
		uses: ['brand-logo'],
		component: 'BrandHero'
	},
	'brand-feature-grid': {
		title: 'Feature grid',
		what: (c) => `${c.name}'s values as a grid of cards, each with what it means and its keywords; or features of your own.`,
		code: FEATURES,
		ui: ['badge', 'card'],
		uses: [],
		component: 'BrandFeatureGrid'
	},
	'brand-pricing-card': {
		title: 'Pricing card',
		what: (c) => `A plan or product of ${c.name} as a card, with price, what it includes and the call to action.`,
		code: PRICING,
		ui: ['badge', 'button', 'card', 'separator'],
		uses: [],
		component: 'BrandPricingCard'
	},
	'brand-sign-in': {
		title: 'Sign in',
		what: (c) => `A sign-in form on a card with ${c.name}'s logo and a line in its voice.`,
		code: SIGN_IN,
		ui: ['button', 'card', 'input', 'label'],
		uses: ['brand-logo'],
		component: 'BrandSignIn'
	},
	'brand-footer': {
		title: 'Footer',
		what: (c) => `The foot of a page for ${c.name}: logo and name, purpose, links and copyright.`,
		code: FOOTER,
		ui: ['separator'],
		uses: ['brand-logo'],
		component: 'BrandFooter'
	},
	'brand-kitchen-sink': {
		title: 'Kitchen sink',
		what: (c) =>
			`Every component of ${c.name} on one page, in every variant and state: colours, type, logo, buttons, badges, fields, card and all blocks.`,
		code: SINK,
		ui: ['badge', 'button', 'card', 'input', 'label', 'separator'],
		uses: [
			'brand-logo',
			'brand-hero',
			'brand-feature-grid',
			'brand-pricing-card',
			'brand-sign-in',
			'brand-footer'
		],
		component: 'BrandKitchenSink'
	}
};

const componentFile = (name: string, content: string): File => ({
	path: `components/brand/${name}.tsx`,
	type: 'registry:component',
	target: `@components/brand/${name}.tsx`,
	content
});

/** `brand-content.ts`: the brand's words as one typed object the components read their defaults from. */
export function contentModule(c: Content): string {
	const data = {
		name: c.name,
		headline: c.headline,
		body: c.body,
		action: c.action,
		purpose: c.purpose,
		mission: c.mission,
		eyebrow: c.eyebrow,
		values: c.values,
		personality: c.personality,
		kit: c.kit
	};
	return `/**
 * The words of ${c.name.replace(/\*\//g, '* /')}, from its brand kit: the voice's sample lines, its purpose,
 * mission and values. The brand components take their default texts from here, so change a word
 * once and every component follows. Installing the item again replaces this file with the
 * brand's current words.
 */

export type BrandValue = {
  value: string
  meaning: string
  keywords: readonly string[]
}

export type BrandContent = {
  name: string
  /** The headline in the brand's voice. */
  headline: string
  /** A paragraph in the brand's voice. */
  body: string
  /** The words on the main button. */
  action: string
  purpose: string
  mission: string
  /** A short line of values, shown above a headline. */
  eyebrow: string
  values: readonly BrandValue[]
  personality: readonly string[]
  /** The brand kit, where every rule of the brand is written down. */
  kit: string
}

export const brand: BrandContent = ${JSON.stringify(data, null, 2)}
`;
}

/** `brand-logo.tsx` with the checked logo filled in, or with none (it then shows the name). */
export function logoModule(context: ExportContext): { code: string; inlined: boolean } {
	const logo = context.logo ? inlineLogo(context.logo.svg, context.draft.name) : undefined;
	const value = logo ? JSON.stringify(logo, null, 2) : 'null';
	return { code: LOGO.replace('__LOGO__', () => value), inlined: !!logo };
}

export type Registry = { content: Content; items: Record<ItemName, Item> };

/**
 * Every item of the registry, complete with its files, for one brand. Async because the theme puts
 * the brand's own font files in as `data:` addresses when they are small enough, so a project
 * needs nothing from this server once it is installed (`embeddedFonts`).
 */
export async function registryOf(context: ExportContext): Promise<Registry> {
	const { draft, origin } = context;
	const content = contentOf(draft, brandUrl(origin, '/kit'));
	const url = (name: ItemName) => itemUrl(origin, name);
	const base = { $schema: SCHEMA, categories: ['brand'] };

	const theme = themeItem(draft, origin, await embeddedFonts(draft, origin));
	const logo = logoModule(context);
	// The shadcn CLI only changes a project's existing colours, radius and fonts when the theme is
	// one of the items asked for, not when it comes along as a dependency. So the words item, which
	// every component brings along, says how to bring the look in (the CLI prints it once), and
	// each component's `meta.install` names the theme first.
	const look = `The look of ${content.name} (colours, radius, fonts) is the item brand-theme. The shadcn CLI keeps a project's existing theme when it adds a component, so if the colours are still the default, add the theme by name once: npx shadcn@latest add ${url('brand-theme')}`;
	const items: Partial<Record<ItemName, Item>> = {
		'brand-theme': {
			...theme,
			...base,
			name: 'brand-theme',
			// The font items of the first exports, for the faces on Google only: a face from the brand's
			// own files has no font item (it would answer 404 and stop the install); the theme's own
			// CSS brings it.
			registryDependencies: theme.registryDependencies,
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
			files: [
				{ path: 'lib/brand-content.ts', type: 'registry:lib', target: '@lib/brand-content.ts', content: contentModule(content) }
			]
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
			files: [componentFile('brand-logo', logo.code)],
			meta: { install: installOf(origin, 'brand-logo') },
			docs: `Use it as <BrandLogo />, with showName for the name beside the mark, and a height class to size it (h-8 by default). variant "mono" draws it in the current text colour.${logo.inlined ? '' : ' No logo is chosen yet, so it shows the name.'}`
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
			files: [componentFile(name, block.code)],
			meta: { install: installOf(origin, name) },
			docs: `Import it from "@/components/brand/${name}" and render <${block.component} />. Its texts are ${content.name}'s own, from lib/brand-content.ts; pass props to change them.`
		};
	}
	return { content, items: items as Record<ItemName, Item> };
}

/** `registry.json`: the index of every item, as shadcn's registry schema has it (files without their content). */
export function registryIndex(context: ExportContext, registry: Registry) {
	return {
		$schema: 'https://ui.shadcn.com/schema/registry.json',
		name: slug(registry.content.name),
		homepage: brandUrl(context.origin, '/kit'),
		items: ITEMS.map((name) => {
			const { $schema: _, files, ...item } = registry.items[name];
			return {
				...item,
				...(files ? { files: files.map(({ content: __, ...file }) => file) } : {}),
				meta: { ...(item.meta ?? {}), url: itemUrl(context.origin, name) }
			};
		})
	};
}
