import { hex } from '#lib/brand-json.ts';
import { brandUrl } from '../../../links.ts';
import type { ExportContext } from '../../index.ts';
import { contentOf, type Content } from '../../react/content.ts';
import { brandCss } from './css.ts';
import { logoScript } from './logo.ts';

/**
 * `components.html`: every component of `brand.css` and the logo element on one page, the way
 * the kitchen sink of the registries shows them, each with the HTML that makes it, ready to copy.
 * It is one file that opens from the disk: `brand.css` and `brand-logo.js` are inside it, the
 * fonts come from Google Fonts or, for the brand's own files, as `data:` addresses when they are
 * small enough. The brand's words are escaped wherever they go; the only markup from outside is
 * the logo, which the element puts into its shadow root after `checkedSvg` passed it.
 */

const esc = (text: string) =>
	text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** Text inside `<style>` or `<script>`: nothing in it may close the element. */
const raw = (text: string, tag: 'style' | 'script') => text.replace(new RegExp(`</${tag}`, 'gi'), `<\\/${tag}`);

/** One section: a title, the live example and its HTML to copy. */
function section(id: string, title: string, markup: string, note = ''): string {
	const example = markup
		.split('\n')
		.filter((line) => line.trim())
		.join('\n');
	return `<section id="${id}" class="sink-section" aria-labelledby="${id}-title">
	<h2 id="${id}-title" class="sink-title">${esc(title)}</h2>
	${note ? `<p class="sink-note">${note}</p>` : ''}
	<div class="sink-example">
${example}
	</div>
	<details class="sink-code">
		<summary>HTML</summary>
		<pre><code>${esc(example.replace(/^\t+/gm, (tabs) => '  '.repeat(Math.max(0, tabs.length - 2))).trim())}</code></pre>
	</details>
</section>`;
}

const ROLES = [
	['background', 'foreground'],
	['foreground', 'background'],
	['primary', 'primary-foreground'],
	['secondary', 'secondary-foreground'],
	['muted', 'muted-foreground'],
	['accent', 'accent-foreground'],
	['card', 'card-foreground'],
	['destructive', 'primary-foreground']
] as const;

function colours(context: ExportContext): string {
	const { light, dark } = context.look.colors;
	const swatches = ROLES.map(
		([role, text]) =>
			`\t\t<div class="sink-swatch" style="background: var(--${role}); color: ${role === 'destructive' ? '#fff' : `var(--${text})`}"><strong>${role}</strong><span>${hex(light[role])} · ${hex(dark[role])}</span></div>`
	).join('\n');
	const charts = [1, 2, 3, 4, 5].map((n) => `<span style="background: var(--chart-${n})"></span>`).join('');
	return `\t\t<div class="sink-swatches">\n${swatches}\n\t\t</div>\n\t\t<div class="sink-charts" role="img" aria-label="Chart colours">${charts}</div>`;
}

const CHECK = '<svg viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8.5 6.5 12 13 4.5"/></svg>';

