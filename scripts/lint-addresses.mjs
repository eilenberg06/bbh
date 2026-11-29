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
//      "/capture", "/upload", "/mcp", "/start", "/team", "/llms.txt") and is not put through a
//      prefix maker (below)
//   3  fetch, goto, redirect, EventSource, invalidate, pushState or replaceState called with an
//      address that starts with "/"
//   4  on the server, `${...origin...}/...` or `url.origin + '/...'`, outside brandUrl()
//   5  url(/...) in CSS and in code that builds CSS
// Routes named as global in src/lib/brands.ts (`/`, `/signin`, `/api/...`), files in static/,
// other sites and comment lines are never hits. An address that starts with `/b/${...}` is built
// from the brand's own prefix and is no hit either.
//
// What counts as putting a string through the prefix (pattern 2), worked out from the code and
// not from a list of names, so a helper of the same name that does not prefix is still caught:
//   - the prefix makers themselves: `at` imported from src/lib/at.ts, `brandUrl`, `brandPath` and
//     `selfFetch` imported from src/lib/server/links.ts (a function of another name or module
//     called `at` is not one; nor is `list.at(-1)`)
//   - a helper whose definition hands its first parameter to a prefix maker, or puts it behind a
//     prefix (`${prefix}${path}` where `prefix` is `/b/${...}`, or `${brandPrefix()}${path}`):
//     defined in the same file (`const href = (path) => pageHref(at(path), mode)`), or imported
//     from another file of src/ and defined there the same way (`standalone(source)` calling
//     `selfFetch(source)`)
//   - the parameter of a callback given to an imported function that calls it with a prefix
//     maker (`withBrandPage(options, async (page, address) => ...)`, where withBrandPage hands
//     `use` an address maker that a function of its module returns as `(path) => brandUrl(...)`)
//   - a template that starts with a prefix (`${home}${started ? '/studio' : '/start'}` where
//     `home` is `/b/${...}`), or a call of one of the above around the string
//   - a field (`path: '/kit'`) whose every read in the same file goes into a prefix maker
//     (`href={at(way.path)}`); a Svelte each-block key `(way.path)` is no read
//   - a string only compared or measured, never written out: `'/kit'.length`,
//     `x.startsWith('/sources/')`, `=== '/kit'`, `case '/kit':`
//
// What it cannot see (the crawl in scripts/check-brands.mjs is the proof; this is the quick look):
//   - an address built from pieces ('/' + 'kit', join('/', root, name)) or kept in a variable and
//     used elsewhere, and relative addresses ("../kit", "?view=x")
//   - a field read in another file (those few are in the allow-list, each with where it is shown)
//   - addresses in Markdown (skills/), fixtures, static files, and in text a model writes
//   - new URL(path, origin), Response.redirect and other ways of writing an address it has no
//     pattern for
//   - scope: a helper is known per file, not per block, so a name that is a prefix maker in one
//     function of a file counts as one in the whole file
import { readFileSync, existsSync } from 'node:fs';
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
	{ files: /^src\/lib\/server\/studio\/frame-logo\.ts$/, lines: /\/brand\/export\/\$\{file\}/, why: 'StudioState.frameLogo: a logo version\'s address, unprefixed like the state\'s logo until a page shows it through at() (framePick); the front door passes brandPath as `prefix`' },
	{ files: /^src\/lib\/server\/studio\/state\.ts$/, lines: /\/mcp\/files\/|\/brand\/export\/logo\.svg\?v=/, why: 'the logo url in the studio state: a field that stays unprefixed until a page shows it through at() (StudioShell, BrandSoFar)' },
	{
		files: /^src\/lib\/server\/export\.ts$/,
		lines: /`\/brand\/export\/logo\.svg\?v=\$\{version\}`/,
		why: 'logoHref(): a stored-style address, unprefixed by its contract (pages put it through at()); nothing calls it at the time of writing'
	},
	{
		files: /^src\/lib\/server\/brand-tools\/steps\.ts$/,
		lines: /const path = page === 'brand' \? '\/brand\/standalone'/,
		why: "get_preview's full page: `path` is handed to selfFetch() on the next lines (the lint follows calls, not variables)"
	},
	{ files: /^src\/lib\/intake\.ts$/, lines: /\/sources\//, why: 'sourceFileUrl(): an address field, prefixed where shown' },
	{ files: /^src\/lib\/server\/studio\/font-notes\.ts$/, lines: /\/capture\/api\//, why: 'captureFileUrl(): a FontFile.url of the look before adoption, stored-style and prefixed where shown (fontFaceCss through at())' },
	{
		files: /^src\/lib\/server\/(exports\/|export\.ts$)/,
		lines: /\bhref: [`'"]\/brand\/export\//,
		why: 'ExportEntry.href: stays unprefixed until shown (at() in the kit pages, brandUrl() in exports/ai/brand.ts, kit/guidelines.ts and the replies)'
	},
	{
		files: /^src\/lib\/server\/capture\/run\.ts$/,
		lines: /`\/capture\/api\/\$\{id\}\/files\//,
		why: "a capture event's font.css and image: kept unprefixed in events.jsonl, shown through at() on the board (components/capture/RunView.svelte)"
	},
	{ files: /^src\/lib\/theme\.ts$/, lines: /\/sources\//, why: 'FontFile.url: font addresses are stored without a prefix (docs/plan-brands.md, section 4)' },
	{ files: /^src\/routes\/\+page\.svelte$/, why: 'the voice logo page: its /api/* endpoints are global routes' },
	{ files: /^src\/lib\/server\/capture\/crawl\//, why: 'the capture crawler: addresses of the website being captured, not of this server' }
];

/** Whether an address path is a global route, a static file or not of this server at all. */
let staticNames = new Set();
function isGlobal(address) {
	if (address.startsWith('//')) return true;
	// Built from the brand's own prefix: `/b/${brand.slug}...`.
	if (/^\/b\/\$\{/.test(address)) return true;
	const first = address.split(/[/?#]/)[1] ?? '';
	if (first.startsWith('$') || first.startsWith('{')) return false;
	return Object.hasOwn(GLOBAL_ROOTS, first) && first !== 'b' ? true : staticNames.has(first);
}

const BRAND_ROUTE = String.raw`/(?:studio|kit|brand|sources|capture|upload|mcp|start|team|llms\.txt)(?![\w-])`;

// ---------- reading code without a parser ----------

const OPEN = { '(': ')', '[': ']', '{': '}' };
const CLOSE = { ')': '(', ']': '[', '}': '{' };

/** From an opening bracket at `i`, the index of its closing bracket (strings are not skipped: good enough here). */
function closing(text, i) {
	let depth = 0;
	for (let j = i; j < text.length; j++) {
		if (OPEN[text[j]]) depth++;
		else if (CLOSE[text[j]] && --depth === 0) return j;
	}
	return text.length;
}

/** Splits a list at its top-level commas. */
function topLevel(list) {
	const parts = [];
	let depth = 0;
	let start = 0;
	for (let i = 0; i < list.length; i++) {
		const c = list[i];
		if (OPEN[c] || c === '<') depth++;
		else if (CLOSE[c] || (c === '>' && list[i - 1] !== '=')) depth--;
		else if (c === ',' && depth === 0) {
			parts.push(list.slice(start, i));
			start = i + 1;
		}
	}
	if (list.slice(start).trim()) parts.push(list.slice(start));
	return parts.map((part) => part.trim());
}

const paramName = (param) => /^(?:\.\.\.)?\s*([\w$]+)/.exec(param ?? '')?.[1];

/**
 * Looking back from `pos`, the innermost bracket that is still open: `{ char, at, commas }` with
 * the number of commas at its level between it and `pos`. Undefined at the start of the text.
 */
function enclosing(text, pos, limit = 4000) {
	let depth = 0;
	let commas = 0;
	for (let i = pos - 1; i >= Math.max(0, pos - limit); i--) {
		const c = text[i];
		if (CLOSE[c]) depth++;
		else if (OPEN[c]) {
			if (depth === 0) return { char: c, at: i, commas };
			depth--;
		} else if (c === ',' && depth === 0) commas++;
	}
	return undefined;
}

/** The name called at an opening parenthesis at `at` (`brandUrl(`), not a method (`list.at(`). */
function calleeAt(text, at) {
	const m = /(?<![.\w$])([\w$]+)\s*$/.exec(text.slice(Math.max(0, at - 80), at));
	return m?.[1];
}

/** The expression that starts at `i` and ends at the first `;`, line end or unbalanced bracket at its level. */
function expressionAt(text, i) {
	if (text[i] === '{') return text.slice(i, closing(text, i) + 1);
	let depth = 0;
	for (let j = i; j < text.length; j++) {
		const c = text[j];
		if (OPEN[c]) depth++;
		else if (CLOSE[c]) {
			if (depth === 0) return text.slice(i, j);
			depth--;
		} else if (depth === 0 && (c === ';' || c === '\n')) return text.slice(i, j);
	}
	return text.slice(i);
}

/** Function definitions in a file: `{ name, params, body }`, for `const f = (a) => ...` and `function f(a) {...}`. */
function definitions(text) {
	const out = [];
	for (const m of text.matchAll(/(?:const|let|var)\s+([\w$]+)\s*(?::[^=\n]+)?=\s*(?:\$derived\(\s*)?(?:keepBrand\(\s*)?(?:async\s+)?(?:\(([^()]*)\)|([\w$]+))\s*(?::\s*[^=\n]+?)?=>\s*/g))
		out.push({ name: m[1], params: m[2] !== undefined ? topLevel(m[2]).map(paramName) : [m[3]], body: expressionAt(text, m.index + m[0].length) });
	for (const m of text.matchAll(/function\s+([\w$]+)\s*(?:<[^>(]*>)?\s*\(/g)) {
		const open = m.index + m[0].length - 1;
		const close = closing(text, open);
		const brace = text.indexOf('{', close);
		if (brace < 0) continue;
		out.push({ name: m[1], params: topLevel(text.slice(open + 1, close)).map(paramName), body: text.slice(brace, closing(text, brace) + 1) });
	}
	return out;
}

const escape = (s) => s.replace(/[$]/g, '\\$');

// ---------- what each file knows as a prefix maker ----------

/**
 * The prefix makers, by module (path from the repository root) and exported name, each with the
 * position of its path argument; and the calls that give the prefix itself.
 */
const MAKERS = { 'src/lib/at.ts': { at: 0 }, 'src/lib/server/links.ts': { brandPath: 0, brandUrl: 1, selfFetch: 0 } };
const PREFIX_CALLS = { 'src/lib/server/links.ts': ['brandPrefix'] };

/** Reads modules of src/ and works out, per file, which names prefix an address. */
export class Code {
	constructor(src, root) {
		this.src = src;
		this.root = root;
		this.files = new Map();
	}

	/** The file an import names, if it is one of src/. */
	resolve(from, spec) {
		let base;
		if (spec.startsWith('#lib/')) base = path.join(this.src, 'lib', spec.slice(5));
		else if (spec.startsWith('$lib/')) base = path.join(this.src, 'lib', spec.slice(5));
		else if (spec.startsWith('.')) base = path.resolve(path.dirname(from), spec);
		else return undefined;
		for (const candidate of [base, `${base}.ts`, `${base}.js`, path.join(base, 'index.ts')]) if (/\.(ts|js|svelte)$/.test(candidate) && existsSync(candidate)) return candidate;
		return undefined;
	}

	rel(file) {
		return path.relative(this.root, file).split(path.sep).join('/');
	}

	/**
	 * `{ text, imports, makers, prefixes }` for a file: `makers` maps each name that prefixes an
	 * address to the position of its path argument, `prefixes` are the expressions that are the
	 * prefix itself (a variable holding `/b/${...}`, `brandPrefix()`).
	 */
	info(file, text) {
		if (this.files.has(file)) return this.files.get(file);
		const info = { text: text ?? readFileSync(file, 'utf8'), imports: new Map(), makers: new Map(), prefixes: new Set() };
		this.files.set(file, info);
		for (const m of info.text.matchAll(/import\s*(?:type\s*)?\{([^}]*)\}\s*from\s*['"]([^'"]+)['"]/g)) {
			const module = this.resolve(file, m[2]);
			for (const part of m[1].split(',')) {
				const [name, local = name] = part.trim().split(/\s+as\s+/).map((x) => x.trim());
				if (name) info.imports.set(local, { module, name });
			}
		}
		for (const [local, { module, name }] of info.imports) {
			if (!module) continue;
			const rel = this.rel(module);
			if (PREFIX_CALLS[rel]?.includes(name)) info.prefixes.add(`${local}()`);
			if (MAKERS[rel]) {
				if (Object.hasOwn(MAKERS[rel], name)) info.makers.set(local, MAKERS[rel][name]);
			} else if (/\.(ts|js)$/.test(module) && this.info(module).makers.has(name)) info.makers.set(local, this.info(module).makers.get(name));
		}
		// Variables that hold the prefix itself.
		for (const m of info.text.matchAll(/(?:const|let)\s+([\w$]+)\s*(?::[^=\n]+)?=\s*(?:\$derived\(\s*)?`(?:\/b\/\$\{|\$\{\s*([\w$]+\(\))\s*\}`)/g))
			if (!m[2] || info.prefixes.has(m[2])) info.prefixes.add(m[1]);
		// Helpers, until nothing new is found (one may be built on another).
		const defs = definitions(info.text);
		for (let changed = true; changed; ) {
			changed = false;
			for (const def of defs) {
				if (info.makers.has(def.name)) continue;
				const at = this.pathParam(info, def.body, def.params);
				if (at >= 0) {
					info.makers.set(def.name, at);
					changed = true;
				}
			}
			for (const [name, at] of this.callbackMakers(file, info))
				if (!info.makers.has(name)) {
					info.makers.set(name, at);
					changed = true;
				}
		}
		return info;
	}

	/**
	 * Which of `params` the `body` uses as the path: the one it hands to a prefix maker in that
	 * maker's path position (`at(path)`, `brandUrl(origin, path)`), or puts behind a prefix
	 * (`${prefix}${path}`). -1 when none.
	 */
	pathParam(info, body, params) {
		for (const [j, param] of params.entries()) {
			if (!param) continue;
			for (const m of body.matchAll(/(?<![.\w$])([\w$]+)\s*\(/g)) {
				if (!info.makers.has(m[1])) continue;
				const open = m.index + m[0].length - 1;
				const arg = topLevel(body.slice(open + 1, closing(body, open)))[info.makers.get(m[1])];
				if (arg?.replace(/\s+as\s+string$/, '') === param) return j;
			}
			for (const prefix of info.prefixes)
				if (new RegExp(`\\$\\{\\s*${escape(prefix).replace(/[()]/g, '\\$&')}\\s*\\}\\$\\{\\s*${escape(param)}\\s*\\}`).test(body)) return j;
		}
		return -1;
	}

	/**
	 * Names that are parameters of a callback given to a function that calls the callback with a
	 * prefix maker in that place: `withBrandPage(options, async (page, address) => ...)`.
	 */
	callbackMakers(file, info) {
		const found = [];
		for (const m of info.text.matchAll(/(?:async\s+)?\(([^()]*)\)\s*=>/g)) {
			const params = topLevel(m[1]).map(paramName);
			const call = enclosing(info.text, m.index);
			if (call?.char !== '(') continue;
			const callee = calleeAt(info.text, call.at);
			if (!callee) continue;
			const imported = info.imports.get(callee);
			const where = imported ? imported.module : file;
			if (!where) continue;
			const other = where === file ? info : this.info(where);
			const def = definitions(other.text).find((d) => d.name === (imported?.name ?? callee));
			const use = def?.params[call.commas];
			if (!use) continue;
			for (const [j, name] of params.entries()) {
				if (!name || info.makers.has(name)) continue;
				for (const c of def.body.matchAll(new RegExp(`(?<![\\w$.])${escape(use)}\\s*\\(`, 'g'))) {
					const open = c.index + c[0].length - 1;
					const given = topLevel(def.body.slice(open + 1, closing(def.body, open)))[j];
					const at = given === undefined ? -1 : this.makerIn(other, def.body, given);
					if (at >= 0) {
						found.push([name, at]);
						break;
					}
				}
			}
		}
		return found;
	}

	/**
	 * Whether an expression in `body` of module `info` is a prefix maker (its path position, else
	 * -1): one by name, or a variable set from a function of the module that returns one.
	 */
	makerIn(info, body, expression) {
		if (info.makers.has(expression)) return info.makers.get(expression);
		const from = new RegExp(`(?:const|let)\\s+${escape(expression)}\\s*=\\s*(?:await\\s+)?([\\w$]+)\\s*\\(`).exec(body)?.[1];
		const maker = definitions(info.text).find((d) => d.name === from);
		if (!maker) return -1;
		for (const r of maker.body.matchAll(/return\s+(?:async\s+)?(?:\(([^()]*)\)|([\w$]+))\s*(?::\s*[^=\n]+?)?=>\s*/g)) {
			const params = r[1] !== undefined ? topLevel(r[1]).map(paramName) : [r[2]];
			const at = this.pathParam(info, expressionAt(maker.body, r.index + r[0].length), params);
			if (at >= 0) return at;
		}
		for (const r of maker.body.matchAll(/return\s+([\w$]+)\s*;/g)) if (info.makers.has(r[1])) return info.makers.get(r[1]);
		return -1;
	}

	/** Whether the string at `pos` (its opening quote) to `end` is put through the prefix or only compared. */
	covered(info, pos, end) {
		const text = info.text;
		const before = text.slice(Math.max(0, pos - 80), pos);
		const after = text.slice(end, end + 20);
		if (/^\s*\.length\b/.test(after) || /^\s*(?:===|!==|==|!=)/.test(after)) return true;
		if (/(?:\.(?:startsWith|endsWith|includes|indexOf|lastIndexOf)\(\s*|(?:===|!==|==|!=)\s*|\bcase\s+)$/.test(before)) return true;
		const field = /(?<![\w$])([\w$]+)\s*:\s*$/.exec(before)?.[1];
		if (field && this.fieldPrefixed(info, field)) return true;
		return this.inside(info, pos);
	}

	/** Whether `pos` lies in a call of a prefix maker or in a template that starts with a prefix, looking outwards. */
	inside(info, pos) {
		const text = info.text;
		for (let at = pos, hops = 0; hops < 6; hops++) {
			const open = enclosing(text, at);
			if (!open) return false;
			if (open.char === '(') {
				const callee = calleeAt(text, open.at);
				// Only in the maker's path position: `brandUrl(origin, '/kit')`, not `brandUrl('/kit', x)`.
				if (callee) return info.makers.get(callee) === open.commas;
				// A group in between: `at((cond ? '/a' : '/b'))` is still inside at().
				at = open.at;
			} else if (open.char === '{' && text[open.at - 1] === '$') {
				const tick = text.lastIndexOf('`', open.at);
				if (tick < 0) return false;
				const start = text.slice(tick + 1, tick + 120);
				if (/^\/b\/\$\{/.test(start)) return true;
				for (const prefix of info.prefixes) if (start.startsWith(`\${${prefix}}`)) return true;
				at = tick;
			} else return false;
		}
		return false;
	}

	/** Whether every read of `.field` in the file goes into a prefix maker (and there is one). */
	fieldPrefixed(info, field) {
		const cache = (info.fields ??= new Map());
		if (cache.has(field)) return cache.get(field);
		const text = info.text;
		let reads = 0;
		let ok = true;
		for (const m of text.matchAll(new RegExp(`[\\w$\\])]\\.${escape(field)}(?![\\w$])(?!\\s*[:=(])`, 'g'))) {
			const pos = m.index + 1;
			if (/\bas\s+[\w$]+\s*(?:,\s*[\w$]+\s*)?\(\s*[\w$.]*$/.test(text.slice(Math.max(0, pos - 80), pos))) continue;
			reads++;
			const open = enclosing(text, pos);
			const callee = open?.char === '(' ? calleeAt(text, open.at) : undefined;
			if (!(callee && info.makers.get(callee) === open.commas)) ok = false;
		}
		const result = ok && reads > 0;
		cache.set(field, result);
		return result;
	}
}

// ---------- the patterns ----------

/** Each pattern: which files it reads, and a function from a line (and where it is) to the addresses it objects to. */
const PATTERNS = [
	{
		n: 1,
		files: /\.svelte$/,
		find: ({ line }) =>
			[...line.matchAll(/\b(href|src|action|formaction|poster|srcset)=\{?["'`](\/[^"'`]*)/g)].map((m) => m[2]).filter((address) => !isGlobal(address))
	},
	{
		n: 2,
		files: /\.(svelte|ts|js)$/,
		find: ({ line, offset, info, code }) =>
			[...line.matchAll(new RegExp(String.raw`["'\`](${BRAND_ROUTE}[^"'\`]*)["'\`]?`, 'g'))]
				.filter((m) => !code.covered(info, offset + m.index, offset + m.index + m[0].length))
				.map((m) => m[1])
	},
	{
		n: 3,
		files: /\.(svelte|ts|js)$/,
		find: ({ line }) =>
			[...line.matchAll(/\b(fetch|goto|redirect|EventSource|invalidate|pushState|replaceState)\s*\(\s*(?:\d{3}\s*,\s*)?["'`](\/[^"'`]*)/g)]
				.map((m) => m[2])
				.filter((address) => !isGlobal(address))
	},
	{
		n: 4,
		files: /^src\/(lib\/server\/|routes\/.*\+(server|page\.server|layout\.server)\.ts$|hooks\.server\.ts$)/,
		find: ({ line, info }) => {
			if ([...line.matchAll(/(?<![.\w$])([\w$]+)\(/g)].some((m) => info.makers.has(m[1]))) return [];
			const found = [];
			for (const m of line.matchAll(/\$\{[^}]*origin[^}]*\}(\/[^`'"\s]*)/g)) found.push(m[1]);
			for (const m of line.matchAll(/\burl\.origin\s*\+\s*["'`](\/[^"'`]*)/g)) found.push(m[1]);
			return found.filter((address) => !isGlobal(address));
		}
	},
	{
		n: 5,
		files: /\.(css|svelte|ts|js)$/,
		find: ({ line }) => [...line.matchAll(/url\(\s*["'`]?(\/(?!\/)[^"'`)\s]*)/g)].map((m) => m[1]).filter((address) => !isGlobal(address))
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
	const code = new Code(src, root);
	const hits = [];
	for (const full of await walk(src)) {
		const file = path.relative(root, full).split(path.sep).join('/');
		const text = await readFile(full, 'utf8');
		const info = code.info(full, text);
		let offset = 0;
		text.split('\n').forEach((line, i) => {
			const here = offset;
			offset += line.length + 1;
			if (comment(line)) return;
			const found = new Map();
			for (const pattern of PATTERNS) {
				if (!pattern.files.test(file) && !pattern.files.test(path.basename(file))) continue;
				for (const address of pattern.find({ line, offset: here, info, code })) if (!found.has(address)) found.set(address, pattern.n);
			}
			for (const [address, n] of found) {
				const allowed = ALLOWED.find((entry) => entry.files.test(file) && (!entry.lines || entry.lines.test(line)));
				hits.push({ file, line: i + 1, n, address, text: line.trim(), allowed: allowed?.why });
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
	console.log(`\n${open.length} addresses outside a prefix maker in ${new Set(open.map((hit) => hit.file)).size} files (by pattern ${byPattern}); ${hits.length - open.length} allowed. ${Date.now() - started} ms.`);
	process.exit(open.length ? 1 : 0);
}
