// A static check, in about a second and without a server, for addresses that miss the brand's
// prefix: the search patterns of docs/plan-brands.md, section 8, over src/. A page must write
// every address of a brand route through `at()`; the server must write every address through
// `brandUrl()` or `brandPath()` (or fetch its own pages through `selfFetch()`). Every hit is
// printed with file and line; the run fails when there is one that the allow-list below does not
// explain.
//
//   node scripts/lint-addresses.mjs           all hits
//   node scripts/lint-addresses.mjs --allowed also prints the hits the allow-list lets through
//
// The patterns (numbers as in section 8):
//   1  an attribute in a .svelte file whose value starts with "/": href, src, action, formaction,
//      poster, srcset
//   2  a string that starts with a brand route ("/studio", "/kit", "/brand", "/sources",
//      "/capture", "/upload", "/mcp", "/start", "/team", "/llms.txt"), on a line without at(),
//      brandUrl(), brandPath() or selfFetch()
//   3  fetch, goto, redirect, EventSource, invalidate, pushState or replaceState called with an
//      address that starts with "/"
//   4  on the server, `${...origin...}/...` or `url.origin + '/...'`, outside brandUrl()
//   5  url(/...) in CSS and in code that builds CSS
// Routes named as global in src/lib/brands.ts (`/`, `/signin`, `/api/...`), files in static/,
// other sites and comment lines are never hits.
//
// What it cannot see (the crawl in scripts/check-brands.mjs is the proof; this is the quick look):
//   - an address built from pieces ('/' + 'kit', join('/', root, name)) or kept in a variable and
//     used elsewhere, and relative addresses ("../kit", "?view=x")
//   - a line that has at() or brandUrl() for one address and a bare one beside it (pattern 2
//     skips the whole line)
//   - addresses in Markdown (skills/), fixtures, static files, and in text a model writes
//   - new URL(path, origin), Response.redirect and other ways of writing an address it has no
//     pattern for
// And it gives false alarms where a string only looks like an address: a route id compared in
// code, a path used as a key. Those belong in the allow-list, each with its reason.
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GLOBAL_ROOTS } from '../src/lib/brands.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'src');
const showAllowed = process.argv.includes('--allowed');

/**
 * What the patterns may find and is still right. Each entry: the files (a regular expression on
 * the path from the repository root), optionally the lines, and why it is fine.
 */
