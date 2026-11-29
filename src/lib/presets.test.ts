/** Unit tests for the shape presets and the shape adopter (`server/adopt/adopters/shape.ts`). They live here because `adopt/index.ts` loads every file in `adopters/`, tests included. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Brand } from '#lib/brand-json.ts';
import { CONFIDENT, type Draft } from '#lib/brand.ts';
import type { Source } from '#lib/intake.ts';
import { MOTIONS, ROUNDNESS, SURFACES } from '#lib/presets.ts';
import { publicReason } from '#lib/exports.ts';
import { kitReason } from '#lib/components/kit/words/words.ts';
import { decides, type Evidence } from '#lib/server/adopt/index.ts';
import { curveOf, describeCurve, fitRadius, parseShadow, readMotion, readRoundness, readSurface, shadowKind, toRem, writeShadow } from '#lib/server/adopt/adopters/shape.ts';
import { CAPTURE_DIR } from '#lib/existing-fixture.ts';

/** The made-up bakery's capture (fixtures/existing) and helpers to bend it. */

const CAPTURE = CAPTURE_DIR;
const fixture = () => JSON.parse(readFileSync(`${CAPTURE}/brand.json`, 'utf8')) as Brand;
const site: Source = { id: 'website-fixture1', kind: 'website', name: 'lumenandrye.example', addedAt: '', status: 'read', captureId: 'x' };
const draft = { name: 'Lumen & Rye' } as Draft;

const evidence = (brand?: Brand, extracts: Evidence['extracts'] = []): Evidence => ({
	draft,
	sources: [site, ...extracts.map((entry) => entry.source)],
	extracts,
	...(brand ? { captured: { brand, source: site, captureId: 'x', dir: CAPTURE } } : {})
});

const entry = <T>(value: T, role: string, count = 4, page = 'http://site/index.html') => ({
	id: `e-${Math.random()}`,
	value,
	role,
	source: 'observed' as const,
	confidence: 0.6,
	evidence: [{ page, where: 'div', count }]
});

const pdf = (extract: Partial<Evidence['extracts'][number]['extract']>) => {
	const source: Source = { id: 'pdf-1', kind: 'pdf', name: 'guide.pdf', addedAt: '', status: 'read' };
	return { source, extract: { summary: '', notes: [], ...extract } };
};

