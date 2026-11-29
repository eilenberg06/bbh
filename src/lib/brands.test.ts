// The address rules of many brands: the prefix, which routes are global, and the slugs.
import { describe, expect, it } from 'vitest';
import { globalRoute, isGlobalRoute, isLinkRoute, isPublicRoute, mcpRoute, numberedSlug, slugify, splitBrandPath } from './brands.ts';

describe('splitBrandPath', () => {
	it('takes the slug and the rest of a brand address', () => {
		expect(splitBrandPath('/b/halde/kit/colors')).toEqual({ slug: 'halde', rest: '/kit/colors' });
		expect(splitBrandPath('/b/lumen-rye/studio/api/state')).toEqual({ slug: 'lumen-rye', rest: '/studio/api/state' });
		expect(splitBrandPath('/b/halde/mcp/abc/build')).toEqual({ slug: 'halde', rest: '/mcp/abc/build' });
	});

	it("has an empty rest for the brand's own page, with or without the slash", () => {
		expect(splitBrandPath('/b/halde')).toEqual({ slug: 'halde', rest: '' });
		expect(splitBrandPath('/b/halde/')).toEqual({ slug: 'halde', rest: '' });
	});

	it('is null outside a brand and for what cannot be a slug', () => {
		for (const path of ['/', '/kit', '/b', '/b/', '/bb/halde/kit', '/b/Halde/kit', '/b/x/kit', '/b/-halde/kit', '/b/halde-/kit', '/b/ha_lde/kit', `/b/${'a'.repeat(41)}/kit`])
			expect(splitBrandPath(path), path).toBeNull();
		expect(splitBrandPath(`/b/${'a'.repeat(40)}/kit`)?.slug).toHaveLength(40);
	});
});

describe('global routes', () => {
	it('names the front door, the accounts, the voice page and its endpoints', () => {
		for (const id of ['/', '/voice', '/api/chat', '/health', '/signin', '/signup', '/signout', '/account', '/admin', '/new', '/join', '/b/[brand]'])
			expect(isGlobalRoute(id), id).toBe(true);
	});

	it('leaves every other route to a brand, new ones included', () => {
		for (const id of ['/studio', '/studio/api/act', '/kit', '/kit/colors', '/brand/export/[...file]', '/sources/[id]/[...path]', '/mcp', '/mcp/[key]', '/start', '/capture', '/upload/[token]', '/llms.txt', '/team', '/anything-new'])
			expect(isGlobalRoute(id), id).toBe(false);
	});

	it('ignores route groups and says who may open one', () => {
		expect(isGlobalRoute('/(front)/signin')).toBe(true);
		expect(isGlobalRoute('/(brand)/kit')).toBe(false);
		expect(globalRoute('/api/chat')).toBe('user');
		expect(globalRoute('/voice')).toBe('open');
		expect(globalRoute('/kit')).toBeUndefined();
	});
});

describe('route kinds', () => {
	it('tells the edit and the build MCP endpoint apart, and nothing else is one', () => {
		expect(mcpRoute('/mcp/[key]')).toBe('edit');
		expect(mcpRoute('/mcp/[key]/build')).toBe('build');
		expect(mcpRoute('/mcp')).toBeUndefined();
		expect(mcpRoute('/mcp/build')).toBeUndefined();
		expect(mcpRoute('/mcp/files/[name]')).toBeUndefined();
	});

	it('knows the routes with a signature of their own', () => {
		expect(isLinkRoute('/upload/[token]')).toBe(true);
		expect(isLinkRoute('/capture/files/[id]/[...path]')).toBe(true);
		expect(isLinkRoute('/capture/[id]')).toBe(false);
		expect(isLinkRoute('/sources/[id]/[...path]')).toBe(false);
	});

	it('shows the kit, the exports, llms.txt and the pictures, films and fonts of a published brand', () => {
		expect(isPublicRoute('/kit', '/b/h/kit')).toBe(true);
		expect(isPublicRoute('/kit/colors', '/b/h/kit/colors')).toBe(true);
		expect(isPublicRoute('/brand/export/[...file]', '/b/h/brand/export/theme.css')).toBe(true);
		expect(isPublicRoute('/llms.txt', '/b/h/llms.txt')).toBe(true);
		for (const file of ['logo.svg', 'hero.JPG', 'film.mp4', 'face.woff2', 'face.otf'])
			expect(isPublicRoute('/sources/[id]/[...path]', `/b/h/sources/s1/${file}`), file).toBe(true);
		for (const file of ['guide.pdf', 'text.txt', 'data.json', 'page'])
			expect(isPublicRoute('/sources/[id]/[...path]', `/b/h/sources/s1/${file}`), file).toBe(false);
		for (const id of ['/studio', '/studio/api/state', '/brand', '/brand/options/[step]', '/capture', '/mcp/files/[name]', '/team'])
			expect(isPublicRoute(id, `/b/h${id}`), id).toBe(false);
	});
});

describe('slugify', () => {
	it('makes a slug from a name', () => {
		expect(slugify('Halde')).toBe('halde');
		expect(slugify('Lumen & Rye')).toBe('lumen-rye');
		expect(slugify('  Café Größe  ')).toBe('cafe-groesse');
		expect(slugify('Hörgang')).toBe('hoergang');
		expect(slugify('ÜBER Bäckerei')).toBe('ueber-baeckerei');
		expect(slugify('Hörgang'.normalize('NFD'))).toBe('hoergang');
		expect(slugify('Hilti Fleet Management GmbH')).toBe('hilti-fleet-management-gmbh');
	});

	it('stays within 40 characters and never ends on a dash', () => {
		const slug = slugify('A very long name for a brand that goes on and on and on');
		expect(slug.length).toBeLessThanOrEqual(40);
		expect(slug).not.toMatch(/-$/);
	});

	it('gives "brand" for a name with nothing usable, and lengthens a single letter', () => {
		expect(slugify('')).toBe('brand');
		expect(slugify('★★★')).toBe('brand');
		expect(slugify('Q')).toBe('q-brand');
	});

	it('numbers a slug within 40 characters', () => {
		expect(numberedSlug('halde', 2)).toBe('halde-2');
		expect(numberedSlug('a'.repeat(40), 12)).toBe(`${'a'.repeat(37)}-12`);
	});
});
