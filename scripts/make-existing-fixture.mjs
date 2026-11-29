// Builds the "existing" fixture the way a person would: on an empty brand (`demo`), the made-up
// bakery's website (fixtures/site/, served here on a local port) is added with its guideline page
// through the tool add_source, then its leaflet text and its logo file the same way, and the
// script waits until every source is read. The result is kept as it stands: read sources, nothing
// adopted. The brand's folder is then copied over fixtures/existing/ (without meta.json).
//
//   GEMINI_API_KEY= ANTHROPIC_API_KEY= scripts/slot node scripts/with-server.mjs -- node scripts/make-existing-fixture.mjs
//
// Add --build (after `npm run build`) to make it with the production server. Without a model key,
// so the fixture holds only what the readers measure and never depends on a model's answer. The
// capture opens a local address, which with-server.mjs allows (CAPTURE_ALLOW_LOCAL). The site only
// exists while this runs, so its local address is written over afterwards with the bakery's
// made-up one (https://lumenandrye.example), in the stored files and in the name of the capture's
// folder; everything else is as the readers left it.
import { createServer } from 'node:http';
import { cp, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { act, studioState } from './lib/as.mjs';

const data = path.join(process.env.DATA_DIR, 'brands', 'demo');
const SITE = 'https://lumenandrye.example';
const TYPES = { html: 'text/html; charset=utf-8', css: 'text/css', svg: 'image/svg+xml' };

const site = createServer(async (request, response) => {
	const name = request.url === '/' ? 'index.html' : request.url.slice(1).split('?')[0];
	try {
		const body = await readFile(path.join('fixtures/site', path.basename(name)));
		response.writeHead(200, { 'content-type': TYPES[name.split('.').pop()] ?? 'application/octet-stream' }).end(body);
	} catch {
		response.writeHead(404).end('not found');
	}
});
await new Promise((resolve) => site.listen(0, '127.0.0.1', resolve));
const local = `http://127.0.0.1:${site.address().port}`;

/** One tool call, as the studio makes it. */
async function call(tool, input) {
	const result = await act(tool, input);
	if (result.isError) throw new Error(`${tool}: ${result.text}`);
	console.log(`${tool}: ${result.text.split('\n')[0]}`);
	return result;
}

// The home page by its file name: the site links to index.html, so `/` would be read as a page of its own.
await call('add_source', { kind: 'website', url: `${local}/index.html`, guideline_url: `${local}/brand.html`, wait_seconds: 0 });
await call('add_source', {
	kind: 'text',
	name: 'About us (leaflet)',
	text: 'Lumen & Rye is a neighbourhood sourdough bakery in Berlin Prenzlauer Berg, opened in 2021 by Mara Lindqvist and Jonas Reuter. We bake four loaves, each fermented for three days, with flour from the Kremmen mill. We sell from seven until the bread is gone. Our regulars are people from the street: families, the cafes on Kastanienallee, and a few restaurants. We are not a chain and do not want to become one. Our rust red is #B4472B. Other bakeries nearby: Zeit fuer Brot (brown and white, cinnamon buns, busy), Sironi (black and white, Italian), Brot ist Gold (gold and black, premium).',
	wait_seconds: 10
});
await call('add_source', {
	kind: 'logo',
	file: { name: 'lumen-and-rye-logo.svg', type: 'image/svg+xml', base64: (await readFile('fixtures/site/logo.svg')).toString('base64') },
	wait_seconds: 30
});

// The website takes a minute or two.
let sources = [];
for (let i = 0; i < 300; i++) {
	sources = (await studioState()).sources;
	if (sources.every((source) => source.status === 'read' || source.status === 'failed')) break;
	await new Promise((resolve) => setTimeout(resolve, 1000));
}
console.log(sources.map((source) => `${source.id}: ${source.kind} ${source.status}${source.error ? ` (${source.error})` : ''}`).join('\n'));
site.close();
if (!sources.length || sources.some((source) => source.status !== 'read')) {
	console.error('Not every source was read; the fixture is not finished.');
	process.exit(1);
}

// Give the server a moment to finish writing, then put the made-up address in place of the local one.
await new Promise((resolve) => setTimeout(resolve, 1000));
const host = new URL(local).host;
const slug = (text) => text.replace(/[^a-z0-9]+/gi, '-').toLowerCase();
const captures = path.join(data, 'captures');
const renames = [];
for (const id of await readdir(captures)) {
	if (!id.startsWith(slug(host))) continue;
	const to = `${slug(new URL(SITE).host)}${id.slice(slug(host).length)}`;
	await rename(path.join(captures, id), path.join(captures, to));
	renames.push([id, to]);
}
async function rewrite(dir) {
	for (const entry of await readdir(dir)) {
		const file = path.join(dir, entry);
		if ((await stat(file)).isDirectory()) {
			await rewrite(file);
			continue;
		}
		if (!/\.(json|jsonl|txt|md|html|css|svg)$/.test(entry)) continue;
		let text = await readFile(file, 'utf8');
		const before = text;
		text = text.replaceAll(local, SITE).replaceAll(host, new URL(SITE).host);
		for (const [from, to] of renames) text = text.replaceAll(from, to);
		if (text !== before) await writeFile(file, text);
	}
}
await rewrite(data);
console.log(`Local address ${local} written as ${SITE}; capture folder ${renames.map(([, to]) => to).join(', ')}.`);

const to = path.resolve('fixtures/existing');
await rm(to, { recursive: true, force: true });
await cp(data, to, { recursive: true, filter: (file) => path.basename(file) !== 'meta.json' && !file.endsWith('.tmp') });
console.log(`fixtures/existing: ${(await readdir(to)).join(', ')}`);
