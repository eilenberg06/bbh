// Tests of the logo rules (../logo.ts) on the Halde F13 drawing, the bakery wordmark and small made-up SVGs.
// They live in this folder because the audit loads every .ts file directly in rules/ as a rule.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Finding } from '#lib/audit.ts';
import type { Brand } from '#lib/brand-json.ts';
import type { Draft } from '#lib/brand.ts';
import type { Extract, Source } from '#lib/intake.ts';
import type { AuditContext } from '../../index.ts';
import { inspect, materialLogos, pathBounds, rules } from '../logo.ts';
import { CAPTURE_DIR, LOGO_ID } from '#lib/existing-fixture.ts';

const fresh = () => JSON.parse(readFileSync('fixtures/fresh/draft.json', 'utf8')) as Draft;
const existing = (): Draft => ({ ...fresh(), name: 'Lumen & Rye', path: 'existing' });
const halde = readFileSync('fixtures/fresh/logo-1.svg', 'utf8');
const bakery = readFileSync('fixtures/site/logo.svg', 'utf8');
const captured = (): Brand =>
	JSON.parse(readFileSync(`${CAPTURE_DIR}/brand.json`, 'utf8')) as Brand;

const PIXEL = 'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAEElEQVR4nGP4z8AARAwQCgAf7gP9i18U1AAAAABJRU5ErkJggg==';

const context = (part: Partial<AuditContext> = {}): AuditContext => ({ draft: fresh(), sources: [], extracts: [], ...part });

async function run(part: Partial<AuditContext> = {}): Promise<Finding[]> {
	const found: Finding[] = [];
	for (const rule of rules) found.push(...(await rule.check(context(part))));
	return found;
}

const ids = (findings: Finding[]) => findings.map((finding) => finding.id).sort();

const source = (id: string, part: Partial<Source>): Source => ({
	id,
	kind: 'logo',
	name: id,
	addedAt: '2026-11-28T00:00:00.000Z',
	status: 'read',
	...part
});

const withLogos = (logos: Extract['logos'], name = 'upload.png') => {
	const from = source('logo-1', { kind: 'image', name, file: { name, type: 'image/png', size: 10, path: name } });
	return { sources: [from], extracts: [{ source: from, extract: { summary: '', notes: [], logos } }] };
};

/** The tools an alternative may call, with the inputs they take. */
const TOOLS: Record<string, string[]> = { draw_logo: ['name', 'subject', 'stylised'], adopt_brand: ['name', 'redo'], choose_logo: ['logo'], get_upload_link: ['kind'] };

function expectCallable(findings: Finding[]) {
	for (const finding of findings)
		for (const alternative of finding.alternatives ?? []) {
			if (!alternative.action) continue;
			expect(Object.keys(TOOLS)).toContain(alternative.action.tool);
			for (const key of Object.keys(alternative.action.input)) expect(TOOLS[alternative.action.tool]).toContain(key);
		}
}

describe('the Halde logo (one F13 drawing, fresh brand)', () => {
	it('blocks nothing', async () => {
		const findings = await run({ logoSvg: halde });
		expect(findings.filter((finding) => finding.severity === 'blocker')).toEqual([]);
		expectCallable(findings);
	});

	it('is too detailed and has too many colours, and says so with numbers', async () => {
		const findings = await run({ logoSvg: halde });
		expect(ids(findings)).toEqual(['logo-colors', 'logo-detail']);
		const detail = findings.find((finding) => finding.id === 'logo-detail')!;
		expect(detail.severity).toBe('should');
		expect(detail.detail).toMatch(/66 shapes with \d+ path segments/);
		expect(findings.find((finding) => finding.id === 'logo-colors')!.severity).toBe('should');
	});

	it('reads on both backgrounds, is in the palette, and is square enough for an icon', () => {
		const report = inspect(halde);
		expect(report.opens).toBe(true);
		expect(report.texts).toEqual([]);
		// 816 by 637 user units of drawing in a 1024 by 688 view box.
		expect(Math.round(report.content!.width)).toBe(816);
	});

	it('offers a stylised monogram in the palette as a ready-made way out', async () => {
		const detail = (await run({ logoSvg: halde })).find((finding) => finding.id === 'logo-detail')!;
		const monogram = detail.alternatives!.find((alternative) => alternative.action)!;
		expect(monogram.action).toEqual({
			tool: 'draw_logo',
			input: { name: 'Halde', subject: 'the letter H as a bold geometric monogram, filling a square', stylised: true }
		});
		expect(monogram.swatches).toHaveLength(3);
	});
});

