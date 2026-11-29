// The brand's own font files before adoption (`preview-look.ts`, `font-notes.ts`): a face whose
// file the website reader kept loads from the source's folder, one whose file is only in the
// capture's folder loads from there without anything being written, a file that is no font is
// never named, and the notes say what is known about each family. Adoption then stores the
// source's address, as it always has.
import { cpSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { CAPTURE_ID, EXISTING, WEBSITE_ID } from '#lib/existing-fixture.ts';
import { fontStatus } from '#lib/fonts-status.ts';
import { lookSoFar } from '#lib/look-so-far.ts';
import { fontFaceCss } from '#lib/theme.ts';

vi.mock('$app/env/private', () => ({
	GEMINI_API_KEY: undefined,
	ANTHROPIC_API_KEY: undefined,
	GEMINI_MODEL: undefined,
	GRADIUM_API_KEY: undefined,
	ESPRESSO_API_KEY: undefined,
	MCP_KEY: undefined,
	DATA_DIR: undefined
}));

const { inBrand, TEST_BRAND } = await import('../brands/test-support.ts');
const { adopter } = await import('../adopt/adopters/fonts.ts');
const { gather } = await import('../adopt/index.ts');
const { newDraft } = await import('../draft.ts');
const { listSources } = await import('../intake/sources.ts');
const { captureFileUrl, fontNotes, isFontFile } = await import('./font-notes.ts');
const { previewLook } = await import('./preview-look.ts');

const HEADING = 'Halvard Display';
const BODY = 'Okta Text';
/** The fixture's two real font files, as the capture named them. */
const HEADING_FILE = 'fonts/8e8d2721ca93.woff2';
const BODY_FILE = 'fonts/f71cbe2c464a.woff2';

/**
 * A copy of the bakery whose faces are its own: Fraunces and DM Sans are on Google Fonts, so they
 * get made-up names here, and their real files stand in for a brand's own font files.
 */
const copy = (change: (brand: string) => string = (brand) => brand) => {
	const dir = mkdtempSync(path.join(tmpdir(), 'bbh-fonts-'));
	cpSync(EXISTING, dir, { recursive: true });
	const file = path.join(dir, 'captures', CAPTURE_ID, 'brand.json');
	writeFileSync(file, change(readFileSync(file, 'utf8').replaceAll('Fraunces', HEADING).replaceAll('DM Sans', BODY)));
	return dir;
};

let brands = 0;
const asBrand = <T>(dir: string, fn: () => T) => inBrand(dir, fn, { brand: { ...TEST_BRAND, id: `fonts-${++brands}` } });

const listing = (dir: string): string[] =>
	readdirSync(dir, { recursive: true, withFileTypes: true })
		.map((entry) => {
			const at = path.join(entry.parentPath, entry.name);
			return `${path.relative(dir, at)} ${entry.isFile() ? `${statSync(at).size} ${statSync(at).mtimeMs}` : 'folder'}`;
		})
		.sort();

const at = (url: string) => `/b/test${url}`;

describe('the look before adoption and the brand\'s own font files', () => {
	it('loads a face from the source\'s folder where the website reader kept its file', async () => {
		const dir = copy();
		await asBrand(dir, async () => {
			const sources = await listSources();
			const preview = await previewLook(null, sources);
			const fonts = preview!.look.fonts!;
			expect(fonts.heading).toMatchObject({ family: HEADING, source: 'files' });
			expect(fonts.heading.files!.map((file) => file.url)).toEqual([`/sources/${WEBSITE_ID}/${HEADING_FILE}`]);
			expect(fonts.body.files!.every((file) => file.url === `/sources/${WEBSITE_ID}/${BODY_FILE}`)).toBe(true);
			const notes = fontNotes(sources);
			expect(notes).toContainEqual({ family: HEADING, kept: true, from: 'website' });
			expect(fontStatus(lookSoFar(null, preview!.look), { fonts: notes }).slice(0, 2).map((status) => [status.family, status.state, status.from])).toEqual([
				[HEADING, 'file', 'website'],
				[BODY, 'file', 'website']
			]);
		});
	});

	it('loads a face whose file is only in the capture\'s folder from there, and writes nothing', async () => {
		const dir = copy();
		rmSync(path.join(dir, 'sources', WEBSITE_ID, 'fonts'), { recursive: true });
		await asBrand(dir, async () => {
			const before = listing(dir);
			const sources = await listSources();
			const preview = await previewLook(null, sources);
			const fonts = preview!.look.fonts!;
			expect(fonts.heading).toMatchObject({ family: HEADING, source: 'files' });
			expect(fonts.heading.files).toEqual([{ url: captureFileUrl(CAPTURE_ID, HEADING_FILE), weight: '600', style: 'normal', format: 'woff2' }]);
			expect(captureFileUrl(CAPTURE_ID, HEADING_FILE)).toBe(`/capture/api/${CAPTURE_ID}/files/${HEADING_FILE}`);
			expect(fonts.body.source).toBe('files');
			// The rules a page writes name the address under the brand, and the file there is a font.
			const css = fontFaceCss([lookSoFar(null, preview!.look)], at);
			expect(css).toContain(`@font-face{font-family:"${HEADING}";src:url("/b/test/capture/api/${CAPTURE_ID}/files/${HEADING_FILE}") format("woff2");font-weight:600;font-style:normal;font-display:swap}`);
			expect(isFontFile(path.join(dir, 'captures', CAPTURE_ID, HEADING_FILE))).toBe(true);
			expect(fontNotes(sources)).toContainEqual({ family: HEADING, kept: true, from: 'website' });
			expect(listing(dir)).toEqual(before);
		});
	});

	it('stores the source\'s address at adoption, and copies the file then', async () => {
		const dir = copy();
		rmSync(path.join(dir, 'sources', WEBSITE_ID, 'fonts'), { recursive: true });
		await asBrand(dir, async () => {
			const early = await previewLook(null, await listSources());
			expect(early!.look.fonts!.heading.files!.map((file) => file.url)).toEqual([captureFileUrl(CAPTURE_ID, HEADING_FILE)]);
			const reading = await adopter.read(await gather(newDraft('Lumen & Rye', '', '', 'existing')));
			const value = (reading as { value: { heading: { files?: { url: string }[] } } }).value;
			expect(value.heading.files!.map((file) => file.url)).toEqual([`/sources/${WEBSITE_ID}/${HEADING_FILE}`]);
			expect(isFontFile(path.join(dir, 'sources', WEBSITE_ID, HEADING_FILE))).toBe(true);
			// From then on the look before adoption names the same address as the decision.
			const preview = await previewLook(null, await listSources());
			expect(preview!.look.fonts!.heading.files!.map((file) => file.url)).toEqual([`/sources/${WEBSITE_ID}/${HEADING_FILE}`]);
		});
	});

	it('never names a file that is no font, before adoption or at it, and says why the face is missing', async () => {
		const dir = copy();
		rmSync(path.join(dir, 'sources', WEBSITE_ID, 'fonts'), { recursive: true });
		writeFileSync(path.join(dir, 'captures', CAPTURE_ID, HEADING_FILE), '<!doctype html><title>Not found</title>');
		await asBrand(dir, async () => {
			const before = listing(dir);
			const sources = await listSources();
			const preview = await previewLook(null, sources);
			expect(preview!.look.fonts!.heading).toMatchObject({ family: HEADING, source: 'system' });
			expect(preview!.look.fonts!.heading.files).toBeUndefined();
			const notes = fontNotes(sources);
			expect(notes).toContainEqual({ family: HEADING, kept: false, from: 'website', why: 'not-a-font' });
			const [heading, body] = fontStatus(lookSoFar(null, preview!.look), { fonts: notes });
			expect(heading).toMatchObject({ state: 'missing', reason: `The file the site served for ${HEADING} could not be read as a font.`, standIn: "the device's own sans-serif" });
			expect(body.state).toBe('file');
			expect(listing(dir)).toEqual(before);
			const reading = await adopter.read(await gather(newDraft('Lumen & Rye', '', '', 'existing')));
			expect((reading as { value: { heading: { source?: string } } }).value.heading.source).toBe('system');
		});
	});

	it('says what is known when the capture kept no file, or the file is gone', async () => {
		const noFiles = copy((brand) => {
			const json = JSON.parse(brand) as { typography: { families: { value: { family: string; files: unknown[] } }[] } };
			for (const entry of json.typography.families) if (entry.value.family === HEADING) entry.value.files = [];
			return JSON.stringify(json);
		});
		await asBrand(noFiles, async () => {
			const sources = await listSources();
			const notes = fontNotes(sources);
			expect(notes).toContainEqual({ family: HEADING, kept: false, from: 'website', why: 'no-file' });
			const preview = await previewLook(null, sources);
			expect(fontStatus(lookSoFar(null, preview!.look), { fonts: notes })[0].reason).toBe(`No font file could be read from the site for ${HEADING}.`);
		});
		const gone = copy();
		rmSync(path.join(gone, 'sources', WEBSITE_ID, 'fonts'), { recursive: true });
		rmSync(path.join(gone, 'captures', CAPTURE_ID, HEADING_FILE));
		await asBrand(gone, async () => {
			expect(fontNotes(await listSources())).toContainEqual({ family: HEADING, kept: false, from: 'website', why: 'gone' });
		});
	});

	it('has no notes before anything is read', async () => {
		const dir = mkdtempSync(path.join(tmpdir(), 'bbh-fonts-'));
		await asBrand(dir, async () => expect(fontNotes([])).toEqual([]));
	});
});
