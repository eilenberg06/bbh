// The first exports: a fresh brand as before, and a brand adopted from its own material (faces
// from files or the system, a captured palette, its own logos and pictures) with where each came from.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { enterBrand } from '#lib/server/brands/test-support.ts';
import type { Draft, FontFace } from '#lib/brand.ts';
import type { ExportEntry } from '#lib/exports.ts';
import type { Source } from '#lib/intake.ts';
import { fontFaceCss, fontsHref, lookOf, sharedVars } from '#lib/theme.ts';

const data = vi.hoisted(() => ({ dir: '' }));
vi.mock('$app/env/private', () => {
	data.dir = mkdtempSync(path.join(tmpdir(), 'bbh-export-'));
	return { DATA_DIR: data.dir };
});

const { EMBED_LIMIT, brandJson, embeddedFonts, faceRules, googleFontsHref, themeCss, themeItem } = await import('./export.ts');
const { exportLines } = await import('./brand-tools/export.ts');

enterBrand(data.dir);

afterAll(() => rmSync(data.dir, { recursive: true, force: true }));

const ORIGIN = 'http://brand.test';
const fresh = () => JSON.parse(readFileSync('fixtures/fresh/draft.json', 'utf8')) as Draft;

/** A font file in a source's folder, as the font adopter leaves it. */
function fontFile(source: string, name: string, bytes = 2048) {
	const dir = path.join(data.dir, 'sources', source);
	mkdirSync(dir, { recursive: true });
	writeFileSync(path.join(dir, name), Buffer.alloc(bytes, 7));
}

const fraunces: FontFace = {
	family: 'Fraunces',
	weights: [600],
	fallback: 'Georgia, serif',
	source: 'files',
	files: [{ url: '/sources/font-a/fraunces.woff2', weight: '600', style: 'normal' }]
};
const system: FontFace = { family: 'Lumen Mono', weights: [400], fallback: 'ui-monospace, monospace', source: 'system' };

const website: Source = {
	id: 'website-a',
	kind: 'website',
	name: 'lumenandrye.example',
	addedAt: '',
	status: 'read',
	url: 'https://lumenandrye.example/',
	extract: {
		summary: '',
		notes: [],
		colors: [
			{ hex: '#b4472b', share: 0.08, where: 'button background', name: 'Rye red' },
			{ hex: '#f6efe4', share: 0.6, where: 'page background' }
		],
		logos: [
			{ file: 'logo.svg', kind: 'wordmark', format: 'svg' },
			{ file: 'favicon.png', kind: 'favicon', format: 'raster' }
		],
		images: [{ file: 'hero.jpg', width: 1200, height: 800, alt: 'Loaves', where: 'homepage hero' }]
	}
};
const leaflet: Source = {
	id: 'text-a',
	kind: 'text',
	name: 'About us',
	addedAt: '',
	status: 'read',
	text: 'Our red is #B4472B.',
	extract: { summary: '', notes: [], colors: [{ hex: '#b4472b', share: 0, where: 'named in the text' }] }
};
const fonts: Source = { id: 'font-a', kind: 'font', name: 'Fraunces.woff2', addedAt: '', status: 'read', extract: { summary: '', notes: [] } };

/** The fresh brand, adopted: heading from files, mono from the system, body still on Google. */
function adopted(): Draft {
	const draft = fresh();
	draft.path = 'existing';
	draft.chosen.fonts = { ...draft.chosen.fonts!, id: 'captured', heading: fraunces, mono: system };
	draft.chosen.colors!.light.primary = '#b4472b';
	draft.chosen.colors!.light.background = '#f6efe4';
	draft.origins = {
		fonts: { from: 'captured', sources: ['website-a', 'font-a'], confidence: 0.9, note: 'Fraunces on headings' },
		colors: { from: 'captured', sources: ['website-a', 'text-a'], confidence: 0.8, note: 'Rye red on buttons' },
		motion: { from: 'person', sources: [], confidence: 1 }
	};
	return draft;
}

