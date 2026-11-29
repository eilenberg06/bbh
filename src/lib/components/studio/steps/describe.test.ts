/** Unit tests for the step panel's words: what blocks a step, where an option came from, the line above the options. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Draft, Option } from '#lib/brand.ts';
import type { Source } from '#lib/intake.ts';
import { askFor, blockedBy, modeOf, provenance, tableLine, tooLight, typedHex, badgeShown, specimenDraft, lostColours } from './describe.ts';

const draft = (over: Partial<Draft> = {}): Draft => ({
	name: 'Lumen & Rye',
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

const full = {
	purpose: 'p',
	mission: 'm',
	vision: 'v',
	audience: 'a',
	positioning: 'x',
	competitors: [{ name: 'c', colors: 'red', note: '' }],
	personality: ['warm']
};

const site: Source = { id: 'site', kind: 'website', name: 'lumenandrye.example', addedAt: '', status: 'read' };
const pdf: Source = { id: 'pdf', kind: 'pdf', name: 'guide.pdf', addedAt: '', status: 'read' };

describe('blockedBy', () => {
	it('asks for the strategy first, then the steps in order, on a fresh brand', () => {
		expect(blockedBy(draft(), 'fonts')).toBe('strategy');
		expect(blockedBy(draft({ strategy: full }), 'fonts')).toBe('values');
		expect(blockedBy(draft({ strategy: full, chosen: { values: [] } }), 'fonts')).toBeUndefined();
		expect(blockedBy(draft({ strategy: full, chosen: { values: [] } }), 'roundness')).toBe('fonts');
	});

	it('never blocks a brand that exists already', () => {
		expect(blockedBy(draft({ path: 'existing' }), 'imagery')).toBeUndefined();
	});
});

describe('provenance', () => {
	it('names a reading of the site, its sources and how sure it is', () => {
		const from = provenance({ from: 'captured', sources: ['site'], confidence: 0.8, note: 'cards 20 px' }, [site]);
		expect(from).toMatchObject({ badge: 'As on your site', captured: true, sources: ['lumenandrye.example'], confidence: 80, unsure: false });
	});

	it('marks a reading below the confidence that stands on its own', () => {
		expect(provenance({ from: 'captured', sources: ['pdf'], confidence: 0.3 }, [pdf])).toMatchObject({ badge: 'As in your guidelines', unsure: true });
	});

	it('calls everything else our proposal, or the person’s own', () => {
		expect(provenance(undefined, []).badge).toBe('Our proposal');
		expect(provenance({ from: 'generated', sources: [], confidence: 1 }, []).badge).toBe('Our proposal');
		expect(provenance({ from: 'person', sources: [], confidence: 1 }, []).badge).toBe('Your own');
	});
});

describe('tableLine', () => {
	const option = (label: 'A' | 'B' | 'C', captured = false) =>
		({ label, title: label, reason: '', value: {}, ...(captured ? { origin: { from: 'captured', sources: [], confidence: 0.5 } } : {}) }) as unknown as Option;

	it('says which options are the reading and which are proposals', () => {
		expect(tableLine([option('A', true), option('B'), option('C')])).toBe(
			'A is what we read from your material; B and C are our proposals, an alternative or a repair.'
		);
	});

	it('says when a lone reading has nothing to compare with', () => {
		expect(tableLine([option('A', true)])).toContain('nothing to compare');
	});

	it('describes three proposals plainly', () => {
		expect(tableLine([option('A'), option('B'), option('C')])).toContain('Three options');
	});
});

describe('small helpers', () => {
	it('tidies typed hex values', () => {
		expect(typedHex('b4472b')).toBe('#B4472B');
		expect(typedHex(' #abc ')).toBe('#AABBCC');
		expect(typedHex('#12345')).toBeUndefined();
	});

	it('reads the mode from the address', () => {
		expect(modeOf(new URL('http://x/studio?mode=dark'))).toBe('dark');
		expect(modeOf(new URL('http://x/studio'))).toBe('light');
	});

	it('asks the agent for the step by its tool', () => {
		for (const step of ['voice', 'imagery', 'motion'] as const) {
			const asked = askFor(step, draft());
			// Shown under "You": no tool name, and it keeps the conversation's language.
			expect(asked).not.toMatch(/propose_|_[a-z]+\b/);
			expect(asked).toMatch(/language we have been speaking/);
		}
		expect(askFor('motion', draft())).toContain('the motion of Lumen & Rye');
		expect(askFor('imagery', draft({ chosen: { imagery: { summary: '', attributes: [] } } }))).toContain('stays until');
	});
});

describe('tooLight', () => {
	it('flags a bright yellow or a pastel, not a rust or a deep green', () => {
		expect(tooLight('#FFE600')).toBe(true);
		expect(tooLight('#D5E4FF')).toBe(true);
		expect(tooLight('#B4472B')).toBe(false);
		expect(tooLight('#2F6B4F')).toBe(false);
		expect(tooLight('nonsense')).toBe(false);
	});
});

const halde = () => JSON.parse(readFileSync('fixtures/fresh/draft.json', 'utf8')) as Draft;

describe('badges, sample lines and lost colours', () => {
	const ours = provenance(undefined, []);
	const own = provenance({ from: 'person', sources: [], confidence: 1 }, []);
	it('shows a badge only where it tells something', () => {
		expect(badgeShown(ours, [ours, ours, ours])).toBe(false);
		expect(badgeShown(ours, [ours, own])).toBe(true);
		expect(badgeShown(own, [own, own])).toBe(true);
		expect(badgeShown(ours, [], true)).toBe(true);
	});
	it('draws specimens in the brand’s words, never an English stock button', () => {
		const draft = halde();
		expect(specimenDraft(draft)).toBe(draft);
		delete draft.chosen.voice;
		const shown = specimenDraft(draft);
		expect(shown.chosen.voice?.samples.button).toBe('→');
		expect(shown.chosen.voice?.samples.headline.length).toBeGreaterThan(0);
		expect(draft.chosen.voice).toBeUndefined();
	});
	it('finds a colour a kept decision names that the palette no longer has', () => {
		const draft = halde();
		const anchor = draft.chosen.colors!.recipe.anchor;
		draft.chosen.imagery = { summary: `Linocuts printed in bracken #8C4A27 and ${anchor}.`, attributes: ['linocut', 'bracken', 'paper'] };
		expect(lostColours(draft, 'imagery')).toEqual(['#8C4A27']);
		expect(lostColours(draft, 'colors')).toEqual([]);
		draft.chosen.imagery.summary = 'Linocuts on paper.';
		expect(lostColours(draft, 'imagery')).toEqual([]);
	});
});

describe('the colour cards', () => {
	it('say why a palette was adjusted in a person’s words', () => {
		const card = readFileSync('src/lib/components/brand/ColorsSpecimen.svelte', 'utf8');
		expect(card).not.toMatch(/Changed by the server/);
		expect(card).toMatch(/Adjusted so text stays readable/);
	});
});
