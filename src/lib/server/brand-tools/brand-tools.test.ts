// The brand builder's tools against a real store: two callers at the same moment keep both their
// changes, the typefaces of an existing brand can be set by name, a change there marks nothing
// for a second look, and the export list makes every address in a description whole.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { enterBrand } from '#lib/server/brands/test-support.ts';
import { PRESETS } from '#lib/presets.ts';

const data = vi.hoisted(() => ({ dir: '' }));
vi.mock('$app/env/private', () => {
	data.dir = mkdtempSync(path.join(tmpdir(), 'bbh-brand-tools-'));
	return { DATA_DIR: data.dir };
});

const { brandTools } = await import('./index.ts');
const { addressed } = await import('./export.ts');
const { newDraft, saveDraft } = await import('../draft.ts');

enterBrand(data.dir);
afterAll(() => rmSync(data.dir, { recursive: true, force: true }));

const tool = (name: string) => brandTools.find((entry) => entry.name === name)!;
const stored = () => JSON.parse(readFileSync(path.join(data.dir, 'draft.json'), 'utf8'));

describe('two callers at once', () => {
	it('keeps both strategy sections written at the same moment', async () => {
		await saveDraft(newDraft('Probe', 'An idea.', ''));
		const set = tool('set_strategy');
		for (let round = 0; round < 5; round++) {
			await Promise.all([
				set.run!({ vision: `Vision ${round}.` }, { origin: '' }),
				set.run!({ mission: `Mission ${round}.` }, { origin: '' }),
				set.run!({ purpose: `Purpose ${round}.` }, { origin: '' })
			]);
			const { strategy } = stored();
			expect(strategy).toMatchObject({ vision: `Vision ${round}.`, mission: `Mission ${round}.`, purpose: `Purpose ${round}.` });
		}
	});

	it('refuses a bad call without writing anything', async () => {
		const before = readFileSync(path.join(data.dir, 'draft.json'), 'utf8');
		await expect(tool('set_strategy').run!({}, { origin: '' })).rejects.toThrow(/Nothing to record/);
		await expect(tool('choose').run!({ step: 'fonts', label: 'A' }, { origin: '' })).rejects.toThrow(/Nothing is proposed for fonts/);
		expect(readFileSync(path.join(data.dir, 'draft.json'), 'utf8')).toBe(before);
	});
});

describe('set_fonts and an existing brand', () => {
	const preset = () => JSON.parse(JSON.stringify(PRESETS.fonts[0]));
	async function existing() {
		const draft = newDraft('Telli', 'Phone assistants.', '', 'existing');
		draft.chosen.fonts = { ...preset(), id: 'captured' };
		draft.chosen.colors = { recipe: { anchor: '#000' } } as never;
		draft.chosen.roundness = PRESETS.roundness[0];
		await saveDraft(draft);
		mkdirSync(path.join(data.dir, 'sources', 's1', 'fonts'), { recursive: true });
		writeFileSync(path.join(data.dir, 'sources', 's1', 'fonts', 'tiempos.woff2'), 'x');
		writeFileSync(
			path.join(data.dir, 'sources.json'),
			JSON.stringify([
				{ id: 's1', kind: 'website', name: 'telli.com', addedAt: '', status: 'read', extract: { fonts: [{ family: 'TiemposHeadline-Medium', weights: [500], where: 'home', file: 'fonts/tiempos.woff2', role: 'heading' }] } }
			])
		);
	}
	const set = () => tool('set_fonts');

	it('takes a face from the brand\'s own files and one from Google Fonts, as the person\'s', async () => {
		await existing();
		const reply = await set().run!({ heading: 'Tiempos Headline', body: 'DM Sans' }, { origin: '' });
		expect(reply.text).toContain("heading: Tiempos Headline (the brand's own font files, weights 500)");
		expect(reply.text).toContain('body: DM Sans (Google Fonts');
		const { chosen, origins } = stored();
		expect(chosen.fonts.heading).toMatchObject({ family: 'Tiempos Headline', source: 'files', files: [{ url: '/sources/s1/fonts/tiempos.woff2', weight: '500' }] });
		expect(chosen.fonts.body).toMatchObject({ family: 'DM Sans', source: 'google' });
		expect(chosen.fonts.mono.family).toBe(PRESETS.fonts[0].mono.family);
		expect(origins.fonts.from).toBe('person');
	});

	it('refuses a face that cannot be loaded, naming those that can', async () => {
		await existing();
		await expect(set().run!({ heading: 'Diatype Secret' }, { origin: '' })).rejects.toThrow(/cannot be loaded.*Tiempos Headline/);
		await expect(set().run!({}, { origin: '' })).rejects.toThrow(/Name at least one face/);
	});

	it('refuses a fresh brand, whose faces come from the set', async () => {
		await saveDraft(newDraft('Halde', 'An idea.', ''));
		await expect(set().run!({ heading: 'DM Sans', body: 'DM Sans' }, { origin: '' })).rejects.toThrow(/propose_fonts/);
	});

	it('does not mark later steps of an existing brand when one is decided again', async () => {
		await existing();
		const draft = stored();
		draft.options.fonts = [0, 1, 2].map((index) => ({ label: 'ABC'[index], title: 't', reason: 'r', value: PRESETS.fonts[index] }));
		writeFileSync(path.join(data.dir, 'draft.json'), JSON.stringify(draft));
		await tool('choose').run!({ step: 'fonts', label: 'B' }, { origin: '' });
		expect(stored().stale).toEqual([]);
		const fresh = { ...stored(), path: 'fresh' };
		fresh.options.fonts = draft.options.fonts;
		writeFileSync(path.join(data.dir, 'draft.json'), JSON.stringify(fresh));
		await tool('choose').run!({ step: 'fonts', label: 'C' }, { origin: '' });
		expect(stored().stale).toEqual(['colors', 'roundness']);
	});
});

