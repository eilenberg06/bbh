// Makes real MCP calls against a brand's build endpoint and keeps each request with its answer,
// in the shape scene 9 plays: <mcpDir>/<slug>/NN-<name>.json = { endpoint, request, status, ms, response }.
// The key is read from the brand's meta.json and never written: the endpoint is kept masked.
//   node scripts/with-server.mjs --build --data <copy of stage 3> -- node scripts/demo/make-mcp.mjs [slug]
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import * as config from './config.mjs';

const slug = process.argv[2] || config.mcp.brand;
const meta = JSON.parse(await readFile(path.join(process.env.DATA_DIR, 'brands', slug, 'meta.json'), 'utf8'));
const key = JSON.stringify(meta).match(/"build"\s*:\s*"([^"]+)"/)?.[1] ?? meta.mcp?.build ?? meta.keys?.build;
if (!key) throw new Error(`No build key in ${slug}'s meta.json (its fields: ${Object.keys(meta).join(', ')}).`);
const address = `${process.env.BASE_URL}/b/${slug}/mcp/${key}/build`;
const endpoint = `/b/${slug}/mcp/<build key>/build`;
const out = path.join(config.mcpDir, slug);
await mkdir(out, { recursive: true });

let id = 0;
async function rpc(file, method, params = {}) {
	const request = { jsonrpc: '2.0', id: ++id, method, params };
	const began = Date.now();
	const answer = await fetch(address, {
		method: 'POST',
		headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'mcp-protocol-version': '2025-06-18' },
		body: JSON.stringify(request)
	});
	const text = await answer.text();
	const line = text.split('\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5)).pop() ?? text;
	const response = answer.ok ? JSON.parse(line) : text;
	await writeFile(path.join(out, file), JSON.stringify({ endpoint, request, status: answer.status, ms: Date.now() - began, response }, null, 2).replaceAll(key, '<build key>'));
	console.log(file, answer.status, (response?.result?.content?.[0]?.text ?? '').split('\n').slice(0, 3).join(' | ').slice(0, 220));
}
await rpc('01-initialize.json', 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'demo-client', version: '1.0.0' } });
await rpc(config.mcp.design.file, 'tools/call', { name: 'get_design_system', arguments: {} });
await rpc(config.mcp.off.file, 'tools/call', { name: 'check_on_brand', arguments: { code: config.mcpSnippets.off, file: config.mcpSnippets.file } });
await rpc(config.mcp.fixed.file, 'tools/call', { name: 'check_on_brand', arguments: { code: config.mcpSnippets.on, file: config.mcpSnippets.file } });
