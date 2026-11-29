import { textFile, type Exporter } from '../index.ts';
import { brandTokens } from '../tokens/model.ts';
import { tailwindPreset, tailwindTheme } from '../tokens/tailwind.ts';

/**
 * The brand as a Tailwind theme: a preset for Tailwind 3 (`tailwind.config.js`) and an `@theme`
 * file for Tailwind 4 (`tailwind.css`), for projects that use Tailwind without shadcn/ui's
 * registry theme (`theme.json`).
 */

export const exporters: Exporter[] = [
	{
		file: 'tailwind.config.js',
		title: 'Tailwind 3 preset',
		what: 'A preset for Tailwind CSS 3 in shadcn/ui’s Tailwind 3 setup: colours, radii, fonts, shadows and motion, with the colour variables for light and dark.',
		group: 'theme',
		install: 'curl -fsSL {url} -o brand.preset.js',
		build: (context) => textFile(tailwindPreset(brandTokens(context)), 'text/javascript')
	},
	{
		file: 'tailwind.css',
		title: 'Tailwind 4 theme',
		what: 'The tokens as a Tailwind CSS 4 @theme to import after tailwindcss: bg-primary, rounded-lg, shadow-md, font-heading, ease-brand, dark mode on .dark.',
		group: 'theme',
		install: 'curl -fsSLO {url}',
		build: (context) => textFile(tailwindTheme(brandTokens(context)), 'text/css')
	}
];
