// Checks the method as a model meets it: every skill is well formed, every tool and input a skill
// or a "Next:" line names exists, get_guide finds a guide for every word it promises, and the
// "Next:" lines lead from no brand through adoption and review to publishing.
import { describe, expect, it } from 'vitest';
import type { Finding } from '#lib/audit.ts';
import { STEPS, type Draft } from '#lib/brand.ts';
import type { Source } from '#lib/intake.ts';
import { guide, newDraft } from './draft.ts';
import { INSTRUCTIONS, findGuide } from './method.ts';
import { tools } from './tools.ts';

const skills = import.meta.glob<string>('/skills/*/SKILL.md', { query: '?raw', import: 'default', eager: true });
const named = (file: string) => file.split('/')[2];

const toolNames = new Set([...tools.map((tool) => tool.name), 'get_guide']);
/** Every input name of every tool, nested ones included. */
const inputNames = new Set<string>();
const collect = (schema: unknown) => {
	if (!schema || typeof schema !== 'object') return;
	const { properties, items } = schema as { properties?: Record<string, unknown>; items?: unknown };
	for (const [key, value] of Object.entries(properties ?? {})) {
		inputNames.add(key);
		collect(value);
	}
	collect(items);
};
for (const tool of tools) collect(tool.input_schema);

/** Words in backticks that look like a tool or an input name: lower case with an underscore. */
const mentioned = (text: string) => [...text.matchAll(/`([a-z]+(?:_[a-z]+)+)`/g)].map((match) => match[1]);
/** Tool names a sentence of a "Next:" line uses, written bare. */
const bare = (text: string) => [...text.matchAll(/\b([a-z]+(?:_[a-z]+)+)\b/g)].map((match) => match[1]);

describe('the skills', () => {
	it('include the ways in and the review', () => {
		const names = Object.keys(skills).map(named);
		for (const name of ['brand-onboarding', 'existing-brand', 'brand-review', 'fresh-brand', 'brand-presenting']) expect(names).toContain(name);
	});

	for (const [file, source] of Object.entries(skills)) {
		const name = named(file);
		it(`${name} has a name and a one-line description without a colon and a space`, () => {
			const front = source.match(/^---\n([\s\S]*?)\n---\n/)?.[1];
			expect(front).toBeTruthy();
			const lines = front!.split('\n');
			expect(lines).toHaveLength(2);
			expect(lines[0]).toBe(`name: ${name}`);
			const description = lines[1].replace(/^description: /, '');
			expect(lines[1].startsWith('description: ')).toBe(true);
			expect(description).not.toMatch(/: /);
			expect(description.length).toBeGreaterThan(0);
			expect(description.length).toBeLessThanOrEqual(1024);
		});

		// building-on-brand belongs to the server for building, whose tools may not all be in this list.
		if (name === 'building-on-brand') continue;
		it(`${name} names only tools and inputs that exist`, () => {
			const unknown = mentioned(source).filter((word) => !toolNames.has(word) && !inputNames.has(word));
			expect(unknown).toEqual([]);
		});

		it(`${name} never counts the gates or names them from memory`, () => {
			expect(source).not.toMatch(/\b(two|three|four|five|six|\d+) gates\b/i);
			expect(source).not.toMatch(/\b(collect|foundation|look|expression|complete) gate\b/i);
		});
	}
});

describe('get_guide', () => {
	it('finds a guide for every word its description promises', () => {
		const words = ['start', 'existing', 'sources', 'adopt', 'review', 'findings', 'gates', 'publish', 'sign-off', 'fresh', 'export', 'kit', ...STEPS, 'strategy', 'logo', 'colours'];
		for (const word of words) expect(findGuide(word), word).toBeDefined();
	});

	it('leads from a tool name to its guide', () => {
		expect(findGuide('review_brand')).toBe(findGuide('brand-review'));
		expect(findGuide('add_source')).toBe(findGuide('existing-brand'));
		expect(findGuide('adopt_brand')).toBe(findGuide('existing-brand'));
		expect(findGuide('get_gates')).toBe(findGuide('brand-review'));
		expect(findGuide('publish_brand')).toBe(findGuide('brand-review'));
		expect(findGuide('propose_colors')).toBe(findGuide('brand-colors'));
	});

	it('finds nothing for nothing', () => {
		expect(findGuide('')).toBeUndefined();
		expect(findGuide('weather')).toBeUndefined();
	});

	it('copes without the build guide', () => {
		// Whether or not skills/building-on-brand is there, "build" leads somewhere.
		expect(findGuide('build')).toBeDefined();
	});
});

