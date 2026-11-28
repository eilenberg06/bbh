/** Unit tests for the token exports: the value readers, the model, and each file against its format's rules. */
import { readFileSync } from 'node:fs';
import { transform } from 'lightningcss';
import { describe, expect, it } from 'vitest';
import { enterBrand } from '#lib/server/brands/test-support.ts';
import type { Draft } from '#lib/brand.ts';
import { SURFACES } from '#lib/presets.ts';
import { lookOf } from '#lib/theme.ts';
import type { ExportContext } from '../index.ts';
import { tokensCss, tokensScss } from './css.ts';
import { dtcgDark, dtcgResolver, dtcgTokens } from './dtcg.ts';
import { brandTokens } from './model.ts';
import { brandKotlin, brandSwift, colorsXml, kotlinPackage } from './native.ts';
import { studioTokens } from './studio.ts';
import { tailwindPreset, tailwindTheme } from './tailwind.ts';
import { curveOf, msOf, pxOf, resolveColor, rgbaOf, shadowLayers } from './values.ts';

enterBrand();

const fresh = () => JSON.parse(readFileSync('fixtures/fresh/draft.json', 'utf8')) as Draft;

const contextOf = (draft: Draft): ExportContext => ({
	draft,
	look: lookOf(draft),
	origin: 'http://localhost:5173',
	logo: undefined,
	fetch: globalThis.fetch
});

/** An existing brand as adoption leaves it: captured values that are no preset, a file face, a system face. */
function captured(): Draft {
	const draft = fresh();
	draft.name = 'Lumen & Rye';
	draft.chosen.roundness = { id: 'captured', title: 'As on the site', note: 'Measured.', radius: '20px' };
	draft.chosen.motion = { id: 'captured', title: 'As on the site', note: 'Measured.', duration: '0.22s', easing: 'ease-out' };
	draft.chosen.surface = {
		id: 'captured',
		title: 'As on the site',
		note: 'Measured.',
		borderWidth: '1px',
		shadow: {
			sm: '0 2px 6px 0 color-mix(in oklab, var(--foreground) 12%, transparent)',
			md: 'inset 0 1px 0 0 rgba(255, 255, 255, 0.5), 0 6px 18px 0 color-mix(in oklab, var(--foreground) 12%, transparent)',
			lg: '0 16px 48px 0 color-mix(in oklab, var(--foreground) 12%, transparent)'
		}
	};
	draft.chosen.fonts = {
		...draft.chosen.fonts!,
		id: 'captured',
		heading: {
			family: 'Fraunces Display',
			weights: [400, 700],
			fallback: 'ui-serif, Georgia, serif',
			source: 'files',
			files: [{ url: '/sources/font-1/fraunces.woff2', weight: '400 700', style: 'normal' }]
		},
		body: { family: 'Avenir Next', weights: [400, 600], fallback: 'ui-sans-serif, system-ui, sans-serif', source: 'system' }
	};
	draft.origins = { roundness: { from: 'captured', sources: ['website-1'], confidence: 0.8, note: 'Cards 20 px on 4 pages' } };
	return draft;
}

