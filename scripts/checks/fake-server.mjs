// A tiny stand-in for the app, for the self-tests: two brands under /b/demo and /b/other, the
// front door, the voice endpoints, a studio act endpoint, exports, an event stream, MCP
// endpoints by key and the access rules. In mode `good` it does everything right; in mode `bad`
// it has, at once, every fault the checks are meant to find (each listed where it is made), so
// a self-test can show that a check passes on the one and fails on the other.
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { zipSync, strToU8 } from 'fflate';
import { SITE_NAME, tinyPdf, tinyPng } from './lib.mjs';

export const KEYS = { edit: 'E'.repeat(32), build: 'B'.repeat(32) };
export const COOKIES = { admin: 'bbh_test=admin', member: 'bbh_session=member', stranger: 'bbh_session=stranger' };
export const MARKER = 'MATERIALselftest';

export async function fakeServer(mode) {
	const bad = mode === 'bad';
	const brands = {
		demo: { name: 'Alpha Bakery', published: false, colour: [200, 40, 40] },
		other: { name: 'Beta & Co', published: false, colour: [40, 40, 200] }
	};
	const listeners = { demo: new Set(), other: new Set() };
	const chat = { demo: false, other: false, any: false, waiting: [] };
	const cache = new Map();
	const captures = new Map();
	let origin = '';

	const dataDir = await mkdtemp(path.join(tmpdir(), 'check-brands-self-'));
	for (const [slug, brand] of Object.entries(brands)) {
		await mkdir(path.join(dataDir, 'brands', slug, 'captures', `cap-${slug}`), { recursive: true });
		await writeFile(path.join(dataDir, 'brands', slug, 'draft.json'), JSON.stringify({ name: brand.name }));
	}
	// Bad: one brand's folder holds the other's name (a cache written into the wrong folder).
	if (bad) await writeFile(path.join(dataDir, 'brands', 'demo', 'cache.json'), JSON.stringify({ name: brands.other.name }));

	const html = (body) => `<!doctype html><html><head><meta charset="utf-8"><title>t</title></head><body>${body}</body></html>`;
	const send = (res, status, body, type = 'text/html; charset=utf-8', headers = {}) => res.writeHead(status, { 'content-type': type, ...headers }).end(body);

	const roleOf = (req) => {
		const cookie = req.headers.cookie ?? '';
		if (cookie.includes(COOKIES.admin)) return 'admin';
		if (cookie.includes(COOKIES.member)) return 'member';
		if (cookie.includes(COOKIES.stranger)) return 'stranger';
		return 'anonymous';
	};

	/** The access order of docs/plan-brands.md, section 6, for a brand route. */
	function allowed(req, slug, rest) {
		const role = roleOf(req);
		if (role === 'admin' || (role === 'member' && slug === 'demo')) return 'open';
		// Bad: a header from outside passes as the server's own sub-request.
		if (bad && req.headers['x-sub-request']) return 'open';
		const publicPath = /^\/(kit|llms\.txt|brand\/export\/)/.test(rest) || /^\/sources\/.*\.(png|svg)$/.test(rest);
		if (req.method === 'GET' && publicPath && brands[slug].published) return 'open';
		// Bad: an unpublished kit is open to anyone.
		if (bad && req.method === 'GET' && rest.startsWith('/kit')) return 'open';
		if (role === 'anonymous') return req.method === 'GET' ? 'sign-in' : '401';
		return '404';
	}

	const exportsOf = (slug) =>
		['/brand/export/applications/landing.png', '/brand/export/brand-guidelines.pdf', '/brand/export/brand-kit.zip', '/brand/export/brand.json'].map((p) => `${origin}/b/${slug}${p}`).join('\n');

	/** Bad: some answers are kept by file name only, so the second brand gets the first one's. */
	const kept = (slug, file, make) => {
		const key = bad ? file : `${slug}/${file}`;
		if (!cache.has(key)) cache.set(key, make());
		return cache.get(key);
	};

	/** Kept until the brand changes. Bad: only the first brand's changes clear it. */
	const zips = new Map();
	function emit(slug) {
		if (!bad) zips.delete(slug);
		else if (slug === 'demo') zips.clear();
		for (const target of bad ? ['demo', 'other'] : [slug]) for (const res of listeners[target]) res.write('event: change\ndata: {}\n\n');
	}

	async function body(req) {
		const chunks = [];
		for await (const chunk of req) chunks.push(chunk);
		return Buffer.concat(chunks).toString('utf8');
	}

	async function brandRoute(req, res, slug, rest) {
		const brand = brands[slug];
		if (rest.startsWith('/crawl/')) return crawlPage(req, res, slug, rest);
		// A change sent with a session must come from this site. Bad: any Origin, or none, will do.
		const change = req.method !== 'GET' && req.method !== 'HEAD';
		if (!bad && change && /bbh_session=/.test(req.headers.cookie ?? '')) {
			const from = req.headers.origin;
			if (from ? from !== origin && from !== origin.replace('localhost', '127.0.0.1') : req.headers['sec-fetch-site'] !== 'same-origin') return send(res, 403, 'This request came from another site.', 'text/plain');
		}
		// A signed link: the token names its brand. Bad: the signature does not, so any brand takes it.
		const upload = /^\/upload\/([^/]+)$/.exec(rest);
		if (upload) return upload[1].startsWith(`${slug}.`) || bad ? send(res, 200, html('Upload here')) : send(res, 404, 'Not found', 'text/plain');
		// A signed link to a capture's file: the signature names its brand. Bad: only the capture.
		const file = /^\/capture\/files\/([^/]+)\/(.+)$/.exec(rest);
		if (file) {
			const sig = new URL(req.url, 'http://x').searchParams.get('sig');
			const signed = sig === `${bad ? '' : slug}:${file[1]}`;
			return signed && existsSync(path.join(dataDir, 'brands', slug, 'captures', file[1])) ? send(res, 200, '{}', 'application/json') : send(res, 404, 'Not found', 'text/plain');
		}
		if (rest === '/capture/api' && req.method === 'POST' && roleOf(req) === 'admin') {
			const { url } = JSON.parse((await body(req)) || '{}');
			const id = `cap2-${slug}-${Date.now()}`;
			await mkdir(path.join(dataDir, 'brands', slug, 'captures', id), { recursive: true });
			await writeFile(path.join(dataDir, 'brands', slug, 'captures', id, 'brand.json'), JSON.stringify({ name: SITE_NAME }));
			// Bad: what the capture found is written into the other brand's folder as well.
			if (bad) await writeFile(path.join(dataDir, 'brands', slug === 'demo' ? 'other' : 'demo', 'seen.json'), JSON.stringify({ name: SITE_NAME }));
			const run = { brand: slug, done: false, waiting: [] };
			captures.set(id, run);
			// The run asks the website for its home page, and ends when it answers. Only the local
			// fixture site is ever asked: this stand-in must not fetch an address a caller chose.
			const target = new URL(String(url));
			const local = target.protocol === 'http:' && (target.hostname === '127.0.0.1' || target.hostname === 'localhost');
			(local ? fetch(`http://127.0.0.1:${target.port}${target.pathname}${target.search}`) : Promise.reject(new Error('not local')))
				.then((r) => r.text())
				.catch(() => {})
				.then(() => {
					run.done = true;
					for (const wake of run.waiting) wake();
				});
			return send(res, 200, JSON.stringify({ id }), 'application/json');
		}
		const capture = /^\/capture(?:\/api)?\/([^/]+)(\/events)?$/.exec(rest);
		if (capture && roleOf(req) === 'admin') {
			const [, id, events] = capture;
			const run = captures.get(id);
			// Bad: a capture is found by its id alone, under any brand.
			const known = existsSync(path.join(dataDir, 'brands', slug, 'captures', id)) || (bad && Object.keys(brands).some((s) => existsSync(path.join(dataDir, 'brands', s, 'captures', id))));
			if (events) {
				// A live run streams under its own brand only. Bad: under any.
				if (run && !run.done && (run.brand === slug || bad)) {
					res.writeHead(200, { 'content-type': 'text/event-stream' });
					res.write('data: {"type":"step","t":1}\n\n');
					await new Promise((resolve) => run.waiting.push(resolve));
					return res.end('data: {"type":"done","t":2}\n\n');
				}
				return send(res, 200, known ? 'data: {"type":"step","t":1}\n\ndata: {"type":"done","t":2}\n\n' : 'data: {"type":"error","t":0}\n\n', 'text/event-stream');
			}
			return known ? send(res, 200, '{}', 'application/json') : send(res, 404, 'Not found', 'text/plain');
		}
		const mcp = /^\/mcp\/([^/]+)(\/build)?\/?$/.exec(rest);
		if (mcp) {
			const [, key, build] = mcp;
			const ok = slug === 'demo' && (key === KEYS.edit || (key === KEYS.build && (build || bad)));
			if (!ok) return send(res, 404, 'not found', 'text/plain');
			const message = JSON.parse((await body(req)) || '{}');
			// Signing off over MCP needs a person's yes (`confirmed`). Bad: the tool does it anyway.
			if (message.method === 'tools/call' && message.params?.name === 'publish_brand') {
				const refused = !bad && message.params.arguments?.confirmed !== true;
				if (!refused) brand.published = true;
				const text = refused ? 'Only the person can sign the brand off. Nothing was changed.' : 'Published.';
				return send(res, 200, JSON.stringify({ jsonrpc: '2.0', id: message.id, result: { content: [{ type: 'text', text }], isError: refused } }), 'application/json');
			}
			return send(res, 200, JSON.stringify({ jsonrpc: '2.0', id: message.id ?? 1, result: { protocolVersion: '2025-06-18', capabilities: {}, serverInfo: { name: 'fake', version: '1' } } }), 'application/json');
		}
		const decision = allowed(req, slug, rest);
		// A script (no text/html in accept) is told 401 in JSON, a page is sent to sign in. Bad: a script is sent to the sign-in page too.
		const page = /text\/html/.test(req.headers.accept ?? '') || req.headers.accept === undefined;
		if (decision === 'sign-in' && (page || bad)) return send(res, 303, '', 'text/plain', { location: `/signin?next=${encodeURIComponent(req.url)}` });
		if (decision === 'sign-in' || decision === '401') return send(res, 401, JSON.stringify({ message: 'Sign in first.' }), 'application/json');
		if (decision !== 'open') return send(res, Number(decision), 'Not found', 'text/plain');

		if (rest === '/studio') return send(res, 200, html(`<h1>${brand.name}</h1>`));
		if (rest === '/guide') return send(res, 200, html(`<h1>${brand.name}</h1>`));
		if (rest === '/team') return send(res, 200, html('<h1>Team</h1>'));
		if (rest === '/studio/api/state') return send(res, 200, JSON.stringify({ draft: { name: brand.name, published: brand.published }, agent: false }), 'application/json');
		// The logo by its versioned address. Bad: a draft's logo is sent with a public cache header.
		if (rest === '/brand/export/logo.svg')
			return send(res, 200, '<svg xmlns="http://www.w3.org/2000/svg"/>', 'image/svg+xml', { 'cache-control': `${brand.published || bad ? 'public' : 'private'}, max-age=31536000, immutable` });
		if (rest === '/studio/api/events') {
			res.writeHead(200, { 'content-type': 'text/event-stream' });
			res.write('event: ready\ndata: {}\n\n');
			listeners[slug].add(res);
			const beat = setInterval(() => res.write(': keep-alive\n\n'), 150);
			req.on('close', () => (clearInterval(beat), listeners[slug].delete(res)));
			return;
		}
		if (rest === '/studio/api/chat' && req.method === 'POST') {
			await body(req);
			// Bad: one flag for every brand. The first turn waits for the second to arrive, so the
			// second always finds it running; in good mode each brand has its own.
			const flag = bad ? 'any' : slug;
			if (chat[flag]) {
				while (chat.waiting.length) chat.waiting.shift()();
				return send(res, 409, 'still answering', 'text/plain');
			}
			chat[flag] = true;
			if (bad) await new Promise((resolve) => chat.waiting.push(resolve));
			chat[flag] = false;
			return send(res, 200, 'data: {}\n\n', 'text/event-stream');
		}
		if (rest === '/studio/api/act' && req.method === 'POST') {
			const { tool, input } = JSON.parse((await body(req)) || '{}');
			let text = '';
			if (tool === 'get_brand') text = `Name: ${brand.name}. Kit: ${origin}/b/${slug}/kit`;
			else if (tool === 'export_brand') text = `Files:\n${exportsOf(slug)}`;
			else if (tool === 'get_upload_link') text = `Upload here: ${origin}/b/${slug}/upload/${slug}.token123`;
			else if (tool === 'export_claude_design') text = `Exported.\n${origin}/b/${slug}/capture/files/${input.id}/design-system/project/tokens.json?exp=1&sig=${encodeURIComponent(`${bad ? '' : slug}:${input.id}`)}`;
			else if (tool === 'rename_brand') {
				brand.name = input.name;
				emit(slug);
				text = `Renamed to ${brand.name}.`;
			} else if (tool === 'publish_brand') {
				brand.published = true;
				text = 'Published.';
			} else if (tool === 'unpublish_brand') {
				brand.published = false;
				text = 'Unpublished.';
			} else text = `There is no tool "${tool}".`;
			return send(res, 200, JSON.stringify({ text, isError: false }), 'application/json');
		}
		// Bad: the public brand.json carries the team's competitors (MARKER).
		if (rest === '/brand/export/brand.json') return send(res, 200, kept(slug, 'brand.json', () => JSON.stringify({ name: brand.name, kit: `${origin}/b/${slug}/kit`, ...(bad ? { competitors: [MARKER] } : {}) })), 'application/json');
		if (rest === '/brand/export/brand.html') return send(res, 200, kept(slug, 'brand.html', () => html(`<h1>${brand.name}</h1><a href="${origin}/b/${slug}/kit">kit</a>`)));
		if (rest === '/brand/export/applications/landing.png') return send(res, 200, kept(slug, 'landing.png', () => tinyPng(8, brand.colour)), 'image/png');
		// Bad: the PDF is printed from the sign-in page, as a render without the session would be.
		if (rest === '/brand/export/brand-guidelines.pdf') return send(res, 200, Buffer.from(tinyPdf(bad ? 'Sign in to continue' : `${brand.name} brand guidelines`, bad ? `${origin}/signin` : `${origin}/b/${slug}/kit`)), 'application/pdf');
		if (rest === '/brand/export/brand-kit.zip') {
			if (!zips.has(slug)) {
				const files = { 'brand.json': strToU8(JSON.stringify({ name: brand.name })), 'README.md': strToU8(`See ${origin}/b/${slug}/kit`) };
				// Bad: a file in the zip names an address without the prefix.
				if (bad) files['theme.css'] = strToU8(`@font-face { src: url(${origin}/sources/font.woff2) }`);
				zips.set(slug, Buffer.from(zipSync(files)));
			}
			return send(res, 200, zips.get(slug), 'application/zip');
		}
		if (rest === '/llms.txt') return send(res, 200, `# ${brand.name}\n${origin}/b/${slug}/kit\n`, 'text/plain');
		if (rest.startsWith('/kit')) {
			const page = rest.replace(/\/__data\.json$/, '');
			const secret = bad ? ` <!-- ${MARKER} -->` : '';
			if (rest.endsWith('/__data.json')) return send(res, 200, JSON.stringify({ name: brand.name, ...(bad ? { material: MARKER } : {}) }), 'application/json');
			return send(res, 200, html(`<h1>${brand.name} ${page}</h1>${secret}`));
		}
		if (rest === '/sources/s1/pic.png') return send(res, 200, tinyPng(), 'image/png');
		if (rest === '/sources/s2/doc.pdf') return send(res, 200, Buffer.from(tinyPdf('A document')), 'application/pdf');
		return send(res, 404, 'Not found', 'text/plain');
	}

	/** Pages for the crawl and the watcher: `ok` is right, each `bad-*` has one fault. */
	function crawlPage(req, res, slug, rest) {
		const p = `/b/${slug}`;
		const pages = {
			'/crawl/ok': html(`<a href="${p}/crawl/ok-2">next</a> <a href="/signin">sign in</a> <a href="https://example.com/x">elsewhere</a>
				<img src="${p}/crawl/pic.png" srcset="${p}/crawl/pic.png 1x, ${p}/crawl/pic.png 2x"><div style="background:url(${p}/crawl/pic.png)"></div>
				<form action="${p}/crawl/ok-2"></form><script>fetch('${p}/crawl/data.json')</script>`),
			'/crawl/ok-2': html('<p>second page</p>'),
			'/crawl/bad-link': html('<a href="/kit">unprefixed</a>'),
			'/crawl/bad-fetch': html(`<script>fetch('/studio/api/state')</script>`),
			'/crawl/bad-console': html(`<script>console.error('something broke')</script>`),
			'/crawl/bad-css': html(`<style>.x{background:url(/sources/x.png)}</style><p class="x">x</p>`),
			'/crawl/bad-500': html(`<img src="${p}/crawl/broken.png">`),
			'/crawl/bad-other': html(`<script>fetch('/b/other/studio/api/state')</script>`),
			'/crawl/bad-error': html(`<script>null.boom()</script>`),
			'/crawl/click': html(`<button id="good" onclick="fetch('${p}/crawl/data.json')">good</button><button id="bad" onclick="fetch('/studio/api/act',{method:'POST'})">bad</button>`)
		};
		if (pages[rest]) return send(res, 200, pages[rest]);
		if (rest === '/crawl/pic.png') return send(res, 200, tinyPng(), 'image/png');
		if (rest === '/crawl/data.json') return send(res, 200, '{}', 'application/json');
		if (rest === '/crawl/broken.png') return send(res, 500, 'broken', 'text/plain');
		return send(res, 404, 'Not found', 'text/plain');
	}

	const server = createServer(async (req, res) => {
		try {
			const url = new URL(req.url, origin);
			const p = url.pathname;
			const brand = /^\/b\/(demo|other)(\/.*)?$/.exec(p);
			if (brand) return await brandRoute(req, res, brand[1], brand[2] ?? '');
			// Signed in, the front door shows the brand cards with each logo by its versioned address.
			if (p === '/' && roleOf(req) !== 'anonymous') return send(res, 200, html('<h1>Your brands</h1><a href="/b/demo"><img src="/b/demo/brand/export/logo.svg?v=0123abcdef"> Alpha Bakery</a>'));
			if (p === '/') return send(res, 200, bad ? html('<h1>Logo generator</h1><p>Alpha Bakery</p><a href="/b/demo/kit">kit</a>') : html('<h1>Welcome</h1><a href="/signin">Sign in</a>'));
			// An account page. Bad: a sign-in bypass lets everyone in.
			if (p === '/account') return roleOf(req) === 'anonymous' && !bad ? send(res, 303, '', 'text/plain', { location: '/signin?next=%2Faccount' }) : send(res, 200, html('<h1>Account</h1>'));
			if (p === '/signin' || p === '/health') return send(res, 200, html('<h1>Sign in</h1>'));
			if (p.startsWith('/api/')) {
				await body(req);
				if (!bad) return send(res, 401, 'Sign in first.', 'text/plain');
				return send(res, req.method === 'POST' ? 400 : 200, '{}', 'application/json');
			}
			// Bad: one brand route still answers without a prefix, and so does the keyless MCP.
			if (bad && (p === '/studio' || p === '/mcp')) return send(res, 200, html('studio'));
			return send(res, 404, 'Not found', 'text/plain');
		} catch (e) {
			send(res, 500, String(e), 'text/plain');
		}
	});
	await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
	origin = `http://localhost:${server.address().port}`;
	return {
		base: origin,
		dataDir,
		brands: Object.entries(brands).map(([slug, brand]) => ({ slug, id: slug, url: `${origin}/b/${slug}`, name: brand.name })),
		close: () => {
			for (const set of Object.values(listeners)) for (const res of set) res.end();
			server.closeAllConnections?.();
			return new Promise((resolve) => server.close(resolve));
		}
	};
}