describe('roundness', () => {
	it('reads 20 px cards as the xl step and keeps the pill buttons as a radius of their own', () => {
		const reading = readRoundness(evidence(fixture()))!;
		expect(reading.value.id).toBe('captured');
		expect(reading.value.radius).toBe('0.9rem');
		// xl is 1.4 times the radius: the cards come out at the 20 px they have on the site.
		expect(Math.abs(0.9 * 16 * 1.4 - 20)).toBeLessThan(0.5);
		expect(reading.reason).toMatch(/cards 20 px/);
		expect(reading.reason).toMatch(/buttons keep the pill as a radius of their own/);
		expect(reading.value.buttonRadius).toBe('9999px');
		expect(reading.value.note).toMatch(/buttons pill-shaped/);
		expect(reading.origin.from).toBe('captured');
		expect(reading.origin.sources).toEqual(['website-fixture1']);
		expect(reading.origin.confidence).toBeGreaterThanOrEqual(CONFIDENT);
		expect(reading.alternatives).toBeUndefined();
		expect(ROUNDNESS.some((preset) => preset.radius === reading.value.radius)).toBe(false);
	});

	it('offers the other reading and a preset when cards and buttons disagree', () => {
		const brand = fixture();
		brand.components.buttons[0].value.radius = 4; // square-ish buttons under 20 px cards
		brand.components.buttons[1].value.radius = 4;
		const reading = readRoundness(evidence(brand))!;
		expect(reading.reason).toMatch(/not consistent/);
		expect(reading.origin.confidence).toBeLessThan(CONFIDENT);
		expect(reading.alternatives?.length).toBe(2);
		expect(reading.alternatives?.[0].title).toBe('As the buttons');
		expect(reading.alternatives?.[0].value.radius).toBe('0.325rem');
		expect(ROUNDNESS.map((preset) => preset.id)).toContain(reading.alternatives?.[1].value.id);
	});

	it('keeps square corners square', () => {
		const brand = fixture();
		brand.components.card!.value.radius = 0;
		for (const button of brand.components.buttons) button.value.radius = 0;
		brand.shape.radii = [];
		expect(readRoundness(evidence(brand))!.value.radius).toBe('0rem');
	});

	it('treats a site with nothing but pills as its own case, with options', () => {
		const brand = fixture();
		brand.components.card = null;
		brand.shape.radii = brand.shape.radii.filter((radius) => radius.value.px >= 9999);
		const reading = readRoundness(evidence(brand))!;
		expect(reading.value.id).toBe('captured');
		expect(reading.origin.confidence).toBeLessThan(CONFIDENT);
		expect(reading.alternatives?.length).toBe(2);
	});

	it('a button is a pill when its radius is half its height', () => {
		const brand = fixture();
		brand.components.buttons[0].value.radius = 27; // height 53
		expect(readRoundness(evidence(brand))!.value.buttonRadius).toBe('9999px');
	});

	it('reads radii from a file without a capture, and says nothing without any', () => {
		const reading = readRoundness(evidence(undefined, [pdf({ radii: [8, 12] })]))!;
		expect(reading.value.radius).toBe('0.5rem');
		expect(reading.origin.sources).toEqual(['pdf-1']);
		expect(readRoundness(evidence(undefined, [pdf({})]))).toBeUndefined();
	});

	it('fits one radius to corners on several steps', () => {
		const corner = (px: number, step?: 'md' | 'xl') => ({ px, weight: 1, confidence: 0.6, what: 'x', pages: 1, ...(step ? { step } : {}) });
		expect(fitRadius([corner(14, 'xl'), corner(8, 'md')]).px).toBe(10);
		expect(fitRadius([corner(12)]).px).toBe(12);
		expect(toRem(14.2857)).toBe('0.9rem');
		expect(toRem(0)).toBe('0rem');
	});
});