function blocks(c: Content) {
	const values = c.values;
	const hero = `\t\t<section class="brand-hero">
			<div class="brand-container">
				<brand-logo show-name style="height: 2.5rem"></brand-logo>
				${c.eyebrow ? `<span class="brand-badge" data-variant="secondary">${esc(c.eyebrow)}</span>` : ''}
				<h1>${esc(c.headline)}</h1>
				${c.body ? `<p>${esc(c.body)}</p>` : ''}
				<div class="brand-actions">
					<a class="brand-button" data-size="lg" href="#">${esc(c.action)}</a>
				</div>
			</div>
		</section>`;
	const features = values.length
		? `\t\t<section class="brand-feature-grid">
			<div class="brand-container">
				<div>
					${c.purpose ? `<h2>${esc(c.purpose)}</h2>` : ''}
					${c.mission ? `<p class="brand-intro">${esc(c.mission)}</p>` : ''}
				</div>
				<div class="brand-grid">
${values
	.map(
		(v, i) => `					<article class="brand-card">
						<div class="brand-card-header">
							<span class="brand-number">${String(i + 1).padStart(2, '0')}</span>
							<h3 class="brand-card-title">${esc(v.value)}</h3>
							<p class="brand-card-description">${esc(v.meaning)}</p>
						</div>
						${v.keywords.length ? `<div class="brand-card-content brand-tags">${v.keywords.map((k) => `<span class="brand-badge" data-variant="outline">${esc(k)}</span>`).join(' ')}</div>` : ''}
					</article>`
	)
	.join('\n')}
				</div>
			</div>
		</section>`
		: '';
	const pricing = (highlighted: boolean) => `\t\t<div class="brand-card brand-pricing-card"${highlighted ? ' data-highlighted' : ''}>
			<div class="brand-card-header">
				<h3 class="brand-card-title">${esc(c.name)}</h3>
				${c.mission ? `<p class="brand-card-description">${esc(c.mission)}</p>` : ''}
			</div>
			<div class="brand-card-content">
				<!-- With a price: <p class="brand-price"><strong>€49</strong> <span class="brand-muted">per month</span></p> -->
				${values.length ? `<ul class="brand-checklist">\n${values.map((v) => `\t\t\t\t\t<li>${CHECK}<span>${esc(`${v.value}: ${v.meaning}`)}</span></li>`).join('\n')}\n\t\t\t\t</ul>` : ''}
			</div>
			<div class="brand-card-footer">
				<button class="brand-button"${highlighted ? '' : ' data-variant="outline"'}>${esc(c.action)}</button>
			</div>
		</div>`;
	const signIn = (id: string, error?: string) => `\t\t<div class="brand-card brand-sign-in">
			<div class="brand-card-header">
				<brand-logo style="height: 2.25rem"></brand-logo>
				<h3 class="brand-card-title">${esc(`Sign in to ${c.name}`)}</h3>
				${c.headline ? `<p class="brand-card-description">${esc(c.headline)}</p>` : ''}
			</div>
			<form>
				<div class="brand-card-content">
					<div class="brand-field">
						<label class="brand-label" for="${id}-email">Email</label>
						<input class="brand-input" id="${id}-email" name="email" type="email" autocomplete="email" required${error ? ' aria-invalid="true"' : ''}>
					</div>
					<div class="brand-field">
						<label class="brand-label" for="${id}-password">Password</label>
						<input class="brand-input" id="${id}-password" name="password" type="password" autocomplete="current-password" required${error ? ` aria-invalid="true" aria-describedby="${id}-error"` : ''}>
					</div>
					${error ? `<p class="brand-field-error" id="${id}-error" role="alert">${esc(error)}</p>` : ''}
				</div>
				<div class="brand-card-footer">
					<button class="brand-button" type="submit">Sign in</button>
				</div>
			</form>
		</div>`;
	const footer = `\t\t<footer class="brand-footer">
			<div class="brand-container">
				<div>
					<brand-logo show-name style="height: 2rem; font-size: 1.25rem"></brand-logo>
					${c.purpose ? `<p>${esc(c.purpose)}</p>` : ''}
				</div>
				<hr class="brand-separator">
				<small>© ${new Date().getFullYear()} ${esc(c.name)}</small>
			</div>
		</footer>`;
	return { hero, features, pricing, signIn, footer };
}

