// The built brand as a Claude Design design system: the reshaped brand, and the whole export of
// the finished fresh brand (Halde) into a data folder of its own, with Google Fonts stood in for.
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { enterBrand } from '#lib/server/brands/test-support.ts';
import type { Finding } from '#lib/audit.ts';
import type { Draft } from '#lib/brand.ts';

const data = vi.hoisted(() => ({ dir: '' }));
vi.mock('$app/env/private', () => {
	data.dir = mkdtempSync(path.join(tmpdir(), 'bbh-claude-design-'));
	return { DATA_DIR: data.dir };
});

const { coverAccent, designBrand, designSystemId, exportBrandDesignSystem, latinFiles, questionsOf } = await import('./from-draft.ts');
const { brandJson } = await import('../export.ts');

enterBrand(data.dir);

afterAll(() => {
	vi.unstubAllGlobals();
	rmSync(data.dir, { recursive: true, force: true });
});

const ORIGIN = 'http://brand.test';
const fresh = () => JSON.parse(readFileSync('fixtures/fresh/draft.json', 'utf8')) as Draft;

const finding = (id: string, accepted = false): Finding => ({
	id,
	rule: id,
	area: 'logo',
	kind: 'wrong',
	severity: 'should',
	title: `Finding ${id}`,
	detail: 'What was seen.',
	fix: 'Call a tool.',
	alternatives: [{ label: 'A', title: 'A way out', note: '' }],
	accepted
});

describe('the folder id', () => {
	it('is stable for a brand, valid for the run folder, and new for a brand started again', () => {
		const draft = fresh();
		expect(designSystemId(draft)).toBe(designSystemId(fresh()));
		expect(designSystemId(draft)).toMatch(/^brand-halde-[0-9a-f]{8}$/);
		expect(designSystemId({ ...draft, createdAt: '2027-01-01T00:00:00.000Z' })).not.toBe(designSystemId(draft));
		expect(designSystemId({ ...draft, name: 'Ünter & Co.' })).toMatch(/^brand-[a-z0-9-]+-[0-9a-f]{8}$/);
	});
});

describe('the Google faces', () => {
	it('keeps the Latin files, one per file with the weights it covers', () => {
		const css = [400, 700]
			.map(
				(w) =>
					`/* latin-ext */\n@font-face {\n  font-family: 'Figtree';\n  font-style: normal;\n  font-weight: ${w};\n  src: url(https://fonts.gstatic.com/s/figtree/ext.woff2) format('woff2');\n}\n/* latin */\n@font-face {\n  font-family: 'Figtree';\n  font-style: normal;\n  font-weight: ${w};\n  src: url(https://fonts.gstatic.com/s/figtree/latin.woff2) format('woff2');\n}`
			)
			.join('\n');
		expect(latinFiles(css)).toEqual([{ family: 'Figtree', url: 'https://fonts.gstatic.com/s/figtree/latin.woff2', style: 'normal', weight: '400 700' }]);
	});
});

describe('the reshaped brand', () => {
	const draft = fresh();
	const { brand, curation } = designBrand(brandJson(draft, ORIGIN), draft, [finding('a'), finding('b', true)], []);

	it('names the colour roles as the exporter names its semantic tokens, and says what each is for', () => {
		const roles = brand.colors.map((c) => c.role);
		expect(roles).toEqual(expect.arrayContaining(['background', 'text', 'primary', 'surface', 'muted text']));
		expect(curation.palette).toBe('all');
		const primary = brand.colors.find((c) => c.role === 'primary')!;
		expect(curation.usage![primary.id]).toMatch(/action colour.*--primary.*dark theme.*Worked out for this brand/);
		expect(curation.usage![primary.id]).not.toMatch(/live site/);
	});

	it('makes the heading face the display face and gives the theme its spacing', () => {
		expect(brand.typography.families.find((f) => f.role === 'display')?.value.family).toBe(draft.chosen.fonts!.heading.family);
		expect(brand.shape.spacing.map((s) => s.value.px)).toEqual([4, 8, 12, 16, 24, 32, 48, 64]);
	});

	it('leaves out the shadows of a flat surface', () => {
		expect(draft.chosen.surface!.id).toBe('flat');
		expect(brand.shape.shadows).toEqual([]);
	});

	it('answers each decision with where it came from, and asks each open finding', () => {
		const decisions = brand.conflicts.filter((c) => c.id.startsWith('decision-'));
		expect(decisions.map((c) => c.id)).toEqual([
			'decision-strategy',
			'decision-values',
			'decision-fonts',
			'decision-colors',
			'decision-roundness',
			'decision-surface',
			'decision-motion',
			'decision-voice',
			'decision-imagery',
			'decision-logo'
		]);
		expect(decisions.find((c) => c.id === 'decision-fonts')!.question).toContain(`Why: ${draft.reasons.fonts!.reason}`);
		expect(curation.answers!['decision-fonts']).toBe('Proposed here and picked by the person.');
		expect(brand.conflicts.filter((c) => c.id.startsWith('finding-')).map((c) => c.id)).toEqual(['finding-a']);
		expect(curation.tagline).toBe(draft.chosen.voice!.samples.headline);
	});

	it('says where an adopted decision came from, how sure, and when it needs a second look', () => {
		const adopted = { ...fresh(), path: 'existing' as const, stale: ['colors' as const] };
		adopted.origins = { colors: { from: 'captured', sources: ['website-a'], confidence: 0.6, note: 'rust on buttons' } };
		const site = { id: 'website-a', kind: 'website' as const, name: 'lumenandrye.example', addedAt: '', status: 'read' as const };
		const { curation: c } = designBrand(brandJson(adopted, ORIGIN), adopted, [], [site]);
		expect(c.answers!['decision-colors']).toBe(
			"Adopted from the brand's material (lumenandrye.example), 60% sure, not yet confirmed by the person. Marked for a second look: an earlier decision changed after it."
		);
	});

	it('turns a finding into a question with its ways out', () => {
		expect(questionsOf([finding('logo-colors:13')])[0]).toMatchObject({
			id: 'finding-logo-colors-13',
			topic: 'logo',
			question: 'Finding logo-colors:13 (worth fixing). What was seen. Ways out: A. A way out.'
		});
	});
});