describe('the Lumen & Rye logo (live text, wide wordmark, existing brand)', () => {
	it('has live text, loses its words on dark, and has no square mark', async () => {
		const findings = await run({ draft: existing(), logoSvg: bakery });
		expect(ids(findings)).toEqual(['logo-contrast:brand', 'logo-contrast:dark', 'logo-icon', 'logo-text']);
		expect(findings.every((finding) => finding.severity !== 'blocker')).toBe(true);
		expectCallable(findings);
		const text = findings.find((finding) => finding.id === 'logo-text')!;
		expect(text.detail).toContain('"Lumen & Rye"');
		expect(text.detail).toContain('Georgia');
		const dark = findings.find((finding) => finding.id === 'logo-contrast:dark')!;
		expect(dark.detail).toContain('#2b211b');
		expect(findings.find((finding) => finding.id === 'logo-icon')!.detail).toMatch(/5\.0 times as wide/);
	});

	it('does not count the fill of a path that is only a line as a colour', () => {
		expect(inspect(bakery).colours).toEqual(['#b4472b', '#f6efe4', '#2b211b']);
	});

	it('is not held against the palette, because the palette of an existing brand comes from it', async () => {
		expect(ids(await run({ draft: existing(), logoSvg: bakery }))).not.toContain('logo-palette');
		// The same logo on a fresh brand with a green palette is off it.
		const off = (await run({ logoSvg: bakery })).find((finding) => finding.id === 'logo-palette')!;
		expect(off.severity).toBe('should');
		expect(off.detail).toContain('#b4472b');
	});

	it('takes the favicon of the captured site as the square mark', async () => {
		expect(ids(await run({ draft: existing(), logoSvg: bakery, captured: captured() }))).not.toContain('logo-icon');
	});

	it('takes a version drawn for dark backgrounds from the material', async () => {
		const material = withLogos([{ file: 'logo-white.svg', kind: 'wordmark', format: 'svg', onDark: true }], 'logo-white.svg');
		expect(ids(await run({ draft: existing(), logoSvg: bakery, ...material }))).not.toContain('logo-contrast:dark');
	});
});

describe('no vector logo', () => {
	it('blocks when the chosen logo is gone from the board', async () => {
		const draft = fresh();
		const findings = await run({ draft });
		expect(findings.map((finding) => [finding.id, finding.severity])).toEqual([['logo-vector:gone', 'blocker']]);
	});

	it('blocks when the chosen logo does not open', async () => {
		const findings = await run({ logoSvg: '<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0' });
		expect(findings.map((finding) => [finding.id, finding.severity])).toEqual([['logo-vector:broken', 'blocker']]);
	});

	it('blocks when the SVG only wraps a picture', async () => {
		const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2 2"><image width="2" height="2" href="data:image/png;base64,${PIXEL}"/></svg>`;
		const findings = await run({ logoSvg: svg });
		expect(findings.map((finding) => finding.id)).toContain('logo-vector:embedded-raster');
		expect(findings.find((finding) => finding.id === 'logo-vector:embedded-raster')!.severity).toBe('blocker');
	});

	it('wants a vector when an existing brand has only raster logos, offering to use the picture, and blocks for an idea', async () => {
		const draft = existing();
		delete draft.chosen.logo;
		const logos = withLogos([{ file: 'logo.png', kind: 'wordmark', format: 'raster', width: 400, height: 100 }]);
		const findings = await run({ draft, ...logos });
		// For a brand that exists the picture is its logo; the open step (step-open:logo) holds the gate until it is adopted.
		expect(findings.map((finding) => [finding.id, finding.severity])).toEqual([['logo-vector:raster-only', 'should']]);
		expect(findings[0].alternatives?.[0]).toMatchObject({ title: 'Use the picture as it is', action: { tool: 'adopt_brand', input: { redo: ['logo'] } } });
		expectCallable(findings);
		const idea = fresh();
		delete idea.chosen.logo;
		expect((await run({ draft: idea, ...logos })).map((finding) => [finding.id, finding.severity])).toEqual([['logo-vector:raster-only', 'blocker']]);
	});

	it('counts an image file named like a logo as a raster logo', async () => {
		const draft = existing();
		delete draft.chosen.logo;
		const file = source('img-1', { kind: 'image', name: 'Logo final.jpg', file: { name: 'Logo final.jpg', type: 'image/jpeg', size: 5, path: 'logo.jpg' } });
		expect(ids(await run({ draft, sources: [file] }))).toEqual(['logo-vector:raster-only']);
	});

	it('points at the vector in the material when none is chosen, without blocking', async () => {
		const draft = existing();
		delete draft.chosen.logo;
		const failedUpload = source(LOGO_ID, {
			status: 'failed',
			name: 'lumen-and-rye-logo.svg',
			file: { name: 'lumen-and-rye-logo.svg', type: 'image/svg+xml', size: 451, path: 'lumen-and-rye-logo.svg' }
		});
		const findings = await run({ draft, sources: [failedUpload], captured: captured() });
		expect(findings.map((finding) => [finding.id, finding.severity])).toEqual([['logo-vector:not-adopted', 'should']]);
		expect(findings[0].evidence).toHaveLength(3); // the upload, the site's logo, the site's favicon
		expect(findings[0].alternatives?.[0].action).toEqual({ tool: 'adopt_brand', input: {} });
	});

	it('says which logo in the material sets live text before one is chosen', async () => {
		const draft = existing();
		delete draft.chosen.logo;
		const findings = await run({ draft, ...withLogos([{ file: 'logo.svg', kind: 'lockup', format: 'svg', liveText: ['Lumen', 'Rye'] }], 'logo.svg') });
		expect(findings.map((finding) => finding.id)).toEqual(['logo-vector:not-adopted']);
		expect(findings[0].detail).toContain('sets "Lumen Rye" as live text');
	});

	it('says nothing when a fresh brand simply has no logo yet', async () => {
		const draft = fresh();
		delete draft.chosen.logo;
		expect(await run({ draft })).toEqual([]);
	});
});

