// What the parts of scripts/check-brands.mjs share: the rule for which addresses a brand's page
// may use, a result list that prints as a table, waiting for a condition, a small MCP client over
// plain fetch, reading zips and PDFs, and the brand names to look for. Nothing here starts a
// server; every function takes the addresses it works on, so the self-tests can point it at a
// tiny server of their own.
import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { crc32, deflateSync } from 'node:zlib';
import { unzipSync } from 'fflate';
import { GLOBAL_ROOTS } from '../../src/lib/brands.ts';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

// ---------- results ----------

/**
 * The rows of one part. A row is one thing looked at (a page, a request, a cell of the access
 * table); `ok: false` fails the run. `detail` is the reason, in a few words.
 */
export class Results {
	constructor(part) {
		this.part = part;
		this.rows = [];
	}
	add(where, what, ok, detail = '') {
		this.rows.push({ where, what, ok: Boolean(ok), detail: String(detail ?? '') });
		return ok;
	}
	pass(where, what, detail) {
		return this.add(where, what, true, detail);
	}
	fail(where, what, detail) {
		return this.add(where, what, false, detail);
	}
	get failures() {
		return this.rows.filter((row) => !row.ok);
	}
	/** A short table: every failing row, and passing rows unless `quiet`. */
	print({ quiet = false } = {}) {
		const shown = quiet ? this.failures : this.rows;
		const head = `== ${this.part}: ${this.rows.length - this.failures.length} passed, ${this.failures.length} failed`;
		console.log(`\n${head}`);
		if (!shown.length) return;
		const w1 = Math.min(48, Math.max(5, ...shown.map((row) => row.where.length)));
		const w2 = Math.min(34, Math.max(4, ...shown.map((row) => row.what.length)));
		for (const row of shown)
			console.log(`${row.ok ? '  ok  ' : '  FAIL'} ${cut(row.where, w1).padEnd(w1)}  ${cut(row.what, w2).padEnd(w2)}  ${cut(row.detail.replace(/\s+/g, " "), 200)}`);
	}
}

export const cut = (text, n) => (text.length > n ? `${text.slice(0, n - 1)}…` : text);

// ---------- which addresses a brand may use ----------

/** First path segments of routes that belong to no brand (from `src/lib/brands.ts`). */
export const GLOBAL_FIRST = new Set(Object.keys(GLOBAL_ROOTS));

/** Files in `static/`, served at the root. */
let staticFiles;
async function staticNames() {
	if (!staticFiles) staticFiles = new Set(await readdir(path.join(ROOT, 'static')).catch(() => []));
	return staticFiles;
}
await staticNames();

/** Paths of the dev server and the build that are not routes: modules, the app's own assets. */
export const TOOLING = /^\/(?:_app\/|@vite\/|@fs\/|@id\/|@svelte|node_modules\/|src\/|\.svelte-kit\/|\.vite-cache\/|\.vite\/|__vite|favicon\.(?:ico|png|svg)$)/;

/**
 * Whether an address (already made absolute) is fine on a page of the brand at `prefix`
 * (`/b/demo`), and why not. Returns `undefined` when fine, else a short reason.
 *
 * - another site, `data:`, `blob:`, `mailto:` and the like: fine
 * - under `/b/<this brand>`: fine
 * - a global route (`/`, `/signin`, `/account`, ...), a static file, the dev server's modules: fine
 * - `/b/<another brand>`: only its home, and only from a link (`kind: 'link'`), since the design
 *   lets a brand list link to another brand's home (with `data-sveltekit-reload`)
 * - anything else on this origin: it misses the prefix
 */
export function addressProblem(address, { origin, prefix, kind = 'request', reload = false }) {
	let url;
	try {
		url = new URL(address);
	} catch {
		return undefined;
	}
	if (!/^https?:$/.test(url.protocol)) return undefined;
	if (!sameOrigin(url, origin)) return undefined;
	const p = url.pathname;
	if (p === prefix || p.startsWith(`${prefix}/`)) return undefined;
	if (TOOLING.test(p)) return undefined;
	const first = p.split('/')[1] ?? '';
	if (first === 'b') {
		const other = /^\/b\/([^/]+)\/?$/.exec(p);
		if (other && kind === 'link') return reload ? undefined : 'links to another brand without data-sveltekit-reload';
		return 'reaches into another brand';
	}
	if (GLOBAL_FIRST.has(first)) return undefined;
	if (staticFiles.has(first)) return undefined;
	return 'not under the brand prefix';
}

