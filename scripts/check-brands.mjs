// The proof that "many brands, with accounts" is done (docs/plan-brands.md, sections 8 and 9):
// with two seeded brands on one server, nothing of one brand reaches the other, every address a
// page, a tool or an export writes out lies under the brand's own prefix and answers, and each
// kind of visitor gets what the access order says. Each part prints a short table and fails the
// run on any miss.
//
//   scripts/slot node scripts/with-server.mjs --seed fresh --second existing -- node scripts/check-brands.mjs
//
// Parts, in the order they run (`--only <a,b>` runs some of them, `--skip <a,b>` leaves some out):
//   door      signed out, `/` answers and names no brand; the voice page's endpoints refuse; brand
//             routes without a prefix answer 404 (the keyless MCP endpoints included)
//   crawl     a signed-in browser, breadth first through each brand from the studio (every view),
//             the kit (every page, light and dark), the brand page and its option pages, the start
//             page, the capture pages and the team page: every request and every address in the DOM
//   click     in each studio view one real action, the conversation, a capture of a small website
//             served here (checks/lib.mjs, SITE_NAME: neither seeded brand, so the capture never
//             looks like one brand leaking into the other), and in the kit a copy button, a
//             download and the light/dark switch
//   texts     every tool that only reads (list from tools/list over the brand's MCP addresses) and
//             every export of export_brand, zips unpacked and PDFs read
//   together  the same requests to both brands at the same moment, the event streams, a capture
//             asked for under the other brand while it runs and a signed link to its files opened
//             there, upload links, and each brand's data folder searched for the other's name
//   access    who gets what, unpublished and published, against the expected table in
//             checks/access.mjs, each request sent as a browser sends it (pages with text/html
//             in `accept`, the tool call as a script with this site's Origin); requests dressed as
//             the server's own sub-requests; the refusals themselves (a change with a session and
//             another site's Origin or none is 403, an anonymous script gets 401 in JSON); a
//             member removed on the team page; a former slug; the logo by its versioned address;
//             publish_brand refused over MCP without `confirmed` and signed off by a click; then
//             markers planted in private material and a planted competitor must not reach the
//             public kit or any public export
//
// Other flags:
//   --self-test         runs the checks against tiny servers of their own, with and without each
//                       fault, to show every check can fail and pass (no dev server needed)
//   --crawl-brands a,b  which brands the crawl and the click-through visit (default: demo,other for
//                       the crawl, demo for the click-through)
//   --no-model          sends no chat message even when the server has a model
//   --no-capture        starts no capture in the click-through
//   --quiet             prints only the failing rows of each table
//
// Setup it does before the parts, through the server: the second brand is adopted when it has no
// draft yet (adopt_brand), and for `access` an admin invite on /admin gives a signed-in stranger and
// the brand's team page gives a member (both sign up through /signup). The MCP keys come from each
// brand's meta.json. It changes the seeded brands (sources added and removed, a finding accepted,
// renamed and renamed back, published and unpublished), so run it on with-server's own data only.
//
// A full run takes about 5 minutes; most of it is the crawl. In `together` the event streams are
// read once both have shown two keep-alive lines after the last change (25 to 50 seconds, both
// streams at once), which is what makes that check independent of timing; see streams() there.
// Nothing here assumes the dev server: it works the same against a production build.
import { existsSync } from 'node:fs';
import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { access } from './checks/access.mjs';
import { openBrowser } from './checks/browser.mjs';
import { click } from './checks/click.mjs';
import { crawl } from './checks/crawl.mjs';
import { door } from './checks/door.mjs';
import { answerCache, Results } from './checks/lib.mjs';
import { makePeople, mcpKeys, newMember } from './checks/people.mjs';
import { texts } from './checks/texts.mjs';
import { act, together } from './checks/together.mjs';

const args = process.argv.slice(2);
const flag = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const list = (name) => flag(name)?.split(',').map((x) => x.trim()).filter(Boolean);

if (args.includes('--self-test')) {
	const { selfTest } = await import('./checks/self-test.mjs');
	process.exit((await selfTest({ only: list('--only') })) ? 0 : 1);
}

