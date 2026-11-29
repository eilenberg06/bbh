import { converter } from 'culori';
import { headline, type BrandTokens, type Mode } from './model.ts';
import { renameColorVars } from './css.ts';
import { cssFamily, cssStack } from './values.ts';

/**
 * The brand for Tailwind: `tailwind.config.js`, a preset for Tailwind 3, and `tailwind.css`,
 * a theme for Tailwind 4's `@theme`.
 *
 * The Tailwind 3 preset follows shadcn/ui's Tailwind 3 setup, so it drops into such a project:
 * the colour variables hold HSL channels (`--primary: 166 47% 30%`) and the colours read them as
 * `hsl(var(--primary) / <alpha-value>)`, which keeps opacity modifiers like `bg-primary/50`
 * working. HSL is sRGB, so the OKLCH colours are mapped into sRGB first, like every hex here.
 * The preset sets the variables itself through a plugin (`addBase`), so it needs nothing else.
 *
 * The Tailwind 4 file keeps OKLCH: everything Tailwind 4 runs in can draw it.
 */

const toHsl = converter('hsl');

const round = (n: number, digits = 1) => Math.round(n * 10 ** digits) / 10 ** digits;

/** A colour's sRGB as the channels shadcn/ui's Tailwind 3 variables hold: `H S% L%`. */
function channels(srgb: [number, number, number]): string {
	const { h = 0, s = 0, l = 0 } = toHsl({ mode: 'rgb', r: srgb[0], g: srgb[1], b: srgb[2] }) ?? {};
	return `${round(Number.isNaN(h) ? 0 : h)} ${round(s * 100)}% ${round(l * 100)}%`;
}

/** Indents a JSON-ish object for reading; keys that are identifiers lose their quotes. */
const pretty = (value: unknown, indent = '\t') =>
	JSON.stringify(value, null, '\t')
		.replace(/"([a-zA-Z_$][\w$]*)":/g, '$1:')
		.replace(/\n/g, `\n${indent}`);

export function tailwindPreset(tokens: BrandTokens): string {
	// A role with transparency in either mode carries its alpha in a variable of its own, since
	// the channels cannot hold it and `<alpha-value>` must still multiply in.
	const translucent = new Set(tokens.colors.filter((c) => c.light.alpha < 1 || c.dark.alpha < 1).map((c) => c.token));
	const colorOf = (token: string) =>
		translucent.has(token as never)
			? `hsl(var(--${token}) / calc(var(--${token}-alpha, 1) * <alpha-value>))`
			: `hsl(var(--${token}) / <alpha-value>)`;
	const vars = (mode: Mode) =>
		Object.fromEntries(
			tokens.colors.flatMap((c) => [
				[`--${c.token}`, channels(c[mode].srgb)],
				...(translucent.has(c.token) ? [[`--${c.token}-alpha`, String(c[mode].alpha)]] : [])
			])
		);
	const pair = (name: string) => ({ DEFAULT: colorOf(name), foreground: colorOf(`${name}-foreground`) });
	const colors = {
		border: colorOf('border'),
		input: colorOf('input'),
		ring: colorOf('ring'),
		background: colorOf('background'),
		foreground: colorOf('foreground'),
		primary: pair('primary'),
		secondary: pair('secondary'),
		destructive: { DEFAULT: colorOf('destructive') },
		muted: pair('muted'),
		accent: pair('accent'),
		popover: pair('popover'),
		card: pair('card'),
		chart: Object.fromEntries([1, 2, 3, 4, 5].map((i) => [String(i), colorOf(`chart-${i}`)]))
	};
	// The theme's shadows name its colours as variables; here those hold channels.
	const shadow = (css: string) =>
		css.replace(/var\(--([a-z0-9-]+)\)/g, (whole, name: string) =>
			tokens.colors.some((c) => c.token === name) ? `hsl(var(--${name}))` : whole
		);
	const shadows = Object.fromEntries(tokens.shadows.map((s) => [s.size, shadow(s.css)]));
	const config = {
		darkMode: ['class'],
		theme: {
			extend: {
				colors,
				borderRadius: {
					...Object.fromEntries(tokens.radius.steps.map((step) => [step.name, step.factor === 1 ? 'var(--radius)' : `calc(var(--radius) * ${step.factor})`])),
					...(tokens.radius.button ? { button: tokens.radius.button.css } : {})
				},
				// Tailwind 3 writes the names as given, so a name with a space or the brand's own face
				// is quoted here, as its docs ask.
				fontFamily: Object.fromEntries(
					tokens.fonts.map((font) => [
						font.role === 'body' ? 'sans' : font.role,
						font.stack.map(cssFamily)
					])
				),
				borderWidth: { DEFAULT: tokens.border.css },
				// Preflight gives every border this colour, so a bare `border` is the brand's line.
				borderColor: { DEFAULT: colorOf('border') },
				boxShadow: { xs: shadows.sm, ...shadows, DEFAULT: shadows.sm },
				transitionDuration: { DEFAULT: tokens.motion.duration, brand: tokens.motion.duration, ...(tokens.motion.entrance ? { entrance: tokens.motion.entrance.duration } : {}) },
				transitionTimingFunction: { DEFAULT: tokens.motion.easing, brand: tokens.motion.easing, ...(tokens.motion.entrance ? { entrance: tokens.motion.entrance.easing } : {}) }
			}
		}
	};
	const faces = tokens.fonts.flatMap((font) =>
		font.files.map((file) => ({
			fontFamily: `"${font.face.family}"`,
			src: `url("${file.url}")`,
			fontWeight: file.weight || '400',
			fontStyle: file.style || 'normal',
			fontDisplay: 'swap'
		}))
	);
	const base = {
		...(faces.length ? { '@font-face': faces } : {}),
		':root': { ...vars('light'), '--radius': tokens.radius.css },
		'.dark': vars('dark'),
		'h1, h2, h3, h4, h5, h6': {
			fontFamily: cssStack(tokens.fonts[0].stack),
			fontWeight: String(tokens.fonts[0].weight)
		}
	};
	const header = [
		...headline(tokens, 'a preset for Tailwind CSS 3.'),
		'',
		'In tailwind.config.js:  presets: [require("./brand.preset.js")]  (this file, saved as brand.preset.js).',
		'The preset sets the colour variables itself, light on :root and dark on .dark, in the',
		"HSL channels of shadcn/ui's Tailwind 3 setup; remove the :root and .dark blocks from",
		'globals.css, or they win over these.',
		...(tokens.googleFonts ? ['', 'Fonts: put this line first in your main CSS file:', `  @import url("${tokens.googleFonts}");`] : [])
	];
	return `/**\n${header.map((line) => (line ? ` * ${line}` : ' *')).join('\n')}\n */

/** @type {import('tailwindcss').Config} */
module.exports = {
	darkMode: ${JSON.stringify(config.darkMode)},
	theme: ${pretty(config.theme)},
	plugins: [
		// The variables the colours read, and the heading face.
		function brandBase({ addBase }) {
			addBase(${pretty(base, '\t\t\t')});
		}
	]
};
`;
}

