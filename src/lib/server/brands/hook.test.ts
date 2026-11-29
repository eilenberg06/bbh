// The parts of the request hook that are about who may ask at all: changes from another site,
// framing, former slugs answered only to those who may open the brand, the test session only
// when allowed, refusals for pages and for scripts, and compression.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { RequestEvent } from '@sveltejs/kit';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { splitBrandPath } from '#lib/brands.ts';

const flags = vi.hoisted(() => ({ dir: '', allow: '1' as string | undefined, bypass: undefined as string | undefined, dev: true }));
vi.mock('$app/env/private', () => ({
	get DATA_DIR() {
		return flags.dir;
	},
	TEST_SESSION: 't'.repeat(32),
	get ALLOW_TEST_SESSION() {
		return flags.allow;
	},
	get DEV_AUTH_BYPASS() {
		return flags.bypass;
	}
}));
vi.mock('$app/env', () => ({
	get dev() {
		return flags.dev;
	},
	browser: false,
	building: false
}));

flags.dir = mkdtempSync(path.join(tmpdir(), 'bbh-hook-'));
afterAll(() => rmSync(flags.dir, { recursive: true, force: true }));

const { handle } = await import('../../../hooks.server.ts');
const registry = await import('./registry.ts');

const ORIGIN = 'http://brands.test';
const TEST_COOKIE = `bbh_test=${'t'.repeat(32)}`;

/** One request through the hook; the route answers 200 "ok". Thrown redirects and errors become their answers. */
async function serve(address: string, init: RequestInit & { cookie?: string; sub?: boolean } = {}): Promise<Response> {
	const headers = new Headers(init.headers);
	const request = new Request(`${ORIGIN}${address}`, { ...init, headers });
	const url = new URL(request.url);
	const rest = splitBrandPath(url.pathname)?.rest || url.pathname;
	const jar = new Map((init.cookie ?? '').split('; ').filter(Boolean).map((pair) => pair.split('=') as [string, string]));
	const event = {
		url,
		request,
		route: { id: rest.replace(/\?.*$/, '') },
		params: {},
		cookies: { get: (name: string) => jar.get(name), getAll: () => [], set: () => {}, delete: () => {}, serialize: () => '' },
		locals: {},
		isSubRequest: init.sub ?? false,
		fetch: globalThis.fetch,
		setHeaders: () => {},
		getClientAddress: () => '127.0.0.1'
	} as unknown as RequestEvent;
	try {
		return await handle({ event, resolve: async () => new Response('ok') });
	} catch (e) {
		const status = (e as { status?: number }).status;
		if (typeof status !== 'number') throw e;
		return new Response(null, { status, headers: (e as { location?: string }).location ? { location: (e as { location: string }).location } : {} });
	}
}

