import type { ComponentName, Framework, RegistryFile } from './registry.ts';
import LOGO from './svelte/brand-logo.svelte.txt?raw';
import HERO from './svelte/brand-hero.svelte.txt?raw';
import FEATURES from './svelte/brand-feature-grid.svelte.txt?raw';
import PRICING from './svelte/brand-pricing-card.svelte.txt?raw';
import SIGN_IN from './svelte/brand-sign-in.svelte.txt?raw';
import FOOTER from './svelte/brand-footer.svelte.txt?raw';
import SINK from './svelte/brand-kitchen-sink.svelte.txt?raw';

/**
 * The brand's components for shadcn-svelte (Svelte 5, Tailwind 4). shadcn-svelte's CLI reads an
 * item's files as `{ type, target, content }`: `target` is relative to the folder its type goes
 * to (components to `$lib/components`, a lib file to `$lib`), and the imports between files are
 * written with its placeholders (`$UI$`, `$COMPONENTS$`, `$LIB$`, `$UTILS$`), which the CLI fills
 * in with the project's own aliases. So the components land in `$lib/components/brand/`, the
 * words in `$lib/brand-content.ts`.
 */

/** The placeholders of shadcn-svelte's CLI, with the aliases a project made by `init` has. */
const ALIASES: Record<string, string> = {
	$COMPONENTS$: '$lib/components',
	$UI$: '$lib/components/ui',
	$HOOKS$: '$lib/hooks',
	$UTILS$: '$lib/utils',
	$LIB$: '$lib'
};

/** Where the CLI puts a file of each type, under `src/` of a SvelteKit project with default aliases. */
const FOLDERS: Record<string, string> = {
	'registry:component': 'src/lib/components',
	'registry:block': 'src/lib/components',
	'registry:lib': 'src/lib'
};

export const SVELTE: Framework = {
	prefix: 'svelte/',
	title: 'Svelte',
	ui: 'shadcn-svelte',
	cli: 'npx shadcn-svelte@latest add',
	fontItems: true,
	itemSchema: 'https://shadcn-svelte.com/schema/registry-item.json',
	registrySchema: 'https://shadcn-svelte.com/schema/registry.json',
	templates: {
		'brand-logo': LOGO,
		'brand-hero': HERO,
		'brand-feature-grid': FEATURES,
		'brand-pricing-card': PRICING,
		'brand-sign-in': SIGN_IN,
		'brand-footer': FOOTER,
		'brand-kitchen-sink': SINK
	},
	// `path` is not read by the CLI (it places a file by `target`); it says where the file lands
	// with the default aliases, for readers of the item such as the build MCP server.
	componentFile: (name: ComponentName, content: string): RegistryFile => ({
		path: `${FOLDERS['registry:component']}/brand/${name}.svelte`,
		type: 'registry:component',
		target: `brand/${name}.svelte`,
		content
	}),
	contentFile: (content: string): RegistryFile => ({
		path: `${FOLDERS['registry:lib']}/brand-content.ts`,
		type: 'registry:lib',
		target: 'brand-content.ts',
		content
	}),
	projectPath: (file) => `${FOLDERS[file.type] ?? 'src/lib'}/${file.target}`,
	projectContent: (content) => content.replace(/\$(COMPONENTS|UI|HOOKS|UTILS|LIB)\$/g, (marker) => ALIASES[marker]),
	component: (name) => name.replace(/(^|-)([a-z])/g, (_, __, letter: string) => letter.toUpperCase()),
	usage: (name, component) =>
		`Import it with import ${component} from "$lib/components/brand/${name}.svelte" (in SvelteKit 3 "#lib/components/brand/${name}.svelte") and render <${component} />. Copied by hand rather than installed, its imports' placeholders $UI$, $COMPONENTS$, $LIB$ and $UTILS$ stand for your aliases (components.json).`
};