/** The page's own layout around the examples: only tokens, like everything else. */
const PAGE_CSS = `
	body { margin: 0; }
	.sink-header {
		position: sticky; top: 0; z-index: 10;
		border-bottom: var(--border-width) solid var(--border);
		background-color: color-mix(in oklab, var(--background) 90%, transparent);
		backdrop-filter: blur(8px);
	}
	.sink-header > div { display: flex; align-items: center; justify-content: space-between; gap: 1rem; padding-top: 0.75rem; padding-bottom: 0.75rem; }
	.sink-main { display: flex; flex-direction: column; gap: 3.5rem; padding-top: 3rem; padding-bottom: 4rem; }
	.sink-intro { display: flex; flex-direction: column; gap: 0.75rem; }
	.sink-intro h1 { margin: 0; font-size: clamp(2rem, 1.5rem + 2vw, 3rem); line-height: 1.1; letter-spacing: -0.025em; text-wrap: balance; }
	.sink-intro p { margin: 0; max-width: 42rem; color: var(--muted-foreground); font-size: 1.125rem; line-height: 1.6; }
	.sink-eyebrow, .sink-title { margin: 0; color: var(--muted-foreground); font-family: var(--font-mono); font-size: 0.75rem; font-weight: 500; letter-spacing: 0.1em; text-transform: uppercase; }
	.sink-use { margin: 0; padding: 1rem; overflow-x: auto; border: var(--border-width) solid var(--border); border-radius: var(--radius-lg); background-color: var(--muted); font-size: 0.8125rem; line-height: 1.6; }
	.sink-section { display: flex; flex-direction: column; gap: 1.25rem; min-width: 0; }
	.sink-note { margin: 0; color: var(--muted-foreground); font-size: 0.875rem; }
	.sink-example { display: flex; flex-wrap: wrap; align-items: flex-start; gap: 1rem; min-width: 0; }
	.sink-example > * { min-width: 0; }
	.sink-example > section, .sink-example > footer, .sink-example > .sink-wide { flex: 1 1 100%; overflow: hidden; border: var(--border-width) solid var(--border); border-radius: var(--radius-xl); }
	.sink-row { display: flex; flex-wrap: wrap; align-items: center; gap: 0.75rem; flex: 1 1 100%; }
	.sink-code summary { cursor: pointer; color: var(--muted-foreground); font-size: 0.875rem; width: fit-content; border-radius: var(--radius-sm); }
	.sink-code summary:focus-visible { outline: 2px solid var(--ring); outline-offset: 2px; }
	.sink-code pre { margin: 0.75rem 0 0; padding: 1rem; overflow-x: auto; border: var(--border-width) solid var(--border); border-radius: var(--radius-lg); background-color: var(--muted); font-size: 0.8125rem; line-height: 1.5; }
	.sink-swatches { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 10rem), 1fr)); gap: 0.75rem; flex: 1 1 100%; }
	.sink-swatch { display: flex; flex-direction: column; justify-content: flex-end; gap: 0.25rem; min-height: 5rem; padding: 0.75rem; border: var(--border-width) solid var(--border); border-radius: var(--radius-lg); font-size: 0.875rem; }
	.sink-swatch span { font-family: var(--font-mono); font-size: 0.75rem; opacity: 0.8; }
	.sink-charts { display: flex; height: 2rem; flex: 1 1 100%; overflow: hidden; border: var(--border-width) solid var(--border); border-radius: var(--radius-lg); }
	.sink-charts span { flex: 1; }
	.sink-type { display: flex; flex-direction: column; gap: 1rem; flex: 1 1 100%; }
	.sink-type > * { margin: 0; }
	.sink-logos { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 13rem), 1fr)); gap: 0.75rem; flex: 1 1 100%; }
	.sink-logos > div { display: flex; align-items: center; justify-content: center; height: 8rem; padding: 1rem; border: var(--border-width) solid var(--border); border-radius: var(--radius-lg); }
	.sink-fields { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 13rem), 1fr)); gap: 1.5rem; flex: 1 1 100%; max-width: 42rem; }
	.sink-example > .brand-card:not(.brand-pricing-card):not(.brand-sign-in) { max-width: 28rem; }
	@media (prefers-reduced-motion: reduce) { * { transition-duration: 0s !important; } }
`;