describe('surface', () => {
	it("reads the cards' soft shadow in its own colour, no deeper than the soft preset", () => {
		const reading = readSurface(evidence(fixture()))!;
		expect(reading.value.id).toBe('captured');
		expect(reading.value.borderWidth).toBe('1px');
		expect(reading.value.outline).toBeUndefined();
		expect(reading.value.shadow.sm).toBe('0 8px 24px -12px rgba(43, 33, 27, 0.17)');
		expect(reading.value.shadow.md).toBe('0 12px 32px -18px rgba(43, 33, 27, 0.17)');
		expect(reading.value.shadow.lg).toBe('0 20px 32px -30px rgba(43, 33, 27, 0.17)');
		// Never in the text colour, which made a light halo in dark mode.
		expect(Object.values(reading.value.shadow).join(' ')).not.toMatch(/foreground/);
		expect(reading.reason).toMatch(/no border/);
		expect(reading.reason).toMatch(/Lost: cards there have no border/);
		expect(reading.origin.confidence).toBeGreaterThanOrEqual(CONFIDENT);
		expect(reading.alternatives).toBeUndefined();
	});

	it('reads a flat site with lines', () => {
		const brand = fixture();
		brand.components.card!.value.shadow = null;
		brand.components.card!.value.borderWidth = 1;
		brand.components.card!.value.borderColor = '#E7DAC5';
		brand.shape.shadows = [];
		const reading = readSurface(evidence(brand))!;
		expect(reading.value.shadow).toEqual({ sm: '0 0 #0000', md: '0 0 #0000', lg: '0 0 #0000' });
		expect(reading.value.note).toMatch(/no shadows/);
	});

	it('reads hard offset shadows with thick dark borders as an outlined surface', () => {
		const brand = fixture();
		brand.components.card!.value.shadow = '4px 4px 0px 0px rgb(0, 0, 0)';
		brand.components.card!.value.borderWidth = 2;
		brand.components.card!.value.borderColor = '#111111';
		brand.shape.shadows = [];
		const reading = readSurface(evidence(brand))!;
		expect(reading.value.outline).toBe(true);
		expect(reading.value.borderWidth).toBe('2px');
		expect(reading.value.shadow.sm).toBe('4px 4px 0 0 var(--foreground)');
		expect(reading.value.shadow.lg).toBe('16px 16px 0 0 var(--foreground)');
	});

	it('offers presets when the site mixes kinds of depth', () => {
		const brand = fixture();
		brand.shape.shadows = [entry('6px 6px 0px 0px rgb(0, 0, 0)', 'elevation', 40), entry('8px 8px 0px 0px rgb(0, 0, 0)', 'elevation', 40)];
		const reading = readSurface(evidence(brand))!;
		expect(reading.reason).toMatch(/mixes/);
		expect(reading.alternatives?.map((alternative) => alternative.value.id)).toEqual(['soft', 'flat']);
	});

	it('never copies a measured value as text', () => {
		expect(parseShadow('0 0 4px red; } body { color: red')).toBeUndefined();
		expect(parseShadow('url(x) 0 0')).toBeUndefined();
		const brand = fixture();
		brand.components.card!.value.shadow = '0 2px 4px expression(alert(1))';
		brand.shape.shadows = [];
		const reading = readSurface(evidence(brand))!;
		expect(JSON.stringify(reading.value)).not.toMatch(/expression|alert/);
	});

	it('parses and writes shadows', () => {
		const layers = parseShadow('rgba(43, 33, 27, 0.25) 0px 8px 24px -12px, inset 0 1px 0 rgb(255 255 255 / 0.5)')!;
		expect(layers).toHaveLength(2);
		expect(layers[1].inset).toBe(true);
		expect(shadowKind(layers)).toBe('soft');
		expect(shadowKind(parseShadow('0 0 0 1px rgba(0,0,0,0.1)')!)).toBe('none');
		expect(shadowKind(parseShadow('none')!)).toBe('none');
		expect(writeShadow(parseShadow('0 4px 12px rgba(255, 200, 0, 0.5)')!)).toBe('0 4px 12px 0 rgba(255, 200, 0, 0.5)');
	});
});

