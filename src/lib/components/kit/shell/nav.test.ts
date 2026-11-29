import { describe, expect, it } from 'vitest';
import type { Finding } from '#lib/audit.ts';
import type { Draft } from '#lib/brand.ts';
import type { ExportEntry } from '#lib/exports.ts';
import { KIT_PAGES } from '#lib/kit.ts';
import { DEFAULT_LOOK, type Look } from '#lib/theme.ts';
import { isBare, isCurrent, longDate, modeHref, openThings, ownModeOf, pageHref, quickDownloads, signOffReady, things } from './nav.ts';
import { heroWords, pictures, standing } from './previews.ts';

const finding = (over: Partial<Finding>): Finding => ({
	id: 'x',
	rule: 'x',
	area: 'colors',
	kind: 'wrong',
	severity: 'blocker',
	title: 'Something',
	detail: '',
	fix: '',
	...over
});

describe('modeHref', () => {
	it('keeps the other parameters and the hash', () => {
		const url = new URL('http://x/kit/components?sides=both#forms');
		expect(modeHref(url, 'dark')).toBe('/kit/components?sides=both&mode=dark#forms');
		expect(modeHref(new URL('http://x/kit/components?mode=dark&sides=both'), 'light')).toBe('/kit/components?sides=both');
	});
	it('writes light by leaving the mode out', () => {
		expect(modeHref(new URL('http://x/kit?mode=dark'), 'light')).toBe('/kit');
		expect(modeHref(new URL('http://x/kit'), 'dark')).toBe('/kit?mode=dark');
	});
	it('names light, and leaves dark out, for a brand whose own mode is dark', () => {
		expect(modeHref(new URL('http://x/kit'), 'light', 'dark')).toBe('/kit?mode=light');
		expect(modeHref(new URL('http://x/kit?mode=light&sides=both'), 'dark', 'dark')).toBe('/kit?sides=both');
	});
});

describe('ownModeOf', () => {
	it('is the palette’s own mode, light when it says none', () => {
		const draft = (ownMode?: 'light' | 'dark') => ({ chosen: { colors: { ownMode } } });
		expect(ownModeOf(draft('dark'))).toBe('dark');
		expect(ownModeOf(draft('light'))).toBe('light');
		expect(ownModeOf(draft())).toBe('light');
		expect(ownModeOf({ chosen: {} })).toBe('light');
		expect(ownModeOf(null)).toBe('light');
	});
});

describe('links and bare pages', () => {
	it('carries only the mode to another page', () => {
		expect(pageHref('/kit/colors', 'dark')).toBe('/kit/colors?mode=dark');
		expect(pageHref('/kit/colors', 'light')).toBe('/kit/colors');
		expect(pageHref('/kit/colors', 'light', 'dark')).toBe('/kit/colors?mode=light');
		expect(pageHref('/kit/colors', 'dark', 'dark')).toBe('/kit/colors');
	});
	it('knows the printed kit and single pieces', () => {
		expect(isBare(new URL('http://x/kit/print'), '/kit/print')).toBe(true);
		expect(isBare(new URL('http://x/b/acme/kit/print/'), '/b/acme/kit/print')).toBe(true);
		expect(isBare(new URL('http://x/kit/applications?only=slide'), '/kit/print')).toBe(true);
		expect(isBare(new URL('http://x/kit/printing'), '/kit/print')).toBe(false);
		expect(isBare(new URL('http://x/kit'), '/kit/print')).toBe(false);
	});
	it('marks the open page, with or without a trailing slash', () => {
		expect(isCurrent('/kit/', '/kit')).toBe(true);
		expect(isCurrent('/kit/colors', '/kit')).toBe(false);
	});
});