describe('a fresh brand', () => {
	it('keeps every entry generated and lists no assets', () => {
		const brand = brandJson(fresh(), ORIGIN);
		const entries = [...brand.colors, ...brand.typography.families, ...brand.shape.radii, ...brand.motion.durations, ...brand.voice];
		expect(entries.length).toBeGreaterThan(5);
		expect(entries.every((entry) => entry.source === 'generated' && entry.evidence.length === 0)).toBe(true);
		expect(brand.assets).toEqual({ favicon: null, images: [] });
		expect(brand.meta.url).toBe(`${ORIGIN}/b/test/brand`);
		expect(brand.typography.stylesheet).toBe(fontsHref([lookOf(fresh())]));
	});

	it('loads every face through the font items, with no CSS of its own', () => {
		const item = themeItem(fresh(), ORIGIN);
		expect(item.registryDependencies).toEqual(['font-sans.json', 'font-heading.json', 'font-mono.json'].map((file) => `${ORIGIN}/b/test/brand/export/${file}`));
		expect('css' in item).toBe(false);
		expect(themeCss(fresh(), ORIGIN).split('\n\n')[1]).toMatch(/^@import url\("https:\/\/fonts\.googleapis\.com/);
		expect(themeCss(fresh(), ORIGIN)).not.toContain('@font-face');
	});

	it('asks Google for exactly what the pages load', () => {
		expect(googleFontsHref(lookOf(fresh()))).toBe(fontsHref([lookOf(fresh())]));
	});
});

describe('faces that are not on Google', () => {
	it('loads the file face through this server, with a name of its own, and leaves the system face alone', () => {
		fontFile('font-a', 'fraunces.woff2');
		const rules = faceRules(lookOf(adopted()), ORIGIN);
		expect(rules).toHaveLength(1);
		expect(rules[0]).toMatchObject({ family: 'Fraunces', weight: '600', format: 'woff2', file: 'fonts/fraunces-600-normal.woff2' });
		expect(rules[0].url).toBe(`${ORIGIN}/b/test/brand/export/fonts/fraunces-600-normal.woff2`);
	});

	it('leaves out a file that is not there', () => {
		const draft = adopted();
		draft.chosen.fonts!.heading = { ...fraunces, files: [{ url: '/sources/font-a/missing.woff2', weight: '400', style: 'normal' }] };
		expect(faceRules(lookOf(draft), ORIGIN)).toEqual([]);
		expect(themeItem(draft, ORIGIN).docs).toContain('none is known yet');
	});

	it('puts them into theme.json in a form the shadcn CLI writes as it is', () => {
		fontFile('font-a', 'fraunces.woff2');
		const item = themeItem(adopted(), ORIGIN);
		// Only the body is on Google.
		expect(item.registryDependencies).toEqual([`${ORIGIN}/b/test/brand/export/font-sans.json`]);
		const css = (item as { css: Record<string, Record<string, unknown>> }).css;
		const faces = Object.keys(css).filter((key) => key.endsWith('@font-face'));
		expect(faces).toEqual(['/* Fraunces 600 normal woff2 */ @font-face']);
		// A key starting with "@" would be read as an at-rule and break the install.
		expect(faces.every((key) => !key.startsWith('@'))).toBe(true);
		expect(css[faces[0]]).toMatchObject({ 'font-family': '"Fraunces"', 'font-weight': '600', 'font-display': 'swap' });
		expect(css['@layer base']).toEqual({
			'h1, h2, h3, h4, h5, h6': { '@apply font-heading': {} },
			'code, kbd, samp, pre': { '@apply font-mono': {} }
		});
		expect(item.cssVars.theme).toMatchObject({ 'font-heading': '"Fraunces", Georgia, serif', 'font-mono': '"Lumen Mono", ui-monospace, monospace' });
		expect(item.cssVars.theme).not.toHaveProperty('font-sans');
		expect(item.docs).toContain('Lumen Mono is not loaded');
	});

	it('embeds the files when they are small, and links them otherwise', async () => {
		fontFile('font-a', 'fraunces.woff2', 4000);
		const small = await embeddedFonts(adopted(), ORIGIN);
		const [url] = [...small.keys()];
		expect(small.get(url)).toMatch(/^data:font\/woff2;base64,/);
		const item = themeItem(adopted(), ORIGIN, small);
		expect(JSON.stringify(item)).toContain('url(\\"data:font/woff2;base64,');
		expect(item.docs).toContain('embedded in this theme');
		// theme.css (and the skill, which carries it) the same: nothing to fetch from this server.
		const css = themeCss(adopted(), ORIGIN, small);
		expect(css).toContain('url("data:font/woff2;base64,');
		expect(css).not.toContain('/brand/export/fonts/');
		expect(css).toContain('embedded in this theme');

		fontFile('font-a', 'fraunces.woff2', EMBED_LIMIT + 1);
		expect((await embeddedFonts(adopted(), ORIGIN)).size).toBe(0);
		expect(themeItem(adopted(), ORIGIN).docs).toContain('listed with the exports at http://brand.test/b/test/kit/downloads');
	});

	it('writes no Google import when no face is on Google, and names each face as the theme asks for it', () => {
		fontFile('font-a', 'fraunces.woff2');
		const draft = adopted();
		const odd = { ...fraunces, family: 'Fraunces+Display (Web)' };
		draft.chosen.fonts = { ...draft.chosen.fonts!, heading: odd, body: { ...system, family: 'Lumen Text' } };
		const css = themeCss(draft, ORIGIN);
		expect(css).not.toContain('@import');
		expect(css).not.toContain('fonts.googleapis.com');
		const asked = sharedVars(lookOf(draft))['--font-heading'].match(/^"([^"]+)"/)![1];
		expect(css).toContain(`font-family: "${asked}";`);
		expect(fontFaceCss([lookOf(draft)])).toContain(`font-family:"${asked}"`);
	});

	it('writes theme.css with the Google import for the rest and @font-face with absolute addresses', () => {
		fontFile('font-a', 'fraunces.woff2');
		const css = themeCss(adopted(), ORIGIN);
		expect(css).toContain('@import url("https://fonts.googleapis.com/css2?family=');
		expect(css).not.toMatch(/family=Fraunces|family=Lumen/);
		expect(css).toContain(`@font-face {\n\tfont-family: "Fraunces";\n\tsrc: url("${ORIGIN}/b/test/brand/export/fonts/fraunces-600-normal.woff2") format("woff2");`);
		// The note is a comment: nothing from the material may close it.
		const draft = adopted();
		draft.chosen.fonts!.mono = { ...system, family: 'Evil */ body{color:red} /*' };
		const text = themeCss(draft, ORIGIN);
		expect(text.indexOf('*/')).toBeGreaterThan(text.indexOf('Paste into globals.css'));
		expect(text.slice(0, text.indexOf('*/'))).toContain('Evil  bodycolor:red is not loaded');
	});

	it('leaves out the Google import when no face is on Google', () => {
		const draft = adopted();
		draft.chosen.fonts!.body = { ...system, family: 'Lumen Sans' };
		fontFile('font-a', 'fraunces.woff2');
		expect(themeCss(draft, ORIGIN)).not.toContain('@import');
		expect(themeItem(draft, ORIGIN).registryDependencies).toEqual([]);
		expect(brandJson(draft, ORIGIN).typography.stylesheet).toBeUndefined();
	});
});

describe('brand.json of an adopted brand', () => {
	fontFile('font-a', 'fraunces.woff2');
	const brand = brandJson(adopted(), ORIGIN, undefined, [website, leaflet, fonts]);

	it('says where the fonts came from, and where their files are', () => {
		const heading = brand.typography.families.find((entry) => entry.value.family === 'Fraunces')!;
		expect(heading.source).toBe('observed');
		expect(heading.confidence).toBe(0.9);
		expect(heading.evidence.map((line) => line.page)).toEqual(['https://lumenandrye.example/', '']);
		expect(heading.evidence[1].where).toBe('Fraunces on headings (font "Fraunces.woff2")');
		expect(heading.value.files).toEqual([{ file: `${ORIGIN}/b/test/brand/export/fonts/fraunces-600-normal.woff2`, weight: '600', style: 'normal' }]);
		expect(heading.value.foundry).toBeUndefined();
		expect(brand.typography.families.find((entry) => entry.value.family !== 'Fraunces' && entry.role === 'body')?.value.foundry).toBe('Google Fonts');
	});

	it('marks the colours that were seen, with their names, and the ones that were worked out', () => {
		const primary = brand.colors.find((entry) => entry.value.hex === '#b4472b')!;
		expect(primary.source).toBe('both');
		expect(primary.value.name).toBe('Rye red');
		expect(primary.evidence).toEqual([
			{ page: 'https://lumenandrye.example/', where: 'button background', share: 0.08 },
			{ page: '', where: 'named in the text (text "About us")' }
		]);
		const background = brand.colors.find((entry) => entry.value.hex === '#f6efe4')!;
		expect(background.source).toBe('observed');
		const chart = brand.colors.find((entry) => entry.role.startsWith('chart'))!;
		expect(chart.source).toBe('generated');
		expect(chart.reason).toContain('Not seen in the material');
	});

	it('takes a decision the person stated as declared', () => {
		expect(brand.motion.durations[0]).toMatchObject({ source: 'declared', confidence: 1, evidence: [] });
		expect(brand.shape.radii[0].source).toBe('generated');
	});

	it("lists the brand's own logos and pictures with addresses on this server", () => {
		expect(brand.logos.map((entry) => [entry.id, entry.value.kind, entry.value.src])).toEqual([
			['logo-found-1', 'wordmark', `${ORIGIN}/b/test/sources/website-a/logo.svg`],
			['logo-found-2', 'favicon', `${ORIGIN}/b/test/sources/website-a/favicon.png`]
		]);
		expect(brand.assets.favicon).toBe(`${ORIGIN}/b/test/sources/website-a/favicon.png`);
		expect(brand.assets.images[0]).toMatchObject({
			value: { file: 'website-a/hero.jpg', src: `${ORIGIN}/b/test/sources/website-a/hero.jpg`, alt: 'Loaves', width: 1200, height: 800 },
			source: 'observed',
			evidence: [{ page: 'https://lumenandrye.example/', where: 'homepage hero' }]
		});
	});

	it('names the site it was measured on', () => {
		expect(brand.meta.url).toBe('https://lumenandrye.example/');
		expect(brand.meta.analysis.note).toContain("Adopted from the brand's own material");
	});
});

describe('export_brand lines', () => {
	const entry = (file: string, group: ExportEntry['group'], extra: Partial<ExportEntry> = {}): ExportEntry => ({
		file,
		title: file,
		what: 'The thing.',
		group,
		href: `/brand/export/${file}`,
		...extra
	});

	it('groups the files and folds the ones that wait for the same thing into one line', () => {
		const wait = 'no logo is chosen yet';
		const lines = exportLines(
			[
				entry('brand.json', 'data'),
				entry('r/registry.json', 'components', { install: 'npx shadcn@latest add {url}', what: 'SwiftUI colours.' }),
				entry('logo.svg', 'logo', { unavailable: wait }),
				entry('logo.png', 'logo', { unavailable: wait }),
				entry('favicon.ico', 'logo', { unavailable: wait })
			],
			ORIGIN
		);
		expect(lines).toEqual([
			'Brand data:',
			`- brand.json (the thing): ${ORIGIN}/b/test/brand/export/brand.json`,
			'Components:',
			`- r/registry.json (SwiftUI colours): ${ORIGIN}/b/test/brand/export/r/registry.json`,
			`  Install: npx shadcn@latest add ${ORIGIN}/b/test/brand/export/r/registry.json`,
			'Not available yet:',
			'- logo.svg, logo.png, favicon.ico: no logo is chosen yet.'
		]);
	});
});

describe('a logo leaves only checked', () => {
	const clean = readFileSync('fixtures/fresh/logo-1.svg', 'utf8');
	// The security review's three ways past the stored check, and the plain ones.
	const HOSTILE = {
		'prefixed script': '<svg xmlns="http://www.w3.org/2000/svg" xmlns:s="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10"/><s:script>alert(1)</s:script></svg>',
		'escaped url(': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" style="fill: \\75 rl(https://evil.example/t.svg)"/></svg>',
		'set on href': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><a href="#x"><set attributeName="href" to="javascript:alert(1)"/><rect width="10" height="10"/></a></svg>',
		'animate on href': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><a href="#x"><animate attributeName="xlink:href" values="#x;#y"/><rect width="10" height="10"/></a></svg>',
		'plain script': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><script>alert(1)</script><rect width="10" height="10"/></svg>',
		'event attribute': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10" onload="alert(1)"><rect width="10" height="10"/></svg>'
	};

	const put = (svg: string, animated?: string) => {
		writeFileSync(path.join(data.dir, 'logo-1.svg'), svg);
		if (animated) writeFileSync(path.join(data.dir, 'logo-1-A.svg'), animated);
		const animations = animated ? [{ label: 'A', motion: 'turns', built: true, approved: true }] : [];
		writeFileSync(
			path.join(data.dir, 'board.json'),
			JSON.stringify({ ideas: [], logos: [{ n: 1, name: 'Halde', subject: 'a drill', stylised: false, drawn: true, animationIdeas: [], animations }] })
		);
	};
	const withLogo = (): Draft => ({ ...fresh(), chosen: { ...fresh().chosen, logo: 1 } });

	it('keeps a clean drawing and its animation', async () => {
		const { chosenLogo } = await import('./export.ts');
		put(clean, clean.replace('</svg>', '<style>@keyframes t{to{opacity:.5}}</style></svg>'));
		const logo = await chosenLogo(withLogo());
		expect(logo?.svg).toContain('<svg');
		expect(logo?.animation?.svg).toContain('@keyframes');
	});

	it('holds back a drawing that fails, in every export that carries it', async () => {
		const { chosenLogo, safeSvg, unavailable } = await import('./export.ts');
		const { inlineLogo } = await import('./exports/react/logo.ts');
		for (const [what, svg] of Object.entries(HOSTILE)) {
			expect(safeSvg(svg), what).toBeUndefined();
			expect(inlineLogo(svg), what).toBeUndefined();
			put(svg);
			const draft = withLogo();
			const logo = await chosenLogo(draft);
			expect(logo, what).toBeUndefined();
			expect(unavailable(draft, logo)['logo.svg'], what).toMatch(/safety check/);
		}
	});

	it('drops an animation that fails and keeps the drawing', async () => {
		const { chosenLogo } = await import('./export.ts');
		put(clean, HOSTILE['set on href']);
		const logo = await chosenLogo(withLogo());
		expect(logo?.svg).toContain('<svg');
		expect(logo?.animation).toBeUndefined();
	});
});

describe('the export allow-list', () => {
	// The security re-test's payload: an element of another namespace and a CDATA section break out of
	// <svg> in an HTML parser, and the tag after them runs.
	const BREAKOUT =
		'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#c33"/><p xmlns="urn:x"/><![CDATA[><details/open/ontoggle=window.__pwned=document.domain>]]></svg>';

	it('refuses what is not SVG, foreign namespaces, CDATA outside a style and handlers after any separator', async () => {
		const { exportable, safeSvg } = await import('./export.ts');
		const { inlineLogo } = await import('./exports/react/logo.ts');
		const svg = (inner: string, root = '') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"${root}>${inner}</svg>`;
		for (const [what, text] of [
			['breakout', BREAKOUT],
			['html element', svg('<div>x</div>')],
			['prefixed element', svg('<x:rect xmlns:x="http://www.w3.org/2000/svg" width="1" height="1"/>')],
			['foreign namespace', svg('<rect width="1" height="1"/>', ' xmlns:h="http://www.w3.org/1999/xhtml"')],
			['cdata', svg('<![CDATA[x]]><rect width="1" height="1"/>')],
			['handler after slash', svg('<rect/onclick="x()" width="1" height="1"/>')],
			['foreign attribute', svg('<rect h:x="1" width="1" height="1"/>')]
		] as const) {
			expect(exportable(text), what).toBe(false);
		}
		expect(safeSvg(BREAKOUT)).toBeUndefined();
		expect(inlineLogo(BREAKOUT)).toBeUndefined();
		// A real logo, a style with CDATA, a gradient and a raster wrapped as adoption wraps it pass.
		expect(exportable(readFileSync('fixtures/fresh/logo-1.svg', 'utf8'))).toBe(true);
		expect(exportable(svg('<style><![CDATA[.a{fill:#c33}]]></style><linearGradient id="g"><stop offset="0"/></linearGradient><rect class="a" width="9" height="9"/>'))).toBe(true);
		expect(exportable(svg('<image href="data:image/png;base64,iVBORw0KGgo=" width="9" height="9"/>', ' data-raster="true" xmlns:xlink="http://www.w3.org/1999/xlink"'))).toBe(true);
	});
});

describe('renders fit the longer side', () => {
	it('draws a very tall logo at 1024 tall, not 1024 wide', async () => {
		const { renderPng } = await import('./logo-variants.ts');
		const png = renderPng('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 300"><rect width="1" height="300"/></svg>', 1024);
		const view = new DataView(png.buffer, png.byteOffset);
		expect([view.getUint32(16), view.getUint32(20)]).toEqual([3, 1024]);
	});
});
