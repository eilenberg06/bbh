import { hex } from '#lib/brand-json.ts';
import { cssFamily, themeVars, type Look } from '#lib/theme.ts';
import { embeddedFonts, faceRules, googleFontsHref, undecided } from '../../../export.ts';
import type { ExportContext } from '../../index.ts';

/**
 * `brand.css`: the brand for a page without any framework or build step. The tokens are the
 * theme's (the same variables the pages and the shadcn theme are made from, `themeVars`), with
 * hex values for browsers without OKLCH; on top of them the brand's fonts, a few base rules, and
 * classes for the components every page needs: button, badge, card, input, label and separator,
 * plus the blocks the registries have (hero, feature grid, pricing card, sign-in, footer), so the
 * HTML in `components.html` can be copied as it is.
 *
 * Everything sits in the cascade layer `brand`, so any rule of the page's own wins over it
 * without a fight about specificity. Variants are attributes, the way shadcn's components take
 * props: `<button class="brand-button" data-variant="outline" data-size="sm">`.
 */

/** A CSS rule from declarations. */
const rule = (selector: string, declarations: Record<string, string>, indent = '') =>
	`${indent}${selector} {\n${Object.entries(declarations)
		.map(([name, value]) => `${indent}\t${name}: ${value};`)
		.join('\n')}\n${indent}}`;

const SAFE_WEIGHT = /^(normal|bold|\d{1,4}( \d{1,4})?)$/;
const SAFE_STYLE = /^(normal|italic|oblique)$/;

/**
 * The `@font-face` rules of the brand's own font files. Family, weight and style were read from
 * the brand's material, so each is checked or cut down before it goes into the CSS; the address
 * is either a `data:` address made here or one this server built.
 */