describe("the cover's accent", () => {
	it('is never the error red, but the brand colour furthest from the primary', () => {
		const tokens = [
			{ name: 'primary', value: '#1f6f54' },
			{ name: 'destructive', value: '#e30117' },
			{ name: 'chart-1', value: '#0d7556' },
			{ name: 'chart-2', value: '#48b8b9' },
			{ name: 'chart-4', value: '#71cbef' },
			{ name: 'on-primary', value: '{primary}' }
		];
		expect(coverAccent(tokens)).toBe('chart-4');
		expect(coverAccent(tokens.filter((t) => t.name !== 'chart-4'))).toBeUndefined();
	});
});

describe('the whole export of the fresh brand', async () => {
	cpSync('fixtures/fresh', data.dir, { recursive: true });
	const stylesheet = "/* latin */\n@font-face {\n  font-family: 'Figtree';\n  font-style: normal;\n  font-weight: 400;\n  src: url(https://fonts.gstatic.com/s/figtree/latin.woff2) format('woff2');\n}";
	vi.stubGlobal('fetch', async (url: string) =>
		url.startsWith('https://fonts.googleapis.com/') ? new Response(stylesheet) : url.endsWith('.woff2') ? new Response(new Uint8Array([1, 2, 3])) : new Response('', { status: 404 })
	);
	const { id, result, notes } = await exportBrandDesignSystem({ draft: fresh(), origin: ORIGIN, person: { by: 'the team', title: undefined } });
	const project = path.join(result.root, 'project');
	const read = (file: string) => readFileSync(path.join(project, file), 'utf8');

	it('writes the design system into the run folder the signed links serve', () => {
		expect(result.root).toBe(path.join(data.dir, 'captures', id, 'design-system'));
		for (const file of ['design-system.json', 'tokens.json', 'tokens.css', 'README.md', 'components/Cover/preview.html', 'components/Button/preview.html'])
			expect(existsSync(path.join(project, file)), file).toBe(true);
		expect(result.title).toBe('Halde');
	});

	it('carries the Google face it could fetch as a file, and says which it could not', () => {
		expect(JSON.parse(read('tokens.json')).type.fonts).toEqual([{ family: 'Figtree', file: 'fonts/figtree-400.woff2', weight: '400', style: 'normal' }]);
		expect(notes.join('\n')).not.toMatch(/Drop the \.woff2|curate_brand/);
	});

	it('has the light and the dark theme in tokens.json and tokens.css', () => {
		const tokens = JSON.parse(read('tokens.json'));
		expect(tokens.color.themes.map((t: { id: string }) => t.id)).toEqual(['light', 'dark']);
		expect(tokens.color.tokens.find((t: { name: string }) => t.name === 'primary').value).toEqual({ light: '#1f6f54', dark: expect.stringMatching(/^#/) });
		expect(read('tokens.css')).toContain('[data-theme="dark"]');
	});

	it('writes the brand book with the foundation, the decisions and the open questions', () => {
		const readme = read('README.md');
		expect(readme).toContain('## Brand foundation');
		expect(readme).toContain('- **Serviced.**');
		expect(readme).toContain('## Decisions');
		expect(readme).toContain('Fonts: Bricolage Grotesque for headings');
		expect(readme).toContain('## Open questions for the brand team');
		expect(readme).toContain('No shadows: separate surfaces with fills and borders.');
		expect(readme.indexOf('## Brand foundation')).toBeLessThan(readme.indexOf('## Content fundamentals'));
	});

	it('names the chosen logo after the brand, and says in the index what it was built from', () => {
		expect(result.uploads.map((u) => u.path)).toEqual(['project/assets/Logos/halde-logo.svg']);
		const index = JSON.parse(read('design-system.json'));
		expect(index.lastChange).toMatchObject({ by: 'the team', note: 'built for a fresh idea in the brand studio at brand.test/b/test/brand' });
	});
});
