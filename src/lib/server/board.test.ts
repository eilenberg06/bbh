// A drawing that never came to exist takes no logo number and leaves no card on the board.
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { enterBrand, inBrand } from '#lib/server/brands/test-support.ts';

const data = vi.hoisted(() => ({ dir: '', fail: true as boolean | 'down', seen: [] as (string | undefined)[] }));
vi.mock('$app/env/private', () => {
	data.dir = mkdtempSync(path.join(tmpdir(), 'bbh-board-'));
	return { DATA_DIR: data.dir };
});
vi.mock('./logo.ts', () => ({
	markColours: () => undefined,
	paints: () => [],
	animate: async () => '<svg/>',
	drawReviewed: async (subject: string) => {
		if (data.fail === 'down') throw new (await import('./providers/f13.ts')).DrawingServiceDown('HTTP 503');
		if (data.fail) throw new Error('The drawing service did not answer.');
		data.seen.push(...(await (await import('./board.ts')).board()).logos.filter((logo) => !logo.drawn).map((logo) => logo.step));
		return { svg: '<svg xmlns="http://www.w3.org/2000/svg"/>', shown: 0, attempts: [{ subject, drawn: true, clean: true, problems: '' }] };
	}
}));

const { board, perform, screen } = await import('./board.ts');
const { DRAWING_SERVICE_DOWN } = await import('./providers/f13.ts');

enterBrand(data.dir);
afterAll(() => rmSync(data.dir, { recursive: true, force: true }));

const draw = (subject: string) => perform({ type: 'draw', logo: 0, name: 'Halde', subject, stylised: false });

describe('damaged files', () => {
	it('moves a damaged board aside and goes on with an empty one', async () => {
		const dir = mkdtempSync(path.join(tmpdir(), 'bbh-board-damaged-'));
		writeFileSync(path.join(dir, 'board.json'), '{"ideas": [');
		const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
		const empty = await inBrand(dir, () => board());
		expect(empty).toEqual({ ideas: [], logos: [] });
		expect(readdirSync(dir).filter((name) => name.startsWith('board.json.damaged-'))).toHaveLength(1);
		expect(errors.mock.calls[0][0]).toContain('[board] DAMAGED');
		errors.mockRestore();
		rmSync(dir, { recursive: true, force: true });
	});

	it('refuses a damaged draft in one sentence and leaves it as it is', async () => {
		const dir = mkdtempSync(path.join(tmpdir(), 'bbh-draft-damaged-'));
		writeFileSync(path.join(dir, 'draft.json'), '{"name": "Hal');
		const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
		const { loadDraft, updateDraft } = await import('./draft.ts');
		await expect(inBrand(dir, () => loadDraft())).rejects.toThrow("This brand's data is damaged");
		await expect(inBrand(dir, () => updateDraft((draft) => void (draft.name = 'x')))).rejects.toThrow('restored from a backup');
		expect(readFileSync(path.join(dir, 'draft.json'), 'utf8')).toBe('{"name": "Hal');
		errors.mockRestore();
		rmSync(dir, { recursive: true, force: true });
	});
});

describe('a failed drawing', () => {
	it('gives its number back and keeps only a note of why', async () => {
		data.fail = true;
		const failed = await draw('a red fox, sitting');
		expect(failed.failed).toBe(true);
		expect(failed.note).toBe('Nothing was drawn for "a red fox, sitting": The drawing service did not answer. No logo number was used; draw_logo can try again.');
		expect((await board()).logos).toEqual([]);
		expect((await board()).lastFailed).toMatchObject({ subject: 'a red fox, sitting', why: 'The drawing service did not answer.' });

		data.fail = false;
		data.seen = [];
		const drawn = await draw('a white cup');
		// While it was drawing, the board said what it was doing; once drawn, it does not.
		expect(data.seen).toEqual(['drawing, then reviewing (up to three drawings)']);
		expect((await board()).logos[0].step).toBeUndefined();
		expect(drawn.note).toMatch(/^Logo 1 is ready/);
		expect(await screen()).toEqual({ count: 1, ready: [1], built: [] });
		expect((await board()).lastFailed).toBeUndefined();

		data.fail = true;
		await draw('a heron');
		data.fail = false;
		expect((await draw('a boat')).note).toMatch(/^Logo 2 is ready/);
	});

	it('says plainly that the drawing service is down, and adds no logo', async () => {
		data.fail = 'down';
		const down = await draw('a lighthouse');
		expect(down.note).toContain(DRAWING_SERVICE_DOWN);
		expect((await board()).logos.map((logo) => logo.n)).toEqual([1, 2]);
	});
});