export async function ownFontFaces(context: ExportContext): Promise<string[]> {
	const embedded = await embeddedFonts(context.draft, context.origin);
	return faceRules(context.look, context.origin).flatMap((face) => {
		const family = cssFamily(face.family);
		const weight = face.weight.trim().toLowerCase();
		const style = face.style.trim().toLowerCase();
		if (!family || !SAFE_WEIGHT.test(weight) || !SAFE_STYLE.test(style)) return [];
		const url = (embedded.get(face.url) ?? face.url).replace(/["\\\s()]/g, encodeURIComponent);
		const format = face.format && /^[a-z-]+$/.test(face.format) ? ` format("${face.format}")` : '';
		return [
			rule('@font-face', {
				'font-family': `"${family}"`,
				src: `url("${url}")${format}`,
				'font-weight': weight,
				'font-style': style,
				'font-display': 'swap'
			})
		];
	});
}

/** The colour variables of a mode, without the ones that are the same in both. */
function colours(look: Look, mode: 'light' | 'dark'): Record<string, string> {
	return Object.fromEntries(Object.entries(themeVars(look, mode)).filter(([name]) => !/^--(radius|font-|heading-|border-width|shadow-|duration|easing)/.test(name)));
}

const shared = (look: Look) =>
	Object.fromEntries(Object.entries(themeVars(look, 'light')).filter(([name]) => !(name in colours(look, 'light'))));

const asHex = (vars: Record<string, string>) => Object.fromEntries(Object.entries(vars).map(([name, value]) => [name, hex(value)]));

/** The radius steps of the pages (`app.css`), so a corner is as round here as in the kit. */
const RADII = {
	'--radius-sm': 'calc(var(--radius) * 0.6)',
	'--radius-md': 'calc(var(--radius) * 0.8)',
	'--radius-lg': 'var(--radius)',
	'--radius-xl': 'calc(var(--radius) * 1.4)'
};

/** The tokens: colours light and dark, type, shape, depth and motion. */
function tokens(look: Look): string {
	return `@layer brand.tokens {
${rule(':root, .light', { ...colours(look, 'light'), ...shared(look), ...RADII, ...(look.roundness.buttonRadius ? { '--radius-button': look.roundness.buttonRadius } : {}), 'color-scheme': 'light' }, '\t')}

${rule('.dark', { ...colours(look, 'dark'), 'color-scheme': 'dark' }, '\t')}

	/* Browsers older than 2023 do not know OKLCH: the nearest sRGB colour. */
	@supports not (color: oklch(0 0 0)) {
${rule(':root, .light', asHex(colours(look, 'light')), '\t\t')}

${rule('.dark', asHex(colours(look, 'dark')), '\t\t')}
	}
}`;
}

/**
 * The base rules and the components, written once with the tokens only, so they hold for every
 * brand. The shapes follow shadcn/ui's (new-york): the same heights, paddings, radii and states.
 */
const COMPONENTS = `@layer brand.base {
	body {
		background-color: var(--background);
		color: var(--foreground);
		font-family: var(--font-sans);
		-webkit-font-smoothing: antialiased;
	}
	h1, h2, h3, h4, h5, h6 {
		font-family: var(--font-heading);
		font-weight: var(--heading-weight);
	}
	code, kbd, samp, pre {
		font-family: var(--font-mono);
	}
	::selection {
		background-color: color-mix(in oklab, var(--primary) 25%, transparent);
	}
}

@layer brand.components {
	/* Button: <button class="brand-button">, or an <a>. data-variant: secondary, outline, ghost,
	   link, destructive. data-size: sm, lg, icon. */
	.brand-button {
		display: inline-flex;
		flex-shrink: 0;
		align-items: center;
		justify-content: center;
		gap: 0.5rem;
		height: 2.25rem;
		padding: 0 1rem;
		border: var(--border-width) solid transparent;
		border-radius: var(--radius-button, var(--radius-md));
		background-color: var(--primary);
		color: var(--primary-foreground);
		box-shadow: var(--shadow-sm);
		font: inherit;
		font-size: 0.875rem;
		font-weight: 500;
		line-height: 1.25rem;
		white-space: nowrap;
		text-decoration: none;
		cursor: pointer;
		outline: none;
		transition-property: color, background-color, border-color, box-shadow, opacity;
		transition-duration: var(--duration);
		transition-timing-function: var(--easing);
	}
	.brand-button:hover {
		background-color: color-mix(in oklab, var(--primary) 90%, transparent);
	}
	.brand-button:focus-visible {
		border-color: var(--ring);
		box-shadow: 0 0 0 3px color-mix(in oklab, var(--ring) 50%, transparent);
	}
	.brand-button:disabled,
	.brand-button[aria-disabled='true'] {
		opacity: 0.5;
		pointer-events: none;
	}
	.brand-button svg {
		width: 1rem;
		height: 1rem;
		flex-shrink: 0;
		pointer-events: none;
	}
	.brand-button[data-variant='secondary'] {
		background-color: var(--secondary);
		color: var(--secondary-foreground);
	}
	.brand-button[data-variant='secondary']:hover {
		background-color: color-mix(in oklab, var(--secondary) 80%, transparent);
	}
	.brand-button[data-variant='outline'] {
		border-color: var(--border);
		background-color: var(--background);
		color: var(--foreground);
	}
	.dark .brand-button[data-variant='outline'] {
		border-color: var(--input);
		background-color: color-mix(in oklab, var(--input) 30%, transparent);
	}
	.brand-button[data-variant='outline']:hover,
	.brand-button[data-variant='ghost']:hover {
		background-color: var(--accent);
		color: var(--accent-foreground);
	}
	.dark .brand-button[data-variant='outline']:hover {
		background-color: color-mix(in oklab, var(--input) 50%, transparent);
	}
	.brand-button[data-variant='ghost'] {
		background-color: transparent;
		color: inherit;
		box-shadow: none;
	}
	.dark .brand-button[data-variant='ghost']:hover {
		background-color: color-mix(in oklab, var(--accent) 50%, transparent);
	}
	.brand-button[data-variant='link'] {
		background-color: transparent;
		color: var(--primary);
		box-shadow: none;
		text-underline-offset: 4px;
	}
	.brand-button[data-variant='link']:hover {
		text-decoration: underline;
	}
	.brand-button[data-variant='destructive'] {
		background-color: var(--destructive);
		color: #fff;
	}
	.brand-button[data-variant='destructive']:hover {
		background-color: color-mix(in oklab, var(--destructive) 90%, transparent);
	}
	.dark .brand-button[data-variant='destructive'] {
		background-color: color-mix(in oklab, var(--destructive) 60%, transparent);
	}
	.brand-button[data-variant='destructive']:focus-visible {
		box-shadow: 0 0 0 3px color-mix(in oklab, var(--destructive) 20%, transparent);
	}
	.brand-button[data-size='sm'] {
		height: 2rem;
		gap: 0.375rem;
		padding: 0 0.75rem;
	}
	.brand-button[data-size='lg'] {
		height: 2.5rem;
		padding: 0 1.5rem;
	}
	.brand-button[data-size='icon'] {
		width: 2.25rem;
		padding: 0;
	}

	/* Badge: <span class="brand-badge">. data-variant: secondary, outline, destructive. */
	.brand-badge {
		display: inline-flex;
		flex-shrink: 0;
		align-items: center;
		justify-content: center;
		gap: 0.25rem;
		width: fit-content;
		padding: 0.125rem 0.5rem;
		border: var(--border-width) solid transparent;
		border-radius: var(--radius-md);
		background-color: var(--primary);
		color: var(--primary-foreground);
		font-size: 0.75rem;
		font-weight: 500;
		line-height: 1rem;
		white-space: nowrap;
		overflow: hidden;
	}
	.brand-badge[data-variant='secondary'] {
		background-color: var(--secondary);
		color: var(--secondary-foreground);
	}
	.brand-badge[data-variant='outline'] {
		border-color: var(--border);
		background-color: transparent;
		color: var(--foreground);
	}
	.brand-badge[data-variant='destructive'] {
		background-color: var(--destructive);
		color: #fff;
	}

	/* Card: <div class="brand-card"> with brand-card-header (brand-card-title,
	   brand-card-description), brand-card-content and brand-card-footer inside. */
	.brand-card {
		display: flex;
		flex-direction: column;
		gap: 1.5rem;
		padding: 1.5rem 0;
		border: var(--border-width) solid var(--border);
		border-radius: var(--radius-xl);
		background-color: var(--card);
		color: var(--card-foreground);
		box-shadow: var(--shadow-sm);
	}
	.brand-card-header {
		display: grid;
		grid-auto-rows: min-content;
		align-items: start;
		gap: 0.375rem;
		padding: 0 1.5rem;
	}
	.brand-card-title {
		margin: 0;
		font-family: var(--font-heading);
		font-size: 1rem;
		font-weight: var(--heading-weight);
		line-height: 1.2;
	}
	.brand-card-description {
		margin: 0;
		color: var(--muted-foreground);
		font-size: 0.875rem;
		line-height: 1.25rem;
	}
	.brand-card-content {
		padding: 0 1.5rem;
	}
	.brand-card-footer {
		display: flex;
		align-items: center;
		gap: 0.75rem;
		padding: 0 1.5rem;
	}

	/* Field: <label class="brand-label" for="x"> and <input class="brand-input" id="x">; also
	   for <textarea> and <select>. aria-invalid="true" marks it as wrong. */
	.brand-label {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		font-size: 0.875rem;
		font-weight: 500;
		line-height: 1;
		user-select: none;
	}
	.brand-input {
		box-sizing: border-box;
		display: flex;
		width: 100%;
		min-width: 0;
		height: 2.25rem;
		padding: 0.25rem 0.75rem;
		border: var(--border-width) solid var(--input);
		border-radius: var(--radius-md);
		background-color: transparent;
		color: inherit;
		box-shadow: var(--shadow-sm);
		font: inherit;
		font-size: 0.875rem;
		line-height: 1.25rem;
		outline: none;
		transition-property: color, border-color, box-shadow;
		transition-duration: var(--duration);
		transition-timing-function: var(--easing);
	}
	textarea.brand-input {
		height: auto;
		min-height: 4rem;
		padding: 0.5rem 0.75rem;
	}
	.dark .brand-input {
		background-color: color-mix(in oklab, var(--input) 30%, transparent);
	}
	.brand-input::placeholder {
		color: var(--muted-foreground);
	}
	.brand-input:focus-visible {
		border-color: var(--ring);
		box-shadow: 0 0 0 3px color-mix(in oklab, var(--ring) 50%, transparent);
	}
	.brand-input[aria-invalid='true'] {
		border-color: var(--destructive);
		box-shadow: 0 0 0 3px color-mix(in oklab, var(--destructive) 20%, transparent);
	}
	.brand-input:disabled {
		opacity: 0.5;
		cursor: not-allowed;
	}
	.brand-field {
		display: grid;
		gap: 0.5rem;
	}
	.brand-field-error {
		margin: 0;
		color: var(--destructive);
		font-size: 0.875rem;
	}

	/* Separator: <hr class="brand-separator">. */
	.brand-separator {
		flex-shrink: 0;
		width: 100%;
		height: var(--border-width);
		margin: 0;
		border: 0;
		background-color: var(--border);
	}
}

@layer brand.blocks {
	/* The blocks of the registries, as plain HTML: see components.html for each one's markup. */
	.brand-container {
		box-sizing: border-box;
		width: 100%;
		max-width: 64rem;
		margin: 0 auto;
		padding: 0 1.5rem;
	}
	.brand-muted {
		color: var(--muted-foreground);
	}
	.brand-hero {
		background-color: var(--background);
		color: var(--foreground);
	}
	.brand-hero > .brand-container {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 1.5rem;
		padding-top: 4rem;
		padding-bottom: 4rem;
	}
	.brand-hero h1 {
		max-width: 48rem;
		margin: 0;
		font-size: clamp(2.25rem, 1.5rem + 3vw, 3.75rem);
		line-height: 1.05;
		letter-spacing: -0.025em;
		text-wrap: balance;
	}
	.brand-hero p {
		max-width: 42rem;
		margin: 0;
		color: var(--muted-foreground);
		font-size: 1.125rem;
		line-height: 1.6;
		text-wrap: pretty;
	}
	.brand-actions {
		display: flex;
		flex-wrap: wrap;
		gap: 0.75rem;
		padding-top: 0.5rem;
	}
	.brand-feature-grid {
		background-color: var(--background);
		color: var(--foreground);
	}
	.brand-feature-grid > .brand-container {
		display: flex;
		flex-direction: column;
		gap: 2.5rem;
		padding-top: 4rem;
		padding-bottom: 4rem;
	}
	.brand-feature-grid h2 {
		max-width: 48rem;
		margin: 0;
		font-size: 1.875rem;
		line-height: 1.2;
		letter-spacing: -0.025em;
		text-wrap: balance;
	}
	.brand-feature-grid .brand-intro {
		max-width: 48rem;
		margin: 0.75rem 0 0;
		color: var(--muted-foreground);
		font-size: 1.125rem;
		line-height: 1.6;
	}
	.brand-grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 16rem), 1fr));
		gap: 1rem;
	}
	.brand-number {
		color: var(--primary);
		font-family: var(--font-mono);
		font-size: 0.875rem;
	}
	.brand-tags {
		display: flex;
		flex-wrap: wrap;
		gap: 0.375rem;
		margin-top: auto;
	}
	.brand-feature-grid .brand-card-title {
		font-size: 1.25rem;
	}
	.brand-pricing-card .brand-card-title,
	.brand-sign-in .brand-card-title {
		font-size: 1.5rem;
	}
	.brand-pricing-card {
		width: 100%;
		max-width: 24rem;
	}
	.brand-pricing-card .brand-card-content {
		display: flex;
		flex-direction: column;
		gap: 1.5rem;
	}
	.brand-pricing-card .brand-card-footer {
		margin-top: auto;
	}
	.brand-pricing-card .brand-card-footer .brand-button {
		width: 100%;
	}
	.brand-pricing-card[data-highlighted] {
		border-color: var(--primary);
		box-shadow: 0 0 0 1px var(--primary), var(--shadow-sm);
	}
	.brand-price {
		display: flex;
		align-items: baseline;
		gap: 0.375rem;
		margin: 0;
	}
	.brand-price strong {
		font-family: var(--font-heading);
		font-size: 2.25rem;
		font-weight: var(--heading-weight);
		letter-spacing: -0.025em;
	}
	.brand-checklist {
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
		margin: 0;
		padding: 0;
		list-style: none;
		font-size: 0.875rem;
	}
	.brand-checklist li {
		display: flex;
		gap: 0.625rem;
	}
	.brand-checklist svg {
		flex-shrink: 0;
		width: 1rem;
		height: 1rem;
		margin-top: 0.125rem;
		color: var(--primary);
	}
	.brand-sign-in {
		width: 100%;
		max-width: 24rem;
	}
	.brand-sign-in form {
		display: flex;
		flex-direction: column;
		gap: 1.5rem;
	}
	.brand-sign-in .brand-card-content {
		display: flex;
		flex-direction: column;
		gap: 1rem;
	}
	.brand-sign-in .brand-card-footer {
		flex-direction: column;
		align-items: stretch;
	}
	.brand-footer {
		border-top: var(--border-width) solid var(--border);
		background-color: color-mix(in oklab, var(--muted) 40%, transparent);
		color: var(--foreground);
	}
	.brand-footer > .brand-container {
		display: flex;
		flex-direction: column;
		gap: 2rem;
		padding-top: 3rem;
		padding-bottom: 3rem;
	}
	.brand-footer p {
		max-width: 28rem;
		margin: 0.75rem 0 0;
		color: var(--muted-foreground);
		font-size: 0.875rem;
	}
	.brand-footer small {
		color: var(--muted-foreground);
		font-size: 0.75rem;
	}
}`;

/** The comment at the top: what the file is and how to use it, in a few lines. */
function header(context: ExportContext, google: string | undefined): string {
	const open = undecided(context.draft);
	const name = context.draft.name.replace(/\*\//g, '* /').replace(/[<>\r\n]+/g, ' ');
	return `/*
 * ${name}: brand.css, for a page without any framework or build step.
 *
 *   <link rel="stylesheet" href="brand.css">
 *   <button class="brand-button">...</button>   data-variant="outline", data-size="sm"
 *   <div class="brand-card">...</div>            <input class="brand-input">  <span class="brand-badge">
 *
 * Dark: the class "dark" on <html>, or on any element to make that part dark. Every colour is a
 * custom property (var(--primary), var(--muted-foreground)), every component is in the cascade
 * layer "brand", so the page's own rules win. components.html shows each component with its HTML.${
		open.length ? `\n * Not decided yet, so still the shadcn default: ${open.join(', ')}.` : ''
	}${google ? '\n * The @import below must stay the first rule of the file: it loads the fonts.' : ''}
 */`;
}

export async function brandCss(context: ExportContext): Promise<string> {
	const google = googleFontsHref(context.look);
	const parts = [
		header(context, google),
		...(google ? [`@import url("${google}");`] : []),
		'@layer brand.tokens, brand.base, brand.components, brand.blocks;',
		...(await ownFontFaces(context)),
		tokens(context.look),
		COMPONENTS
	];
	return `${parts.join('\n\n')}\n`;
}
