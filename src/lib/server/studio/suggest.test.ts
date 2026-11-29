/** Unit tests for "Suggest three" without a model (`suggest.ts`): each suggestion is a valid proposal for its tool. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Brand } from '#lib/brand-json.ts';
import type { Draft } from '#lib/brand.ts';
import type { Source } from '#lib/intake.ts';
import { FONT_SYSTEMS, MOTIONS, ROUNDNESS, SURFACES } from '#lib/presets.ts';
import { derivePalette } from '../palette.ts';
import {
	backgroundOf,
	colorHints,
	colorsIn,
	cuesOf,
	hueName,
	markOwn,
	plain,
	wordless,
	foreign,
	suggestColors,
	suggestFonts,
	suggestMotion,
	suggestRoundness,
	suggestSurface,
	written
} from './suggest.ts';
import { CAPTURE_DIR } from '#lib/existing-fixture.ts';

/** Halde, the finished fresh brand of the fixtures: values like "Serviced" (precise, documented) and "Sturdy". */
const fresh = () => JSON.parse(readFileSync('fixtures/fresh/draft.json', 'utf8')) as Draft;

const blank = (over: Partial<Draft> = {}): Draft => ({
	name: 'Test',
	idea: '',
	material: '',
	createdAt: '',
	strategy: {},
	candidates: [],
	options: {},
	chosen: {},
	reasons: {},
	stale: [],
	...over
});

const withValues = (keywords: string[], personality: string[] = []): Draft =>
	blank({
		strategy: { personality },
		chosen: { values: [{ value: 'One', meaning: '', keywords }] }
	});

type PresetOption = { label: string; id: string; reason: string };
const optionsOf = (suggestion: { calls: { input: Record<string, unknown> }[] }) => suggestion.calls[0].input.options as PresetOption[];

describe('the brand words', () => {
	it('takes value names, keywords and the personality, once each', () => {
		const cues = cuesOf(withValues(['warm', 'Warm', 'hand-made'], ['warm', 'curious']));
		expect(cues.map((cue) => cue.word)).toEqual(['one', 'warm', 'hand-made', 'curious']);
		expect(cues.find((cue) => cue.word === 'curious')?.from).toBe('the personality');
	});
});

describe('fonts', () => {
	it('proposes three different presets of three characters, with reasons', () => {
		const suggestion = suggestFonts(fresh());
		expect(suggestion.calls[0].tool).toBe('propose_fonts');
		const options = optionsOf(suggestion);
		expect(options.map((option) => option.label)).toEqual(['A', 'B', 'C']);
		const presets = options.map((option) => FONT_SYSTEMS.find((preset) => preset.id === option.id)!);
		expect(new Set(presets.map((preset) => preset.character)).size).toBe(3);
		for (const option of options) expect(option.reason.length).toBeGreaterThan(20);
	});

	it('leaves the current decision out, since a change asks for something else', () => {
		const draft = fresh();
		expect(optionsOf(suggestFonts(draft)).map((option) => option.id)).not.toContain(draft.chosen.fonts!.id);
	});

	it('puts a warm, editorial brand on a warm serif and says why', () => {
		const [a] = optionsOf(suggestFonts(withValues(['warm', 'editorial', 'storytelling'])));
		expect(a.id).toBe('fraunces');
		expect(a.reason).toContain('warm');
	});

	it('prefers a system whose faces the material already uses', () => {
		const [a] = optionsOf(suggestFonts(withValues(['modern']), ['Playfair Display']));
		expect(a.id).toBe('newspaper');
		expect(a.reason).toContain('already in your material');
	});

	it('offers every system with a face of the material, even two of one character', () => {
		const ids = optionsOf(suggestFonts(blank(), ['Fraunces', 'DM Sans'])).map((option) => option.id);
		expect(ids).toContain('fraunces');
		expect(ids).toContain('newspaper');
	});

	it('does not repeat the same matched words in every reason', () => {
		const [a, b, c] = optionsOf(suggestFonts(withValues(['earthy', 'personal', 'honest', 'handmade'])));
		const words = (reason: string) => reason.match(/answers (.*)\./)?.[1];
		expect(words(a.reason)).toBeTruthy();
		for (const other of [b, c]) expect(words(other.reason) === words(a.reason)).toBe(false);
	});

	it('says so when there are no words to go by', () => {
		const options = optionsOf(suggestFonts(blank()));
		expect(options).toHaveLength(3);
		expect(options[0].reason).toContain('No values or personality');
	});
});