const PARTS = ['door', 'crawl', 'click', 'texts', 'together', 'access'];
const only = list('--only');
const skip = list('--skip') ?? [];
for (const name of [...(only ?? []), ...skip]) if (!PARTS.includes(name)) throw new Error(`There is no part "${name}". Parts: ${PARTS.join(', ')}.`);
const wanted = PARTS.filter((part) => (!only || only.includes(part)) && !skip.includes(part));
const quiet = args.includes('--quiet');

const { BASE_URL, BRAND_URL, BRAND2_URL, AUTH_COOKIE, DATA_DIR } = process.env;
if (!BASE_URL || !BRAND_URL || !BRAND2_URL || !AUTH_COOKIE || !DATA_DIR)
	throw new Error('Run this through scripts/with-server.mjs with --second (BASE_URL, BRAND_URL, BRAND2_URL, AUTH_COOKIE and DATA_DIR are needed).');

/** The lists of views, steps and kit pages, from the app's own code where it can be read. */
async function appLists() {
	const lists = {
		views: ['collect', 'review', 'strategy', 'values', 'fonts', 'colors', 'roundness', 'surface', 'motion', 'voice', 'imagery', 'logo', 'finish'],
		steps: ['values', 'fonts', 'colors', 'roundness', 'surface', 'motion', 'voice', 'imagery'],
		kit: ['/kit', '/kit/story', '/kit/logos', '/kit/colors', '/kit/typography', '/kit/voice', '/kit/imagery', '/kit/motion', '/kit/components', '/kit/applications', '/kit/downloads', '/kit/ai']
	};
	try {
		lists.views = [...(await import('../src/lib/studio.ts')).VIEWS];
		lists.steps = [...(await import('../src/lib/brand.ts')).STEPS];
		lists.kit = (await import('../src/lib/kit.ts')).KIT_PAGES.map((page) => page.path);
	} catch (e) {
		console.log(`(the app's lists could not be imported, using the copies in this script: ${e.message})`);
	}
	return lists;
}

async function stateOf(brandUrl) {
	const response = await fetch(`${brandUrl}/studio/api/state`, { headers: { cookie: AUTH_COOKIE } });
	if (!response.ok) throw new Error(`${new URL(brandUrl).pathname}/studio/api/state answers ${response.status}`);
	return response.json();
}

const nameIn = (state) => state.draft?.name ?? state.sources?.map((source) => source.extract?.facts?.name).find(Boolean);

const started = Date.now();
const setup = new Results('setup');
const lists = await appLists();
const brands = [];
for (const url of [BRAND_URL, BRAND2_URL]) {
	const slug = new URL(url).pathname.split('/')[2];
	const brand = { slug, id: slug, url };
	try {
		let state = await stateOf(url);
		if (!state.draft && wanted.some((part) => ['texts', 'together'].includes(part))) {
			const adopted = await act(url, AUTH_COOKIE, 'adopt_brand');
			setup.add(slug, 'adopt_brand', !adopted.isError, adopted.text.split('\n')[0].slice(0, 160));
			state = await stateOf(url);
		}
		brand.name = nameIn(state);
		brand.model = Boolean(state.agent);
		setup.add(slug, 'its name', Boolean(brand.name), brand.name ?? 'no name in the state or the sources');
	} catch (e) {
		setup.fail(slug, 'state', e.message);
	}
	try {
		brand.keys = await mcpKeys(DATA_DIR, brand.id);
	} catch (e) {
		setup.fail(slug, 'MCP keys from meta.json', e.message);
	}
	brands.push(brand);
}
const model = !args.includes('--no-model') && brands[0].model;
setup.pass('model', model ? 'available' : 'none', model ? 'one chat message per brand is sent' : 'no chat message is sent');
setup.print({ quiet });

const all = [setup];
const crawlBrands = list('--crawl-brands');
let browser;
const runPart = async (name, work) => {
	const results = new Results(name);
	const t = Date.now();
	try {
		await work(results);
	} catch (e) {
		results.fail(name, 'the part itself', e.stack?.split('\n').slice(0, 3).join(' ') ?? e.message);
	}
	results.part = `${name} (${Math.round((Date.now() - t) / 1000)} s)`;
	results.print({ quiet });
	all.push(results);
};

