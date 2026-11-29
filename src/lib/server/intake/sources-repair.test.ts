// The list of sources after a hard stop: a damaged `sources.json` is set aside and rebuilt from the
// source folders, and a reading cut off by a kill (SIGKILL, out of memory) does not stay "reading".
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { enterBrand } from '#lib/server/brands/test-support.ts';

const data = vi.hoisted(() => ({ dir: '' }));
vi.mock('$app/env/private', async (original) => {
	data.dir = mkdtempSync(path.join(tmpdir(), 'bbh-sources-repair-'));
	return { ...(await original<Record<string, unknown>>()), DATA_DIR: data.dir };
});

// Loading the reader sets the check of which readings run in this process, as on the server.
await import('./extract.ts');
const { listSources } = await import('./sources.ts');
const { currentBrand } = await import('#lib/server/brands/context.ts');

enterBrand(data.dir);
afterAll(() => rmSync(data.dir, { recursive: true, force: true }));

const brandDir = () => currentBrand().dir;
const put = (relative: string, content: string) => {
	const file = path.join(brandDir(), relative);
	mkdirSync(path.dirname(file), { recursive: true });
	writeFileSync(file, content);
};

describe('the list of sources after a hard stop', () => {
	it('shows a reading that a kill cut off as failed, with what to do', async () => {
		put('sources.json', JSON.stringify([{ id: 'pdf-0000aaaa', kind: 'pdf', name: 'guide.pdf', addedAt: '', status: 'reading' }, { id: 'image-0000bbbb', kind: 'image', name: 'a.png', addedAt: '', status: 'queued' }]));
		const sources = await listSources();
		expect(sources.map((source) => source.status)).toEqual(['failed', 'failed']);
		expect(sources[0].error).toMatch(/server was restarted\. Read it again/);
	});

	it('sets a damaged list aside and rebuilds the file sources from their folders', async () => {
		put('sources/pdf-1111aaaa/guide.pdf', '%PDF-1.4');
		put('sources/pdf-1111aaaa/read/page-01.png', 'x');
		put('sources/image-2222bbbb/upload-preview.webp', 'RIFF');
		put('sources/image-2222bbbb/preview.webp', 'RIFF');
		put('sources/website-3333cccc/logos/logo-1.svg', '<svg/>');
		put('sources.json', '[{"id": "pdf-1111aaaa", "kind": "pd');
		const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
		const [first, second] = await Promise.all([listSources(), listSources()]);
		expect(errors).toHaveBeenCalled();
		errors.mockRestore();
		expect(second).toEqual(first);
		expect(first.map(({ id, name, status, file }) => ({ id, name, status, path: file?.path }))).toEqual([
			{ id: 'image-2222bbbb', name: 'preview.webp', status: 'failed', path: 'upload-preview.webp' },
			{ id: 'pdf-1111aaaa', name: 'guide.pdf', status: 'failed', path: 'guide.pdf' }
		]);
		expect(first[0].error).toMatch(/rebuilt from its file/);
		expect(first[1].file?.type).toBe('application/pdf');
		const aside = readdirSync(brandDir()).filter((name) => name.startsWith('sources.json.damaged-'));
		expect(aside).toHaveLength(1);
		expect(readFileSync(path.join(brandDir(), aside[0]), 'utf8')).toContain('"kind": "pd');
		expect(JSON.parse(readFileSync(path.join(brandDir(), 'sources.json'), 'utf8'))).toHaveLength(2);
	});

	it('starts empty when there is nothing to rebuild from, and a list that is no list counts as damaged', async () => {
		rmSync(path.join(brandDir(), 'sources'), { recursive: true, force: true });
		put('sources.json', '{"not": "a list"}');
		const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
		expect(await listSources()).toEqual([]);
		errors.mockRestore();
		expect(existsSync(path.join(brandDir(), 'sources.json'))).toBe(true);
	});
});
