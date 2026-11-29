import { BRANDS, act, state } from './lib.mjs';
for (const { slug } of BRANDS) {
	let s = await state(slug);
	for (const f of s.findings.filter((f) => !f.accepted)) console.log(slug, 'accept', f.id, (await act(slug, 'accept_finding', { finding: f.id })).text.split('\n')[0].slice(0, 80));
	const t = Date.now();
	const r = await act(slug, 'adopt_brand', { redo: ['colors'] });
	console.log(slug, 'redo colors', Math.round((Date.now() - t) / 1000) + 's', r.text.split('\n').filter((l) => l.includes('colors')).join(' ').slice(0, 300));
}