describe('colours, palette and small sizes', () => {
	const square = (fill: string) =>
		`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect x="6" y="6" width="52" height="52" fill="${fill}"/></svg>`;

	it('passes a flat square mark in the brand colour', async () => {
		expect(await run({ logoSvg: square('#1d6b54') })).toEqual([]);
	});

	it('finds a fresh mark in a colour the palette does not have', async () => {
		const findings = await run({ logoSvg: square('#e0218a') });
		expect(ids(findings)).toEqual(['logo-palette']);
		expect(findings[0].detail).toContain('100%');
	});

	it('counts colours a hair apart as one, and four colours as a remark', async () => {
		const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><g fill="#000">
			<rect width="10" height="64" fill="#1d6b54"/><rect x="10" width="10" height="64" fill="#1d6c54"/>
			<rect x="20" width="10" height="64" fill="#ffffff"/><rect x="30" width="10" height="64" style="fill: #222222"/>
			<rect x="40" width="24" height="64" fill="#ccaa00"/></g></svg>`;
		expect(inspect(svg).colours).toHaveLength(4);
		expect((await run({ logoSvg: svg })).find((finding) => finding.id === 'logo-colors')?.severity).toBe('nice');
	});

	it('finds hairline strokes that vanish at 32 px', async () => {
		const lines = Array.from({ length: 6 }, (_, k) => `<line x1="0" y1="${k * 100}" x2="600" y2="${k * 100}" stroke="#1d6b54" stroke-width="4"/>`).join('');
		const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600"><rect width="600" height="600" fill="#1d6b54"/>${lines}</svg>`;
		const detail = (await run({ logoSvg: svg })).find((finding) => finding.id === 'logo-detail')!;
		expect(detail.detail).toContain('6 strokes thinner than 0.5 px');
	});

	it('finds a white logo that cannot be seen on the light background', async () => {
		const findings = await run({ logoSvg: square('#fbfaf8') });
		expect(ids(findings)).toEqual(['logo-contrast:light']);
	});
});

describe('reading path data', () => {
	it('follows relative commands, implicit linetos and H and V', () => {
		expect(pathBounds('m10 10 5 0 0 5h-10v-10z')).toEqual({ box: { x0: 5, y0: 5, x1: 15, y1: 15 }, segments: 5 });
	});

	it('reads arc flags written together with the next number', () => {
		expect(pathBounds('M0 0a2 2 0 011 1')?.box).toEqual({ x0: 0, y0: 0, x1: 1, y1: 1 });
	});

	it('includes control points and reads numbers without separators', () => {
		expect(pathBounds('M0 0C0-10 10-10 10 0')?.box).toEqual({ x0: 0, y0: -10, x1: 10, y1: 0 });
		expect(pathBounds('M.5.5L1.5.5')?.box).toEqual({ x0: 0.5, y0: 0.5, x1: 1.5, y1: 0.5 });
	});

	it('gives up on data that does not parse', () => {
		expect(pathBounds('M0 0 L5')).toBeUndefined();
		expect(pathBounds('10 10')).toBeUndefined();
		expect(pathBounds('M0 0 X 4 4')).toBeUndefined();
	});
});

describe('logos in the material', () => {
	it('finds the captured site logo as a vector and its favicon', () => {
		const found = materialLogos(context({ captured: captured() }));
		expect(found.map((logo) => [logo.kind, logo.vector])).toEqual([
			['wordmark', true],
			['favicon', true]
		]);
	});
});