describe('roundness', () => {
	const ids = (draft: Draft) => optionsOf(suggestRoundness(draft)).map((option) => option.id);
	const index = (id: string) => ROUNDNESS.findIndex((preset) => preset.id === id);

	it('leads with a strict step for strict words and a round one for friendly words', () => {
		expect(index(ids(withValues(['precise', 'technical', 'serious']))[0])).toBeLessThan(2);
		expect(index(ids(withValues(['friendly', 'playful', 'warm']))[0])).toBeGreaterThan(2);
	});

	it('keeps the three apart: no two neighbouring steps when it can be helped', () => {
		for (const draft of [blank(), withValues(['precise']), withValues(['friendly', 'playful'])]) {
			const steps = ids(draft).map(index).sort();
			expect(new Set(steps).size).toBe(3);
			expect(steps[2] - steps[0]).toBeGreaterThanOrEqual(3);
		}
	});

	it('starts from the corners a brand already shows', () => {
		const draft = blank({ chosen: { roundness: { id: 'captured', title: 'As on site', note: '', radius: '0.9rem' } } });
		expect(ids(draft)[0]).toBe('very-round');
		expect(optionsOf(suggestRoundness(draft))[0].reason).toContain('14 px');
	});
});

describe('surface and motion', () => {
	it('proposes all three surfaces, bold first for loud words', () => {
		const options = optionsOf(suggestSurface(withValues(['bold', 'loud', 'daring'])));
		expect(options.map((option) => option.id).sort()).toEqual(SURFACES.map((preset) => preset.id).sort());
		expect(options[0].id).toBe('bold');
	});

	it('proposes all three motions, expressive first for playful words, brisk for efficient ones', () => {
		expect(optionsOf(suggestMotion(withValues(['playful', 'lively'])))[0].id).toBe('expressive');
		expect(optionsOf(suggestMotion(withValues(['efficient', 'fast'])))[0].id).toBe('brisk');
		expect(optionsOf(suggestMotion(blank())).map((option) => option.id).sort()).toEqual(MOTIONS.map((preset) => preset.id).sort());
	});

	it('puts the preset nearest a measured motion first', () => {
		const draft = blank({ chosen: { motion: { id: 'captured', title: '', note: '', duration: '160ms', easing: 'ease' } } });
		expect(optionsOf(suggestMotion(draft))[0].id).toBe('brisk');
	});
});

describe('colours', () => {
	type ColorOption = { label: string; anchor: string; harmony: string; neutral: string; distance: string; title: string; reason: string };
	const colorOptions = (draft: Draft, anchor: string, background?: string) =>
		suggestColors(draft, anchor, background).calls[0].input.options as ColorOption[];

	it('builds three palettes around the colour: it, a neighbour and a counterpoint, one per distance', () => {
		const options = colorOptions(blank(), '#1F6F54');
		expect(options[0].anchor).toBe('#1F6F54');
		expect(options.map((option) => option.distance).sort()).toEqual(['apart', 'between', 'close']);
		expect(new Set(options.map((option) => option.anchor)).size).toBe(3);
		// Every recipe goes through the palette maths without complaint.
		for (const option of options) expect(() => derivePalette({ anchor: option.anchor, harmony: option.harmony as never, neutral: option.neutral as never, distance: option.distance as never })).not.toThrow();
	});

	it('places them against the competitors: a red brand next to a red competitor is close', () => {
		const draft = blank({ strategy: { competitors: [{ name: 'Rival', colors: 'signal red #D2051E, white', note: '' }] } });
		const options = colorOptions(draft, '#C8102E');
		expect(options[0].distance).toBe('close');
		expect(options[0].reason).toContain('Rival');
	});

	it('takes the grey temperature from the brand’s background', () => {
		expect(colorOptions(blank(), '#B4472B', '#F6EFE4')[0].neutral).toBe('warm');
	});

	it('turns a grey into three greyscale themes that differ in their greys', () => {
		const options = colorOptions(blank(), '#222222');
		expect(options.map((option) => option.neutral)).toEqual(['neutral', 'warm', 'cool']);
		expect(options.every((option) => option.harmony === 'monochrome')).toBe(true);
	});

	it('refuses something that is not a colour', () => {
		expect(() => suggestColors(blank(), 'brownish')).toThrow(/not a colour/);
	});

	it('reads colours out of a competitor line', () => {
		expect(colorsIn('signal red #D2051E, white')).toEqual(['#D2051E', '#FF0000', '#FFFFFF']);
		expect(colorsIn('orange, dark grey')).toEqual(['#FFA500', '#A9A9A9']);
		expect(colorsIn('unknown')).toEqual([]);
	});

	it('names hues in plain words', () => {
		expect(hueName('#2F6FED')).toBe('blue');
		expect(hueName('#1F6F54')).toBe('teal');
		expect(hueName('#22AA22')).toBe('green');
		expect(hueName('#FFFFFF')).toBe('white');
		expect(hueName('#FFE600')).toBe('yellow');
		expect(hueName('#8A7A12')).not.toBe('yellow');
	});

	it('offers the brand colours of the material, without backgrounds and greys', () => {
		const dir = CAPTURE_DIR;
		const brand = JSON.parse(readFileSync(`${dir}/brand.json`, 'utf8')) as Brand;
		const site: Source = { id: 's', kind: 'website', name: 'lumenandrye.example', addedAt: '', status: 'read' };
		const text: Source = { ...site, id: 't', kind: 'text', name: 'leaflet', extract: { summary: '', notes: [], colors: [{ hex: '#b4472b', share: 0, where: 'named in the text' }] } };
		const hints = colorHints(blank(), [site, text], { brand, source: site });
		expect(hints.anchors.map((hint) => hint.hex)).toContain('#B4472B');
		expect(hints.anchors.map((hint) => hint.hex)).not.toContain('#F6EFE4');
		expect(backgroundOf({ brand })?.toUpperCase()).toBe('#F6EFE4');
	});
});

