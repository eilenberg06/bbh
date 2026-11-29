import { BRANDS, act, state, sleep, asFetch, BASE_URL } from './lib.mjs';
const t0 = Date.now();
for (const b of BRANDS) {
	const form = new FormData(); form.set('name', b.name); form.set('slug', b.slug);
	const r = await asFetch(`${BASE_URL}/new?/create`, { method: 'POST', body: form, redirect: 'manual', headers: { accept: 'application/json' } });
	console.log('new', b.slug, r.status, (await r.text()).slice(0, 200));
}
const run = async (b) => {
	const start = Date.now();
	const r = await act(b.slug, 'add_source', { kind: 'website', url: b.url, wait_seconds: 0 });
	console.log(b.slug, 'add_source:', r.text.slice(0, 300));
	for (;;) {
		await sleep(5000);
		const s = await state(b.slug);
		const src = s.sources[0];
		if (src && (src.status === 'read' || src.status === 'failed')) {
			console.log(b.slug, src.status, Math.round((Date.now() - start) / 1000) + 's', src.error ?? '', JSON.stringify(src.extract?.notes ?? []));
			return;
		}
	}
};
await Promise.all(BRANDS.map(run));
console.log('all', Math.round((Date.now() - t0) / 1000) + 's');
