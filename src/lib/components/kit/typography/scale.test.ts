import { describe, expect, it } from 'vitest';
import type { FontSystem } from '#lib/brand.ts';
import { FONT_SYSTEMS } from '#lib/presets.ts';
import { declarations, fontSize, nearestWeight, ratioFor, scaleCss, scaleTailwind, stepCss, typeScale } from './scale.ts';
import { absolute, facesOf, fileName, fontFaceRules, formatOf, googleHref, onServer, weightName } from './faces.ts';
import { typeRules } from './rules.ts';

const preset = (id: string) => FONT_SYSTEMS.find((system) => system.id === id)!;

describe('ratioFor', () => {
	it('gives a one-weight or serif heading face room, and compact sans faces a tight ratio', () => {
		expect(ratioFor(preset('headline')).ratio).toBe(1.333); // Anton, one weight
		expect(ratioFor(preset('instrument')).ratio).toBe(1.333); // Instrument Serif
		expect(ratioFor(preset('fraunces')).ratio).toBe(1.333); // serif
		expect(ratioFor(preset('minimal')).ratio).toBe(1.25); // Geist for both
		expect(ratioFor(preset('studio')).ratio).toBe(1.25); // bold character
		expect(ratioFor(preset('swiss')).ratio).toBe(1.2); // modern sans
	});
});

describe('typeScale', () => {
	for (const system of FONT_SYSTEMS)
		it(`is a sound scale for ${system.id}`, () => {
			const scale = typeScale(system);
			const ids = scale.steps.map((step) => step.id);
			expect(ids).toEqual(['display', 'h1', 'h2', 'h3', 'h4', 'lead', 'body', 'small', 'caption', 'code']);
			const headings = scale.steps.filter((step) => step.role === 'heading');
			// Headings get smaller step by step, on wide screens and on phones.
			for (let i = 1; i < headings.length; i++) {
				expect(headings[i].px).toBeLessThan(headings[i - 1].px);
				expect(headings[i].minPx).toBeLessThan(headings[i - 1].minPx);
			}
			for (const step of scale.steps) {
				expect(step.minPx).toBeLessThanOrEqual(step.px);
				expect(step.lineHeight).toBeGreaterThanOrEqual(1);
				expect(step.lineHeight).toBeLessThanOrEqual(1.7);
				const face = step.role === 'heading' ? system.heading : step.role === 'mono' ? system.mono : system.body;
				expect(face.weights).toContain(step.weight);
			}
			// The steps the components fix.
			expect(scale.steps.find((step) => step.id === 'body')!.px).toBe(16);
			expect(scale.steps.find((step) => step.id === 'small')!.px).toBe(14);
			expect(scale.steps.find((step) => step.id === 'caption')!.px).toBe(12);
			// Text lines sit on the 4 px grid.
			for (const id of ['lead', 'body', 'small', 'caption']) {
				const step = scale.steps.find((entry) => entry.id === id)!;
				expect(Math.round(step.px * step.lineHeight) % 4).toBe(0);
			}
		});

	it('steps by a smaller ratio on phones', () => {
		const scale = typeScale(preset('fraunces'));
		expect(scale.minRatio).toBe(1.2);
		const display = scale.steps[0];
		expect(display.px).toBe(Math.round(16 * 1.333 ** 5));
		expect(display.minPx).toBe(Math.round(16 * 1.2 ** 5));
	});
});

describe('CSS', () => {
	const scale = typeScale(preset('fraunces'));
	const display = scale.steps[0];
	const body = scale.steps.find((step) => step.id === 'body')!;

	it('writes a fluid size that meets both ends', () => {
		const css = fontSize(display);
		const [, min, intercept, slope, max] = css.match(/^clamp\(([\d.]+)rem, ([-\d.]+)rem \+ ([\d.]+)vw, ([\d.]+)rem\)$/)!.map(Number);
		expect(min * 16).toBeCloseTo(display.minPx, 1);
		expect(max * 16).toBeCloseTo(display.px, 1);
		// At 320 px the middle term is the phone size, at 1280 px the wide one.
		expect(intercept * 16 + (slope / 100) * 320).toBeCloseTo(display.minPx, 0);
		expect(intercept * 16 + (slope / 100) * 1280).toBeCloseTo(display.px, 0);
		expect(fontSize(body)).toBe('1rem');
	});

	it('sets each step through the theme variables', () => {
		expect(declarations(display)[0]).toEqual(['font-family', 'var(--font-heading)']);
		expect(declarations(body)[0]).toEqual(['font-family', 'var(--font-sans)']);
		expect(stepCss(display, preset('fraunces'))).toContain('.text-display {');
		expect(stepCss(display, preset('fraunces'))).toContain('Fraunces 600');
		expect(scaleCss(scale)).toContain('.text-caption {');
		const tailwind = scaleTailwind(scale);
		expect(tailwind).toContain('@theme {');
		expect(tailwind).toContain('--text-h1--line-height:');
		expect(tailwind.match(/--text-[a-z0-9]+: /g)).toHaveLength(scale.steps.length);
	});
});