async function captureIds(id) {
	const dir = path.join(DATA_DIR, 'brands', id, 'captures');
	return existsSync(dir) ? (await readdir(dir, { withFileTypes: true })).filter((entry) => entry.isDirectory()).map((entry) => entry.name) : [];
}

const startsFor = async (brand) => [
	...lists.views.map((view) => `${brand.url}/studio?view=${view}`),
	`${brand.url}/studio?mode=dark`,
	...lists.kit.flatMap((page) => [`${brand.url}${page}`, `${brand.url}${page}?mode=dark`]),
	`${brand.url}/brand`,
	...lists.steps.map((step) => `${brand.url}/brand/options/${step}`),
	`${brand.url}/brand/standalone`,
	...lists.steps.map((step) => `${brand.url}/brand/standalone/options/${step}`),
	`${brand.url}/start`,
	`${brand.url}/capture`,
	...(await captureIds(brand.id)).map((id) => `${brand.url}/capture/${id}`),
	`${brand.url}/team`
];

try {
	if (wanted.includes('door'))
		await runPart('door', (results) =>
			door({ base: BASE_URL, cookie: AUTH_COOKIE, brandNames: brands.map((b) => b.name).filter(Boolean), brandPrefixes: brands.map((b) => new URL(b.url).pathname) }, results)
		);
	if (wanted.some((part) => ['crawl', 'click'].includes(part))) browser = await openBrowser({ base: BASE_URL, cookie: AUTH_COOKIE });
	if (wanted.includes('crawl'))
		await runPart('crawl', async (results) => {
			for (const brand of brands.filter((b) => (crawlBrands ?? ['demo', 'other']).includes(b.slug))) {
				const { pages, misses } = await crawl({ context: browser.context, base: BASE_URL, brandUrl: brand.url, cookie: AUTH_COOKIE, starts: await startsFor(brand), results, label: `${brand.slug} ` });
				console.log(`   ${brand.slug}: ${pages} pages visited`);
				if (misses.size) console.log(`   ${brand.slug}: addresses outside the brand, by how many pages name them:\n${[...misses].sort((a, b) => b[1] - a[1]).map(([address, n]) => `     ${String(n).padStart(3)}  ${address}`).join('\n')}`);
			}
		});
	if (wanted.includes('click'))
		await runPart('click', async (results) => {
			for (const brand of brands.filter((b) => (crawlBrands ?? ['demo']).includes(b.slug)))
				await click({ context: browser.context, base: BASE_URL, brand, cookie: AUTH_COOKIE, model, capture: !args.includes('--no-capture') }, results);
		});
	if (browser) await browser.browser.close();
	browser = undefined;
	if (wanted.includes('texts'))
		await runPart('texts', async (results) => {
			const [brand, ...others] = brands;
			await texts({ base: BASE_URL, brand, others, cookie: AUTH_COOKIE, keys: brand.keys ?? { edit: 'none', build: 'none' }, answer: answerCache(AUTH_COOKIE) }, results);
		});
	if (wanted.includes('together')) await runPart('together', (results) => together({ brands, cookie: AUTH_COOKIE, dataDir: DATA_DIR, model }, results));
	if (wanted.includes('access'))
		await runPart('access', async (results) => {
			const brand = brands[0];
			const people = await makePeople({ base: BASE_URL, brandUrl: brand.url, cookie: AUTH_COOKIE });
			const makeMember = () => newMember({ base: BASE_URL, brandUrl: brand.url, cookie: AUTH_COOKIE, who: 'removed' });
			await access({ base: BASE_URL, brand, cookie: AUTH_COOKIE, people, keys: brand.keys ?? { edit: 'none', build: 'none' }, dataDir: DATA_DIR, kitPages: lists.kit, makeMember }, results);
		});
} finally {
	if (browser) await browser.browser.close();
}

console.log(`\n== summary (${Math.round((Date.now() - started) / 1000)} s)`);
for (const results of all) console.log(`  ${results.failures.length ? 'FAIL' : 'ok  '} ${results.part.padEnd(22)} ${results.rows.length - results.failures.length} passed, ${results.failures.length} failed`);
process.exit(all.some((results) => results.failures.length) ? 1 : 0);
