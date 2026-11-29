import { BRANDS, asFetch, brandOf, BASE_URL } from './lib.mjs';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
const D = process.env.DEMO;
const PAGES = ['/kit', '/kit/logos', '/kit/colors', '/kit/typography', '/kit/components', '/brand/export/brand.json', '/brand/export/tailwind.css', '/brand/export/theme.css', '/brand/export/logo.svg', '/llms.txt'];
const OFF = `export function PricingCard() {
  return (
    <div className="rounded-[20px] border bg-white p-6 shadow-lg" style={{ borderRadius: 20 }}>
      <h3 className="text-xl font-semibold text-[#ff3366]">Pro plan</h3>
      <p className="text-gray-500">Everything in Starter, plus priority support.</p>
      <button className="mt-4 rounded-full bg-[#ff3366] px-4 py-2 text-white hover:bg-pink-600">Upgrade</button>
    </div>
  );
}
`;
const ON = `export function PricingCard() {
  return (
    <div className="rounded-xl border bg-card p-6 text-card-foreground shadow-sm">
      <h3 className="font-heading text-xl font-semibold text-foreground">Pro plan</h3>
      <p className="text-muted-foreground">Everything in Starter, plus priority support.</p>
      <button className="mt-4 rounded-md bg-primary px-4 py-2 text-primary-foreground hover:bg-primary/90">Upgrade</button>
    </div>
  );
}
`;
let id = 0;
async function rpc(address, method, params = {}) {
	const request = { jsonrpc: '2.0', id: ++id, method, params };
	const t = Date.now();
	const r = await fetch(address, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'mcp-protocol-version': '2025-06-18' }, body: JSON.stringify(request) });
	const text = await r.text();
	let response;
	if ((r.headers.get('content-type') ?? '').includes('event-stream')) response = JSON.parse(text.split('\n').filter((l) => l.startsWith('data:')).pop().slice(5));
	else response = JSON.parse(text);
	return { request, status: r.status, ms: Date.now() - t, response };
}
for (const b of BRANDS) {
	console.log('\n==', b.slug);
	for (const round of [1, 2]) for (const path of PAGES) {
		const t = Date.now();
		const r = await asFetch(path, { brand: brandOf(b.slug) });
		const body = await r.text();
		if (round === 2 || !r.ok) console.log(`  ${r.status} ${path} ${body.length} bytes, ${Date.now() - t} ms${round === 1 ? ' (first)' : ''}`);
		if (round === 1 && path !== '/kit/components') { const a = await fetch(brandOf(b.slug) + path); if (!a.ok) console.log(`  anonymous ${path}: ${a.status}`); await a.arrayBuffer(); }
	}
	const meta = JSON.parse(readFileSync(`${process.env.DATA_DIR}/brands/${b.slug}/meta.json`, 'utf8'));
	const address = `${brandOf(b.slug)}/mcp/${meta.mcp.build}/build`;
	const dir = `${D}/mcp/${b.slug}`; mkdirSync(dir, { recursive: true });
	const save = (name, x) => { writeFileSync(`${dir}/${name}.json`, JSON.stringify({ endpoint: `/b/${b.slug}/mcp/<build key>/build`, ...x }, null, 2)); return x.response; };
	const text = (res) => (res.result?.content ?? []).filter((c) => c.type === 'text').map((c) => c.text).join('\n');
	const init = save('01-initialize', await rpc(address, 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'demo-client', version: '1.0.0' } }));
	console.log('  initialize:', JSON.stringify(init.result?.serverInfo), init.error ? JSON.stringify(init.error) : '');
	const list = save('02-tools-list', await rpc(address, 'tools/list'));
	console.log('  tools:', (list.result?.tools ?? []).map((t) => t.name).join(', '));
	const ds = save('03-get_design_system', await rpc(address, 'tools/call', { name: 'get_design_system', arguments: {} }));
	console.log('  get_design_system:', text(ds).length, 'chars |', text(ds).slice(0, 300).replace(/\n/g, ' / '));
	const lc = save('04-list_components', await rpc(address, 'tools/call', { name: 'list_components', arguments: {} }));
	console.log('  list_components:', text(lc).slice(0, 700).replace(/\n/g, ' / '));
	const gc = save('05-get_component-brand-pricing-card', await rpc(address, 'tools/call', { name: 'get_component', arguments: { name: 'brand-pricing-card' } }));
	console.log('  get_component:', gc.result?.isError ? 'ERROR' : 'ok', text(gc).length, 'chars |', text(gc).slice(0, 300).replace(/\n/g, ' / '));
	const off = save('06-check_on_brand-off', await rpc(address, 'tools/call', { name: 'check_on_brand', arguments: { code: OFF, file: 'PricingCard.tsx' } }));
	console.log('  check OFF:\n' + text(off).split('\n').map((l) => '    ' + l).join('\n'));
	const on = save('07-check_on_brand-fixed', await rpc(address, 'tools/call', { name: 'check_on_brand', arguments: { code: ON, file: 'PricingCard.tsx' } }));
	console.log('  check ON:\n' + text(on).split('\n').map((l) => '    ' + l).join('\n'));
}