describe('value readers', () => {
	it('reads lengths, times and curves in their CSS forms', () => {
		expect(pxOf('0.3rem')).toBe(4.8);
		expect(pxOf('20px')).toBe(20);
		expect(pxOf('0')).toBe(0);
		expect(pxOf('auto')).toBeUndefined();
		expect(msOf('0.22s')).toBe(220);
		expect(msOf('150ms')).toBe(150);
		expect(curveOf('ease-out')).toEqual({ curve: [0, 0, 0.58, 1], exact: true });
		expect(curveOf('cubic-bezier(0.34, 1.56, 0.64, 1)')).toEqual({ curve: [0.34, 1.56, 0.64, 1], exact: true });
		expect(curveOf('steps(4)').exact).toBe(false);
	});

	it('resolves a theme colour inside color-mix to the colour with its share as alpha', () => {
		const tokens = lookOf(fresh()).colors.light;
		const mixed = rgbaOf(resolveColor('color-mix(in oklab, var(--foreground) 7%, transparent)', tokens), 'x');
		const text = rgbaOf(resolveColor(tokens.foreground, tokens), 'y');
		expect(mixed.alpha).toBe(0.07);
		expect(mixed.hex).toBe(text.hex);
		// Two colours mixed half and half sit between them.
		const grey = rgbaOf(resolveColor('color-mix(in srgb, white, black)', tokens), 'z');
		expect(grey.srgb[0]).toBeCloseTo(0.5, 2);
	});

	it('reads shadows per mode and leaves out layers that draw nothing', () => {
		const look = lookOf(fresh());
		expect(shadowLayers('0 0 #0000', look.colors.light)).toEqual([]);
		const soft = SURFACES[1].shadow.md;
		const light = shadowLayers(soft, look.colors.light)!;
		const dark = shadowLayers(soft, look.colors.dark)!;
		expect(light).toHaveLength(2);
		expect(light[0]).toMatchObject({ x: 0, y: 4, blur: 12, spread: -2 });
		expect(light[0].color.alpha).toBe(0.11);
		// Drawn in the text colour: dark in light mode, light in dark mode.
		expect(light[0].color.oklch[0]).toBeLessThan(0.3);
		expect(dark[0].color.oklch[0]).toBeGreaterThan(0.8);
		expect(shadowLayers('wobbly', look.colors.light)).toBeUndefined();
	});

	it('maps a colour outside sRGB into it for the hex, and keeps OKLCH as it was', () => {
		const rgba = rgbaOf(resolveColor('oklch(0.7 0.4 145)', lookOf(fresh()).colors.light), 'oklch(0.7 0.4 145)');
		expect(rgba.oklch).toEqual([0.7, 0.4, 145]);
		expect(rgba.srgb.every((v) => v >= 0 && v <= 1)).toBe(true);
	});
});

// ---------- the W3C format's rules, checked by hand ----------

type Node = Record<string, unknown>;
const TYPES = ['color', 'dimension', 'fontFamily', 'fontWeight', 'duration', 'cubicBezier', 'number', 'shadow', 'transition', 'typography', 'border', 'strokeStyle', 'gradient'];
const SPACES = ['srgb', 'srgb-linear', 'hsl', 'hwb', 'lab', 'lch', 'oklab', 'oklch', 'display-p3', 'a98-rgb', 'prophoto-rgb', 'rec2020', 'xyz-d65', 'xyz-d50'];

