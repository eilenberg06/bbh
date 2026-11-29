// Where the studio says the work is: once everything is decided, a decision marked for a second
// look comes before Finish, as the "Next:" line says. And the look read from the material, which
// the state carries only while a visual step is still open; the brand's name for the frame and its
// header picture, which the state carries before and after adoption.
import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createCanvas } from '@napi-rs/canvas';
import { describe, expect, it, vi } from 'vitest';
import type { Draft } from '#lib/brand.ts';

vi.mock('$app/env/private', () => ({
	GEMINI_API_KEY: undefined,
	ANTHROPIC_API_KEY: undefined,
	GEMINI_MODEL: undefined,
	GRADIUM_API_KEY: undefined,
	ESPRESSO_API_KEY: undefined,
	MCP_KEY: undefined,
	DATA_DIR: undefined
}));

const { nextOf, studioState } = await import('./state.ts');
const { inBrand, TEST_BRAND } = await import('../brands/test-support.ts');
const { newDraft, saveDraft } = await import('../draft.ts');
const finished = JSON.parse(readFileSync('fixtures/fresh/draft.json', 'utf8')) as Draft;

describe('nextOf', () => {
	it('is done for a finished brand, and the first step marked for a second look when there is one', () => {
		expect(nextOf({ ...finished, stale: [] })).toBe('done');
		expect(nextOf({ ...finished, stale: ['voice', 'imagery'] })).toBe('voice');
	});

	it('is the next undecided step before anything marked for a second look', () => {
		expect(nextOf({ ...finished, chosen: { ...finished.chosen, logo: undefined }, stale: ['voice'] })).toBe('logo');
	});
});

describe('the preview of the look', () => {
	it('is in the state once a source is read, before any adoption, and gone once the five visual steps are decided', async () => {
		const dir = mkdtempSync(path.join(tmpdir(), 'bbh-state-'));
		cpSync('fixtures/existing', dir, { recursive: true });
		await inBrand(
			dir,
			async () => {
				const before = await studioState();
				expect(before.draft).toBeNull();
				expect(before.preview?.look.fonts?.heading.family).toBe('Fraunces');
				expect(before.preview?.logo).toMatch(/^\/sources\//);

				// One step decided: the rest is still worn from the material.
				const { fonts, colors, roundness, surface, motion } = finished.chosen;
				const draft = { ...newDraft('Lumen & Rye', '', '', 'existing'), chosen: { fonts } };
				await saveDraft(draft);
				expect((await studioState()).preview?.look.colors).toBeDefined();

				await saveDraft({ ...draft, chosen: { fonts, colors, roundness, surface, motion } });
				expect('preview' in (await studioState())).toBe(false);
			},
			{ brand: { ...TEST_BRAND, id: 'state-preview' } }
		);
	});

	it('is absent for a brand with nothing read', async () => {
		const dir = mkdtempSync(path.join(tmpdir(), 'bbh-state-'));
		await inBrand(dir, async () => expect('preview' in (await studioState())).toBe(false), { brand: { ...TEST_BRAND, id: 'state-empty' } });
	});
});

describe('the name and the header picture', () => {
	/** A picture with tones and edges enough to carry a panel: stripes of changing grey. */
	function photo(): Buffer {
		const canvas = createCanvas(1200, 700);
		const context = canvas.getContext('2d');
		for (let x = 0; x < 1200; x += 20) {
			const grey = (x * 7) % 256;
			context.fillStyle = `rgb(${grey}, ${255 - grey}, ${(grey * 3) % 256})`;
			context.fillRect(x, 0, 20, 700);
		}
		return canvas.toBuffer('image/png');
	}

	const withPicture = (generated: boolean) => {
		const dir = mkdtempSync(path.join(tmpdir(), 'bbh-state-'));
		cpSync('fixtures/existing', dir, { recursive: true });
		const sources = JSON.parse(readFileSync(path.join(dir, 'sources.json'), 'utf8')) as Record<string, unknown>[];
		sources.push({
			...sources.find((source) => source.kind === 'text'),
			id: 'image-photo',
			kind: 'image',
			name: 'Shop front',
			...(generated ? { generated: true } : {}),
			extract: { summary: 'A photograph.', images: [{ file: 'photo.png', width: 1200, height: 700 }] }
		});
		writeFileSync(path.join(dir, 'sources.json'), JSON.stringify(sources));
		mkdirSync(path.join(dir, 'sources', 'image-photo'), { recursive: true });
		writeFileSync(path.join(dir, 'sources', 'image-photo', 'photo.png'), photo());
		return dir;
	};

	it('names the brand as typed at /new until the draft has a name, and has no picture for material without one', async () => {
		const dir = mkdtempSync(path.join(tmpdir(), 'bbh-state-'));
		cpSync('fixtures/existing', dir, { recursive: true });
		await inBrand(
			dir,
			async () => {
				const before = await studioState();
				expect(before.name).toBe('Test');
				expect(before.picture).toBeNull();
				await saveDraft(newDraft('Lumen & Rye', '', '', 'existing'));
				expect((await studioState()).name).toBe('Lumen & Rye');
			},
			{ brand: { ...TEST_BRAND, id: 'state-name' } }
		);
	});

	it("carries one of the brand's own pictures before adoption and after the look is decided", async () => {
		await inBrand(
			withPicture(false),
			async () => {
				expect((await studioState()).picture).toBe('/sources/image-photo/photo.png');
				const { fonts, colors, roundness, surface, motion } = finished.chosen;
				await saveDraft({ ...newDraft('Lumen & Rye', '', '', 'existing'), chosen: { fonts, colors, roundness, surface, motion } });
				const after = await studioState();
				expect('preview' in after).toBe(false);
				expect(after.picture).toBe('/sources/image-photo/photo.png');
			},
			{ brand: { ...TEST_BRAND, id: 'state-picture' } }
		);
	});

	it('never takes a generated picture', async () => {
		await inBrand(withPicture(true), async () => expect((await studioState()).picture).toBeNull(), {
			brand: { ...TEST_BRAND, id: 'state-generated' }
		});
	});
});