/** `localhost` and `127.0.0.1` on the same port are the same server here. */
export function sameOrigin(url, origin) {
	const o = new URL(origin);
	if (url.port !== o.port || url.protocol !== o.protocol) return false;
	const local = (host) => host === 'localhost' || host === '127.0.0.1' || host === '[::1]';
	return url.hostname === o.hostname || (local(url.hostname) && local(o.hostname));
}

/** Every address in an attribute value of `srcset` form ("a.png 1x, b.png 2x"). */
export const srcsetAddresses = (value) =>
	value
		.split(',')
		.map((part) => part.trim().split(/\s+/)[0])
		.filter(Boolean);

/** Every `url(...)` in a piece of CSS. */
export function cssUrls(css) {
	const found = [];
	for (const match of css.matchAll(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g)) found.push(match[2].trim());
	return found;
}

/**
 * The addresses in a piece of HTML, without a browser: href, src, action, formaction, poster,
 * srcset, and url() in style attributes and style elements. For the server's own documents
 * (brand.html in an export, a kit page fetched anonymously).
 */
export function htmlAddresses(html) {
	const found = [];
	for (const match of html.matchAll(/\s(href|xlink:href|src|action|formaction|poster|srcset)\s*=\s*("([^"]*)"|'([^']*)')/gi)) {
		const value = decodeEntities(match[3] ?? match[4] ?? '');
		if (match[1].toLowerCase() === 'srcset') found.push(...srcsetAddresses(value));
		else found.push(value);
	}
	found.push(...cssUrls(decodeEntities(html)));
	return found.filter((value) => value && !value.startsWith('#'));
}

const decodeEntities = (text) =>
	text
		.replace(/&amp;/g, '&')
		.replace(/&quot;/g, '"')
		.replace(/&#39;|&#x27;/g, "'")
		.replace(/&lt;/g, '<')
		.replace(/&gt;/g, '>');

/**
 * Every full address of this server in a text (a tool reply, a file of an export), with
 * `localhost` and `127.0.0.1` both counted. Ends at whitespace, quotes, brackets and `<`.
 */
export function originAddresses(text, origin) {
	const o = new URL(origin);
	const hosts = ['localhost', '127.0.0.1'].includes(o.hostname) ? ['localhost', '127\\.0\\.0\\.1'] : [o.hostname.replace(/\./g, '\\.')];
	const pattern = new RegExp(`${o.protocol}//(?:${hosts.join('|')}):${o.port}(?:/[^\\s"'<>()\\[\\]{}\`\\\\,;]*)?`, 'g');
	return [...new Set([...text.matchAll(pattern)].map((match) => match[0].replace(/[.:]+$/, '')))];
}

/**
 * The files export_brand's reply lists under `prefix`, each as a full address. A folder of many
 * files is listed on one line, as `- applications/ (8 files, each at <base>/applications/<name>):
 * a.png, b.png` (`exportLines` in brand-tools/export.ts): its address is a base to add a name to,
 * not a download, so each named file is listed instead. MCP addresses are left out.
 */
export function exportFiles(text, origin, prefix) {
	const files = [];
	const bases = new Set();
	for (const line of text.split('\n')) {
		const folder = /\(\d+ files, each at (\S+?)<name>[^)]*\):\s*(.+)$/.exec(line);
		if (!folder) continue;
		bases.add(folder[1]);
		for (const name of folder[2].split(',').map((part) => part.trim()).filter(Boolean)) files.push(`${folder[1]}${name}`);
	}
	for (const address of originAddresses(text, origin)) if (!bases.has(address)) files.push(address);
	return [...new Set(files)].filter((address) => {
		const { pathname } = new URL(address);
		return pathname.startsWith(`${prefix}/`) && !/\/mcp\//.test(pathname);
	});
}