describe('the request hook', () => {
	it('refuses a change sent with a session from another site, or from nowhere', async () => {
		const session = 'bbh_session=' + 'x'.repeat(43);
		const post = (headers: Record<string, string>) => serve('/api/chat', { method: 'POST', cookie: session, headers, body: '{}' });
		expect((await post({ origin: 'https://attacker.example' })).status).toBe(403);
		expect((await post({})).status).toBe(403);
		// From this site the request goes on (and, the session being unknown, is told to sign in).
		expect((await post({ origin: ORIGIN })).status).toBe(401);
		expect((await post({ 'sec-fetch-site': 'same-origin' })).status).toBe(401);
		// Without a session there is nothing to steal; the server's own requests are its own.
		expect((await serve('/api/chat', { method: 'POST', headers: { origin: 'https://attacker.example' }, body: '{}' })).status).toBe(401);
		expect((await serve('/api/chat', { method: 'POST', cookie: session, sub: true, body: '{}' })).status).toBe(401);
	});

	it('sends every answer with headers that forbid framing it', async () => {
		const answer = await serve('/');
		expect(answer.headers.get('x-frame-options')).toBe('DENY');
		expect(answer.headers.get('content-security-policy')).toBe("frame-ancestors 'none'");
	});

	it('leads a former slug on only for someone who may open the brand', async () => {
		const brand = await registry.createBrand({ name: 'Ostwind', createdBy: 'acc-1' });
		await registry.changeSlug(brand.id, 'ostwind-bikes');
		const anonymous = await serve('/b/ostwind/studio', { headers: { accept: 'text/html' } });
		const unknown = await serve('/b/nobody-here/studio', { headers: { accept: 'text/html' } });
		expect(anonymous.status).toBe(303);
		expect(anonymous.headers.get('location')).toBe('/signin?next=%2Fb%2Fostwind%2Fstudio');
		expect(unknown.status).toBe(303);
		const admin = await serve('/b/ostwind/studio?mode=dark', { cookie: TEST_COOKIE });
		expect(admin.status).toBe(308);
		expect(admin.headers.get('location')).toBe('/b/ostwind-bikes/studio?mode=dark');
	});

	it('takes a slug in capitals to the lower-case address', async () => {
		const answer = await serve('/b/Ostwind-Bikes/kit?mode=dark');
		expect(answer.status).toBe(308);
		expect(answer.headers.get('location')).toBe('/b/ostwind-bikes/kit?mode=dark');
	});

	it('counts the test session only when ALLOW_TEST_SESSION says so too', async () => {
		await registry.createBrand({ name: 'Halde', createdBy: 'acc-1' });
		expect((await serve('/b/halde/studio', { cookie: TEST_COOKIE })).status).toBe(200);
		flags.allow = undefined;
		try {
			expect((await serve('/b/halde/studio', { cookie: TEST_COOKIE })).status).toBe(303);
		} finally {
			flags.allow = '1';
		}
	});

	it('lets everyone in as an admin with DEV_AUTH_BYPASS under the dev server, and nobody in a build', async () => {
		await registry.createBrand({ name: 'Bypass', createdBy: 'acc-1' });
		const page = { headers: { accept: 'text/html' } };
		expect((await serve('/b/bypass/studio', page)).status).toBe(303);
		flags.bypass = '1';
		try {
			expect((await serve('/b/bypass/studio', page)).status).toBe(200);
			expect((await serve('/b/bypass/studio', { ...page, cookie: 'bbh_dev_out=1' })).status).toBe(303);
			flags.dev = false;
			expect((await serve('/b/bypass/studio', page)).status).toBe(303);
		} finally {
			flags.bypass = undefined;
			flags.dev = true;
		}
	});

	it('sends a page to sign in, and tells a script so in JSON', async () => {
		const page = await serve('/b/halde/studio', { headers: { accept: 'text/html' } });
		expect(page.status).toBe(303);
		const script = await serve('/b/halde/studio/api/state', { headers: { accept: '*/*' } });
		expect(script.status).toBe(401);
		expect(await script.json()).toEqual({ message: 'Sign in first.' });
		expect((await serve('/api/gradium-token', { headers: { accept: 'text/html' } })).status).toBe(401);
	});

	it('compresses a large page for a browser that takes it, and never the server’s own requests', async () => {
		const big = 'brand '.repeat(2000);
		const page = (sub: boolean, encoding = 'gzip, deflate, br') =>
			handle({
				event: {
					url: new URL(`${ORIGIN}/`),
					request: new Request(`${ORIGIN}/`, { headers: { 'accept-encoding': encoding } }),
					route: { id: '/' },
					params: {},
					cookies: { get: () => undefined },
					locals: {},
					isSubRequest: sub,
					isDataRequest: false,
					fetch: globalThis.fetch
				} as unknown as RequestEvent,
				resolve: async () => new Response(big, { headers: { 'content-type': 'text/html; charset=utf-8' } })
			});
		const squeezed = await page(false);
		expect(squeezed.headers.get('content-encoding')).toBe('br');
		expect(squeezed.headers.get('vary')).toContain('accept-encoding');
		const bytes = new Uint8Array(await squeezed.arrayBuffer());
		expect(bytes.length).toBeLessThan(big.length / 10);
		const { brotliDecompressSync } = await import('node:zlib');
		expect(brotliDecompressSync(bytes).toString()).toBe(big);
		expect((await page(false, 'gzip')).headers.get('content-encoding')).toBe('gzip');
		expect((await page(false, 'br;q=0, identity')).headers.get('content-encoding')).toBeNull();
		const own = await page(true);
		expect(own.headers.get('content-encoding')).toBeNull();
		expect(await own.text()).toBe(big);
	});
});
