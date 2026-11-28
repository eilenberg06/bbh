import { jsonFile, textFile, type Exporter } from '../index.ts';
import { tokensCss, tokensScss } from '../tokens/css.ts';
import { dtcgDark, dtcgResolver, dtcgTokens } from '../tokens/dtcg.ts';
import { brandTokens } from '../tokens/model.ts';
import { studioTokens } from '../tokens/studio.ts';

/**
 * The brand as design tokens for design tools and for CSS without a framework: the W3C Design
 * Tokens format (with its dark mode and resolver), Tokens Studio for Figma, plain custom
 * properties and Sass. Each file is made from the look the pages render (`tokens/model.ts`).
 */

export const exporters: Exporter[] = [
	{
		file: 'tokens.json',
		title: 'Design tokens (W3C)',
		what: 'Every token in the Design Tokens Community Group format 2025.10, with descriptions: colours in OKLCH with hex, type, radii, shadows, motion. Light mode; tokens.dark.json and tokens.resolver.json add dark.',
		group: 'tokens',
		install: 'curl -fsSLO {url}',
		build: (context) => jsonFile(dtcgTokens(brandTokens(context)))
	},
	{
		file: 'tokens.dark.json',
		title: 'Design tokens, dark mode (W3C)',
		what: 'The dark mode’s colours and shadows at the same paths as tokens.json, to load after it (Style Dictionary and similar tools).',
		group: 'tokens',
		install: 'curl -fsSLO {url}',
		build: (context) => jsonFile(dtcgDark(brandTokens(context)))
	},
	{
		file: 'tokens.resolver.json',
		title: 'Design tokens resolver (W3C)',
		what: 'Light and dark mode as the format’s resolver: tokens.json as the base set and a "mode" modifier with both contexts. Keep it next to tokens.json.',
		group: 'tokens',
		install: 'curl -fsSLO {url}',
		build: (context) => jsonFile(dtcgResolver(brandTokens(context)))
	},
	{
		file: 'tokens.studio.json',
		title: 'Tokens Studio for Figma',
		what: 'The tokens as one Tokens Studio file: a global set, a light and a dark set, and Light and Dark themes. Load it in the plugin with "Load from file".',
		group: 'tokens',
		build: (context) => jsonFile(studioTokens(brandTokens(context)))
	},
	{
		file: 'tokens.css',
		title: 'Tokens as CSS variables',
		what: 'Plain CSS custom properties for any project: colours in OKLCH with hex fallbacks, dark mode on .dark, fonts, radii, shadows, motion, text styles.',
		group: 'tokens',
		install: 'curl -fsSLO {url}',
		build: (context) => textFile(tokensCss(brandTokens(context)), 'text/css')
	},
	{
		file: 'tokens.scss',
		title: 'Tokens as Sass',
		what: 'Sass variables and maps for Dart Sass, hex and OKLCH side by side, with a mixin that writes the CSS variables.',
		group: 'tokens',
		install: 'curl -fsSLO {url}',
		build: (context) => textFile(tokensScss(brandTokens(context)), 'text/x-scss')
	}
];