describe('exportLines', () => {
	const entry = (file: string, extra: Record<string, string> = {}) => ({ file, title: file, what: 'The thing.', group: 'components' as const, href: `/brand/export/${file}`, ...extra });
	it('lists a folder of many files on one line and leaves out plain downloads', async () => {
		const { exportLines } = await import('./export.ts');
		const lines = exportLines(
			[
				entry('r/registry.json', { install: 'npx shadcn@latest add {url}' }),
				...['a', 'b', 'c', 'd'].map((name) => entry(`r/${name}.json`)),
				entry('brand.css', { install: 'curl -fsSLO {url}' }),
				entry('x/one.json'),
				entry('x/two.json')
			],
			'http://x.test'
		);
		expect(lines).toEqual([
			'Components:',
			'- r/registry.json (the thing): http://x.test/b/test/brand/export/r/registry.json',
			'  Install: npx shadcn@latest add http://x.test/b/test/brand/export/r/registry.json',
			'- r/ (4 files, each at http://x.test/b/test/brand/export/r/<name>): a.json, b.json, c.json, d.json',
			'- brand.css (the thing): http://x.test/b/test/brand/export/brand.css',
			'- x/one.json (the thing): http://x.test/b/test/brand/export/x/one.json',
			'- x/two.json (the thing): http://x.test/b/test/brand/export/x/two.json'
		]);
	});
});

describe('addressed', () => {
	it('puts the brand and the origin before a bare path', () => {
		expect(addressed('the brand for language models. Also at /llms.txt', 'http://x.test')).toBe(
			'the brand for language models. Also at http://x.test/b/test/llms.txt'
		);
		expect(addressed('see (/kit/downloads) and /brand/export/theme.css', 'http://x.test')).toBe(
			'see (http://x.test/b/test/kit/downloads) and http://x.test/b/test/brand/export/theme.css'
		);
	});

	it('leaves words with slashes and full addresses alone', () => {
		for (const text of ['light/dark tokens', 'https://ui.shadcn.com/docs', 'Tailwind 3 and 4', 'a 1/2 inch'])
			expect(addressed(text, 'http://x.test')).toBe(text);
	});
});