describe('the instructions', () => {
	it('start at the entry prompt and name only tools that exist', () => {
		expect(INSTRUCTIONS).toContain('brand-onboarding');
		for (const word of bare(INSTRUCTIONS)) expect(toolNames.has(word), word).toBe(true);
	});
});

const source = (status: Source['status']): Source => ({ id: `text-${status}`, kind: 'text', name: 'About us', addedAt: '', status });

const finding = (id: string, area: Finding['area'], severity: Finding['severity'], accepted = false): Finding => ({
	id,
	rule: id.split(':')[0],
	area,
	kind: 'missing',
	severity,
	title: id,
	detail: '',
	fix: '',
	accepted
});

function adopted(): Draft {
	const draft = newDraft('Lumen & Rye', 'A bakery.', '', 'existing');
	draft.chosen.roundness = { id: 'captured', title: 'As on the site', radius: '0.9rem', note: '' } as never;
	draft.origins = { roundness: { from: 'captured', sources: ['website-1'], confidence: 0.8, note: 'cards 20 px' } };
	draft.options.voice = [
		{ label: 'A', title: "The brand's copy", reason: 'counted', value: {} as never, origin: { from: 'captured', sources: ['website-1'], confidence: 0.3 } }
	];
	return draft;
}

function finished(path: 'existing' | 'fresh'): Draft {
	const draft = newDraft('Halde', 'An idea.', '', path);
	draft.strategy = {
		purpose: 'p',
		mission: 'm',
		vision: 'v',
		audience: 'a',
		positioning: 'x',
		competitors: [{ name: 'c', colors: 'red', note: '' }],
		personality: ['calm']
	};
	for (const step of STEPS) (draft.chosen as Record<string, unknown>)[step] = step === 'values' ? [] : {};
	draft.chosen.logo = 1;
	return draft;
}

/** Each tool a "Next:" line names must exist. */
function expectRealTools(line: string) {
	for (const word of bare(line)) if (word.includes('_')) expect(toolNames.has(word), `${word} in: ${line}`).toBe(true);
}