/** The forms a brand's name takes in a document: as written, in HTML, in JSON. */
export function nameForms(name) {
	return [...new Set([name, name.replace(/&/g, '&amp;'), name.replace(/&/g, '\\u0026'), name.replace(/&/g, '&#38;')])];
}

/** Whether a text names the brand. */
export const names = (text, name) => nameForms(name).some((form) => text.includes(form));

// ---------- waiting ----------

/**
 * Waits until `condition()` returns something truthy and returns it. Polls with a growing pause;
 * the timeout is only how long to wait before calling it a failure, never what the check waits for.
 */
export async function waitFor(condition, { timeout = 30_000, what = 'the condition' } = {}) {
	const end = Date.now() + timeout;
	let pause = 50;
	let last;
	for (;;) {
		try {
			const value = await condition();
			if (value) return value;
		} catch (e) {
			last = e;
		}
		if (Date.now() > end) throw new Error(`Waited ${Math.round(timeout / 1000)} s for ${what}${last ? ` (last error: ${last.message})` : ''}.`);
		await new Promise((resolve) => setTimeout(resolve, pause));
		pause = Math.min(1000, pause * 1.5);
	}
}

// ---------- requests ----------

/**
 * What a browser says it accepts when it opens a page (a navigation, a link, a download). The
 * server tells a page from a script by this: someone not signed in who opens a page is sent to
 * sign in, a script without `text/html` here gets 401 in JSON (`wantsPage` in hooks.server.ts).
 */
export const PAGE_ACCEPT = 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8';
/** What a script of a page sends (`fetch` with JSON): no `text/html`. */
export const SCRIPT_ACCEPT = 'application/json';

/**
 * `fetch` with a cookie (or none), never following redirects, with a time limit, sent the way a
 * browser would send it: `accept` as for a page unless the headers say otherwise (a script sets
 * SCRIPT_ACCEPT), and a change (anything but GET and HEAD) with a cookie carries this site's
 * `Origin`, as a browser's `fetch` or form does; the server refuses a change with a session and no
 * same-site Origin (403). `origin: false` leaves it out, to prove that refusal.
 */
export async function get(url, { cookie, method = 'GET', headers = {}, body, timeout = 180_000, origin = true } = {}) {
	const all = new Headers(headers);
	if (cookie) all.set('cookie', cookie);
	if (!all.has('accept')) all.set('accept', PAGE_ACCEPT);
	if (origin && cookie && method !== 'GET' && method !== 'HEAD' && !all.has('origin')) all.set('origin', new URL(url).origin);
	return fetch(url, { method, headers: all, body, redirect: 'manual', signal: AbortSignal.timeout(timeout) });
}

/**
 * `get` once more after a pause when the first answer is a 5xx: the dev server can answer the very
 * first request of a page with 500 or 504 while it optimises its dependencies (CLAUDE.md). Returns
 * the answer and, when it took a second try, what the first one was.
 */
export async function getRetrying(url, options = {}, pause = 3000) {
	const first = await get(url, options);
	if (first.status < 500) return { response: first };
	const said = `${first.status}: ${(await first.text().catch(() => '')).replace(/\s+/g, ' ').slice(0, 120)}`;
	await new Promise((resolve) => setTimeout(resolve, pause));
	return { response: await get(url, options), retried: said };
}

/** The status of an address, following redirects on this server by hand, with what it ended at. */
export async function statusOf(url, { cookie, method = 'GET' } = {}) {
	let at = url;
	for (let hops = 0; hops < 5; hops++) {
		let response;
		try {
			response = await get(at, { cookie, method });
		} catch (e) {
			return { status: 0, url: at, error: e.message };
		}
		await response.body?.cancel().catch(() => {});
		const location = response.headers.get('location');
		if (response.status >= 300 && response.status < 400 && location) {
			at = new URL(location, at).href;
			continue;
		}
		return { status: response.status, url: at, type: response.headers.get('content-type') ?? '', attachment: /attachment/i.test(response.headers.get('content-disposition') ?? '') };
	}
	return { status: 0, url: at, error: 'too many redirects' };
}

