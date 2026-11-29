import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { enterBrand } from '#lib/server/brands/test-support.ts';
import type { Draft } from '#lib/brand.ts';
import { designSystemText, fileAnswer, hex, measured, statusLine, voiceText } from './design-system.ts';

enterBrand();

// The parts of the build tools that work on what is given: no store, no server.

const fresh = () => JSON.parse(readFileSync('fixtures/fresh/draft.json', 'utf8')) as Draft;
const ORIGIN = 'http://localhost:5173';
const tools = { check: false, copy: false };

describe('get_design_system', () => {
	const text = designSystemText(fresh(), ORIGIN, [], tools);

	it('fits in about 1,500 tokens', () => {
		// About four characters a token in English; hex values and addresses cost a little more.
		expect(text.length).toBeLessThan(6000);
	});

	it('carries real values a coding agent can use as they are', () => {
		expect(text).toContain(`npx shadcn@latest add ${ORIGIN}/b/test/brand/export/theme.json`);
		expect(text).toContain('primary: #1f6f54 / ');
		expect(text).toContain('Bricolage Grotesque 600');
		expect(text).toContain('Radius 0.3rem');
		expect(text).toContain('150ms cubic-bezier(0.2, 0, 0, 1)');
		expect(text).toContain('No shadows: this brand is flat.');
		expect(text).toContain('"Your cellar is full enough."');
		expect(text).toContain('fonts.googleapis.com/css2?family=Bricolage+Grotesque');
	});

	it('says draft until the brand is published', () => {
		expect(text.split('\n')[0]).toContain('DRAFT');
		const published = { ...fresh(), published: { at: '2026-11-28T10:00:00.000Z' } };
		expect(statusLine(published)).toBe('Halde design system (published 2026-11-28).');
	});

	it('marks what is not decided as a placeholder', () => {
		const draft = fresh();
		delete draft.chosen.colors;
		delete draft.chosen.voice;
		const open = designSystemText(draft, ORIGIN, [], tools);
		expect(open).toContain('## Colours (not decided yet: shadcn default, may change)');
		expect(open).toContain('Voice\nNot decided yet.');
		expect(open).toContain('No brand colour is decided yet');
	});

	it('mentions the checks only when they are offered', () => {
		expect(text).not.toContain('check_on_brand');
		const checked = designSystemText(fresh(), ORIGIN, [], { check: true, copy: true });
		expect(checked).toContain('run check_on_brand on every file you changed');
		expect(checked).toContain('check_copy');
	});

	it('carries the rules of the brand’s guidelines', () => {
		expect(designSystemText(fresh(), ORIGIN, ['Never say artisanal.'], tools)).toContain('From the brand’s guidelines: Never say artisanal.');
	});

	it("names the brand's own button corners and its own mode where it has them", () => {
		const draft = fresh();
		draft.chosen.roundness = { ...draft.chosen.roundness!, buttonRadius: '9999px' };
		draft.chosen.colors = { ...draft.chosen.colors!, ownMode: 'dark' };
		const own = designSystemText(draft, ORIGIN, [], tools);
		expect(own).toContain('Buttons have corners of their own: --radius-button (9999px, pills). Give every button rounded-[var(--radius-button)]');
		expect(own).toContain('The brand appears dark: its own pages open in dark mode.');
		expect(text).not.toContain('--radius-button');
		expect(text).not.toContain('appears dark');
	});

	it('has no empty runs of lines', () => {
		expect(text).not.toMatch(/\n\n\n/);
	});
});

describe('get_voice', () => {
	it('measures the samples', () => {
		const lines = measured(fresh().chosen.voice!.samples);
		expect(lines).toContain('No exclamation marks in the samples.');
		expect(lines).toContain('Speaks to "you", without "we".');
		expect(lines[0]).toMatch(/^Headline 5 words, button 2 words/);
	});

	it('gives traits, samples, readers and values', () => {
		const text = voiceText(fresh(), [], false);
		expect(text).toContain('- Unhurried: No exclamation marks, no urgency.');
		expect(text).toContain('Button: "Borrow properly"');
		expect(text).toContain('## Who reads it');
		expect(text).toContain('- Dry: wry, understated, calm, human');
		expect(text).not.toContain('check_copy');
	});

	it('says plainly when the voice is not decided', () => {
		const draft = fresh();
		delete draft.chosen.voice;
		expect(voiceText(draft, [], false)).toContain('The tone of voice is not decided yet.');
	});
});

describe('files', () => {
	it('gives a small file inline and a large one as an address', () => {
		expect(fileAnswer('tokens.css', ORIGIN, ':root {}', 8)).toContain('```css\n:root {}\n```');
		const large = fileAnswer('tokens.json', ORIGIN, 'x'.repeat(30_000), 30_000);
		expect(large).toContain(`curl -fsSL ${ORIGIN}/b/test/brand/export/tokens.json -o tokens.json`);
		expect(large).not.toContain('xxxx');
	});

	it('writes OKLCH as hex', () => {
		expect(hex('oklch(1 0 0)')).toBe('#ffffff');
	});
});
