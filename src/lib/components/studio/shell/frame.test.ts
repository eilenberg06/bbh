import { describe, expect, it } from 'vitest';
import type { Draft, FontSystem } from '#lib/brand.ts';
import { GATES, type Gate } from '#lib/gates.ts';
import type { StudioState } from '#lib/studio.ts';
import { DEFAULT_LOOK, fontFaceCss, fontsHref } from '#lib/theme.ts';
import { bodyVars, entryView, gateEntries, gateOfView, looseViews, monogram, noticeLine, serverName, viewStatus, viewsOf } from './frame.ts';

const draft = (patch: Partial<Draft> = {}): Draft => ({
	name: 'Lumen & Rye',
	idea: 'A bakery.',
	material: '',
	createdAt: '2026-11-01T00:00:00.000Z',
	strategy: {},
	candidates: [],
	options: {},
	chosen: {},
	reasons: {},
	stale: [],
	...patch
});

const state = (patch: Partial<StudioState> = {}): StudioState => ({
	draft: null,
	sources: [],
	findings: [],
	gates: [],
	completeness: 0,
	next: 'start',
	guide: '',
	board: { ideas: [], logos: [] },
	logo: null,
	agent: false,
	...patch
});

describe('viewsOf', () => {
	it('reads the views from what each placeholder gate needs', () => {
		expect(GATES.map((gate, i) => viewsOf(gate, i === GATES.length - 1))).toEqual([
			['collect'],
			['strategy', 'values'],
			['fonts', 'colors', 'roundness', 'surface', 'motion'],
			['voice', 'imagery', 'logo'],
			['review', 'finish']
		]);
	});

	it('follows a longer list of one gate per step', () => {
		const gate = (id: string, needs: Gate['needs']): Gate => ({ id, title: id, note: '', needs });
		expect(viewsOf(gate('fonts', [{ kind: 'steps', steps: ['fonts'] }, { kind: 'audit', areas: ['fonts'], atLeast: 'blocker' }]))).toEqual(['fonts']);
		expect(viewsOf(gate('audit', [{ kind: 'audit', atLeast: 'should' }]), true)).toEqual(['review', 'finish']);
	});
});

describe('gateEntries', () => {
	it('shows the gates before a brand is started, the first reached', () => {
		const entries = gateEntries(state());
		expect(entries).toHaveLength(GATES.length);
		expect(entries[0]).toMatchObject({ reached: true, passed: false, current: true });
		expect(entries.slice(1).every((entry) => !entry.reached && !entry.current)).toBe(true);
	});

	it('marks the first gate not passed as current, for any number of gates', () => {
		const gates = Array.from({ length: 12 }, (_, i) => ({
			gate: { id: `g${i}`, title: `Gate ${i}`, note: '', needs: [{ kind: 'logo' as const }] },
			reached: i <= 4,
			passed: i < 4,
			missing: i < 4 ? [] : ['no final logo is chosen']
		}));
		const entries = gateEntries(state({ draft: draft(), gates }));
		expect(entries.filter((entry) => entry.current).map((entry) => entry.index)).toEqual([4]);
		expect(entries.at(-1)?.views).toEqual(['logo', 'finish']);
	});
});

describe('where a view belongs', () => {
	const entries = gateEntries(state());
	it('finds the gate of a view', () => {
		expect(gateOfView(entries, 'colors')?.gate.id).toBe('look');
		expect(gateOfView(entries, 'finish')?.gate.id).toBe('complete');
	});
	it('lists no loose views for the placeholder gates', () => {
		expect(looseViews(entries)).toEqual([]);
	});
});

describe('viewStatus', () => {
	it('says what waits in a step', () => {
		const s = state({
			draft: draft({
				options: { fonts: [] },
				chosen: { roundness: { id: 'captured', title: 'As measured', note: '', radius: '20px' } },
				origins: { roundness: { from: 'captured', sources: ['s1'], confidence: 0.9 } },
				stale: ['surface'],
				candidates: [{ value: 'Patience', meaning: '', keywords: [] }]
			})
		});
		expect(viewStatus(s, 'roundness')).toEqual({ tone: 'done', text: 'captured' });
		expect(viewStatus(s, 'surface').text).toBe('second look');
		expect(viewStatus(s, 'values')).toEqual({ tone: 'open', text: '1 candidate' });
		expect(viewStatus(s, 'strategy')).toEqual({ tone: 'next', text: '7 of 7 open' });
	});

	it('picks the first view of a gate that is not done', () => {
		const s = state({ draft: draft({ chosen: { fonts: DEFAULT_LOOK.fonts } }) });
		const look = gateEntries(s).find((entry) => entry.gate.id === 'look')!;
		expect(entryView(s, look)).toBe('colors');
	});

	it('says nothing is there before the start', () => {
		expect(viewStatus(state(), 'collect')).toEqual({ tone: 'open', text: 'nothing yet' });
		expect(viewStatus(state(), 'fonts').tone).toBe('later');
	});
});

describe('fonts', () => {
	const files: FontSystem = {
		...DEFAULT_LOOK.fonts,
		heading: {
			family: 'Lumen Display',
			weights: [600],
			fallback: 'serif',
			source: 'files',
			files: [
				{ url: '/sources/s1/display.woff2', weight: '600', style: 'normal' },
				{ url: 'javascript:alert(1)', weight: '400', style: 'normal' },
				{ url: '//elsewhere.example/x.woff2', weight: '400', style: 'normal' }
			]
		},
		body: { family: 'Helvetica', weights: [400], fallback: 'sans-serif', source: 'system' }
	};
	const look = { ...DEFAULT_LOOK, fonts: files };

	it('asks Google only for the faces it serves', () => {
		const href = fontsHref([look]);
		expect(href).toContain(`family=${DEFAULT_LOOK.fonts.mono.family.replaceAll(' ', '+')}`);
		expect(href).not.toContain('Lumen');
		expect(href).not.toContain('Helvetica');
	});

	it('gives no stylesheet when no face is on Google', () => {
		const own = { ...look, fonts: { ...files, mono: { ...files.body, family: 'Menlo' } } };
		expect(fontsHref([own])).toBe('');
	});

	it('writes rules only for files on this server or over HTTPS', () => {
		const css = fontFaceCss([look]);
		expect(css).toContain('url("/sources/s1/display.woff2")');
		expect(css.match(/@font-face/g)).toHaveLength(1);
		expect(css).not.toContain('javascript');
		expect(css).not.toContain('elsewhere');
	});
});

describe('small helpers', () => {
	it('keeps the first paragraph of a reply without the Next line', () => {
		expect(noticeLine('Chose B for fonts.\nNext: propose colours.\n\nPreview: x')).toBe('Chose B for fonts.');
	});
	it('makes a mark and a server name from the brand name', () => {
		expect(monogram('  lumen & Rye')).toBe('L');
		expect(monogram(undefined)).toBe('');
		expect(serverName(draft())).toBe('lumen-rye');
		expect(serverName(null)).toBe('brand');
	});
	it('gives body variables with a shadow that keeps the focus ring', () => {
		const flat = { ...DEFAULT_LOOK, surface: { ...DEFAULT_LOOK.surface, shadow: { sm: 'none', md: 'none', lg: 'none' } } };
		expect(bodyVars(flat, 'dark')['--shadow-sm']).toBe('0 0 #0000');
		expect(bodyVars(flat, 'dark')['--background']).toBe(DEFAULT_LOOK.colors.dark.background);
	});
});