/**
 * Checks addresses once each for a whole run: `answer(url)` is a promise of `{ status, url }`.
 * MCP endpoints are asked with an `initialize`, since a GET there is not how they are used.
 */
export function answerCache(cookie) {
	const seen = new Map();
	return (url) => {
		const key = url.split('#')[0];
		if (!seen.has(key)) seen.set(key, /\/mcp\/[^/]+(?:\/build)?\/?$/.test(new URL(key).pathname) ? mcpAnswer(key) : statusOf(key, { cookie }));
		return seen.get(key);
	};
}

async function mcpAnswer(url) {
	try {
		const session = await mcpSession(url);
		return { status: session.status, url };
	} catch (e) {
		return { status: e.status ?? 0, url, error: e.message };
	}
}

export const isBad = (status) => status === 0 || status === 404 || status >= 500;

// ---------- MCP over plain fetch ----------

/** One JSON-RPC request to a Streamable HTTP MCP endpoint; the answer may come as JSON or as SSE. */
async function rpc(url, message, { sessionId, cookie } = {}) {
	const headers = { 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'mcp-protocol-version': '2025-06-18' };
	if (sessionId) headers['mcp-session-id'] = sessionId;
	// A cookie on an MCP address is what a browser page on this site would add, with its Origin;
	// the rows that send one prove that a session opens no MCP endpoint, not the Origin check.
	if (cookie) Object.assign(headers, { cookie, origin: new URL(url).origin });
	const response = await fetch(url, { method: 'POST', headers, body: JSON.stringify(message), redirect: 'manual', signal: AbortSignal.timeout(180_000) });
	const text = await response.text();
	const id = response.headers.get('mcp-session-id') ?? sessionId;
	if (message.id === undefined) return { status: response.status, sessionId: id };
	if (!response.ok) {
		const error = new Error(`HTTP ${response.status} from ${new URL(url).pathname}: ${text.slice(0, 160)}`);
		error.status = response.status;
		throw error;
	}
	let parsed;
	if ((response.headers.get('content-type') ?? '').includes('text/event-stream')) {
		for (const line of text.split('\n'))
			if (line.startsWith('data:')) {
				try {
					const data = JSON.parse(line.slice(5));
					if (data.id === message.id) parsed = data;
				} catch {}
			}
	} else parsed = JSON.parse(text);
	if (!parsed) throw new Error(`No answer to ${message.method} from ${url}`);
	if (parsed.error) throw Object.assign(new Error(`${message.method}: ${parsed.error.message}`), { status: response.status });
	return { status: response.status, sessionId: id, result: parsed.result };
}

/** Connects to an MCP endpoint: `initialize`, then `notifications/initialized`. */
export async function mcpSession(url, { cookie } = {}) {
	let next = 1;
	const init = await rpc(
		url,
		{ jsonrpc: '2.0', id: next++, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'check-brands', version: '1.0.0' } } },
		{ cookie }
	);
	const sessionId = init.sessionId;
	await rpc(url, { jsonrpc: '2.0', method: 'notifications/initialized' }, { sessionId, cookie });
	return {
		status: init.status,
		instructions: init.result?.instructions ?? '',
		request: async (method, params = {}) => (await rpc(url, { jsonrpc: '2.0', id: next++, method, params }, { sessionId, cookie })).result
	};
}

/** The text of an MCP tool result. */
export const mcpText = (result) => (result?.content ?? []).filter((part) => part.type === 'text').map((part) => part.text).join('\n');

// ---------- files ----------

const TEXTUAL = /\.(json|css|scss|less|js|mjs|cjs|ts|tsx|jsx|svelte|vue|html?|md|mdx|txt|xml|svg|swift|kt|dart|ya?ml|toml|csv|rb|py|sh)$/i;

/**
 * The readable texts of a download: a zip's text entries (by name), a PDF's text and link
 * annotations, or the body itself. Pictures and fonts give nothing.
 */
