// The checks checked: each is pointed at a tiny server or page of its own (fake-server.mjs), once
// where everything is right and once with the fault it is meant to find, and must pass the one
// and fail the other for the right reason. Run with `node scripts/check-brands.mjs --self-test`
// (no dev server; it starts Chromium for the crawl and the click watcher). `--only lint,crawl`
// runs some of them: lib, lint, door, crawl, watch, texts, together, access.
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { lint } from '../lint-addresses.mjs';
import { EXPECTED, logoByAddress, publishByPerson, refusals, searchExports, searchPublic, spoofed, table } from './access.mjs';
import { openBrowser, watch } from './browser.mjs';
import { crawl } from './crawl.mjs';
import { door } from './door.mjs';
import { COOKIES, fakeServer, KEYS, MARKER } from './fake-server.mjs';
import { addressProblem, answerCache, exportFiles, get, Results, textsOf } from './lib.mjs';
import { textProblems } from './texts.mjs';
import { act, together } from './together.mjs';

/** The self-test's own results: one row per expectation. */
const out = new Results('self-test');
const expect = (where, what, ok, detail = '') => out.add(where, what, ok, detail);
/** Whether some failing row of `results` matches `where` and `detail` (regular expressions). */
const failed = (results, where, detail = /./) => results.failures.some((row) => where.test(row.where) && detail.test(`${row.what} ${row.detail}`));
const summary = (results) => results.failures.map((row) => `${row.where}: ${row.detail}`).join(' | ').slice(0, 300);

