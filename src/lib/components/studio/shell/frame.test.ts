import { describe, expect, it } from 'vitest';
import type { Draft, FontSystem } from '#lib/brand.ts';
import { GATES, SIGN_OFF_MISSING, STATUS_WORDS, gateStates, type Gate } from '#lib/gates.ts';
import type { StudioState } from '#lib/studio.ts';
import { DEFAULT_LOOK, fontFaceCss, fontsHref } from '#lib/theme.ts';
import {
	bodyVars,
	busyLine,
	darkGround,
	framePick,
	inkOfPixels,
	inkReads,
	logoFor,
	needLine,
	ownMode,
	staleOf,
	waitingOptions,
	elapsedText,
	entryView,
	gateEntries,
	gateOfView,
	gateSummary,
	looseViews,
	monogram,
	personError,
	todoOf,
	serverName,
	stillNeeded,
	viewStatus,
	viewsOf,
	type GateEntry
} from './frame.ts';
import type { Finding } from '#lib/audit.ts';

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
		expect(gateOfView(entries, 'finish')?.gate.id).toBe('signoff');
		// The assets gate is worked on in the review, but the review is the audit of every gate.
		expect(entries.find((entry) => entry.gate.id === 'assets')?.views).toEqual(['review']);
		expect(gateOfView(entries, 'review')).toBeUndefined();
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
		expect(gateSummary(entry({ passed: true }), [], true)).toBe(STATUS_WORDS.passed);
		expect(gateSummary(entry({ reached: false, current: false }), [], true)).toBe(STATUS_WORDS.ready);
		expect(gateSummary(entry({ reached: false, current: false, status: 'ready' }), [], true)).toBe(STATUS_WORDS.ready);
		expect(gateSummary(entry({ reached: false, current: false, missing: ['not decided: fonts'] }), [], true)).toBe(STATUS_WORDS.later);
		// The Assets gate asks the audit only: nothing of its own can be done before it is reached.
		expect(gateSummary(entry({ gate: GATES[11], reached: false, current: false }), [], true)).toBe(STATUS_WORDS.later);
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
	it('says a refusal in the person’s words: first sentence, no tools, ids or addresses', () => {
		expect(personError('Option D is not on the table for colors. Open: A, B, C.')).toBe('Option D is not on the table for Colour.');
		expect(personError('The brand needs a name. A working name is fine.')).toBe('The brand needs a name.');
		expect(personError('Nothing is proposed yet; propose three options with propose_colors.')).toBe('Nothing is proposed yet; propose three options.');
		expect(personError('Picture image-91bdb72f is gone (see http://localhost:5173/b/demo/x).')).toBe('Picture it is gone.');
		expect(personError(`${'a very long refusal '.repeat(30)}end.`).length).toBeLessThanOrEqual(201);
		// Plain text in, plain text out: markup stays characters (Svelte prints it as text).
		expect(personError('The name <b>x</b> */ is taken by another brand.')).toBe('The name <b>x</b> */ is taken by another brand.');
		expect(personError('Call export_brand first')).toBe('That did not work.');
		expect(personError('')).toBe('That did not work.');
	});
	it('takes what to do from the finding, without the instructions for a model', () => {
		const finding = { fix: 'Fill what the material answers and ask the person for the rest; record it with set_strategy.' } as never;
		expect(todoOf(finding)).toBe('Fill what the material answers and ask the person for the rest; record it.');
		expect(todoOf({ fix: 'Ask for a version for dark grounds. Call adopt_brand to take the material into the brand.' } as never)).toBe(
			'Ask for a version for dark grounds.'
		);
		expect(todoOf({ fix: 'Propose three options: propose_imagery.' } as never)).toBe('Propose three options.');
		expect(todoOf({ fix: 'show_ideas, then draw_logo.' } as never)).toBe('');
		expect(todoOf({ fix: 'x with a_b.', todo: 'Write the vision.' } as never)).toBe('Write the vision.');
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

describe('the gates from the audit', () => {
	it('say a step that is not decided once (the audit no longer echoes it as a finding line)', () => {
		const d = draft({ path: 'fresh' });
		const states = gateStates(d, [{ id: 'step-open:voice', rule: 'step-open', area: 'voice', kind: 'missing', severity: 'blocker', title: 'The voice is not decided', fix: '' } as Finding], []);
		const voice = states.find((state) => state.gate.id === 'voice');
		expect(voice?.missing.filter((line) => /voice/i.test(line))).toEqual(['not decided: voice']);
	});
	it('build the states before the start with a status', () => {
		const entries = gateEntries(state());
		expect(entries[0].status).toBe('current');
		expect(entries.slice(1).every((entry) => entry.status === 'later')).toBe(true);
	});
});

describe('what the bar says while something runs', () => {
	it('names the newest work in words, never as a tool name', () => {
		expect(busyLine([])).toBe('');
		expect(busyLine(['adopt_brand'])).toBe('Taking what was read into the brand');
		expect(busyLine(['chat', 'adopt_brand'])).toBe('Taking what was read into the brand, and 1 more');
		expect(busyLine(['some_new_tool'])).not.toContain('_');
	});
	it('counts the time only once it is worth saying', () => {
		expect(elapsedText(3)).toBe('');
		expect(elapsedText(12.4)).toBe('12 s');
		expect(elapsedText(65)).toBe('1 min 5 s');
	});
});

describe('darkGround', () => {
	it('tells a dark ground from a light one, in any CSS colour', () => {
		expect(darkGround('oklch(0.145 0 0)')).toBe(true);
		expect(darkGround('#111111')).toBe(true);
		expect(darkGround('oklch(0.985 0.004 68)')).toBe(false);
		expect(darkGround('#f6efe4')).toBe(false);
		expect(darkGround('not a colour')).toBe(false);
	});
});

describe('the brand-owner path: options, second looks, step names, the logo on the bar', () => {
	const option = (label: string) => ({ label, title: `Option ${label}`, reason: 'r', value: {} }) as never;
	it('finds decided steps with options nobody picked', () => {
		const d = draft({ chosen: { colors: {} as never }, options: { colors: [option('A'), option('B')], fonts: [option('A')] } });
		expect(waitingOptions(d).map((entry) => entry.step)).toEqual(['colors']);
		expect(waitingOptions(null)).toEqual([]);
		expect(viewStatus(state({ draft: d }), 'review')).toEqual({ tone: 'open', text: 'new options' });
	});
	it('says a second look quietly for a brand that exists, and as work for one from an idea', () => {
		const existing = draft({ path: 'existing', chosen: { motion: {} as never }, stale: ['motion'] });
		expect(viewStatus(state({ draft: existing }), 'motion')).toEqual({ tone: 'done', text: 'decided, keep?' });
		expect(viewStatus(state({ draft: { ...existing, path: 'fresh' } }), 'motion')).toEqual({ tone: 'open', text: 'second look' });
		const [entry] = gateEntries(
			state({ draft: existing, gates: [{ gate: GATES[7], reached: true, passed: false, missing: ['worth a second look after an earlier change: motion'] }] })
		);
		expect(gateSummary(entry, [entry], true, existing)).toBe('Decided, keep?');
		expect(gateSummary(entry, [entry], true, { ...existing, path: 'fresh' })).toBe('Second look');
		expect(staleOf(entry, existing)).toEqual(['motion']);
	});
	it('names steps in the person’s words, once', () => {
		expect(needLine('colors: colors: options are on the table, none is picked')).toBe('Colour: options are on the table, none is picked');
		expect(needLine('voice is not decided')).toBe('Voice is not decided');
		expect(needLine('not decided: voice, imagery')).toBe('not decided: Voice, Imagery');
		expect(needLine('values: The brand has 4 values, not five or six')).toBe('Values: The brand has 4 values, not five or six');
	});
	it('opens a dark-first brand dark', () => {
		expect(ownMode(draft({ chosen: { colors: { ownMode: 'dark' } as never } }))).toBe('dark');
		expect(ownMode(draft())).toBe('light');
		expect(ownMode(null)).toBe('light');
	});
	it('opens in the mode the material was read in until the colours are decided', () => {
		expect(ownMode(null, { mode: 'dark' })).toBe('dark');
		expect(ownMode(draft(), { mode: 'dark' })).toBe('dark');
		expect(ownMode(draft({ chosen: { colors: {} as never } }), { mode: 'dark' })).toBe('light');
	});
	it('says when a logo with no other version is lost on the bar', () => {
		expect(inkReads(null, true)).toBe(true);
		expect(inkReads(0.05, true)).toBe(false);
		expect(inkReads(0.9, true)).toBe(true);
		expect(inkReads(0.05, false)).toBe(true);
		expect(inkReads(0.95, false)).toBe(false);
	});
	it('picks the version of the logo that reads on the bar', () => {
		const versions = { logo: 'logo', onDark: 'dark', onLight: 'black' };
		expect(logoFor(null, true, versions)).toBe('logo');
		expect(logoFor(0.02, true, versions)).toBe('dark');
		expect(logoFor(1, true, versions)).toBe('logo');
		expect(logoFor(1, false, versions)).toBe('black');
		expect(logoFor(0.02, false, versions)).toBe('logo');
		expect(logoFor(1, false, { logo: 'logo' })).toBe('logo');
		// White pixels and transparent ones: the transparent ones do not count.
		expect(inkOfPixels([255, 255, 255, 255, 0, 0, 0, 0])).toBeCloseTo(1);
		expect(inkOfPixels([0, 0, 0, 0])).toBeNull();
	});
});

describe('framePick', () => {
	const prefix = (path: string) => `/b/test${path}`;
	it('gives the measured file with the prefix, null where none reads, undefined without a measure', () => {
		const frameLogo = { light: { address: '/brand/export/logo-on-light.svg?logo=1' }, dark: null };
		expect(framePick({ logo: '/brand/export/logo.svg?v=1', frameLogo }, 'light', prefix)).toEqual({ address: '/b/test/brand/export/logo-on-light.svg?logo=1' });
		expect(framePick({ logo: '/brand/export/logo.svg?v=1', frameLogo }, 'dark', prefix)).toBeNull();
		expect(framePick({ logo: '/brand/export/logo.svg?v=1' }, 'light', prefix)).toBeUndefined();
		expect(framePick({ logo: null, frameLogo }, 'light', prefix)).toBeUndefined();
	});
	it('keeps the tile a lone logo is set on', () => {
		const frameLogo = { light: { address: '/brand/export/logo.svg?v=1', tile: '#0a0a0a' }, dark: { address: '/brand/export/logo.svg?v=1' } };
		expect(framePick({ logo: '/brand/export/logo.svg?v=1', frameLogo }, 'light', prefix)?.tile).toBe('#0a0a0a');
	});
});