describe('the "Next:" line', () => {
	it('without a brand asks which way in', () => {
		const line = guide(undefined);
		expect(line).toMatch(/already exists/);
		expect(line).toContain('add_source');
		expect(line).toContain('start_brand');
		expect(line).toContain('list_sources');
		expectRealTools(line);
	});

	it('without a brand but with material leads to adopt_brand', () => {
		const reading = guide(undefined, { sources: [source('reading'), source('read')] });
		expect(reading).toContain('list_sources');
		expect(reading).toContain('adopt_brand');
		const read = guide(undefined, { sources: [source('read')] });
		expect(read).toContain('adopt_brand');
		expect(read).not.toContain('start_brand');
		expectRealTools(read);
	});

	it('after adoption shows what was read first, then the review, and names what is on the table', () => {
		const draft = adopted();
		const line = guide(draft);
		expect(line).toMatch(/what was read/);
		expect(line).toContain('review_brand');
		expect(line).toContain('On the table: voice');
		expect(line).not.toContain('on the table again');
		expect(line).toContain('Not decided yet: the strategy');
		expectRealTools(line);
	});

	it('for an existing brand counts the open findings when it has them', () => {
		const findings = [finding('step-open:fonts', 'fonts', 'blocker'), finding('type-scale', 'fonts', 'nice'), finding('x', 'colors', 'should', true)];
		const line = guide(adopted(), { findings });
		expect(line).toContain('review_brand has 2 open findings (1 blocking)');
		expect(line).toContain('apply_fix');
		expect(line).toContain('accept_finding');
		expectRealTools(line);
	});

	it('names the readings that are not certain until the person confirms them', () => {
		const findings = [finding('captured-unsure:strategy', 'strategy', 'should'), finding('captured-unsure:fonts', 'fonts', 'should', true)];
		const line = guide(adopted(), { findings });
		expect(line).toContain('not confirmed until the person says so: strategy (captured-unsure:strategy).');
		expect(line).not.toContain('captured-unsure:fonts');
		expect(guide(adopted(), { findings: [findings[1]] })).not.toContain('not certain');
	});

	it('says that findings which do not block still go to the person before the sign-off', () => {
		const line = guide(finished('existing'), { findings: [finding('logo-dark', 'logo', 'should')] });
		expect(line).toContain('not optional extras');
		expect(line).toContain('publish_brand');
	});

	it('says which options on the table were read from the material', () => {
		const draft = adopted();
		draft.options.fonts = (['A', 'B', 'C'] as const).map((label) => ({ label, title: label, reason: '', value: {} as never }));
		const line = guide(draft);
		expect(line).toContain('On the table: fonts, voice. Show the options (voice with what each was read from)');
		// Options proposed here mean the work with the person has begun.
		expect(line).not.toMatch(/what was read from their material/);
	});

	it('stops asking to show what was read once the person has acted', () => {
		const accepted = adopted();
		accepted.accepted = ['captured-unsure:roundness'];
		expect(guide(accepted)).not.toMatch(/what was read/);
		const written = adopted();
		written.strategy.purpose = 'Good bread for one street.';
		expect(guide(written)).not.toMatch(/what was read/);
	});

	it('for a complete existing brand without the audit at hand still leads to publishing', () => {
		const line = guide(finished('existing'));
		expect(line).toContain('review_brand');
		expect(line).toContain('publish_brand');
		expectRealTools(line);
	});

	it('for a complete existing brand with nothing open leads to the gates and the sign-off', () => {
		const line = guide(finished('existing'), { findings: [finding('type-scale', 'fonts', 'nice', true)] });
		expect(line).toContain('get_gates');
		expect(line).toContain('publish_brand');
		// The sign-off is a gate itself, so the line never waits for "every gate" before it.
		expect(line).toContain('ready for the sign-off');
		expect(line).not.toContain('every gate');
		expect(line).not.toContain('Not decided yet');
		const remarks = guide(finished('existing'), { findings: [finding('type-scale', 'fonts', 'nice')] });
		expect(remarks).toContain('review_brand has 1 open finding.');
		expect(remarks).toContain('None of them blocks');
		expect(remarks).toContain('publish_brand');
		const published = finished('existing');
		published.published = { at: '2026-11-28T00:00:00Z' };
		expect(guide(published, { findings: [] })).toContain('signed off');
	});

	it('for a fresh brand walks the steps as before', () => {
		const draft = newDraft('Halde', 'An idea.', '');
		expect(guide(draft)).toMatch(/^Next: the strategy/);
		const ready = finished('fresh');
		delete ready.chosen.fonts;
		expect(guide(ready)).toContain('propose_fonts');
	});

	it('for a fresh brand mentions findings about decided steps only', () => {
		const draft = finished('fresh');
		delete draft.chosen.voice;
		const line = guide(draft, { findings: [finding('step-open:voice', 'voice', 'blocker'), finding('contrast', 'colors', 'blocker')] });
		expect(line).toContain('propose_voice');
		expect(line).toContain('review_brand also has 1 open finding (1 blocking)');
	});

	it('for a finished fresh brand leads to the review and publishing', () => {
		const line = guide(finished('fresh'));
		expect(line).toContain('export_brand');
		expect(line).toContain('review_brand');
		expect(line).toContain('publish_brand');
		expectRealTools(line);
		expect(guide(finished('fresh'), { findings: [finding('contrast', 'colors', 'blocker')] })).toContain('review_brand has 1 open finding (1 blocking)');
	});
});