describe('faces', () => {
	it('lists one family once with all its roles', () => {
		const faces = facesOf(preset('minimal'));
		expect(faces.map((entry) => entry.face.family)).toEqual(['Geist', 'Geist Mono']);
		expect(faces[0].roles).toEqual(['heading', 'body']);
		expect(faces[0].vars).toEqual(['--font-heading', '--font-sans']);
	});

	it('merges the weights of a family used twice', () => {
		const system: FontSystem = {
			...preset('minimal'),
			heading: { ...preset('minimal').heading, weights: [700, 800] },
			body: { ...preset('minimal').body, weights: [400] }
		};
		expect(facesOf(system)[0].face.weights).toEqual([400, 700, 800]);
	});

	it('writes @font-face rules for a face with files, with absolute addresses', () => {
		const rules = fontFaceRules(
			{
				family: 'Lumen Grotesk',
				weights: [400, 700],
				fallback: 'sans-serif',
				source: 'files',
				files: [
					{ url: '/sources/abc/LumenGrotesk-Regular.woff2', weight: '400', style: 'normal' },
					{ url: '/sources/abc/LumenGrotesk-Bold.ttf?v=2', weight: '700', style: 'italic', format: 'truetype' }
				]
			},
			'https://brand.example',
			(path) => `/b/halde${path}`
		);
		expect(rules).toContain('src: url("https://brand.example/b/halde/sources/abc/LumenGrotesk-Regular.woff2") format("woff2");');
		expect(rules).toContain('font-style: italic;');
		expect(rules.match(/@font-face/g)).toHaveLength(2);
	});

	it('names files, formats and weights', () => {
		expect(formatOf('/a/b.otf')).toBe('opentype');
		expect(formatOf('/a/b')).toBeUndefined();
		expect(fileName('/sources/x/My%20Font.woff2?x=1')).toBe('My Font.woff2');
		expect(absolute('https://cdn.example/f.woff2', 'http://localhost')).toBe('https://cdn.example/f.woff2');
		expect(onServer('https://cdn.example/f.woff2', (path) => `/b/x${path}`)).toBe('https://cdn.example/f.woff2');
		expect(onServer('/sources/a/f.woff2', (path) => `/b/x${path}`)).toBe('/b/x/sources/a/f.woff2');
		expect(weightName(600)).toBe('Semibold');
		expect(weightName(450)).toBe('Weight 450');
		expect(googleHref(preset('fraunces').heading)).toBe('https://fonts.googleapis.com/css2?family=Fraunces:wght@400;500;600;700&display=swap');
		expect(nearestWeight({ family: 'X', fallback: '', weights: [300, 700] }, 500)).toBe(300);
	});
});

describe('typeRules', () => {
	it('warns about faked weights where a face has one weight', () => {
		const rules = typeRules(preset('headline'), typeScale(preset('headline')));
		expect(rules.find((rule) => rule.id === 'one-weight')?.css).toBe('font-synthesis: none;');
		expect(typeRules(preset('fraunces'), typeScale(preset('fraunces'))).some((rule) => rule.id === 'one-weight')).toBe(false);
	});

	it('speaks of one family when headings and text share it', () => {
		const rules = typeRules(preset('minimal'), typeScale(preset('minimal')));
		expect(rules.find((rule) => rule.id === 'pairing')?.title).toBe('One family: Geist');
	});

	it('says when the text face has no bold', () => {
		const system: FontSystem = { ...preset('fraunces'), body: { ...preset('fraunces').body, weights: [400] } };
		const rule = typeRules(system, typeScale(system)).find((entry) => entry.id === 'weights');
		expect(rule?.title).toContain('has no bold');
	});

	it('names two weights, not the same one twice, for a text face without a medium', () => {
		const system: FontSystem = { ...preset('fraunces'), body: { ...preset('fraunces').body, weights: [400, 700] } };
		const rule = typeRules(system, typeScale(system)).find((entry) => entry.id === 'weights')!;
		expect(rule.title).toBe('Two weights of text');
		expect(rule.text.match(/Regular 400/g)).toHaveLength(1);
	});
});
