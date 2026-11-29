import { BRANDS, state } from './lib.mjs';
const [slug, pat] = process.argv.slice(2);
const s = await state(slug);
for (const f of s.findings.filter((f) => !pat || f.id.includes(pat))) console.log(JSON.stringify(f, null, 1).slice(0, 2500), '\n');
