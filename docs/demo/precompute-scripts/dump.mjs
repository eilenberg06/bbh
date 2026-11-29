import { BRANDS, state } from './lib.mjs';
import { guideStep, guideQueue, stepId } from '/home/user/bbh/src/lib/guide.ts';
const only = process.argv.slice(2);
for (const b of BRANDS.filter((b) => !only.length || only.includes(b.slug))) {
	const s = await state(b.slug);
	const d = s.draft;
	console.log('\n==', b.slug, 'path', d.path, 'next', s.next, 'complete', s.completeness, 'published', !!d.published);
	console.log('guide line:', s.guide);
	console.log('chosen:', Object.keys(d.chosen).join(','), '| table:', Object.entries(d.options).filter(([, v]) => v?.length).map(([k, v]) => `${k}:${v.map((o) => `${o.id ?? o.letter ?? ''}${o.origin ? '*' : ''} ${o.title ?? ''}`).join(' / ')}`).join(' ; '), '| candidates', d.candidates.length);
	console.log('gates:', s.gates.map((g) => `${g.gate.id}:${g.status}${g.missing.length ? `(${g.missing.length})` : ''}`).join(' '));
	for (const f of s.findings) console.log(`  [${f.severity}${f.accepted ? ',accepted' : ''}] ${f.id} (${f.area}) ${f.title} | alts: ${(f.alternatives ?? []).map((a) => a.id ?? a.label).join(' / ')}`);
	const seen = { seen: ['show-read'] };
	console.log('first (fresh browser):', stepId(guideStep(s)), '| queue:', guideQueue(s, seen).map(stepId).join(' -> '), '-> then', stepId(guideStep({ ...s }, { seen: ['show-read'], later: guideQueue(s, seen).map(stepId) })));
}
