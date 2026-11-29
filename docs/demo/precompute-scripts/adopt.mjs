import { BRANDS, act } from './lib.mjs';
const only = process.argv.slice(2);
for (const b of BRANDS.filter((b) => !only.length || only.includes(b.slug))) {
	const t = Date.now();
	const r = await act(b.slug, 'adopt_brand', {});
	console.log('\n==', b.slug, Math.round((Date.now() - t) / 1000) + 's', r.isError ? 'ERROR' : '');
	console.log(r.text);
}