describe('openThings', () => {
	it('counts blocking findings and leaves accepted and minor ones out of the count', () => {
		const open = openThings(
			[
				finding({ id: 'a', title: 'A' }),
				finding({ id: 'b', title: 'B', severity: 'should' }),
				finding({ id: 'c', title: 'C', accepted: true })
			],
			[]
		);
		expect(open.count).toBe(1);
		expect(open.remarks).toBe(1);
		expect(things(open.count)).toBe('1 thing is');
		expect(things(3)).toBe('3 things are');
	});
	it('does not count a gate need twice when a finding already says it', () => {
		const open = openThings(
			[finding({ id: 'step-open:fonts', rule: 'step-open', area: 'fonts', title: 'fonts is not decided' })],
			[
				{ id: 'fonts', title: 'Typography', passed: false, missing: ['not decided: fonts', 'fonts: fonts is not decided'] },
				{ id: 'signoff', title: 'Sign-off', passed: false, missing: ['fonts: fonts is not decided'] }
			]
		);
		expect(open.count).toBe(1);
	});
	it('knows when only the sign-off is left', () => {
		const gates = [
			{ id: 'colors', title: 'Colour', passed: true, missing: [] },
			{ id: 'signoff', title: 'Sign-off', passed: false, missing: [] }
		];
		expect(signOffReady(gates, null)).toBe(true);
		expect(openThings([], gates).count).toBe(0);
		expect(signOffReady(gates, { at: '2026-11-01T00:00:00.000Z' })).toBe(false);
		expect(signOffReady([{ ...gates[0], passed: false, missing: ['not decided: colors'] }, gates[1]], null)).toBe(false);
		expect(signOffReady([], null)).toBe(false);
	});
	it('counts what the gates need that no finding says', () => {
		const open = openThings([], [{ id: 'collect', title: 'Collect', passed: false, missing: ['still reading: acme.com'] }]);
		expect(open.other).toEqual(['still reading: acme.com']);
		expect(open.count).toBe(1);
	});
});

describe('longDate', () => {
	it('writes the day in UTC', () => {
		expect(longDate('2026-11-28T23:30:00Z')).toBe('28 November 2026');
		expect(longDate('not a date')).toBe('');
	});
});

const entry = (file: string, unavailable?: string): ExportEntry => ({ file, title: file, what: '', group: 'data', href: `/brand/export/${file}`, unavailable });

describe('quickDownloads', () => {
	it('offers what can be had, in order, without the single logo next to the pack', () => {
		const picked = quickDownloads([entry('logo.svg'), entry('brand.json'), entry('logos.zip'), entry('brand-kit.zip', 'not yet'), entry('theme.css')]);
		expect(picked.map((e) => e.file)).toEqual(['logos.zip', 'theme.css', 'brand.json']);
	});
});

describe('the overview cards', () => {
	const draft = {
		name: 'Halde',
		idea: '',
		material: '',
		createdAt: '',
		strategy: { purpose: 'Why' },
		candidates: [],
		options: {},
		chosen: {},
		reasons: {},
		stale: []
	} as Draft;
	const page = (id: string) => KIT_PAGES.find((p) => p.id === id)!;
	it('says how far a page is', () => {
		expect(standing(page('story'), draft, [], 0)).toEqual({ ready: false, note: '1 of 7 sections' });
		expect(standing(page('colors'), draft, [], 0).ready).toBe(false);
		expect(standing(page('components'), draft, [], 0).ready).toBe(true);
		expect(standing(page('downloads'), draft, [entry('brand.json'), entry('x', 'no')], 0)).toEqual({ ready: true, note: '1 file' });
		expect(standing(page('story'), null, [], 0).note).toBe('Not started');
	});
	it('opens with the brand’s words, never a sentence cut short', () => {
		expect(heroWords(draft)).toEqual({ headline: 'Why', body: '' });
		const long = { ...draft, idea: 'A bakery.', strategy: { purpose: 'x'.repeat(120) } } as Draft;
		expect(heroWords(long)).toEqual({ headline: 'Halde', body: 'x'.repeat(120) });
		expect(heroWords({ ...draft, strategy: {}, idea: 'A bakery.' } as Draft)).toEqual({ headline: 'Halde', body: 'A bakery.' });
	});
	it('finds the brand’s own pictures, largest first', () => {
		const found = pictures([
			{ id: 's1', kind: 'website', name: 'a', addedAt: '', status: 'read', extract: { summary: '', notes: [], images: [{ file: 'img/a.jpg', width: 10, height: 10 }, { file: 'img/b.jpg', width: 100, height: 100 }] } },
			{ id: 's2', kind: 'image', name: 'b', addedAt: '', status: 'failed' }
		]);
		expect(found.map((p) => p.src)).toEqual(['/sources/s1/img/b.jpg', '/sources/s1/img/a.jpg']);
	});
});