export async function textsOf(name, bytes, type = '') {
	if (/\.zip$/i.test(name) || type.includes('zip') || (bytes[0] === 0x50 && bytes[1] === 0x4b)) {
		const out = [];
		for (const [entry, data] of Object.entries(unzipSync(bytes))) {
			if (entry.endsWith('/')) continue;
			out.push(...(await textsOf(`${name}!${entry}`, data)));
		}
		return out;
	}
	if (/\.pdf$/i.test(name) || type.includes('pdf') || String.fromCharCode(...bytes.slice(0, 5)) === '%PDF-') return [{ name, text: await pdfText(bytes), pdf: true }];
	if (TEXTUAL.test(name) || /^(text\/|application\/(json|javascript|xml))|svg/.test(type)) return [{ name, text: new TextDecoder().decode(bytes) }];
	return [];
}

let pdfjs;
/** The text of every page of a PDF, and the addresses its links point to, one per line at the end. */
export async function pdfText(bytes) {
	if (!pdfjs) {
		const worker = await import('pdfjs-dist/legacy/build/pdf.worker.mjs');
		globalThis.pdfjsWorker ??= worker;
		pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
	}
	const dir = path.dirname(createRequire(import.meta.url).resolve('pdfjs-dist/package.json'));
	const task = pdfjs.getDocument({
		data: bytes.slice(),
		disableFontFace: true,
		useSystemFonts: false,
		standardFontDataUrl: `${path.join(dir, 'standard_fonts')}${path.sep}`,
		wasmUrl: `${path.join(dir, 'wasm')}${path.sep}`,
		verbosity: 0
	});
	const doc = await task.promise;
	const parts = [];
	for (let n = 1; n <= doc.numPages; n++) {
		const page = await doc.getPage(n);
		const content = await page.getTextContent();
		parts.push(content.items.map((item) => item.str ?? '').join(' '));
		for (const note of await page.getAnnotations()) if (note.url) parts.push(note.url);
	}
	await task.destroy();
	return parts.join('\n');
}

export const hash = (bytes) => createHash('sha256').update(bytes).digest('hex').slice(0, 16);

// ---------- a website to capture ----------

/**
 * The name of the small website the checks capture. It is neither seeded brand, so what a
 * capture leaves in a brand's folder or lists in `list_captures` never looks like one brand
 * leaking into the other; and it can itself be looked for in the brand that did not capture it.
 */
export const SITE_NAME = 'Corvid Lantern Works';

