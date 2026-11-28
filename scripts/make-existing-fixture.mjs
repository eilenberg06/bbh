// Builds the "existing" fixture: the sources of a brand that already exists (the made-up bakery in
// fixtures/site/), read, but not yet adopted. A website capture, a pasted text and the logo file.
//   scripts/slot node scripts/with-server.mjs --data fixtures/existing -- node scripts/make-existing-fixture.mjs
// The capture's address is a local one that only exists while this script runs; the captured
// brand.json and files are what matters.
import { createServer } from 'node:http';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const base = process.env.BASE_URL;
const data = process.env.DATA_DIR;
const TYPES = { html: 'text/html', css: 'text/css', svg: 'image/svg+xml' };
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
const siteUrl = `http://127.0.0.1:${site.address().port}`;

const post = async (url, body, headers = { 'content-type': 'application/json' }) =>
	(await fetch(`${base}${url}`, { method: 'POST', headers, body: typeof body === 'string' ? body : body })).json();

const { id } = await post('/capture/api', JSON.stringify({ url: `${siteUrl}/index.html`, guidelineUrl: `${siteUrl}/brand.html` }));
console.log(`capture ${id} started`);
for (let i = 0; i < 180; i++) {
	if ((await fetch(`${base}/capture/api/${id}`)).ok) break;
	await new Promise((resolve) => setTimeout(resolve, 1000));
}
const brand = await (await fetch(`${base}/capture/api/${id}`)).json();
if (!brand.meta) throw new Error('The capture did not finish.');
console.log(`captured: ${brand.meta.name}, ${brand.colors.length} colours, ${brand.typography.families.length} families, ${brand.logos.length} logos, ${brand.conflicts.length} conflicts`);

await post('/studio/api/sources', JSON.stringify({
	kind: 'text',
	name: 'About us (leaflet)',
	text: 'Lumen & Rye is a neighbourhood sourdough bakery in Berlin Prenzlauer Berg, opened in 2021 by Mara Lindqvist and Jonas Reuter. We bake four loaves, each fermented for three days, with flour from the Kremmen mill. We sell from seven until the bread is gone. Our regulars are people from the street: families, the cafes on Kastanienallee, and a few restaurants. We are not a chain and do not want to become one. Our rust red is #B4472B. Other bakeries nearby: Zeit fuer Brot (brown and white, cinnamon buns, busy), Sironi (black and white, Italian), Brot ist Gold (gold and black, premium).'
}));
const form = new FormData();
form.append('file', new File([await readFile('fixtures/site/logo.svg')], 'lumen-and-rye-logo.svg', { type: 'image/svg+xml' }));
await post('/studio/api/sources', form, {});
await new Promise((resolve) => setTimeout(resolve, 1500));

// The website as a source. Its reader (work package "source-website") does this itself later;
// here the finished capture is attached by hand, with a short extract.
const file = path.join(data, 'sources.json');
const sources = JSON.parse(await readFile(file, 'utf8'));
sources.unshift({
	id: 'website-fixture1',
	kind: 'website',
	name: 'lumenandrye.example',
	addedAt: new Date().toISOString(),
	status: 'read',
	url: 'https://lumenandrye.example/',
	guidelineUrl: 'https://lumenandrye.example/brand.html',
	captureId: id,
	extract: {
		summary: `Website and guideline page captured: ${brand.colors.length} colours, ${brand.typography.families.length} typefaces, ${brand.logos.length} logos.`,
		facts: { name: 'Lumen & Rye', tagline: 'Slow bread, baked before sunrise.', description: 'Lumen & Rye is a neighbourhood sourdough bakery in Berlin. Four loaves, three days each, flour from one mill.' },
		notes: []
	}
});
await writeFile(file, JSON.stringify(sources, null, 2));
console.log(sources.map((source) => `${source.id}: ${source.kind} ${source.status}${source.error ? ` (${source.error})` : ''}`).join('\n'));
site.close();
