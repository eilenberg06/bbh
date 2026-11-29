// A real capture of the fixture bakery's website (fixtures/site, served here on 127.0.0.1): the
// motion watcher must see the button's 220 ms transition play under the pointer, the hero's
// 600 ms entrance as the page loads, and the section that fades in on scroll.
//
// Opens a real Chromium, so it is off in the ordinary unit run:
//   CAPTURE_MOTION=1 scripts/slot npx vitest run src/lib/server/capture/motion.test.ts
import fs from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Brand } from '#lib/brand-json.ts';

vi.mock('$app/env/private', () => ({ GEMINI_API_KEY: undefined, ANTHROPIC_API_KEY: undefined, MCP_KEY: 'test-key' }));

const { enterBrand } = await import('#lib/server/brands/test-support.ts');
const { createRun, readEvents } = await import('./runs.ts');
const { runBrand } = await import('./run.ts');

const dir = fs.mkdtempSync(path.join(tmpdir(), 'bbh-motion-'));
enterBrand(dir);

const TYPES: Record<string, string> = { '.html': 'text/html', '.css': 'text/css', '.svg': 'image/svg+xml' };
let site: http.Server;
let port = 0;

beforeAll(async () => {
	site = http.createServer((req, res) => {
		const name = path.basename(new URL(req.url ?? '/', 'http://x').pathname) || 'index.html';
		const file = path.join('fixtures/site', name);
		if (!fs.existsSync(file)) return void res.writeHead(404).end();
		res.writeHead(200, { 'content-type': TYPES[path.extname(name)] ?? 'application/octet-stream' }).end(fs.readFileSync(file));
	});
	await new Promise<void>((r) => site.listen(0, '127.0.0.1', r));
	port = (site.address() as AddressInfo).port;
	process.env.CAPTURE_ALLOW_LOCAL = '1';
});

afterAll(() => {
	delete process.env.CAPTURE_ALLOW_LOCAL;
	site.closeAllConnections();
	site.close();
	fs.rmSync(dir, { recursive: true, force: true });
});

describe.skipIf(!process.env.CAPTURE_MOTION)('a capture of the fixture site', () => {
	it('sees what plays on a hover, as the page loads, and on scroll', { timeout: 240_000 }, async () => {
		const input = { url: `http://127.0.0.1:${port}/index.html`, guidelineUrl: `http://127.0.0.1:${port}/brand.html` };
		const id = createRun(input);
		await runBrand(id, input);
		const file = path.join(dir, 'captures', id, 'brand.json');
		expect(fs.existsSync(file), JSON.stringify(readEvents(id).events.filter((e) => e.type === 'error'))).toBe(true);
		const { motion } = JSON.parse(fs.readFileSync(file, 'utf8')) as Brand;

		const hover = motion.durations.find((d) => d.role === 'hover' && d.value.ms === 220);
		expect(hover, 'the button transition, seen on hovering').toBeDefined();
		expect(hover!.value.trigger).toBe('hover');
		expect(hover!.value.plays).toBeGreaterThanOrEqual(1);
		expect(hover!.evidence.some((e) => /^seen on hovering \d+ button/.test(e.where))).toBe(true);
		// The guideline page states the same 220 ms and the same curve.
		expect(hover!.source).toBe('both');

		const entrance = motion.durations.find((d) => d.role === 'entrance');
		expect(entrance?.value.ms).toBe(600);
		expect(entrance?.value.trigger).toBe('load');
		expect(entrance?.value.easing).toBe('cubic-bezier(0.2, 0.7, 0.2, 1)');
		const reveal = motion.durations.find((d) => d.role === 'reveal');
		expect(reveal?.value.ms).toBe(500);
		expect(reveal?.value.trigger).toBe('scroll');

		expect(motion.easings[0].value.value).toBe('cubic-bezier(0.2, 0.7, 0.2, 1)');
		expect(motion.libraries).toEqual([]);
		expect(motion.reducedMotion).toBe(true);
	});
});
