import { describe, expect, it } from 'vitest';
import type { Draft, FontSystem } from '#lib/brand.ts';
import { GATES, SIGN_OFF_MISSING, type Gate } from '#lib/gates.ts';
import type { StudioState } from '#lib/studio.ts';
import { DEFAULT_LOOK, fontFaceCss, fontsHref } from '#lib/theme.ts';
import {
	bodyVars,
	entryView,
	gateEntries,
	gateOfView,
	gateSummary,
	looseViews,
	monogram,
	noticeLine,
	serverName,
	stillNeeded,
	viewStatus,
	viewsOf,
	type GateEntry
} from './frame.ts';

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
	it('gives each gate one view: the decisions their own, the assets the review, the sign-off the finish', () => {
		expect(GATES.map((gate, i) => viewsOf(gate, i === GATES.length - 1))).toEqual([
			['collect'],
			['strategy'],
			['values'],
			['fonts'],
			['colors'],
			['roundness'],
			['surface'],
			['motion'],
			['voice'],
			['imagery'],
			['logo'],
			['review'],
			['finish']
		]);
	});

	it('follows other lists of gates', () => {
		const gate = (id: string, needs: Gate['needs']): Gate => ({ id, title: id, note: '', needs });
		expect(viewsOf(gate('look', [{ kind: 'steps', steps: ['fonts', 'colors'] }]))).toEqual(['fonts', 'colors']);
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
		expect(gateOfView(entries, 'colors')?.gate.id).toBe('colors');
		expect(gateOfView(entries, 'review')?.gate.id).toBe('assets');
		expect(gateOfView(entries, 'finish')?.gate.id).toBe('signoff');
	});
	it('lists no loose views for the gates of today', () => {
		expect(looseViews(entries)).toEqual([]);
	});
});

describe('gateSummary', () => {
	const entry = (patch: Partial<GateEntry>): GateEntry => ({
		gate: GATES[3],
		reached: true,
		passed: false,
		missing: [],
		index: 3,
		views: ['fonts'],
		current: true,
		...patch
	});
	it('says in a word where a gate stands', () => {
		expect(gateSummary(entry({ passed: true }), [], true)).toBe('Passed');
		expect(gateSummary(entry({ reached: false, current: false }), [], true)).toBe('Done, waits');
		expect(gateSummary(entry({ reached: false, current: false, missing: ['not decided: fonts'] }), [], true)).toBe('Later');
		expect(gateSummary(entry({ missing: ['not decided: fonts', 'fonts: fonts is not decided'] }), [], true)).toBe('To do');
		expect(gateSummary(entry({ missing: ['fonts: a', 'fonts: b'] }), [], true)).toBe('2 to settle');
		expect(gateSummary(entry({ missing: [SIGN_OFF_MISSING] }), [], true)).toBe('Ready to sign off');
		expect(gateSummary(entry({ index: 0 }), [], false)).toBe('Start here');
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
		const colors = gateEntries(s).find((entry) => entry.gate.id === 'colors')!;
		expect(entryView(s, colors)).toBe('colors');
	});

	it('says in the finish whether the sign-off can be given', () => {
		const passed = (id: string) => ({ gate: GATES.find((gate) => gate.id === id)!, reached: true, passed: true, missing: [] });
		const ready = GATES.map((gate) => (gate.id === 'signoff' ? { ...passed('signoff'), passed: false, missing: [SIGN_OFF_MISSING] } : passed(gate.id)));
		expect(viewStatus(state({ draft: draft(), gates: ready }), 'finish')).toEqual({ tone: 'next', text: 'ready to sign off' });
		const signed = GATES.map((gate) => passed(gate.id));
		const published = draft({ published: { at: '2026-11-01T00:00:00.000Z' } });
		expect(viewStatus(state({ draft: published, gates: signed }), 'finish')).toEqual({ tone: 'done', text: 'signed off' });
		expect(viewStatus(state({ draft: published, gates: ready.map((g) => ({ ...g, passed: false, missing: ['colors: x'] })) }), 'finish').text).toBe(
			'changed since'
		);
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

describe('stillNeeded', () => {
	const entry = (gate: Gate, missing: string[]): GateEntry => ({ gate, reached: true, passed: false, missing, index: 0, views: [], current: true });
	const signoff = GATES.find((gate) => gate.needs.some((need) => need.kind === 'signoff'))!;
	const colour = GATES.find((gate) => gate.id === 'colors')!;

	it('counts the blockers of earlier gates under the sign-off instead of listing them', () => {
		const missing = ['colors: Text fails contrast', 'logo: No logo', 'voice: Not decided', SIGN_OFF_MISSING];
		expect(stillNeeded(entry(signoff, missing))).toEqual({ lines: [SIGN_OFF_MISSING], elsewhere: 3 });
		expect(stillNeeded(entry(signoff, [SIGN_OFF_MISSING]))).toEqual({ lines: [SIGN_OFF_MISSING], elsewhere: 0 });
	});

	it('lists a gate of its own area in full', () => {
		const missing = ['not decided: colors', 'colors: Text fails contrast'];
		expect(stillNeeded(entry(colour, missing))).toEqual({ lines: missing, elsewhere: 0 });
	});
});
