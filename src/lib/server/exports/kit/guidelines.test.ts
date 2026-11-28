import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { enterBrand } from '#lib/server/brands/test-support.ts';
import type { Draft } from '#lib/brand.ts';
import type { ExportEntry } from '#lib/exports.ts';
import { guidelinesMarkdown, type GuidelineInput } from './guidelines.ts';

enterBrand();

/** The written guideline for the finished fixture brand (Halde), and for a brand with nothing decided. */

const draft = JSON.parse(readFileSync('fixtures/fresh/draft.json', 'utf8')) as Draft;
const origin = 'https://brand.example';

const entry = (file: string, group: ExportEntry['group'], extra: Partial<ExportEntry> = {}): ExportEntry => ({
	file,
	title: file,
	what: `What ${file} is.`,
	group,
	href: `/brand/export/${file}`,
	...extra
});

const exports: ExportEntry[] = [
	entry('brand.json', 'data'),
	entry('theme.json', 'theme', { install: 'npx shadcn@latest add {url}' }),
	entry('logo.svg', 'logo'),
	entry('logo-mono-black.svg', 'logo'),
	entry('logo-animated.svg', 'logo', { unavailable: 'no animation is approved yet' }),
	entry('brand-guidelines.pdf', 'kit')
];

const input = (over: Partial<GuidelineInput> = {}): GuidelineInput => ({
	draft,
	sources: [],
	exports,
	origin,
	logo: { subject: 'a green cordless drill, side view', pitch: 'The tool everyone knows', stylised: false, measure: null },
	asOf: '2026-11-28T10:00:00.000Z',
	complete: false,
	...over
});

describe('guidelinesMarkdown', () => {
	const text = guidelinesMarkdown(input());

	it('has every chapter, in the order of the printed kit, with working contents links', () => {
		const chapters = [...text.matchAll(/^## (\d)\. (\w+)$/gm)].map((match) => match[2]);
		expect(chapters).toEqual(['Story', 'Logo', 'Colours', 'Typography', 'Voice', 'Imagery', 'Motion', 'Files']);
		for (const [i, title] of chapters.entries()) expect(text).toContain(`(#${i + 1}-${title.toLowerCase()})`);
		expect(text).toMatch(/^# Halde brand guidelines\n/);
		expect(text).toContain('Draft as of 28 November 2026.');
	});

	it('writes the story and the values as they are decided', () => {
		expect(text).toContain(draft.strategy.purpose!);
		for (const value of draft.chosen.values!) expect(text).toContain(`| ${value.value} | ${value.meaning.replace(/\|/g, '\\|')} |`);
	});

	it('gives every brand colour with all its values, and the dark one', () => {
		expect(text).toMatch(/\| Brand colour \| --primary \| .+ \| #1F6F54 \| rgb\(31 111 84\) \| hsl\(.+\) \| oklch\(.+\) \| cmyk\(.+\) \| #[0-9A-F]{6} \|/);
		expect(text).toContain('### Text on backgrounds');
		expect(text).toMatch(/### As CSS\n\n```css\n[^`]*--primary: /);
	});

	it('links files by absolute address and says why one is not there', () => {
		expect(text).toContain(`![Halde logo](${origin}/b/test/brand/export/logo.svg)`);
		expect(text).toContain(`[logo-mono-black.svg](${origin}/b/test/brand/export/logo-mono-black.svg)`);
		expect(text).toContain('- logo-animated.svg: not available yet (no animation is approved yet)');
		expect(text).toContain(`Install: \`npx shadcn@latest add ${origin}/b/test/brand/export/theme.json\``);
		expect(text).toContain('**The tool everyone knows.** A drawing of a green cordless drill');
	});

	it('sets type, voice, imagery and motion from the decisions', () => {
		expect(text).toContain('#### Bricolage Grotesque');
		expect(text).toContain(`> **${draft.chosen.voice!.samples.headline}**`);
		expect(text).toContain(draft.chosen.imagery!.summary);
		expect(text).toContain(`- Duration: \`${draft.chosen.motion!.duration}\``);
		expect(text).toContain('@media (prefers-reduced-motion: reduce)');
	});

	it('says what is not decided instead of making it up', () => {
		const bare: Draft = { ...draft, strategy: {}, chosen: {}, origins: {}, reasons: {} };
		const empty = guidelinesMarkdown(input({ draft: bare, logo: undefined, exports: [entry('logo.svg', 'logo', { unavailable: 'no logo yet' })] }));
		expect(empty).toContain('_The strategy is not decided yet._');
		expect(empty).toContain('_The values are not decided yet._');
		expect(empty).toContain('_The logo is not decided yet._');
		expect(empty).toContain('_The colour palette is not decided yet._');
		expect(empty).toContain('_The voice is not decided yet._');
		expect(empty).toContain('_The typefaces are not decided yet');
		expect(empty).not.toContain('undefined');
	});

	it('keeps table cells on one line and code fences closed', () => {
		const tricky: Draft = {
			...draft,
			chosen: { ...draft.chosen, values: [{ value: 'A | B', meaning: 'two\nlines', keywords: ['x'] }] }
		};
		const out = guidelinesMarkdown(input({ draft: tricky }));
		expect(out).toContain('| A \\| B | two lines | x |');
		expect((out.match(/^```/gm) ?? []).length % 2).toBe(0);
	});
});
