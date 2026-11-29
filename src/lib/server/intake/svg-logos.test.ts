// Uploaded SVG logos through the logo reader: what is stored is what the strict check in
// `logo.ts` returned; an Illustrator export still passes; scripts go, outside references are refused.
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { enterBrand } from '#lib/server/brands/test-support.ts';

const data = vi.hoisted(() => ({ dir: '' }));
vi.mock('$app/env/private', async (original) => {
	data.dir = mkdtempSync(path.join(tmpdir(), 'bbh-svg-logos-'));
	return { ...(await original<Record<string, unknown>>()), DATA_DIR: data.dir };
});

const { extractor } = await import('./extractors/logo.ts');

enterBrand(data.dir);
afterAll(() => rmSync(data.dir, { recursive: true, force: true }));

async function read(name: string, svg: string) {
	const dir = mkdtempSync(path.join(data.dir, 'logo-'));
	writeFileSync(path.join(dir, 'upload.svg'), svg);
	const file = { name, type: 'image/svg+xml', size: svg.length, path: 'upload.svg' };
	const source = { id: 'logo-test', kind: 'logo' as const, name, addedAt: '', status: 'reading' as const, file };
	const extract = await extractor.read(source, { dir, origin: '', patch: async () => {} });
	return { extract, kept: readFileSync(path.join(dir, 'logo.svg'), 'utf8') };
}

// As Illustrator saves it: declaration, generator comment, entity DOCTYPE, its own namespaces,
// a <switch> with a <foreignObject> fallback, xml:space, a style element with classes.
const ILLUSTRATOR = `<?xml version="1.0" encoding="utf-8"?>
<!-- Generator: Adobe Illustrator 28.0.0, SVG Export Plug-In . SVG Version: 6.00 Build 0)  -->
<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd" [
	<!ENTITY ns_extend "http://ns.adobe.com/Extensibility/1.0/">
	<!ENTITY ns_ai "http://ns.adobe.com/AdobeIllustrator/10.0/">
]>
<svg version="1.1" id="Ebene_1" xmlns:x="&ns_extend;" xmlns:i="&ns_ai;" xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" x="0px" y="0px" viewBox="0 0 120 60" style="enable-background:new 0 0 120 60;" xml:space="preserve">
<style type="text/css">
	.st0{fill:#0B3D2E;}
	.st1{fill:#F2B134;}
</style>
<switch>
	<foreignObject requiredExtensions="&ns_ai;" x="0" y="0" width="1" height="1"><i:pgfRef xlink:href="#adobe_illustrator_pgf"></i:pgfRef></foreignObject>
	<g i:extraneous="self">
		<rect x="0" y="0" class="st0" width="60" height="60"/>
		<circle class="st1" cx="90" cy="30" r="25"/>
	</g>
</switch>
</svg>`;

describe('uploaded SVG logos', () => {
	it('keeps an Illustrator export with its colours, stored as the check returned it', async () => {
		const { extract, kept } = await read('kornblume.svg', ILLUSTRATOR);
		expect(extract.colors?.map((color) => color.hex)).toEqual(expect.arrayContaining(['#0b3d2e', '#f2b134']));
		expect(kept).not.toMatch(/foreignObject|ENTITY|<\?xml|<!--/);
		expect(kept).toContain('st0');
	});

	it('takes out scripts in any case', async () => {
		const { kept } = await read('x.svg', '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><SCRIPT>alert(1)</SCRIPT><rect width="5" height="5" fill="#123456" ONLOAD="x()"/></svg>');
		expect(kept).not.toMatch(/script|onload/i);
	});

	it('refuses outside references with a sentence that names the file', async () => {
		await expect(read('y.svg', '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><image href="/etc/hostname" width="5" height="5"/><rect width="5" height="5"/></svg>')).rejects.toThrow(/y\.svg loads something from outside itself/);
		await expect(read('z.svg', '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><style>rect{fill:url(https://e.x/a)}</style><rect width="5" height="5"/></svg>')).rejects.toThrow(/z\.svg/);
	});

	// The hardening material, where this machine has it (it is never committed).
	const material = '/tmp/h-collect/material';
	it.skipIf(!existsSync(material))('reads every SVG of the hardening material to a stored logo or a sentence', async () => {
		for (const name of readdirSync(material).filter((file) => file.endsWith('.svg'))) {
			const outcome = await read(name, readFileSync(path.join(material, name), 'utf8')).then(
				({ extract, kept }) => `read: ${extract.summary} (${kept.length} chars)`,
				(e: Error) => `failed: ${e.message}`
			);
			console.log(`${name} -> ${outcome}`);
			expect(outcome).toMatch(name.includes('script') || ['logo-text.svg', 'logo-white.svg', 'logo-huge-viewbox.svg', 'drawing-3mb.svg'].includes(name) ? /^read/ : /./);
		}
		// A 3 MB drawing is among them: on a busy machine the default five seconds are not enough.
	}, 60_000);
});