const SITE = {
	'/index.html': `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${SITE_NAME}</title><link rel="stylesheet" href="/style.css"><link rel="icon" href="/logo.svg"></head>
<body><header><a href="/index.html"><img src="/logo.svg" alt="${SITE_NAME}" width="48" height="48"></a><nav><a href="/about.html">About</a> <a href="/lamps.html">Lamps</a></nav></header>
<main><h1>Lanterns made by hand in a small workshop</h1><p>${SITE_NAME} builds brass lanterns for gardens, boats and long evenings.</p><a class="button" href="/lamps.html">See the lamps</a></main></body></html>`,
	'/about.html': `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>About ${SITE_NAME}</title><link rel="stylesheet" href="/style.css"></head>
<body><header><img src="/logo.svg" alt="${SITE_NAME}" width="48" height="48"></header><main><h1>About us</h1><p>Two people, one bench, since 2009.</p></main></body></html>`,
	'/lamps.html': `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Lamps · ${SITE_NAME}</title><link rel="stylesheet" href="/style.css"></head>
<body><main><h1>Lamps</h1><div class="card"><h2>Harbour</h2><p>A storm lantern.</p></div></main></body></html>`,
	'/style.css': `body{margin:0;font-family:Georgia,serif;background:#f6f1e7;color:#1f2a2e}h1{font-size:44px;line-height:1.1;color:#1f2a2e}p{font-size:18px}
header{display:flex;gap:16px;align-items:center;padding:16px 24px;background:#1f2a2e}nav a{color:#f6f1e7}.button{display:inline-block;background:#c8702a;color:#fff;padding:12px 20px;border-radius:6px;text-decoration:none}
.card{background:#fff;border-radius:10px;box-shadow:0 2px 8px rgba(0,0,0,.12);padding:20px;transition:transform .2s ease-out}`,
	'/logo.svg': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><rect width="48" height="48" rx="10" fill="#1f2a2e"/><path d="M24 8l10 12v16H14V20z" fill="#c8702a"/></svg>`
};

/**
 * Serves that website on a free local port. With `hold`, the home page is not answered until
 * `release()`: a capture of it stays live, for as long as a check needs, without waiting on a
 * clock. `requests` counts what was asked for.
 */
export async function serveSite({ hold = false } = {}) {
	let release;
	const held = hold ? new Promise((resolve) => (release = resolve)) : Promise.resolve();
	const asked = [];
	const server = createServer(async (request, response) => {
		const name = new URL(request.url, 'http://x').pathname.replace(/^\/$/, '/index.html');
		asked.push(name);
		if (name === '/index.html') await held;
		const body = SITE[name];
		if (body === undefined) return response.writeHead(404, { 'content-type': 'text/plain' }).end('not found');
		const type = name.endsWith('.css') ? 'text/css' : name.endsWith('.svg') ? 'image/svg+xml' : 'text/html; charset=utf-8';
		response.writeHead(200, { 'content-type': type }).end(body);
	});
	await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
	return {
		url: `http://127.0.0.1:${server.address().port}`,
		requests: asked,
		release: () => release?.(),
		close: () => {
			release?.();
			server.closeAllConnections?.();
			return new Promise((resolve) => server.close(resolve));
		}
	};
}

/** Every file under a folder, as `{ file, text }`, read as UTF-8 (pictures give noise, which is fine for a search). */
export async function filesUnder(dir) {
	const out = [];
	async function walk(folder) {
		for (const entry of await readdir(folder, { withFileTypes: true }).catch(() => [])) {
			const full = path.join(folder, entry.name);
			if (entry.isDirectory()) await walk(full);
			else out.push({ file: full, text: await readFile(full, 'utf8').catch(() => '') });
		}
	}
	await walk(dir);
	return out;
}

/** A tiny PDF with one line of text, made by hand (no dependency), for uploads and self-tests. */
export function tinyPdf(line, link) {
	const esc = line.replace(/[()\\]/g, (c) => `\\${c}`);
	const stream = `BT /F1 12 Tf 40 760 Td (${esc}) Tj ET`;
	const objects = [
		'<< /Type /Catalog /Pages 2 0 R >>',
		'<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
		`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >>${link ? ' /Annots [6 0 R]' : ''} >>`,
		`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
		'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
		...(link ? [`<< /Type /Annot /Subtype /Link /Rect [40 740 300 780] /A << /S /URI /URI (${link}) >> >>`] : [])
	];
	let body = '%PDF-1.4\n';
	const offsets = [];
	objects.forEach((object, i) => {
		offsets.push(body.length);
		body += `${i + 1} 0 obj\n${object}\nendobj\n`;
	});
	const xref = body.length;
	body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
	body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
	return new TextEncoder().encode(body);
}

/** A small PNG of one colour, made by hand, for uploads. */
export function tinyPng(size = 16, rgb = [180, 71, 43]) {
	const chunk = (type, data) => {
		const length = Buffer.alloc(4);
		length.writeUInt32BE(data.length);
		const crc = Buffer.alloc(4);
		crc.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type), data])));
		return Buffer.concat([length, Buffer.from(type), data, crc]);
	};
	const header = Buffer.alloc(13);
	header.writeUInt32BE(size, 0);
	header.writeUInt32BE(size, 4);
	header.set([8, 2, 0, 0, 0], 8);
	const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(size * 3).map((_, i) => rgb[i % 3])]);
	const pixels = deflateSync(Buffer.concat(Array.from({ length: size }, () => row)));
	return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', header), chunk('IDAT', pixels), chunk('IEND', Buffer.alloc(0))]);
}