export function tailwindTheme(tokens: BrandTokens): string {
	const rem = (px: number) => `${Math.round((px / 16) * 10000) / 10000}rem`;
	const colors = (mode: Mode) => tokens.colors.map((c) => `--color-${c.token}: ${c[mode].css};`);
	const shadows = tokens.shadows.map((s) => `--shadow-${s.size}: ${renameColorVars(s.css)};`);
	const fontVar = (role: string) => (role === 'body' ? 'sans' : role);
	const stack = cssStack;
	const theme = [
		...colors('light'),
		'',
		...tokens.fonts.map((font) => `--font-${fontVar(font.role)}: ${stack(font.stack)};`),
		`--font-weight-heading: ${tokens.fonts[0].weight};`,
		'',
		...tokens.radius.steps.map((step) => `--radius-${step.name}: ${rem(step.px)};`),
		...(tokens.radius.button ? [`--radius-button: ${tokens.radius.button.css};`] : []),
		'',
		// shadcn/ui components ask for `shadow-xs` on buttons and fields: the smallest step.
		`--shadow-xs: ${renameColorVars(tokens.shadows[0].css)};`,
		...shadows,
		'',
		`--default-border-width: ${tokens.border.css};`,
		`--default-transition-duration: ${tokens.motion.duration};`,
		`--default-transition-timing-function: ${tokens.motion.easing};`,
		`--ease-brand: ${tokens.motion.easing};`,
		// What appears on load or on scroll: `ease-entrance`, and `duration-(--duration-entrance)`.
		...(tokens.motion.entrance ? [`--duration-entrance: ${tokens.motion.entrance.duration};`, `--ease-entrance: ${tokens.motion.entrance.easing};`] : [])
	];
	const usesVars = tokens.shadows.some((s) => /var\(/.test(s.css));
	const header = [
		...headline(tokens, 'a theme for Tailwind CSS 4.'),
		'',
		'In your main CSS file:',
		...(tokens.googleFonts ? [`  @import url("${tokens.googleFonts}");`] : []),
		'  @import "tailwindcss";',
		'  @import "./tailwind.css";   (this file)',
		...(tokens.googleFonts ? ['The font @import must be the first line; anywhere else the build drops it.'] : []),
		'',
		'Utilities: bg-primary, text-muted-foreground, border-border, rounded-lg, shadow-md,',
		'font-heading, ease-brand, and every `transition` takes the brand’s duration and curve.',
		'Dark mode: class="dark" on <html> (or any element) switches the colours, and the dark:',
		'variant follows it.'
	];
	const parts = [
		`/*\n${header.map((line) => (line ? ` * ${line}` : ' *')).join('\n')}\n */`,
		...(tokens.fontFaceCss ? [tokens.fontFaceCss] : []),
		'@custom-variant dark (&:where(.dark, .dark *));',
		`@theme {\n${theme.map((line) => (line ? `\t${line}` : '')).join('\n')}\n}`,
		// In the base layer, which comes after the theme's, so these win over :root.
		`@layer base {\n\t.dark {\n${[...colors('dark'), ...(usesVars ? ['', ...shadows] : [])]
			.map((line) => (line ? `\t\t${line}` : ''))
			.join('\n')}\n\t}\n\n\t/* Tailwind 4 draws borders in currentColor; the brand draws them in its border colour. */\n\t*,\n\t::before,\n\t::after,\n\t::backdrop {\n\t\tborder-color: var(--color-border);\n\t}\n\n\th1,\n\th2,\n\th3,\n\th4,\n\th5,\n\th6 {\n\t\tfont-family: var(--font-heading);\n\t\tfont-weight: var(--font-weight-heading);\n\t}\n}`
	];
	return `${parts.join('\n\n')}\n`;
}
