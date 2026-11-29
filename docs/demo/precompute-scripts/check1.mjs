import { BRANDS, state } from './lib.mjs';
import { readdirSync, existsSync, readFileSync } from 'node:fs';
for (const b of BRANDS) {
	const s = await state(b.slug);
	const src = s.sources[0]; const e = src.extract;
	console.log('\n==', b.slug, src.id, src.status, 'capture', src.captureId);
	console.log('summary:', e.summary);
	console.log('keys:', Object.keys(e).join(','));
	console.log('colors:', JSON.stringify(e.colors?.slice(0, 8)));
	console.log('fonts:', JSON.stringify(e.fonts));
	console.log('logos:', JSON.stringify(e.logos)?.slice(0, 600));
	console.log('images:', e.images?.length, 'facts:', JSON.stringify(e.facts)?.slice(0, 300));
	const dir = `${process.env.DATA_DIR}/brands/${b.slug}`;
	const sd = `${dir}/sources/${src.id}`;
	console.log('source files:', existsSync(sd) ? readdirSync(sd, { recursive: true }).slice(0, 60).join(' ') : 'none');
	const cd = `${dir}/captures/${src.captureId}`;
	if (existsSync(cd)) {
		console.log('capture files:', readdirSync(cd).join(' '));
		for (const f of ['site.json']) if (existsSync(`${cd}/${f}`)) { const j = JSON.parse(readFileSync(`${cd}/${f}`, 'utf8')); console.log('site.json keys', Object.keys(j).join(','), 'pages:', JSON.stringify((j.pages ?? []).map((p) => p.url ?? p)), 'skipped:', JSON.stringify(j.skipped), 'readInstead', j.readInstead); }
		if (existsSync(`${cd}/fonts`)) console.log('capture fonts:', readdirSync(`${cd}/fonts`).join(' '));
	}
	console.log('preview:', JSON.stringify(s.preview)?.slice(0, 900));
	console.log('name', s.name, 'picture', s.picture, 'fonts', JSON.stringify(s.fonts));
}