export const ALLOWED = [
	{ files: /\.test\.ts$|\/test-support\.ts$/, why: 'tests: their addresses are inputs and expected values, not addresses written out' },
	{ files: /^src\/lib\/(brands|at)\.ts$|^src\/hooks(\.server)?\.ts$|^src\/lib\/server\/links\.ts$|^src\/lib\/server\/brands\//, why: 'these files make the prefix itself: they work on addresses without it on purpose' },
	{ files: /^src\/lib\/kit\.ts$/, lines: /path: '\/kit/, why: 'KIT_PAGES[].path: page paths, prefixed by at() where a page links them' },
	{ files: /^src\/lib\/server\/studio\/state\.ts$/, lines: /\/mcp\/files\//, why: 'the logo url in the studio state: a field that stays unprefixed until a page shows it through at()' },
	{ files: /^src\/lib\/intake\.ts$/, lines: /\/sources\//, why: 'sourceFileUrl(): an address field, prefixed where shown' },
	{ files: /^src\/lib\/server\/exports\//, lines: /\bhref: [`'"]\/brand\/export\//, why: 'ExportEntry.href: stays unprefixed until shown (at() in pages, brandUrl() in replies)' },
	{ files: /^src\/lib\/theme\.ts$/, lines: /\/sources\//, why: 'FontFile.url: font addresses are stored without a prefix (docs/plan-brands.md, section 4)' },
	{ files: /^src\/routes\/\+page\.svelte$/, why: 'the voice logo page: its /api/* endpoints are global routes' },
	{ files: /^src\/lib\/server\/capture\/crawl\//, why: 'the capture crawler: addresses of the website being captured, not of this server' }
];

/** Whether an address path is a global route, a static file or not of this server at all. */
let staticNames = new Set();
function isGlobal(address) {
	if (address.startsWith('//')) return true;
	const first = address.split(/[/?#]/)[1] ?? '';
	if (first.startsWith('$') || first.startsWith('{')) return false;
	return Object.hasOwn(GLOBAL_ROOTS, first) && first !== 'b' ? true : staticNames.has(first);
}

const BRAND_ROUTE = String.raw`/(?:studio|kit|brand|sources|capture|upload|mcp|start|team|llms\.txt)(?![\w-])`;
const THROUGH = /\b(at|brandUrl|brandPath|selfFetch)\(/;

/** Each pattern: which files it reads, and a function from a line to the addresses it objects to. */
const PATTERNS = [
	{
		n: 1,
		files: /\.svelte$/,
		find: (line) =>
			[...line.matchAll(/\b(href|src|action|formaction|poster|srcset)=\{?["'`](\/[^"'`]*)/g)].map((m) => m[2]).filter((address) => !isGlobal(address))
	},
	{
		n: 2,
		files: /\.(svelte|ts|js)$/,
		find: (line) => (THROUGH.test(line) ? [] : [...line.matchAll(new RegExp(String.raw`["'\`](${BRAND_ROUTE}[^"'\`]*)`, 'g'))].map((m) => m[1]))
	},
	{
		n: 3,
		files: /\.(svelte|ts|js)$/,
		find: (line) =>
			[...line.matchAll(/\b(fetch|goto|redirect|EventSource|invalidate|pushState|replaceState)\s*\(\s*(?:\d{3}\s*,\s*)?["'`](\/[^"'`]*)/g)]
				.map((m) => m[2])
				.filter((address) => !isGlobal(address))
	},
	{
		n: 4,
		files: /^src\/(lib\/server\/|routes\/.*\+(server|page\.server|layout\.server)\.ts$|hooks\.server\.ts$)/,
		find: (line) => {
			if (/\bbrandUrl\(|\bbrandPath\(|\bselfFetch\(/.test(line)) return [];
			const found = [];
			for (const m of line.matchAll(/\$\{[^}]*origin[^}]*\}(\/[^`'"\s]*)/g)) found.push(m[1]);
			for (const m of line.matchAll(/\burl\.origin\s*\+\s*["'`](\/[^"'`]*)/g)) found.push(m[1]);
			return found.filter((address) => !isGlobal(address));
		}
	},
	{
		n: 5,
		files: /\.(css|svelte|ts|js)$/,
		find: (line) => [...line.matchAll(/url\(\s*["'`]?(\/(?!\/)[^"'`)\s]*)/g)].map((m) => m[1]).filter((address) => !isGlobal(address))
	}
];

const comment = (line) => /^\s*(\/\/|\*|\/\*\*?|<!--)/.test(line);

async function walk(dir, out = []) {
	for (const entry of await readdir(dir, { withFileTypes: true })) {
		const full = path.join(dir, entry.name);
		if (entry.isDirectory()) await walk(full, out);
		else if (/\.(svelte|ts|js|css)$/.test(entry.name)) out.push(full);
	}
	return out;
}

/** Every hit in the files under `src`, as `{ file, line, n, address, text, allowed? }`. */
export async function lint(src = SRC, root = ROOT) {
	staticNames = new Set(await readdir(path.join(root, 'static')).catch(() => []));
	const hits = [];
	for (const full of await walk(src)) {
		const file = path.relative(root, full).split(path.sep).join('/');
		const lines = (await readFile(full, 'utf8')).split('\n');
		lines.forEach((text, i) => {
			if (comment(text)) return;
			const found = new Map();
			for (const pattern of PATTERNS) {
				if (!pattern.files.test(file) && !pattern.files.test(path.basename(file))) continue;
				for (const address of pattern.find(text)) if (!found.has(address)) found.set(address, pattern.n);
			}
			for (const [address, n] of found) {
				const allowed = ALLOWED.find((entry) => entry.files.test(file) && (!entry.lines || entry.lines.test(text)));
				hits.push({ file, line: i + 1, n, address, text: text.trim(), allowed: allowed?.why });
			}
		});
	}
	return hits;
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith('lint-addresses.mjs')) {
	const started = Date.now();
	const hits = await lint();
	const open = hits.filter((hit) => !hit.allowed);
	for (const hit of showAllowed ? hits : open)
		console.log(`${hit.file}:${hit.line}: [${hit.n}] ${hit.address}${hit.allowed ? `  (allowed: ${hit.allowed})` : ''}\n    ${hit.text.slice(0, 160)}`);
	const byPattern = [1, 2, 3, 4, 5].map((n) => `${n}: ${open.filter((hit) => hit.n === n).length}`).join(', ');
	console.log(`\n${open.length} addresses outside at()/brandUrl()/brandPath() in ${new Set(open.map((hit) => hit.file)).size} files (by pattern ${byPattern}); ${hits.length - open.length} allowed. ${Date.now() - started} ms.`);
	process.exit(open.length ? 1 : 0);
}