/** Follows the system's light or dark, `?mode=dark` or `?mode=light`, and the switch, which it remembers. */
const MODE_SCRIPT = `(() => {
	const root = document.documentElement;
	const asked = new URLSearchParams(location.search).get("mode");
	let saved = null;
	try { saved = localStorage.getItem("brand-mode"); } catch {}
	const wanted = asked === "dark" || asked === "light" ? asked : saved;
	const set = (dark) => {
		root.classList.toggle("dark", dark);
		root.classList.toggle("light", !dark);
		const button = document.getElementById("mode");
		if (button) {
			button.textContent = dark ? "Light mode" : "Dark mode";
			button.setAttribute("aria-pressed", String(dark));
		}
	};
	set(wanted ? wanted === "dark" : matchMedia("(prefers-color-scheme: dark)").matches);
	addEventListener("DOMContentLoaded", () => {
		set(root.classList.contains("dark"));
		document.getElementById("mode").addEventListener("click", () => {
			const dark = !root.classList.contains("dark");
			set(dark);
			try { localStorage.setItem("brand-mode", dark ? "dark" : "light"); } catch {}
		});
		// The examples' links and forms go nowhere.
		document.querySelectorAll(".sink-example a[href='#'], .sink-example form").forEach((el) =>
			el.addEventListener(el.tagName === "FORM" ? "submit" : "click", (event) => event.preventDefault())
		);
	});
})();`;

