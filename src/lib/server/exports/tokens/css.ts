import { TOKENS } from '#lib/brand.ts';
import { headline, type BrandTokens, type Mode } from './model.ts';
import { cssStack, shadowCss } from './values.ts';

/**
 * The brand as plain CSS custom properties (`tokens.css`) and as Sass variables (`tokens.scss`),
 * for projects without shadcn/ui or Tailwind. Colours are the OKLCH the theme is made in, with
 * sRGB hex beside them for browsers that cannot draw OKLCH or `color-mix`.
 *
 * A custom property cannot fall back by being written twice (the browser keeps the last one
 * whether it can draw it or not), so the hex values sit in an `@supports not (...)` block that
 * only such browsers read.
 */

/** A theme value's `var(--foreground)` as this file's `var(--color-foreground)`. */
export const renameColorVars = (css: string, prefix = '--color-') =>
	css.replace(/var\(--([a-z0-9-]+)/g, (whole, name: string) => ((TOKENS as readonly string[]).includes(name) ? `var(${prefix}${name}` : whole));

const comment = (lines: string[]) => `/*\n${lines.map((line) => (line ? ` * ${line}` : ' *')).join('\n')}\n */`;

const block = (selector: string, lines: string[], indent = '') =>
	`${indent}${selector} {\n${lines.map((line) => `${indent}\t${line}`).join('\n')}\n${indent}}`;

/** Browsers that read this cannot draw the theme's own values. */
export const NO_MODERN_COLOR = 'not ((color: oklch(0 0 0)) and (color: color-mix(in oklab, white, black)))';

const DARK = '.dark, [data-theme="dark"]';

function colorLines(tokens: BrandTokens, mode: Mode, as: 'css' | 'hex'): string[] {
	return tokens.colors.map((c) => `--color-${c.token}: ${as === 'hex' ? c[mode].hex8 : c[mode].css};`);
}

function shadowLines(tokens: BrandTokens, mode: Mode, as: 'css' | 'resolved'): string[] {
	return tokens.shadows.map((s) => `--shadow-${s.size}: ${as === 'resolved' ? shadowCss(s[mode]) : renameColorVars(s.css)};`);
}

/** Whether any shadow needs a theme colour or `color-mix`, so dark mode or old browsers need their own copy. */
const shadowsUseVars = (tokens: BrandTokens) => tokens.shadows.some((s) => /var\(|color-mix/.test(s.css));

export function tokensCss(tokens: BrandTokens): string {
	const fontLines = tokens.fonts.flatMap((font) => [
		`--font-${font.role}: ${cssStack(font.stack)};`,
		`--font-${font.role}-weight: ${font.weight};`
	]);
	const shared = [
		...fontLines,
		`--radius: ${tokens.radius.css};`,
		...tokens.radius.steps.map((step) => `--radius-${step.name}: calc(var(--radius) * ${step.factor});`),
		...(tokens.radius.button ? [`--radius-button: ${tokens.radius.button.css};`] : []),
		`--border-width: ${tokens.border.css};`,
		`--duration: ${tokens.motion.duration};`,
		`--easing: ${tokens.motion.easing};`,
		...(tokens.motion.entrance ? [`--duration-entrance: ${tokens.motion.entrance.duration};`, `--easing-entrance: ${tokens.motion.entrance.easing};`] : []),
		...tokens.text.flatMap((style) => [
			`--text-${style.id}: ${style.size / 16}rem;`,
			...(style.minSize ? [`--text-${style.id}-min: ${style.minSize / 16}rem;`] : []),
			`--text-${style.id}-line-height: ${style.lineHeight};`,
			`--text-${style.id}-letter-spacing: ${style.letterSpacingEm}em;`,
			`--text-${style.id}-weight: ${style.weight};`
		])
	];
	const live = shadowsUseVars(tokens);
	const parts = [
		comment([
			...headline(tokens, 'design tokens as CSS custom properties.'),
			'',
			'Light mode is on :root. Dark mode is on an element with class="dark" or data-theme="dark"',
			'(usually <html>). To follow the system setting instead, copy the dark block into',
			'@media (prefers-color-scheme: dark) { :root { ... } }.',
			'Colours are OKLCH; browsers that cannot draw OKLCH or color-mix get the sRGB hex values',
			'of the @supports block at the end.',
			...(tokens.googleFonts ? ['The @import below must stay the first rule of the stylesheet it ends up in.'] : [])
		]),
		...(tokens.googleFonts ? [`@import url("${tokens.googleFonts}");`] : []),
		...(tokens.fontFaceCss ? [tokens.fontFaceCss] : []),
		block(':root', [...colorLines(tokens, 'light', 'css'), ...shadowLines(tokens, 'light', 'css'), ...shared]),
		// The shadows again: a variable that names another is worked out where it is set, so a dark
		// scope below :root needs its own copy to draw them in its own text colour.
		block(DARK, [...colorLines(tokens, 'dark', 'css'), ...(live ? shadowLines(tokens, 'dark', 'css') : [])]),
		`@supports ${NO_MODERN_COLOR} {\n${block(':root', [...colorLines(tokens, 'light', 'hex'), ...(live ? shadowLines(tokens, 'light', 'resolved') : [])], '\t')}\n\n${block(
			DARK,
			[...colorLines(tokens, 'dark', 'hex'), ...(live ? shadowLines(tokens, 'dark', 'resolved') : [])],
			'\t'
		)}\n}`
	];
	return `${parts.join('\n\n')}\n`;
}

// ---------- Sass ----------

const sassComment = (lines: string[]) => lines.map((line) => (line ? `// ${line}` : '//')).join('\n');

/** A Sass string or list value for a font stack: quoted names, generic families bare. */
const sassStack = (stack: string[]) => `(${cssStack(stack)})`;

export function tokensScss(tokens: BrandTokens): string {
	const v = (name: string, value: string | number) => `$${name}: ${value} !default;`;
	const map = (name: string, entries: [string, string][]) =>
		`$${name}: (\n${entries.map(([key, value]) => `\t"${key}": ${value}`).join(',\n')}\n) !default;`;
	const modes = ['light', 'dark'] as const;
	const colorVar = (token: string, mode: Mode, oklch = false) => `color-${mode === 'dark' ? 'dark-' : ''}${token}${oklch ? '-oklch' : ''}`;

	const sections = [
		sassComment([
			...headline(tokens, 'design tokens as Sass variables, for Dart Sass.'),
			'',
			'$color-<role> is the sRGB hex of the light mode, $color-dark-<role> of the dark mode, and',
			'$color-<role>-oklch / $color-dark-<role>-oklch the OKLCH the theme is made in. Every variable',
			'is !default, so a project can set its own before @use or @import.',
			'',
			'@include brand-custom-properties; writes them as CSS custom properties with a hex fallback',
			'(the same names as tokens.css); @include brand-custom-properties(dark); the dark mode.',
			...(tokens.googleFonts ? ['', `Fonts: load ${tokens.googleFonts}`] : []),
			...(tokens.fontFaceCss ? ['', 'Fonts: @include brand-font-faces; at the top level writes the @font-face rules.'] : [])
		]),
		'@use "sass:map";\n@use "sass:meta";',
		[
			sassComment(['Colours: light mode, then dark mode.']),
			...modes.flatMap((mode) =>
				tokens.colors.flatMap((c) => [v(colorVar(c.token, mode), c[mode].hex8), v(colorVar(c.token, mode, true), c[mode].css)])
			)
		].join('\n'),
		map('colors', tokens.colors.map((c) => [c.token, `$${colorVar(c.token, 'light')}`])),
		map('colors-dark', tokens.colors.map((c) => [c.token, `$${colorVar(c.token, 'dark')}`])),
		map('colors-oklch', tokens.colors.map((c) => [c.token, `$${colorVar(c.token, 'light', true)}`])),
		map('colors-dark-oklch', tokens.colors.map((c) => [c.token, `$${colorVar(c.token, 'dark', true)}`])),
		[
			sassComment(['Type']),
			...tokens.fonts.flatMap((font) => [v(`font-${font.role}`, sassStack(font.stack)), v(`font-${font.role}-weight`, font.weight)])
		].join('\n'),
		map(
			'text-styles',
			tokens.text.map((s) => [
				s.id,
				`(font-family: $font-${s.role}, font-size: ${s.size / 16}rem, line-height: ${s.lineHeight}, letter-spacing: ${s.letterSpacingEm}em, font-weight: ${s.weight})`
			])
		),
		[
			sassComment(['Shape, depth and motion. Shadows are plain colours: light mode, then dark mode.']),
			v('radius', tokens.radius.css),
			...tokens.radius.steps.map((step) => v(`radius-${step.name}`, `$radius * ${step.factor}`)),
			...(tokens.radius.button ? [v('radius-button', tokens.radius.button.css)] : []),
			v('border-width', tokens.border.css),
			...modes.flatMap((mode) => tokens.shadows.map((s) => v(`shadow-${mode === 'dark' ? 'dark-' : ''}${s.size}`, shadowCss(s[mode])))),
			v('duration', tokens.motion.duration),
			v('easing', tokens.motion.easing),
			...(tokens.motion.entrance ? [v('duration-entrance', tokens.motion.entrance.duration), v('easing-entrance', tokens.motion.entrance.easing)] : [])
		].join('\n'),
		sassComment(['The tokens as CSS custom properties, for :root (light) or a dark scope.']),
		`@mixin brand-custom-properties($mode: light) {
	$hex: $colors;
	$oklch: $colors-oklch;
	@if $mode == dark {
		$hex: $colors-dark;
		$oklch: $colors-dark-oklch;
	}
	@each $name, $value in $hex {
		--color-#{$name}: #{$value};
	}
	@supports (color: oklch(0 0 0)) {
		@each $name, $value in $oklch {
			--color-#{$name}: #{$value};
		}
	}
	@if $mode == dark {
${tokens.shadows.map((s) => `\t\t--shadow-${s.size}: #{$shadow-dark-${s.size}};`).join('\n')}
	} @else {
${tokens.shadows.map((s) => `\t\t--shadow-${s.size}: #{$shadow-${s.size}};`).join('\n')}
${tokens.fonts.map((font) => `\t\t--font-${font.role}: #{meta.inspect($font-${font.role})};\n\t\t--font-${font.role}-weight: #{$font-${font.role}-weight};`).join('\n')}
		--radius: #{$radius};
${tokens.radius.steps.map((step) => `\t\t--radius-${step.name}: #{$radius-${step.name}};`).join('\n')}${tokens.radius.button ? '\n\t\t--radius-button: #{$radius-button};' : ''}
		--border-width: #{$border-width};
		--duration: #{$duration};
		--easing: #{$easing};
	}
}`,
		`@mixin brand-text($style) {
	@each $property, $value in map.get($text-styles, $style) {
		#{$property}: $value;
	}
}`,
		...(tokens.fontFaceCss
			? [`@mixin brand-font-faces {\n${tokens.fontFaceCss.replace(/^/gm, '\t').replace(/^\t$/gm, '')}\n}`]
			: [])
	];
	return `${sections.join('\n\n')}\n`;
}