/** Every problem with a token file under the Design Tokens format 2025.10, as paths and reasons. */
function dtcgProblems(file: Node, others: Node[] = []): string[] {
	const problems: string[] = [];
	const tokens = new Map<string, { type?: string; value: unknown }>();
	const walk = (node: Node, path: string[], inherited?: string) => {
		const type = (node.$type as string | undefined) ?? inherited;
		if (node.$type !== undefined && !TYPES.includes(node.$type as string)) problems.push(`${path.join('.')}: unknown $type ${node.$type}`);
		if ('$value' in node) {
			const children = Object.keys(node).filter((key) => !key.startsWith('$'));
			if (children.length) problems.push(`${path.join('.')}: a token with children`);
			tokens.set(path.join('.'), { type, value: node.$value });
			return;
		}
		for (const [key, child] of Object.entries(node)) {
			if (key.startsWith('$')) {
				if (!['$type', '$description', '$extensions', '$deprecated', '$schema'].includes(key)) problems.push(`${path.join('.')}: unknown property ${key}`);
				continue;
			}
			if (/[{}.]/.test(key)) problems.push(`${[...path, key].join('.')}: name holds { } or .`);
			if (typeof child !== 'object' || child === null || Array.isArray(child)) problems.push(`${[...path, key].join('.')}: not a group or token`);
			else walk(child as Node, [...path, key], type);
		}
	};
	walk(file, []);
	for (const other of others) walk(other, []);
	const reference = (value: unknown) => typeof value === 'string' && /^\{[^{}]+\}$/.test(value);
	const typeOf = (path: string): string | undefined => {
		const token = tokens.get(path);
		if (!token) return undefined;
		return token.type ?? (reference(token.value) ? typeOf((token.value as string).slice(1, -1)) : undefined);
	};
	const dimension = (v: unknown) => {
		const d = v as Node;
		return reference(v) || (typeof d?.value === 'number' && (d.unit === 'px' || d.unit === 'rem'));
	};
	const color = (v: unknown) => {
		if (reference(v)) return true;
		const c = v as Node;
		return (
			SPACES.includes(c?.colorSpace as string) &&
			Array.isArray(c.components) &&
			c.components.length === 3 &&
			c.components.every((x) => typeof x === 'number' || x === 'none') &&
			(c.alpha === undefined || (typeof c.alpha === 'number' && c.alpha >= 0 && c.alpha <= 1)) &&
			(c.hex === undefined || /^#[0-9a-f]{6}$/i.test(c.hex as string))
		);
	};
	const check: Record<string, (v: unknown) => boolean> = {
		color,
		dimension,
		number: (v) => typeof v === 'number',
		fontFamily: (v) => typeof v === 'string' || (Array.isArray(v) && v.every((x) => typeof x === 'string')),
		fontWeight: (v) => (typeof v === 'number' && v >= 1 && v <= 1000) || typeof v === 'string',
		duration: (v) => typeof (v as Node)?.value === 'number' && ['ms', 's'].includes((v as Node).unit as string),
		cubicBezier: (v) =>
			reference(v) || (Array.isArray(v) && v.length === 4 && v.every((x) => typeof x === 'number') && v[0] >= 0 && v[0] <= 1 && v[2] >= 0 && v[2] <= 1),
		shadow: (v) =>
			(Array.isArray(v) ? v : [v]).every((s: Node) => color(s.color) && ['offsetX', 'offsetY', 'blur', 'spread'].every((k) => dimension(s[k]))),
		transition: (v) => ['duration', 'delay'].every((k) => reference((v as Node)[k]) || check.duration((v as Node)[k])) && check.cubicBezier((v as Node).timingFunction),
		typography: (v) => {
			const t = v as Node;
			return (
				(reference(t.fontFamily) || check.fontFamily(t.fontFamily)) &&
				dimension(t.fontSize) &&
				(reference(t.fontWeight) || check.fontWeight(t.fontWeight)) &&
				dimension(t.letterSpacing) &&
				typeof t.lineHeight === 'number'
			);
		}
	};
	for (const [path, token] of tokens) {
		const type = typeOf(path);
		if (!type) problems.push(`${path}: no type`);
		else if (reference(token.value)) {
			if (!tokens.has((token.value as string).slice(1, -1))) problems.push(`${path}: reference to nothing`);
		} else if (!check[type]?.(token.value)) problems.push(`${path}: not a valid ${type}`);
		// References inside composite values must point at tokens too.
		for (const inner of JSON.stringify(token.value).match(/\{[^{}"]+\}/g) ?? [])
			if (!tokens.has(inner.slice(1, -1))) problems.push(`${path}: ${inner} points at nothing`);
	}
	return problems;
}

describe('tokens.json and its dark mode and resolver', () => {
	for (const [name, draft] of [
		['fresh', fresh()],
		['captured', captured()],
		['nothing decided', { ...fresh(), chosen: {} } as Draft]
	] as const) {
		it(`follow the format's rules (${name})`, () => {
			const tokens = brandTokens(contextOf(draft));
			const base = dtcgTokens(tokens);
			expect(dtcgProblems(base)).toEqual([]);
			expect(dtcgProblems(dtcgDark(tokens))).toEqual([]);
			const resolver = dtcgResolver(tokens) as Node;
			expect(resolver.version).toBe('2025.10');
			const contexts = ((resolver.modifiers as Node).mode as Node).contexts as Record<string, Node[]>;
			expect(Object.keys(contexts)).toEqual(['light', 'dark']);
			// Each context laid over the base is still a valid file, and changes only existing paths.
			for (const context of Object.values(contexts)) expect(dtcgProblems(context[0])).toEqual([]);
		});
	}

	it('writes colours in OKLCH with the hex fallback, and both modes', () => {
		const tokens = brandTokens(contextOf(fresh()));
		const base = dtcgTokens(tokens) as { color: Record<string, { $value: Node; $description: string }> };
		const dark = dtcgDark(tokens) as typeof base;
		expect(base.color.primary.$value).toEqual({ colorSpace: 'oklch', components: [0.486, 0.088, 166.23], hex: expect.stringMatching(/^#[0-9a-f]{6}$/) });
		expect(dark.color.primary.$value.components).not.toEqual(base.color.primary.$value.components);
		expect(base.color.primary.$description).toMatch(/brand colour/);
	});

	it('keeps captured values as measured', () => {
		const base = dtcgTokens(brandTokens(contextOf(captured()))) as Record<string, Record<string, { $value: unknown }>>;
		expect(base.radius.lg.$value).toEqual({ value: 20, unit: 'px' });
		expect(base.radius.xl.$value).toEqual({ value: 28, unit: 'px' });
		expect(base.duration.standard.$value).toEqual({ value: 220, unit: 'ms' });
		expect(base.easing.standard.$value).toEqual([0, 0, 0.58, 1]);
		const md = base.shadow.md.$value as Node[];
		expect(md).toHaveLength(2);
		expect(md[0]).toMatchObject({ inset: true });
		expect((base.font as unknown as Record<string, Record<string, { $value: string[] }>>).family.heading.$value).toEqual(['Fraunces Display', 'ui-serif', 'Georgia', 'serif']);
	});
});

describe('tokens.studio.json', () => {
	it('has the sets, the themes in one group, and the set order', () => {
		const file = studioTokens(brandTokens(contextOf(fresh()))) as Node;
		expect(Object.keys(file)).toEqual(['global', 'light', 'dark', '$themes', '$metadata']);
		expect(file.$metadata).toEqual({ tokenSetOrder: ['global', 'light', 'dark'] });
		const themes = file.$themes as { name: string; group: string; selectedTokenSets: Record<string, string> }[];
		expect(themes.map((t) => [t.name, t.group])).toEqual([
			['Light', 'Mode'],
			['Dark', 'Mode']
		]);
		expect(themes[1].selectedTokenSets).toEqual({ global: 'enabled', dark: 'enabled' });
		// Every token has a value and a type; every reference points at a token of the sets.
		const paths = new Set<string>();
		const refs: string[] = [];
		const walk = (node: Node, path: string[]) => {
			if ('value' in node && 'type' in node) {
				paths.add(path.join('.'));
				for (const ref of JSON.stringify(node.value).match(/\{[^{}"]+\}/g) ?? []) refs.push(ref.slice(1, -1));
				return;
			}
			for (const [key, child] of Object.entries(node)) walk(child as Node, [...path, key]);
		};
		for (const set of ['global', 'light', 'dark']) walk(file[set] as Node, []);
		expect(refs.filter((ref) => !paths.has(ref))).toEqual([]);
		const light = (file.light as { color: Record<string, { value: string }> }).color;
		expect(light.primary.value).toMatch(/^#[0-9a-f]{6}$/);
	});
});

describe('tokens.css', () => {
	for (const [name, draft] of [
		['fresh', fresh()],
		['captured', captured()]
	] as const)
		it(`parses as CSS without warnings (${name})`, () => {
			const css = tokensCss(brandTokens(contextOf(draft)));
			const result = transform({ filename: 'tokens.css', code: Buffer.from(css), errorRecovery: false });
			expect(result.warnings).toEqual([]);
			expect(css).toMatch(/--color-primary: oklch\(0\.486 0\.088 166\.23\);/);
			expect(css).toMatch(/@supports not \(/);
		});

	it('keeps a name that would end a comment, or break a line, inside the comments', () => {
		const draft = { ...captured(), name: 'Ace */ body { color: red }\nLtd' };
		const tokens = brandTokens(contextOf(draft));
		const css = tokensCss(tokens);
		expect(transform({ filename: 'x.css', code: Buffer.from(css), errorRecovery: false }).warnings).toEqual([]);
		expect(css).not.toContain('color: red }\n');
		expect(tailwindPreset(tokens)).toMatch(/^\/\*\*\n \* Ace \* \/ body/);
		expect(brandSwift(tokens)).toContain('/// The design tokens of Ace * / body { color: red } Ltd.');
	});

	it('loads file faces with absolute addresses and leaves system faces out of Google', () => {
		const tokens = brandTokens(contextOf(captured()));
		const css = tokensCss(tokens);
		expect(css).toContain('src: url("http://localhost:5173/b/test/sources/font-1/fraunces.woff2") format("woff2")');
		expect(tokens.googleFonts).toBe('https://fonts.googleapis.com/css2?family=Fira+Code:wght@400;500&display=swap');
		// The captured shadow in the text colour gets a resolved copy for old browsers, per mode.
		expect(css.match(/--shadow-sm: 0 2px 6px 0 rgba\(/g)).toHaveLength(2);
	});
});

describe('tokens.scss', () => {
	it('balances its brackets and ends every declaration', () => {
		const scss = tokensScss(brandTokens(contextOf(captured())));
		const code = scss.replace(/"[^"\n]*"/g, '""').replace(/\/\/[^\n]*/g, '');
		let depth = 0;
		for (const char of code) {
			if ('({'.includes(char)) depth++;
			if (')}'.includes(char)) depth--;
			expect(depth).toBeGreaterThanOrEqual(0);
		}
		expect(depth).toBe(0);
		for (const line of code.split('\n').map((l) => l.trim()).filter(Boolean))
			expect(/[;{},(]$/.test(line) || /^\)/.test(line) || /^"[^"]*": /.test(line), line).toBe(true);
		expect(scss).toMatch(/^\$color-primary: #[0-9a-f]{6} !default;$/m);
		expect(scss).toMatch(/^\$color-primary-oklch: oklch\(0\.486 0\.088 166\.23\) !default;$/m);
		expect(scss).toMatch(/^\$radius: 20px !default;$/m);
	});
});

describe('Tailwind', () => {
	it('the preset loads as a CommonJS module and reads the variables it sets', () => {
		const source = tailwindPreset(brandTokens(contextOf(fresh())));
		const module = { exports: {} as Record<string, unknown> };
		new Function('module', 'exports', 'require', source)(module, module.exports, () => {
			throw new Error('the preset must not require anything');
		});
		const preset = module.exports as { theme: { extend: { colors: Record<string, unknown> } }; plugins: ((api: { addBase(x: Node): void }) => void)[] };
		expect(preset.theme.extend.colors.background).toBe('hsl(var(--background) / <alpha-value>)');
		let base: Node = {};
		preset.plugins[0]({ addBase: (x) => (base = x) });
		expect((base[':root'] as Record<string, string>)['--primary']).toMatch(/^\d+(\.\d)? \d+(\.\d)?% \d+(\.\d)?%$/);
		expect(Object.keys(base['.dark'] as Node)).toContain('--primary');
	});

	it('the Tailwind 4 theme parses as CSS', () => {
		const css = tailwindTheme(brandTokens(contextOf(captured())));
		expect(css).toMatch(/@theme \{[^}]*--color-primary: oklch/);
		expect(css).toContain('--radius-lg: 1.25rem;');
		expect(css).toContain('--shadow-sm: 0 2px 6px 0 color-mix(in oklab, var(--color-foreground) 12%, transparent);');
		const result = transform({ filename: 'tailwind.css', code: Buffer.from(css), errorRecovery: true });
		expect(result.warnings.filter((w) => !/Unknown at rule: @(theme|custom-variant)/.test(w.message))).toEqual([]);
	});
});

describe('native files', () => {
	it('Brand.swift declares every colour, style, radius and shadow, and balances its braces', () => {
		const swift = brandSwift(brandTokens(contextOf(captured())));
		for (const name of ['background', 'cardForeground', 'chart5', 'heading1', 'xxl', 'borderWidth', 'animation'])
			expect(swift).toMatch(new RegExp(`public static (let|var) ${name}\\b`));
		expect(swift).toContain('public static func heading(size: CGFloat');
		// The system face is the system's own font, not a custom one that could be missing.
		expect(swift).toContain('.system(size: size, weight: weight, design: .default)');
		const code = swift.replace(/"[^"\n]*"/g, '""').replace(/\/\/[^\n]*/g, '');
		expect(code.split('{').length).toBe(code.split('}').length);
		expect(code.split('(').length).toBe(code.split(')').length);
	});

	it('Brand.kt names a valid package and balances its brackets', () => {
		const kotlin = brandKotlin(brandTokens(contextOf(captured())));
		expect(kotlin).toMatch(/^package lumenandrye\.brand$/m);
		expect(kotlinPackage('in')).toBe('in_.brand');
		expect(kotlin).toMatch(/val primaryForeground: Color,/);
		expect(kotlin).toMatch(/radiusLg: Dp = 20\.dp/);
		expect(kotlin).toMatch(/CubicBezierEasing\(0\.0f, 0\.0f, 0\.58f, 1\.0f\)/);
		const code = kotlin.replace(/\/\/[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
		expect(code.split('{').length).toBe(code.split('}').length);
		expect(code.split('(').length).toBe(code.split(')').length);
	});

	it('colors.xml is well-formed and has every role in Android notation', () => {
		const xml = colorsXml(brandTokens(contextOf(fresh())), 'dark');
		expect(xml.match(/<color name="brand_[a-z0-9_]+">#([0-9A-F]{6}|[0-9A-F]{8})<\/color>/g)).toHaveLength(23);
		for (const comment of xml.match(/<!--([\s\S]*?)-->/g) ?? []) expect(comment.slice(4, -3)).not.toContain('--');
	});
});
