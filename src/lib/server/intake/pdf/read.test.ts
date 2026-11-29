// The PDF reader end to end, on PDFs written by hand in the test (no files from outside needed).
import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { readPdf } from './read.ts';

/** A PDF written by hand: one page per content stream, Helvetica and Helvetica-Bold from the standard fonts. */
function pdf(pages: string[]): Uint8Array {
	const objects: string[] = [];
	const add = (body: string) => objects.push(body);
	add('<< /Type /Catalog /Pages 2 0 R >>');
	const kids = pages.map((_, index) => `${5 + index * 2} 0 R`).join(' ');
	add(`<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`);
	add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
	add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>');
	for (const [index, content] of pages.entries()) {
		add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 800] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${6 + index * 2} 0 R >>`);
		add(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
	}
	let out = '%PDF-1.4\n';
	const offsets: number[] = [];
	for (const [index, body] of objects.entries()) {
		offsets.push(out.length);
		out += `${index + 1} 0 obj\n${body}\nendobj\n`;
	}
	const xref = out.length;
	out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`).join('')}`;
	out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
	return new TextEncoder().encode(out);
}

const mark = (x: number, y: number) =>
	`q 0.114 0.306 0.847 rg ${x} ${y} m ${x + 40} ${y} l ${x + 40} ${y + 20} ${x + 20} ${y + 40} ${x} ${y + 20} c f 1 0.8 0 rg ${x + 10} ${y + 10} m ${x + 30} ${y + 10} l ${x + 20} ${y + 30} l h f Q`;

const guideline = [
	`0.98 0.97 0.95 rg 0 0 600 800 re f ${mark(40, 740)} BT /F2 36 Tf 0.1 0.1 0.1 rg 40 660 Td (Brand guidelines) Tj ET BT /F1 11 Tf 40 620 Td (Headlines are set in Fraunces Bold. Body text is set in Inter Regular.) Tj ET 0.114 0.306 0.847 rg 40 480 120 80 re f BT /F1 10 Tf 0.1 0.1 0.1 rg 40 460 Td (Ocean blue) Tj 0 -14 Td (#1D4ED8) Tj ET 1 0.8 0 rg 200 480 120 80 re f BT /F1 10 Tf 0.1 0.1 0.1 rg 200 460 Td (Sun) Tj 0 -14 Td (HEX FFCC00) Tj ET`,
	`${mark(40, 740)} BT /F1 11 Tf 0.1 0.1 0.1 rg 40 660 Td (We write short sentences and never shout.) Tj ET`
];

const folders: string[] = [];
const folder = async () => {
	const dir = await mkdtemp(path.join(tmpdir(), 'pdf-read-'));
	folders.push(dir);
	return dir;
};
afterAll(async () => {
	for (const dir of folders) await rm(dir, { recursive: true, force: true });
});

describe('reading a PDF', () => {
	it('reads text, named colours, typefaces, the logo and the pages', async () => {
		const dir = await folder();
		const extract = await readPdf(pdf(guideline), dir, { upload: 'guide.pdf', maxText: 20_000 });
		expect(extract.text).toContain('Page 1\nBrand guidelines');
		expect(extract.text).toContain('Page 2\nWe write short sentences and never shout.');
		expect(extract.colors?.slice(0, 2)).toEqual([
			expect.objectContaining({ hex: '#1d4ed8', name: 'Ocean blue' }),
			expect.objectContaining({ hex: '#ffcc00', name: 'Sun' })
		]);
		expect(extract.colors?.[0].share).toBeGreaterThan(0);
		const families = extract.fonts?.map((font) => [font.family, font.role]);
		expect(families).toEqual(expect.arrayContaining([['Fraunces', 'heading'], ['Inter', 'body']]));
		expect(extract.logos).toEqual([expect.objectContaining({ format: 'svg', kind: 'mark', file: 'read/logo-1.svg' })]);
		expect(extract.copy?.headlines).toContain('Brand guidelines');
		expect(extract.pages.map((page) => page.file)).toEqual(['read/page-01.png', 'read/page-02.png']);
		for (const file of [...extract.pages, ...(extract.logos ?? [])].map((entry) => entry.file)) expect(existsSync(path.join(dir, file))).toBe(true);
		expect(extract.summary).toMatch(/^2-page PDF: \d+ words, \d+ colours \(2 named\)/);
	});

	it('says so, and does not fail, when a PDF has no text', async () => {
		const extract = await readPdf(pdf(['0.2 0.4 0.6 rg 0 0 600 800 re f']), await folder(), { maxText: 20_000 });
		expect(extract.text).toBeUndefined();
		expect(extract.notes.join(' ')).toContain('no text');
		expect(extract.colors?.[0]).toEqual(expect.objectContaining({ hex: '#336699' }));
		expect(extract.summary).toContain('no text');
	});

	it('cuts long text and says so', async () => {
		const extract = await readPdf(pdf(guideline), await folder(), { maxText: 40 });
		expect(extract.text?.length).toBeLessThanOrEqual(40);
		expect(extract.notes.join(' ')).toContain('40 characters');
	});

	it('refuses what is not a PDF with a clear message', async () => {
		await expect(readPdf(new TextEncoder().encode('not a pdf at all'), await folder(), { maxText: 100 })).rejects.toThrow(/not a PDF that can be read/);
	});
});
