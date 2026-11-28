import type { ComponentName, Framework, RegistryFile } from './registry.ts';
import LOGO from './vue/BrandLogo.vue.txt?raw';
import HERO from './vue/BrandHero.vue.txt?raw';
import FEATURES from './vue/BrandFeatureGrid.vue.txt?raw';
import PRICING from './vue/BrandPricingCard.vue.txt?raw';
import SIGN_IN from './vue/BrandSignIn.vue.txt?raw';
import FOOTER from './vue/BrandFooter.vue.txt?raw';
import SINK from './vue/BrandKitchenSink.vue.txt?raw';

/**
 * The brand's components for shadcn-vue (Vue 3.5, Tailwind 4). shadcn-vue's CLI places a file by
 * its `path`, the part after an alias it knows ("components/brand/BrandHero.vue" goes to the
 * project's components folder, "lib/brand-content.ts" to its lib folder), and rewrites imports
 * that start with `@/` to the project's aliases. A `target` would be taken relative to the
 * project root instead, so the files have none. Vue components are named in PascalCase, the
 * items keep the names of the other registries (`brand-hero`).
 */

const component = (name: ComponentName) => name.replace(/(^|-)([a-z])/g, (_, __, letter: string) => letter.toUpperCase());

export const VUE: Framework = {
	prefix: 'vue/',
	title: 'Vue',
	ui: 'shadcn-vue',
	cli: 'npx shadcn-vue@latest add',
	// Its CLI (2.9) skips registry:font items, so the theme brings the fonts itself.
	fontItems: false,
	itemSchema: 'https://shadcn-vue.com/schema/registry-item.json',
	registrySchema: 'https://shadcn-vue.com/schema/registry.json',
	templates: {
		'brand-logo': LOGO,
		'brand-hero': HERO,
		'brand-feature-grid': FEATURES,
		'brand-pricing-card': PRICING,
		'brand-sign-in': SIGN_IN,
		'brand-footer': FOOTER,
		'brand-kitchen-sink': SINK
	},
	componentFile: (name: ComponentName, content: string): RegistryFile => ({
		path: `components/brand/${component(name)}.vue`,
		type: 'registry:component',
		content
	}),
	contentFile: (content: string): RegistryFile => ({ path: 'lib/brand-content.ts', type: 'registry:lib', content }),
	projectPath: (file) => `src/${file.path}`,
	projectContent: (content) => content,
	component,
	usage: (_, name) => `Import it with import ${name} from "@/components/brand/${name}.vue" and render <${name} />.`
};