describe('written by hand', () => {
	it('proposes what the person wrote and picks it', () => {
		const voice = { traits: [{ trait: 'Plain', description: 'Short.' }], samples: { headline: 'H', body: 'B', button: 'Go' } };
		const suggestion = written('voice', voice, '  ');
		expect(suggestion.calls.map((call) => call.tool)).toEqual(['propose_voice', 'choose']);
		const options = suggestion.calls[0].input.options as { label: string; title: string; traits: unknown }[];
		expect(options.map((option) => option.label)).toEqual(['A', 'B', 'C']);
		expect(options[0].title).toBe('Our own voice');
		expect(options[0].traits).toEqual(voice.traits);
		expect(suggestion.calls[1].input).toEqual({ step: 'voice', label: 'A' });
	});

	it('marks a written decision as the person’s, and only while it is the one written', () => {
		const voice = { traits: [{ trait: 'Plain', description: 'Short.' }], samples: { headline: 'H', body: 'B', button: 'Go' } };
		const own = written('voice', voice).calls[0].input.options as { reason: string; title: string }[];
		const draft = {
			chosen: { voice },
			reasons: { voice: { title: own[0].title, reason: own[0].reason } },
			origins: { colors: { from: 'captured', sources: ['s'], confidence: 0.9 } }
		} as unknown as Draft;
		expect(markOwn(draft, 'voice')).toBe(true);
		expect(draft.origins?.voice?.from).toBe('person');
		expect(draft.origins?.colors?.from).toBe('captured');
		const proposed = { chosen: { voice }, reasons: { voice: { title: 'Dry', reason: 'Fits the values.' } } } as unknown as Draft;
		expect(markOwn(proposed, 'voice')).toBe(false);
		expect(proposed.origins).toBeUndefined();
		expect(markOwn({ chosen: {}, reasons: {} } as unknown as Draft, 'imagery')).toBe(false);
	});
});

describe('a brand in another language', () => {
	const german = () => ({ ...withValues(['handfest', 'robust', 'klar']), language: 'de' }) as Draft;
	it('knows which brands are not in English', () => {
		expect(foreign(german())).toBe(true);
		expect(foreign({ ...german(), language: 'en-GB' })).toBe(false);
		expect(foreign({ ...german(), language: undefined })).toBe(false);
	});
	it('tells every option in neutral facts, without English words about the brand', () => {
		const draft = wordless(german());
		expect(cuesOf(draft)).toEqual([]);
		const all = [suggestFonts(draft), suggestRoundness(draft), suggestSurface(draft), suggestMotion(draft), suggestColors(draft, '#2F6B4F')].map(plain);
		for (const suggestion of all)
			for (const option of optionsOf(suggestion) as unknown as { title: string; reason: string }[]) {
				expect(option.reason).not.toMatch(/answers|value|Brisk|Short and direct|Your|neighbour|counterpoint/);
				expect(option.title).not.toMatch(/Brisk|Calm|Expressive|Square|Round|Soft|Flat|Bold|Your/);
			}
		const motion = optionsOf(plain(suggestMotion(draft))) as unknown as { id: string; title: string; reason: string }[];
		const brisk = motion.find((option) => option.id === 'brisk')!;
		expect(brisk.title).toBe('150ms');
		expect(brisk.reason).toContain('cubic-bezier');
		const round = optionsOf(plain(suggestRoundness(draft))) as unknown as { id: string; title: string }[];
		for (const option of round) expect(option.title).toMatch(/^\d+(\.\d+)?rem$/);
	});
});