export async function componentsPage(context: ExportContext): Promise<string> {
	const c = contentOf(context.draft, brandUrl(context.origin, '/kit'));
	const css = await brandCss(context);
	const b = blocks(c);
	const words = c.values.length ? c.values.map((v) => v.value) : c.personality;
	const VARIANTS = ['default', 'secondary', 'outline', 'ghost', 'link', 'destructive'];
	const variant = (v: string) => (v === 'default' ? '' : ` data-variant="${v}"`);
	const buttons = ['sm', 'default', 'lg']
		.map(
			(size) =>
				`\t\t<div class="sink-row">\n${VARIANTS.map((v) => `\t\t\t<button class="brand-button"${variant(v)}${size === 'default' ? '' : ` data-size="${size}"`}>${esc(c.action)}</button>`).join('\n')}\n\t\t</div>`
		)
		.concat(
			`\t\t<div class="sink-row">\n\t\t\t<button class="brand-button" disabled>${esc(c.action)}</button>\n\t\t\t<button class="brand-button" data-variant="outline" disabled>${esc(c.action)}</button>\n\t\t</div>`
		)
		.join('\n');
	const badges = words
		.map((word, i) => `\t\t<span class="brand-badge"${variant(['default', 'secondary', 'outline'][i % 3])}>${esc(word)}</span>`)
		.join('\n');
	const fields = `\t\t<div class="sink-fields">
			<div class="brand-field">
				<label class="brand-label" for="sink-email">Email</label>
				<input class="brand-input" id="sink-email" type="email" autocomplete="off">
			</div>
			<div class="brand-field">
				<label class="brand-label" for="sink-disabled">Disabled</label>
				<input class="brand-input" id="sink-disabled" disabled value="${esc(c.name)}">
			</div>
			<div class="brand-field">
				<label class="brand-label" for="sink-invalid">Invalid</label>
				<input class="brand-input" id="sink-invalid" aria-invalid="true" aria-describedby="sink-invalid-error" value="${esc(c.name.toLowerCase())}">
				<p class="brand-field-error" id="sink-invalid-error">That address has no @ in it.</p>
			</div>
		</div>`;
	const card = `\t\t<div class="brand-card">
			<div class="brand-card-header">
				<h3 class="brand-card-title">${esc(c.headline)}</h3>
				${c.mission || c.body ? `<p class="brand-card-description">${esc(c.mission || c.body)}</p>` : ''}
			</div>
			${c.body ? `<div class="brand-card-content"><p style="margin: 0; font-size: 0.875rem">${esc(c.body)}</p></div>` : ''}
			<div class="brand-card-footer">
				<button class="brand-button">${esc(c.action)}</button>
			</div>
		</div>`;
	const logos = `\t\t<div class="sink-logos">
			<div style="background: var(--background)"><brand-logo show-name style="height: 3rem"></brand-logo></div>
			<div style="background: var(--card)"><brand-logo variant="color" style="height: 3.5rem"></brand-logo></div>
			<div style="background: var(--muted); color: var(--foreground)"><brand-logo variant="mono" style="height: 3.5rem"></brand-logo></div>
			<div style="background: var(--primary); color: var(--primary-foreground)"><brand-logo variant="mono" show-name style="height: 3rem"></brand-logo></div>
		</div>`;
	const type = `\t\t<div class="sink-type">
			<h1 style="font-size: 3rem; line-height: 1.05; letter-spacing: -0.025em">${esc(c.headline)}</h1>
			${c.purpose ? `<h2 style="font-size: 1.5rem; line-height: 1.25">${esc(c.purpose)}</h2>` : ''}
			${c.body ? `<p style="max-width: 42rem; line-height: 1.6">${esc(c.body)}</p>` : ''}
			${c.mission ? `<p class="brand-muted" style="font-size: 0.875rem">${esc(c.mission)}</p>` : ''}
			<code style="width: fit-content; padding: 0.25rem 0.5rem; border-radius: var(--radius-sm); background: var(--muted); font-size: 0.875rem">&lt;link rel="stylesheet" href="brand.css"&gt;</code>
		</div>`;
	const files = (file: string) => `<a href="${esc(brandUrl(context.origin, `/brand/export/${file}`))}">${file}</a>`;
	const use = esc(`<link rel="stylesheet" href="brand.css">
<script src="brand-logo.js" defer></script>

<brand-logo show-name></brand-logo>
<button class="brand-button" data-variant="outline">${c.action}</button>`);

	const sections = [
		section('colors', 'Colours', colours(context), 'Each role as <code>var(--role)</code>, with its hex value in light and in dark.'),
		section('type', 'Type', type),
		section('logo', 'Logo', logos, 'The element follows the text colour in <code>variant="mono"</code>; <code>auto</code> switches by itself where the drawing would vanish.'),
		section('buttons', 'Buttons', buttons, '<code>data-variant</code>: secondary, outline, ghost, link, destructive. <code>data-size</code>: sm, lg, icon. Works on <code>&lt;a&gt;</code> too.'),
		words.length ? section('badges', 'Badges', badges) : '',
		section('fields', 'Fields', fields, '<code>aria-invalid="true"</code> marks a field as wrong; <code>brand-input</code> also fits <code>&lt;textarea&gt;</code> and <code>&lt;select&gt;</code>.'),
		section('card', 'Card', card),
		'<hr class="brand-separator">',
		section('hero', 'Hero', b.hero),
		b.features ? section('features', 'Feature grid', b.features) : '',
		section('pricing', 'Pricing card', `${b.pricing(false)}\n${b.pricing(true)}`, 'With <code>data-highlighted</code> for the plan you recommend.'),
		section('sign-in', 'Sign in', `${b.signIn('sign-in')}\n${b.signIn('sign-in-error', 'That email and password do not match.')}`),
		section('footer', 'Footer', b.footer)
	].filter(Boolean);

	return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(c.name)} components</title>
<style>
${raw(css, 'style')}
${PAGE_CSS}
</style>
<script>
${raw(MODE_SCRIPT, 'script')}
</script>
<script>
${raw(logoScript(context), 'script')}
</script>
</head>
<body>
<header class="sink-header">
	<div class="brand-container">
		<brand-logo show-name style="height: 1.75rem; font-size: 1.125rem"></brand-logo>
		<button class="brand-button" data-variant="outline" data-size="sm" id="mode" aria-pressed="false">Dark mode</button>
	</div>
</header>
<main class="brand-container sink-main">
	<div class="sink-intro">
		<p class="sink-eyebrow">${esc(c.name)} components</p>
		<h1>${esc(c.headline)}</h1>
		${c.body ? `<p>${esc(c.body)}</p>` : ''}
	</div>
	<section class="sink-section" aria-labelledby="use-title">
		<h2 id="use-title" class="sink-title">Use</h2>
		<p class="sink-note">Without a framework or a build step: ${files('brand.css')} for the tokens and components, ${files('brand-logo.js')} for the logo. This page has both inside, so it opens from the disk.</p>
		<pre class="sink-use"><code>${use}</code></pre>
	</section>
${sections.join('\n')}
</main>
</body>
</html>
`;
}