describe('set_strategy on a captured strategy', () => {
	it('says when the uncertain reading is settled by what the person wrote', async () => {
		const draft = newDraft('Probe', 'An idea.', '', 'existing');
		draft.origins = { strategy: { from: 'captured', sources: ['s1'], confidence: 0.45, note: 'Stated in the material: purpose. Read between the lines, to confirm: audience.' } };
		await saveDraft(draft);
		const reply = await tool('set_strategy').run!({ audience: 'Neighbours in Prenzlauer Berg who care where their flour comes from.' }, { origin: '' });
		expect(reply.text).toContain('captured-unsure:strategy is resolved');
		const again = await tool('set_strategy').run!({ vision: 'Good bread is normal again.' }, { origin: '' });
		expect(again.text).not.toContain('resolved');
	});
});

describe('choose and where a decision came from', () => {
	it("keeps the sources of the brand's own option and makes it confirmed; a preset stays without origin", async () => {
		const draft = newDraft('Probe', 'An idea.', '', 'existing');
		const read = { from: 'captured' as const, sources: ['website-1'], confidence: 0.5, note: 'Cards 20 px on example.test.' };
		draft.options.roundness = [0, 1, 2].map((index, at) => ({
			label: 'ABC'[at] as 'A',
			title: 't',
			reason: 'r',
			value: PRESETS.roundness[index],
			...(at === 0 ? { origin: read } : {})
		}));
		await saveDraft(draft);
		await tool('choose').run!({ step: 'roundness', label: 'A' }, { origin: '' });
		expect(stored().origins.roundness).toEqual({ ...read, confidence: 1 });

		const again = stored();
		again.options.roundness = draft.options.roundness;
		writeFileSync(path.join(data.dir, 'draft.json'), JSON.stringify(again));
		await tool('choose').run!({ step: 'roundness', label: 'B' }, { origin: '' });
		expect(stored().origins.roundness).toBeUndefined();
	});
});

describe('after a change', () => {
	it('keep names a colour that is gone, a gone option and "you", and takes a rewrite', async () => {
		const draft = newDraft('Woolgather', 'Yarn.', '');
		draft.chosen.colors = { recipe: { anchor: '#3A5F3A' }, light: { primary: '#3a5f3a' }, dark: { primary: '#6f9a6f' } } as never;
		draft.chosen.imagery = { summary: 'Yarn printed in Hill bracken (#8C4A27).', attributes: ['wool', 'print', 'flat'] };
		draft.reasons = { imagery: { title: 'Print', reason: 'More self-assured than option A, and your customers will love it.' } };
		draft.stale = ['imagery'];
		await saveDraft(draft);
		const reply = await tool('keep').run!({ step: 'imagery' }, { origin: '' });
		expect(reply.text).toContain('#8C4A27 is not in the palette any more');
		expect(reply.text).toContain('compares with an option that is gone');
		expect(reply.text).toContain('as "you"');
		const fixed = await tool('keep').run!(
			{ step: 'imagery', reason: 'Prints carry the hand-made side of the brand.', summary: 'Yarn printed in moss green on undyed wool.' },
			{ origin: '' }
		);
		expect(fixed.text).toBe('Kept imagery as it is, with the reason and the summary rewritten.');
		expect(stored()).toMatchObject({
			stale: [],
			reasons: { imagery: { reason: 'Prints carry the hand-made side of the brand.' } },
			chosen: { imagery: { summary: 'Yarn printed in moss green on undyed wool.' } }
		});
	});

	it('marks sections the person wrote as theirs in the strategy origin', async () => {
		const { writtenBy } = await import('./strategy.ts');
		const origin = {
			from: 'captured' as const,
			sources: ['s1'],
			confidence: 0.45,
			note: 'Stated in the material: purpose and mission. Read between the lines, to confirm: audience. Not answered by the material: vision.'
		};
		const once = writtenBy(origin, ['audience', 'vision']);
		expect(once).toMatchObject({ from: 'captured', confidence: 0.7 });
		expect(once.note).toBe('Stated in the material: purpose and mission. Written with the person: audience and vision.');
		const all = writtenBy(once, ['purpose', 'mission']);
		expect(all).toMatchObject({ from: 'person', confidence: 1, note: 'Written with the person: audience, vision, purpose and mission.' });
	});

	it('records an option the person wrote as theirs when it is picked', async () => {
		await saveDraft(newDraft('Probe', 'An idea.', '', 'existing'));
		const options = ['A', 'B', 'C'].map((label, index) => ({
			label,
			id: PRESETS.roundness[index].id,
			reason: 'Fits.',
			...(label === 'B' ? { origin: 'person' } : {})
		}));
		await tool('propose_roundness').run!({ options }, { origin: '' });
		await tool('choose').run!({ step: 'roundness', label: 'B' }, { origin: '' });
		expect(stored().origins.roundness).toEqual({ from: 'person', sources: [], confidence: 1 });
		expect(tool('propose_voice').input_schema.properties.options).toMatchObject({ items: { properties: { origin: { enum: ['person'] } } } });
	});

	it('propose_colors names a missing field and says when the competitors are unknown', async () => {
		const draft = newDraft('Probe', 'An idea.', '', 'existing');
		draft.strategy.competitors = [{ name: 'Toast', colors: 'unknown', note: '' }];
		await saveDraft(draft);
		const option = (label: string, distance: string, anchor: string) => ({ label, title: 'T', reason: 'R', anchor, harmony: 'analogous', neutral: 'warm', distance });
		const three = [option('A', 'close', '#2F6FED'), option('B', 'between', '#E8B400'), option('C', 'apart', '#C2185B')];
		const { neutral: _, ...without } = three[0];
		await expect(tool('propose_colors').run!({ options: [without, three[1], three[2]] }, { origin: '' })).rejects.toThrow(
			'Option A: the field neutral is missing: give one of warm, neutral, cool.'
		);
		const reply = await tool('propose_colors').run!({ options: three }, { origin: '' });
		expect(reply.text).toContain("The competitors' colours are unknown, so whether an option is close to the category or apart from it cannot be checked.");
	});
});