describe('motion', () => {
	it('reads 220 ms on the custom curve the site names as a variable', () => {
		const reading = readMotion(evidence(fixture()))!;
		expect(reading.value).toMatchObject({ id: 'captured', duration: '220ms', easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)' });
		expect(reading.value.note).toBe('Measured: 220 ms, starting quickly and settling gently.');
		expect(reading.reason).toMatch(/names as a variable/);
		expect(reading.origin.confidence).toBeGreaterThanOrEqual(CONFIDENT);
		expect(reading.alternatives).toBeUndefined();
		expect(MOTIONS.some((preset) => preset.duration === reading.value.duration)).toBe(false);
		// A capture from before motion was watched has no entrance to show.
		expect(reading.value.entrance).toBeUndefined();
	});

	it('offers the other duration and a preset when the site has two rhythms', () => {
		const brand = fixture();
		brand.motion.durations.push(entry({ value: '600ms', ms: 600 }, 'standard', 20) as never);
		const reading = readMotion(evidence(brand))!;
		expect(reading.origin.confidence).toBeLessThan(CONFIDENT);
		expect(reading.alternatives?.[0].value.duration).toBe('600ms');
		expect(MOTIONS.map((preset) => preset.id)).toContain(reading.alternatives?.[1].value.id);
	});

	it("does not trust the browser's default curve", () => {
		const brand = fixture();
		brand.motion.easings = [entry({ value: 'ease' }, 'easing', 30) as never];
		const reading = readMotion(evidence(brand))!;
		expect(reading.reason).toMatch(/default curve/);
		expect(reading.origin.confidence).toBeLessThan(CONFIDENT);
	});

	/** A duration as the capture writes it since it watches motion play. */
	const seen = (ms: number, role: string, value: Record<string, unknown> = {}, where = 'transition on background', confidence = 0.75) => ({
		...entry({ value: `${ms}ms`, ms, ...value }, role, 3),
		confidence,
		evidence: [{ page: 'http://site/index.html', where, count: 3 }]
	});

	/** A site with a scale of three hover durations, an entrance as the page opens and a reveal on scroll. */
	const lively = () => {
		const brand = fixture();
		brand.cssVariables = [];
		brand.motion.durations = [
			seen(150, 'hover', { name: 'color', trigger: 'hover', plays: 4, easing: 'ease-out' }, 'seen on hovering 4 links'),
			{ ...seen(220, 'hover', { name: 'background', trigger: 'hover', plays: 3, easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)' }, 'seen on hovering 3 buttons'), source: 'both' },
			seen(300, 'hover', { name: 'transform', trigger: 'hover', plays: 3, easing: 'ease-out' }, 'seen on hovering 3 cards'),
			seen(600, 'entrance', { name: 'entrance animations', trigger: 'load', plays: 2, easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)' }, 'entrance animation on 2 elements', 0.6),
			seen(500, 'reveal', { name: 'scroll reveal', trigger: 'scroll', plays: 1, easing: 'ease' }, 'entrance on scroll, seen on 1 section', 0.55)
		] as never;
		return brand;
	};

	it('decides a site with a scale of hover durations at the one the guideline backs, with its entrance', () => {
		const reading = readMotion(evidence(lively()))!;
		expect(reading.value).toMatchObject({ duration: '220ms', easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)', entrance: { duration: '600ms', easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)' } });
		expect(reading.origin.confidence).toBeGreaterThanOrEqual(CONFIDENT);
		expect(reading.alternatives).toBeUndefined();
		expect(decides(reading)).toBe(true);
		expect(reading.reason).toMatch(/^Hovering buttons on lumenandrye\.example changes their background in 220 ms/);
		expect(reading.reason).toMatch(/Things appear as a page opens over 600 ms; sections fade in on scroll over 500 ms\./);
		expect(reading.reason).toMatch(/Also seen: 150 and 300 ms\./);
		expect(reading.value.note).toBe('Measured: 220 ms, starting quickly and settling gently. Entrances take 600 ms.');
		// It stands in the public kit as written.
		expect(publicReason(reading.reason)).toBe(reading.reason);
		expect(kitReason(reading.reason, { strategy: {} } as Draft, false)).toBe(reading.reason);
	});

	it('takes the middle hover duration when no guideline speaks, and the curve it played with', () => {
		const brand = lively();
		brand.motion.durations[1].source = 'observed';
		brand.motion.durations[1].value.plays = 2;
		brand.motion.durations[0].value.plays = 5;
		const reading = readMotion(evidence(brand))!;
		// 150 (5), 220 (2), 300 (3): the middle by weight is 150.
		expect(reading.value.duration).toBe('150ms');
		expect(reading.value.easing).toBe('cubic-bezier(0, 0, 0.58, 1)');
		expect(decides(reading)).toBe(true);
		expect(reading.origin.confidence).toBeGreaterThanOrEqual(CONFIDENT);
	});

	it('does not take a slow slide that was never hovered for a rival of what was seen on hover', () => {
		const brand = lively();
		brand.motion.durations.push(seen(900, 'expressive', { name: 'transform' }, 'transition on transform') as never);
		brand.motion.durations[5].evidence[0].count = 40;
		const reading = readMotion(evidence(brand))!;
		expect(reading.value.duration).toBe('220ms');
		expect(decides(reading)).toBe(true);
	});

	it('keeps a site with entrances only at low confidence and does not call the entrance an interaction', () => {
		const brand = lively();
		brand.motion.durations = brand.motion.durations.filter((duration) => duration.role === 'entrance' || duration.role === 'reveal');
		const reading = readMotion(evidence(brand))!;
		expect(reading.origin.confidence).toBeLessThanOrEqual(0.4);
		expect(reading.reason).toMatch(/Nothing on lumenandrye\.example was seen answering the pointer/);
		expect(reading.reason).not.toMatch(/Transitions on|Hovering/);
		expect(reading.value.entrance).toEqual({ duration: '600ms', easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)' });
		// Nothing of the brand's own to choose between: only presets beside it.
		expect(reading.alternatives?.every((alternative) => !alternative.real && MOTIONS.includes(alternative.value))).toBe(true);
	});

	it('offers the other rhythm, never an entrance, when two far-apart durations are as common', () => {
		const brand = lively();
		brand.motion.durations = [
			seen(150, 'micro', { name: 'color' }, 'transition on color'),
			seen(600, 'expressive', { name: 'transform' }, 'transition on transform'),
			{ ...seen(400, 'entrance', { name: 'entrance animations', trigger: 'load', plays: 9 }, 'entrance animation on 9 elements'), evidence: [{ page: 'http://site/index.html', where: 'entrance animation on 9 elements', count: 9 }] }
		] as never;
		const reading = readMotion(evidence(brand))!;
		expect(decides(reading)).toBe(false);
		expect(reading.origin.confidence).toBeLessThan(CONFIDENT);
		expect([reading.value.duration, reading.alternatives?.[0].value.duration].sort()).toEqual(['150ms', '600ms']);
		expect(reading.alternatives?.[0].real).toBe(true);
		expect(reading.alternatives?.some((alternative) => alternative.value.duration === '400ms')).toBe(false);
		expect(reading.value.entrance?.duration).toBe('400ms');
	});

	it('does not lean on a reveal nobody saw play, nor on an ambient animation', () => {
		const brand = lively();
		brand.motion.durations = [
			brand.motion.durations[1],
			seen(700, 'reveal', { name: 'scroll reveal' }, 'entrance waiting off screen on 4 elements', 0.3),
			seen(1800, 'entrance', { name: 'entrance animations', trigger: 'load', plays: 1 }, 'entrance animation on 1 element')
		] as never;
		const reading = readMotion(evidence(brand))!;
		expect(reading.value.duration).toBe('220ms');
		expect(reading.value.entrance).toBeUndefined();
		expect(reading.value.note).toBe('Measured: 220 ms, starting quickly and settling gently.');
	});

	it('takes a reveal seen on scroll for the entrance when nothing plays as the page opens', () => {
		const brand = lively();
		brand.motion.durations = brand.motion.durations.filter((duration) => duration.role !== 'entrance');
		const reading = readMotion(evidence(brand))!;
		expect(reading.value.entrance).toEqual({ duration: '500ms', easing: 'cubic-bezier(0.25, 0.1, 0.25, 1)' });
		expect(reading.reason).toMatch(/Sections fade in on scroll over 500 ms\./);
	});

	it('says nothing when nothing moves', () => {
		const brand = fixture();
		brand.motion.durations = [entry({ value: '0s', ms: 0 }, 'standard') as never];
		expect(readMotion(evidence(brand))).toBeUndefined();
	});

	it('reads easings and describes curves', () => {
		expect(curveOf('ease-out')).toEqual([0, 0, 0.58, 1]);
		expect(curveOf('steps(4)')).toBeUndefined();
		expect(curveOf('cubic-bezier(1.2, 0, 0, 1)')).toBeUndefined();
		expect(describeCurve(curveOf('cubic-bezier(0.34, 1.56, 0.64, 1)')!)).toBe('with a slight overshoot');
		expect(describeCurve(curveOf('linear')!)).toBe('evenly, without easing');
		expect(describeCurve(curveOf('ease-in')!)).toBe('starting slowly and speeding up');
		expect(describeCurve(curveOf('ease-in-out')!)).toBe('easing in and out');
	});
});

describe('presets', () => {
	it('the soft surface draws its shadows in the text colour, so they show in dark mode', () => {
		const soft = SURFACES.find((surface) => surface.id === 'soft')!;
		for (const shadow of Object.values(soft.shadow)) {
			expect(shadow).toMatch(/var\(--foreground\)/);
			expect(shadow).not.toMatch(/rgb\(0 0 0/);
		}
	});
});
