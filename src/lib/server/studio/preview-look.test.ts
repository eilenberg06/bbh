// The provisional look read from a brand's material before adoption (`preview-look.ts`): what the
// bakery's read sources give, that nothing is written, and that an unreadable palette is repaired.
import { cpSync, mkdtempSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { formatHex, parse } from 'culori';
import { describe, expect, it, vi } from 'vitest';
import type { Draft } from '#lib/brand.ts';
import { CAPTURE_ID, EXISTING, LOGO_ID, WEBSITE_ID } from '#lib/existing-fixture.ts';
import { lookSoFar } from '#lib/look-so-far.ts';
import { FONT_SYSTEMS } from '#lib/presets.ts';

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
const { newDraft } = await import('../draft.ts');
const { listSources } = await import('../intake/sources.ts');
const { derivePalette, seenPalette } = await import('../palette.ts');
const { previewLook, wearable } = await import('./preview-look.ts');

const shown = (token: string) => formatHex(parse(token))!.toUpperCase();

/** A copy of the bakery's read sources, as a brand folder of its own. */
const copy = () => {
	const dir = mkdtempSync(path.join(tmpdir(), 'bbh-preview-'));
	cpSync(EXISTING, dir, { recursive: true });
	return dir;
};

/** Each test is a brand of its own, so one's kept preview is never another's. */
let brands = 0;
const asBrand = <T>(dir: string, fn: () => T) => inBrand(dir, fn, { brand: { ...TEST_BRAND, id: `preview-${++brands}` } });

/** Every file under a folder with its size and the time it last changed. */
const listing = (dir: string): string[] =>
	readdirSync(dir, { recursive: true, withFileTypes: true })
		.map((entry) => {
			const at = path.join(entry.parentPath, entry.name);
			return `${path.relative(dir, at)} ${entry.isFile() ? `${statSync(at).size} ${statSync(at).mtimeMs}` : 'folder'}`;
		})
		.sort();

describe('previewLook', () => {
	it('gives the bakery its colours, faces, corners and logo before anything is adopted, and writes nothing', async () => {
		const dir = copy();
		await asBrand(dir, async () => {
			const before = listing(dir);
			const sources = await listSources();
			const preview = await previewLook(null, sources);
			expect(preview).toBeDefined();
			const { look, mode, logo, picture } = preview!;
			expect(shown(look.colors!.light.primary)).toBe('#B4472B');
			expect(shown(look.colors!.light.background)).toBe('#F6EFE4');
			expect(look.colors!.checks.every((check) => check.pass)).toBe(true);
			expect(look.fonts!.heading.family).toBe('Fraunces');
			expect(look.fonts!.body.family).toBe('DM Sans');
			expect(look.roundness!.buttonRadius).toBe('9999px');
			expect(look.surface!.id).toBe('captured');
			expect(look.motion!.duration).toBe('220ms');
			expect(mode).toBe('light');
			// The uploaded logo comes before the website's, as it does at adoption; the address has no brand prefix.
			expect(logo).toBe(`/sources/${LOGO_ID}/logo.svg`);
			// The bakery's material holds no picture large enough to carry a panel.
			expect(picture).toBeNull();
			// Asked again for the same material, the same reading is handed back.
			expect(await previewLook(null, sources)).toBe(preview);
			expect(listing(dir)).toEqual(before);
		});
	});

	it('takes the website\'s own logo when none was uploaded', async () => {
		const dir = copy();
		await asBrand(dir, async () => {
			const sources = (await listSources()).filter((source) => source.kind !== 'logo');
			writeFileSync(path.join(dir, 'sources.json'), JSON.stringify(sources));
			expect((await previewLook(null, await listSources()))?.logo).toBe(`/sources/${WEBSITE_ID}/logos/logo-1.svg`);
		});
	});

	it('wears the repaired palette when the brand\'s own text does not read', async () => {
		const dir = copy();
		// The bakery with its dark brown text turned into a pale one: on its cream page that fails.
		for (const file of ['sources.json', `captures/${CAPTURE_ID}/brand.json`])
			writeFileSync(path.join(dir, file), readFileSync(path.join(dir, file), 'utf8').replaceAll('#2B211B', '#C9BDB0'));
		await asBrand(dir, async () => {
			const preview = await previewLook(null, await listSources());
			expect(preview?.look.colors).toBeDefined();
			expect(preview!.look.colors!.checks.filter((check) => !check.pass)).toEqual([]);
			expect(shown(preview!.look.colors!.light.primary)).toBe('#B4472B');
		});
	});

	it('is nothing without sources, and nothing while none is read', async () => {
		const empty = mkdtempSync(path.join(tmpdir(), 'bbh-preview-'));
		await asBrand(empty, async () => expect(await previewLook(null, [])).toBeUndefined());
		const dir = copy();
		await asBrand(dir, async () => {
			const waiting = (await listSources()).map((source) => ({ ...source, status: 'failed' as const }));
			writeFileSync(path.join(dir, 'sources.json'), JSON.stringify(waiting));
			expect(await previewLook(null, await listSources())).toBeUndefined();
		});
	});

	it('reads again when the sources change', async () => {
		const dir = copy();
		await asBrand(dir, async () => {
			const first = await previewLook(null, await listSources());
			writeFileSync(path.join(dir, 'sources.json'), JSON.stringify((await listSources()).filter((source) => source.kind !== 'logo')));
			const second = await previewLook(null, await listSources());
			expect(second).not.toBe(first);
			expect(second?.logo).not.toBe(first?.logo);
		});
	});

	it('still reads every part when steps are decided: the decision wins where the look is put together', async () => {
		const dir = copy();
		await asBrand(dir, async () => {
			const before = listing(dir);
			const draft: Draft = { ...newDraft('Lumen & Rye', '', '', 'existing'), chosen: { fonts: FONT_SYSTEMS[3], colors: derivePalette({ anchor: '#1D4ED8', harmony: 'monochrome', neutral: 'cool', distance: 'between' }) } };
			const preview = await previewLook(draft, await listSources());
			expect(shown(preview!.look.colors!.light.primary)).toBe('#B4472B');
			const look = lookSoFar(draft, preview!.look);
			expect(look.colors).toBe(draft.chosen.colors);
			expect(look.fonts).toBe(FONT_SYSTEMS[3]);
			expect(look.roundness).toBe(preview!.look.roundness);
			expect(listing(dir)).toEqual(before);
		});
	});
});

describe('wearable', () => {
	const recipe = { anchor: '#B4472B', harmony: 'analogous' as const, neutral: 'warm' as const, distance: 'between' as const };
	const seen = { background: '#F6EFE4', foreground: '#C9BDB0' };
	const reading = (alternatives: { title: string; value: ReturnType<typeof seenPalette> }[]) => ({
		area: 'colors' as const,
		value: seenPalette(recipe, seen),
		title: 'As seen',
		reason: '',
		origin: { from: 'captured' as const, sources: [], confidence: 0.9 },
		alternatives: alternatives.map((alternative) => ({ ...alternative, reason: '' }))
	});

	it('keeps a palette whose pairs all read', () => {
		const fine = { ...reading([]), value: derivePalette(recipe) };
		expect(wearable(fine)).toBe(fine.value);
	});

	it('takes the version repaired for contrast, wherever it stands among the alternatives', () => {
		const repaired = seenPalette(recipe, seen, { repair: true });
		const failing = reading([{ title: 'Computed from #B4472B', value: derivePalette(recipe) }, { title: 'Repaired for contrast', value: repaired }]);
		expect(failing.value.checks.some((check) => !check.pass)).toBe(true);
		expect(wearable(failing)).toBe(repaired);
	});

	it('keeps the reading when nothing reads better', () => {
		const failing = reading([]);
		expect(wearable(failing)).toBe(failing.value);
	});
});