describe('answers about what is decided', () => {
	it('dismiss_options sets aside options of a decided step only', async () => {
		const draft = newDraft('Probe', 'An idea.', '', 'existing');
		draft.chosen.roundness = PRESETS.roundness[1];
		draft.options.roundness = [0, 2, 3].map((index, at) => ({ label: 'ABC'[at] as 'A', title: 't', reason: 'r', value: PRESETS.roundness[index] }));
		await saveDraft(draft);
		expect((await tool('dismiss_options').run!({ step: 'roundness' }, { origin: '' })).text).toBe('Set aside 3 options for roundness; the decision stays as it is.');
		expect(stored().options.roundness).toBeUndefined();
		expect(stored().chosen.roundness.id).toBe(PRESETS.roundness[1].id);
		await expect(tool('dismiss_options').run!({ step: 'voice' }, { origin: '' })).rejects.toThrow(/not decided yet/);
	});

	it('set_colors records lead, accents, merges and the mode without touching the tokens', async () => {
		const draft = newDraft('Probe', 'An idea.', '', 'existing');
		draft.chosen.colors = { recipe: { anchor: '#B4472B' }, light: { primary: '#b4472b' }, dark: { primary: '#d0603f' }, checks: [], adjusted: [] } as never;
		await saveDraft(draft);
		const reply = await tool('set_colors').run!(
			{ lead: 'b4472b', accents: ['#5E6B3A', '#C9892B'], merge: [{ from: '#B94A2E', into: '#B4472B' }], own_mode: 'dark' },
			{ origin: '' }
		);
		expect(reply.text).toBe('Recorded as the person said: #B4472B leads; accents: #5E6B3A, #C9892B; #B94A2E is #B4472B; pages open in dark mode.');
		const { colors } = stored().chosen;
		expect(colors).toMatchObject({ ownMode: 'dark', light: { primary: '#b4472b' }, roles: { lead: '#B4472B', accents: ['#5E6B3A', '#C9892B'], merged: [{ from: '#B94A2E', into: '#B4472B' }] } });
		const other = await tool('set_colors').run!({ lead: '#5E6B3A' }, { origin: '' });
		expect(other.text).toContain("The theme's brand colour is #B4472B, not #5E6B3A");
		await expect(tool('set_colors').run!({ lead: 'red' }, { origin: '' })).rejects.toThrow('lead must be a hex colour');
	});
});