const TESTS = {
	async lib() {
		const o = { origin: 'http://localhost:4000', prefix: '/b/demo' };
		const cases = [
			['http://localhost:4000/b/demo/kit', undefined],
			['http://localhost:4000/b/demo', undefined],
			['http://127.0.0.1:4000/b/demo/x', undefined],
			['http://localhost:4000/signin?next=x', undefined],
			['http://localhost:4000/_app/immutable/x.js', undefined],
			['http://localhost:4000/robots.txt', undefined],
			['https://fonts.googleapis.com/css2', undefined],
			['http://localhost:4000/kit', 'not under the brand prefix'],
			['http://localhost:4000/brand/export/x.zip', 'not under the brand prefix'],
			['http://127.0.0.1:4000/studio/api/state', 'not under the brand prefix'],
			['http://localhost:4000/b/other/kit', 'reaches into another brand'],
			['http://localhost:4001/kit', undefined]
		];
		for (const [address, want] of cases) {
			const got = addressProblem(address, o);
			expect('addressProblem', address, got === want, `got ${got}, want ${want}`);
		}
		expect('addressProblem', 'link to another brand home', addressProblem('http://localhost:4000/b/other', { ...o, kind: 'link' }) !== undefined);
		expect('addressProblem', 'link to another brand home, reloading', addressProblem('http://localhost:4000/b/other', { ...o, kind: 'link', reload: true }) === undefined);
	},

	async lint() {
		const root = await mkdtemp(path.join(tmpdir(), 'lint-self-'));
		try {
			const put = async (file, text) => (await mkdir(path.dirname(path.join(root, file)), { recursive: true }), writeFile(path.join(root, file), text));
			await mkdir(path.join(root, 'static'), { recursive: true });
			await writeFile(path.join(root, 'static', 'robots.txt'), '');
			// The prefix makers themselves: recognised by their module, whatever they contain.
			await put('src/lib/at.ts', 'export function at(path) { return path; }\n');
			await put('src/lib/server/links.ts', ['export function brandPrefix() { return "/b/x"; }', 'export const brandPath = (path) => path;', 'export function brandUrl(origin, path) { return origin + path; }', 'export function selfFetch(path) { return fetch(path); }'].join('\n'));
			// Each file: its lines, with `true` (a hit is wanted), `false` (none) or nothing (not checked), and what the line shows.
			const files = {
				'src/routes/x/+page.svelte': [
					["<script>import { at } from '#lib/at.ts';</script>"],
					['<a href="/kit/colors">bad 1</a>', true, 'href="/kit/colors" (pattern 1)'],
					["<a href={at('/kit/colors')}>good</a>", false, "href={at('/kit/colors')} is fine"],
					['<a href="/signin">global</a>', false, 'href="/signin" (global) is fine'],
					['<img src="/robots.txt">', false, 'a static file is fine'],
					["<script>goto('/studio');</script>", true, "goto('/studio') (pattern 2/3)"],
					['// <a href="/kit">a comment</a>', false, 'a comment line is skipped'],
					["<a href={[at('/kit'), '/studio'][0]}>x</a>", true, "a bare string beside at() on the same line"]
				],
				'src/lib/server/y.ts': [
					["import { brandUrl } from './links.ts';"],
					['const a = `${origin}/kit/story`;', true, '`${origin}/kit/story` (pattern 4)'],
					['const b = brandUrl(origin, "/kit/story");', false, 'brandUrl(origin, ...) is fine'],
					['const c = `${url.origin}/signup?invite=x`;', false, '`${url.origin}/signup` (global) is fine'],
					["const d = redirect(303, '/studio');", true, "redirect(303, '/studio') (pattern 2/3)"],
					['const e = `url(/sources/${id}/font.woff2)`;', true, 'url(/sources/...) (pattern 5)'],
					['const f = brandUrl("/kit/story", origin);', true, 'brandUrl with the path in the wrong place']
				],
				'src/lib/server/y.test.ts': [['const t = "/kit";', false, 'a test file is allowed']],
				// The same names, not the prefix makers: a local `at` and a method called at.
				'src/lib/server/names.ts': [
					['const at = (p) => p.toUpperCase();'],
					["const g = at('/kit');", true, 'an `at` that is not the one of src/lib/at.ts'],
					["const h = list.at(-1) + '/studio';", true, 'list.at(-1) is no prefix maker'],
					["const i = brandUrl(origin, '/kit');", true, 'brandUrl not imported from links.ts']
				],
				// A helper defined in the same file.
				'src/routes/h/+page.svelte': [
					["<script>import { at } from '#lib/at.ts';"],
					['const href = (path) => pageHref(at(path), mode);'],
					['const plain = (path) => pageHref(path, mode);'],
					['const prefix = $derived(`/b/${data.slug}`);'],
					["const base = '/app';"],
					['const inBrand = (path) => withParams(page.url, `${prefix}${path}`);'],
					['const elsewhere = (path) => withParams(page.url, `${base}${path}`);'],
					["const WAYS = [{ path: '/kit/ai', title: 'AI' }];", false, 'a field read only through at() (FinishPanel)'],
					["const LINKS = [{ to: '/kit/voice' }];", true, 'a field read without at()'],
					['</script>'],
					["<a href={href('/kit/story')}>x</a>", false, 'a local helper that calls at() with its parameter (the kit overview)'],
					["<a href={plain('/kit/story')}>x</a>", true, 'a local helper that does not'],
					["<a href={inBrand('/studio')}>x</a>", false, 'a local helper that puts its parameter behind /b/${...} (the team page)'],
					["<a href={elsewhere('/studio')}>x</a>", true, 'a local helper that puts it behind something else'],
					['{#each WAYS as way (way.path)}<a href={at(way.path)}>{way.title}</a>{/each}'],
					['{#each LINKS as link}<a href={link.to}>x</a>{/each}']
				],
				// A helper imported from another file (the standalone routes).
				'src/routes/s/doc.server.ts': [
					["import { selfFetch } from '#lib/server/links.ts';"],
					['export async function standalone(source) {', undefined],
					['	const page = await selfFetch(source);'],
					['	return page;'],
					['}'],
					['export async function plainFetch(source) {'],
					['	return fetch(source);'],
					['}']
				],
				'src/routes/s/+server.ts': [
					["import { standalone, plainFetch } from './doc.server.ts';"],
					['export const GET = ({ url }) => standalone(`/brand/standalone/source${url.search}`);', false, 'an imported helper that calls selfFetch() with its parameter'],
					['export const POST = ({ url }) => plainFetch(`/brand/standalone/source${url.search}`);', true, 'an imported helper that does not']
				],
				// A callback's parameter, given by an imported function (the applications exporter).
				'src/lib/server/r.ts': [
					["import { brandUrl } from './links.ts';"],
					['export async function serveBrand(page) {'],
					['	return (path) => brandUrl(origin, path);'],
					['}'],
					['export async function serveLoose(page) {'],
					['	return (path) => origin + path;'],
					['}'],
					['export async function withBrandPage(options, use) {'],
					['	const address = await serveBrand(page);'],
					['	return await use(page, address);'],
					['}'],
					['export async function withLoosePage(options, use) {'],
					['	const address = await serveLoose(page);'],
					['	return await use(page, address);'],
					['}']
				],
				'src/lib/server/app.ts': [
					["import { withBrandPage, withLoosePage } from './r.ts';"],
					["export const a = () => withBrandPage({ v: 1 }, async (page, address) => page.goto(address('/kit/applications')));", false, 'a callback parameter its caller fills with a prefix maker'],
					["export const b = () => withLoosePage({ v: 1 }, async (page, place) => page.goto(place('/kit/applications')));", true, 'a callback parameter its caller fills with something else']
				],
				// The brand's own prefix, and strings that are only compared.
				'src/routes/p/+page.server.ts': [
					['const home = `/b/${brand.slug}`;'],
					['redirect(308, `/b/${brand.slug}${url.search}`);', false, 'redirect to /b/${slug} (the /b/[brand] route)'],
					["redirect(303, inMode(url, `${home}${started ? '/studio' : '/start'}`));", false, 'a template that starts with a /b/${...} variable'],
					["redirect(303, inMode(url, `${other}${started ? '/studio' : '/start'}`));", true, 'a template that starts with something else'],
					["redirect(308, '/b/demo/kit');", true, 'a fixed address in a brand'],
					["if (file.url?.startsWith('/sources/')) add(file);", false, "x.startsWith('/sources/') only compares"],
					["const n = path.slice('/kit'.length);", false, "'/kit'.length only measures"],
					["const m = '/kit';", true, 'a plain string']
				]
			};
			for (const [file, lines] of Object.entries(files)) await put(file, lines.map(([text]) => text).join('\n'));
			const hits = (await lint(path.join(root, 'src'), root)).filter((hit) => !hit.allowed);
			const hitAt = (file, line) => hits.some((hit) => hit.file === file && hit.line === line);
			for (const [file, lines] of Object.entries(files))
				lines.forEach(([text, want, label], i) => {
					if (want === undefined) return;
					const got = hitAt(file, i + 1);
					expect('lint', label, got === want, `${file}:${i + 1} ${text.trim().slice(0, 80)}: ${got ? 'a hit' : 'no hit'}, wanted ${want ? 'a hit' : 'none'}`);
				});
		} finally {
			await rm(root, { recursive: true, force: true });
		}
	},

	async door() {
		for (const mode of ['good', 'bad']) {
			const server = await fakeServer(mode);
			try {
				const results = new Results('door');
				await door({ base: server.base, cookie: COOKIES.admin, brandNames: server.brands.map((b) => b.name), brandPrefixes: ['/b/demo', '/b/other'] }, results);
				if (mode === 'good') expect('door', 'passes on a right server', results.failures.length === 0, summary(results));
				else {
					expect('door', 'finds a brand named on /', failed(results, /^\/ signed out/, /names a brand/));
					expect('door', 'finds the voice page still at /', failed(results, /^\/ signed out/, /voice logo page/));
					expect('door', 'finds /api/chat open', failed(results, /\/api\/chat/));
					expect('door', 'finds /studio answering without a prefix', failed(results, /^\/studio \(admin\)/));
					expect('door', 'finds the keyless /mcp', failed(results, /POST \/mcp \(no key\)/));
					expect('door', 'finds a script sent to the sign-in page', failed(results, /signed out, as a script/, /401 in JSON/));
					expect('door', 'finds an account page open signed out (a sign-in bypass)', failed(results, /^\/account signed out, as a page/, /sends to sign-in/));
				}
			} finally {
				await server.close();
			}
		}
	},

	async crawl() {
		const server = await fakeServer('good');
		const browser = await openBrowser({ base: server.base, cookie: COOKIES.admin });
		try {
			const brandUrl = `${server.base}/b/demo`;
			const run = async (page) => {
				const results = new Results('crawl');
				const info = await crawl({ context: browser.context, base: server.base, brandUrl, cookie: COOKIES.admin, starts: [`${brandUrl}/crawl/${page}`], results });
				return { results, info };
			};
			const ok = await run('ok');
			expect('crawl', 'passes a right page and follows its link', ok.results.failures.length === 0 && ok.info.pages >= 2, `${ok.info.pages} pages; ${summary(ok.results)}`);
			const faults = {
				'bad-link': /href \/kit: not under the brand prefix/,
				'bad-fetch': /request: GET \/studio\/api\/state: not under the brand prefix/,
				'bad-console': /console error: something broke/,
				'bad-css': /css \/sources\/x\.png: not under the brand prefix/,
				'bad-500': /answer 500|answers 500/,
				'bad-other': /reaches into another brand/,
				'bad-error': /page error/
			};
			for (const [page, reason] of Object.entries(faults)) {
				const { results } = await run(page);
				expect('crawl', `fails ${page}`, failed(results, new RegExp(page), reason), summary(results) || 'passed');
			}
		} finally {
			await browser.browser.close();
			await server.close();
		}
	},

	async watch() {
		const server = await fakeServer('good');
		const browser = await openBrowser({ base: server.base, cookie: COOKIES.admin });
		try {
			const page = await browser.context.newPage();
			const watcher = watch(page, { origin: server.base, prefix: '/b/demo' });
			await page.goto(`${server.base}/b/demo/crawl/click`);
			await watcher.settled();
			watcher.reset();
			await page.click('#good');
			await watcher.settled();
			expect('watch (click-through)', 'a click whose request is prefixed passes', watcher.problems.length === 0, JSON.stringify(watcher.problems));
			watcher.reset();
			await page.click('#bad');
			await watcher.settled();
			const seen = watcher.problems.map((p) => `${p.what}: ${p.detail}`).join(' | ');
			expect('watch (click-through)', 'a click that misses the prefix fails, as a 404', /POST \/studio\/api\/act: not under the brand prefix/.test(seen) && /answer 404/.test(seen), seen);
		} finally {
			await browser.browser.close();
			await server.close();
		}
	},

	async texts() {
		for (const mode of ['good', 'bad']) {
			const server = await fakeServer(mode);
			try {
				const options = { origin: server.base, prefix: '/b/demo', otherNames: ['Beta & Co'], answer: answerCache(COOKIES.admin) };
				if (mode === 'good') {
					expect('texts', 'a right reply passes', (await textProblems(`See ${server.base}/b/demo/kit and ${server.base}/b/demo/brand/export/brand.json`, options)).length === 0);
					const problems = [];
					for (const file of ['brand-kit.zip', 'brand-guidelines.pdf']) {
						const response = await get(`${server.base}/b/demo/brand/export/${file}`, { cookie: COOKIES.admin });
						for (const part of await textsOf(file, new Uint8Array(await response.arrayBuffer()))) problems.push(...(await textProblems(part.text, options)));
					}
					expect('texts', 'a right zip and PDF pass', problems.length === 0, problems.join(' | '));
					continue;
				}
				const one = async (text) => (await textProblems(text, options)).join(' | ');
				expect('texts', 'finds an address outside the brand', /address outside the brand: \/kit/.test(await one(`Open ${server.base}/kit`)));
				expect('texts', 'finds a prefixed address that does not answer', /answers 404/.test(await one(`Open ${server.base}/b/demo/nothing-here`)));
				expect('texts', 'finds a bare brand path', /bare brand path \/sources/.test(await one('src: url(/sources/x/font.woff2)')));
				expect('texts', 'finds the other brand', /names the other brand/.test(await one('Made for Beta &amp; Co.')));
				const zip = await get(`${server.base}/b/demo/brand/export/brand-kit.zip`, { cookie: COOKIES.admin });
				const zipProblems = [];
				for (const part of await textsOf('brand-kit.zip', new Uint8Array(await zip.arrayBuffer()))) zipProblems.push(...(await textProblems(part.text, options)));
				expect('texts', 'reads inside a zip', zipProblems.some((p) => /\/sources\/font\.woff2/.test(p)), zipProblems.join(' | '));
				const pdf = await get(`${server.base}/b/demo/brand/export/brand-guidelines.pdf`, { cookie: COOKIES.admin });
				const [read] = await textsOf('brand-guidelines.pdf', new Uint8Array(await pdf.arrayBuffer()));
				expect('texts', "reads a PDF's text and links", /Sign in to continue/.test(read.text) && (await textProblems(read.text, options)).some((p) => /\/signin/.test(p)), read.text);
			} finally {
				await server.close();
			}
		}
	},

	async together() {
		for (const mode of ['good', 'bad']) {
			const server = await fakeServer(mode);
			try {
				const results = new Results('together');
				await together({ brands: server.brands, cookie: COOKIES.admin, dataDir: server.dataDir, model: true }, results);
				if (mode === 'good') expect('together', 'passes on a right server', results.failures.length === 0, summary(results));
				else {
					expect('together', 'finds an answer kept for the wrong brand', failed(results, /brand\.(json|html)/, /names the other brand|does not name/));
					expect('together', 'finds the same picture for both', failed(results, /application PNG/, /same picture/));
					expect('together', 'finds a PDF of the sign-in page', failed(results, /guidelines PDF/, /Sign in/));
					expect('together', 'finds an address without the prefix in the zip', failed(results, /kit zip/, /outside the brand/));
					expect('together', 'finds one chat blocking the other', failed(results, /chat/, /409/));
					expect('together', 'finds a change heard by the other brand', failed(results, /event stream/, /from the other brand/));
					expect('together', "finds the other brand's name in a folder", failed(results, /^brands\/demo\//, /cache\.json/));
					expect('together', 'finds a kept zip not made again for the second brand', failed(results, /^other kit zip after a change/, /kept from before/) && !failed(results, /^demo kit zip after a change/));
					expect('together', "finds one brand's upload link opening under the other", failed(results, /^demo upload link/, /under other, signed (in|out): as an unknown brand/));
					expect('together', "finds one brand's capture under the other", failed(results, /capture under/, /not found|not served/));
					expect('together', "finds a live capture's events under the other brand", failed(results, /live capture under other/, /not served/));
					expect('together', "finds one brand's capture-file link opening under the other", failed(results, /^demo capture file link/, /opens nothing under other/) && !failed(results, /^demo capture file link/, /changed signature/));
					expect('together', "finds the captured site in the folder of the brand that did not capture it", failed(results, /^brands\/other\//, /Corvid/));
				}
			} finally {
				await server.close();
			}
		}
	},

	async access() {
		const paths = { studio: '/studio', guide: '/guide', act: '/studio/api/act', kit: '/kit', export: '/brand/export/brand.json', picture: '/sources/s1/pic.png', document: '/sources/s2/doc.pdf', team: '/team' };
		const cookies = { anonymous: null, member: COOKIES.member, stranger: COOKIES.stranger, admin: COOKIES.admin, 'edit key': null, 'build key': null };
		for (const mode of ['good', 'bad']) {
			const server = await fakeServer(mode);
			const log = console.log;
			try {
				const results = new Results('access');
				const brandUrl = `${server.base}/b/demo`;
				console.log = () => {};
				await table({ brandUrl, cookies, keys: KEYS, paths, expected: EXPECTED.unpublished, label: 'unpublished' }, results);
				await spoofed({ brandUrl, cookies, keys: KEYS, paths, label: 'unpublished' }, results);
				await refusals({ brandUrl, cookie: cookies.member, paths }, results);
				await logoByAddress({ brandUrl, cookies, published: false }, results);
				await publishByPerson({ brandUrl, keys: KEYS, clicker: COOKIES.admin }, results);
				await table({ brandUrl, cookies, keys: KEYS, paths, expected: EXPECTED.published, label: 'published' }, results);
				console.log = log;
				await searchPublic({ brandUrl, kitPages: ['/kit', '/kit/colors'], markers: { material: MARKER } }, results);
				const listing = await act(brandUrl, COOKIES.admin, 'export_brand');
				await searchExports({ brandUrl, files: exportFiles(listing.text, server.base, '/b/demo'), markers: { competitor: MARKER } }, results);
				if (mode === 'good') expect('access', 'passes on a right server', results.failures.length === 0, summary(results));
				else {
					expect('access', 'finds an unpublished kit open to anyone', failed(results, /unpublished: anonymous/, /kit got open, expected sign-in/));
					expect('access', 'finds the build key opening the edit endpoint', failed(results, /build key/, /mcp edit got open, expected 404/));
					expect('access', 'finds private material on the public kit', failed(results, /^public \/kit/, /material is in it/));
					expect('access', 'finds a request from outside passing as a sub-request', failed(results, /^unpublished: anonymous as a sub-request/, /sign-in without the headers, open with them/));
					expect('access', 'finds a change from another site let through', failed(results, /^a member's change from another site/, /403/) && failed(results, /^a member's change with no Origin$/, /403/));
					expect('access', 'finds an anonymous script sent to the sign-in page', failed(results, /^anonymous script: studio/, /401 in JSON/));
					expect('access', "finds a draft's logo sent with a public cache header", failed(results, /^logo by address \(draft\): member/, /cache-control: public/));
					expect('access', 'finds publish_brand over MCP done without a person', failed(results, /^publish_brand over MCP/, /refused/));
					expect('access', 'finds a competitor in a public export', failed(results, /^public \/brand\/export\/brand\.json/, /competitor is in it/));
				}
			} finally {
				console.log = log;
				await server.close();
			}
		}
	}
};

export async function selfTest({ only } = {}) {
	for (const [name, test] of Object.entries(TESTS)) {
		if (only && !only.includes(name)) continue;
		const t = Date.now();
		try {
			await test();
		} catch (e) {
			expect(name, 'ran', false, e.stack?.split('\n').slice(0, 3).join(' '));
		}
		console.log(`  ${name}: ${Math.round((Date.now() - t) / 100) / 10} s`);
	}
	out.print();
	return out.failures.length === 0;
}
