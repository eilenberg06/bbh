// Part 3, the texts (docs/plan-brands.md, section 8): every tool that only reads is called, and
// every export that export_brand lists is fetched (zips unpacked, PDFs read as text). In every
// reply and every file, each address of this server must lie under `<origin>/b/<this brand>/`
// and answer; no bare brand path (`"/kit/..."`, `url(/sources/...)`) may appear, since a reader
// outside the page cannot put the prefix in front; and the other brand's name must not appear.
// The list of tools comes from the server: tools/list over the brand's two MCP addresses. When
// those do not answer, that is a failure of its own, and a fixed list (below) is called through
// the studio's act endpoint instead, so the rest of the part still says something.
import { exportFiles, get, isBad, mcpSession, mcpText, names, originAddresses, SCRIPT_ACCEPT, textsOf } from './lib.mjs';

/** Paths of brand routes written without the prefix: pattern 2 of section 8, for texts. */
const BARE = /(?<![\w/.:%$@~-])\/(studio|kit|brand|sources|capture|upload|mcp|start|team|llms\.txt)(?=[/?#"'`\s)\]<,]|$)/g;

/**
 * What is wrong with one text: addresses of this server outside `prefix`, prefixed addresses
 * that do not answer (asked through `answer`), bare brand paths, the other brands' names.
 */
export async function textProblems(text, { origin, prefix, otherNames = [], answer }) {
	const problems = [];
	const inside = [];
	for (const address of originAddresses(text, origin)) {
		const url = new URL(address);
		if (url.pathname === prefix || url.pathname.startsWith(`${prefix}/`)) inside.push(address);
		else problems.push(`address outside the brand: ${url.pathname}${url.search}`);
	}
	// An address ending in a slash is a base that names are added to (a registry's), not a file.
	const files = inside.filter((address) => !new URL(address).pathname.endsWith('/') || new URL(address).pathname === `${prefix}/`);
	const answers = await Promise.all(files.map(async (address) => ({ address, got: await answer(address) })));
	for (const { address, got } of answers) if (isBad(got.status)) problems.push(`${new URL(address).pathname} answers ${got.status || got.error}`);
	const bare = new Set([...text.matchAll(BARE)].map((match) => text.slice(match.index, match.index + 40).split(/[\s"'`)<,]/)[0]));
	for (const path of bare) problems.push(`bare brand path ${path}`);
	for (const name of otherNames) if (names(text, name)) problems.push(`names the other brand "${name}"`);
	return problems;
}

/** The reading tools when the MCP addresses do not answer, with inputs for those that need one. */
const FALLBACK = {
	get_brand: [{}],
	get_presets: [{}],
	get_preview: [{ page: 'brand' }, { page: 'fonts' }],
	get_gates: [{}],
	list_sources: [{}],
	get_upload_link: [{}],
	list_captures: [{}],
	list_assets: [{}],
	list_components: [{}],
	get_design_system: [{}],
	get_tokens: ['css', 'scss', 'shadcn-css', 'shadcn-registry', 'json', 'tokens-studio', 'swift', 'kotlin', 'android-xml', 'brand-json'].map((format) => ({ format })),
	get_voice: [{}]
};

/** Whether a tool from tools/list only reads. */
const reads = (tool) => tool.annotations?.readOnlyHint === true || /^(get|list)_/.test(tool.name);

/** The first name a listing reply offers: a word in backticks or quotes, else the first list item. */
function firstName(text) {
	return (/`([^`\s]+)`/.exec(text) ?? /"([^"\s]+\.[a-z0-9]+)"/i.exec(text) ?? /^\s*[-*]\s+([^\s:]+)/m.exec(text))?.[1];
}

/** Inputs to call a tool with, from its schema and what earlier replies named. Empty when it cannot be called. */
function inputsFor(tool, known) {
	const schema = tool.inputSchema ?? { properties: {}, required: [] };
	const required = schema.required ?? [];
	const enumerated = required.find((name) => Array.isArray(schema.properties?.[name]?.enum));
	const base = {};
	for (const name of required) {
		if (name === enumerated) continue;
		const value = known(tool.name, name);
		if (value === undefined) return [];
		base[name] = value;
	}
	if (!enumerated) return [base];
	return schema.properties[enumerated].enum.slice(0, 16).map((value) => ({ ...base, [enumerated]: value }));
}

export async function texts({ base, brand, others, cookie, keys, answer }, results) {
	const origin = new URL(base).origin;
	const prefix = new URL(brand.url).pathname;
	const otherNames = others.map((other) => other.name).filter(Boolean);
	const check = async (where, what, text) => {
		const problems = await textProblems(text, { origin, prefix, otherNames, answer });
		results.add(where, what, problems.length === 0, [...new Set(problems)].join(' | '));
		return problems;
	};

	// ----- the tool list, from the server -----
	const tools = new Map();
	let edit;
	for (const [label, address] of [
		['edit', `${brand.url}/mcp/${keys.edit}`],
		['build', `${brand.url}/mcp/${keys.build}/build`]
	]) {
		try {
			const session = await mcpSession(address);
			if (label === 'edit') edit = session;
			const listed = (await session.request('tools/list')).tools ?? [];
			for (const tool of listed) if (reads(tool) && !tools.has(tool.name)) tools.set(tool.name, { ...tool, via: session });
			results.pass(`MCP ${label} endpoint`, 'tools/list', `${listed.length} tools, ${listed.filter(reads).length} only read`);
			await check(`MCP ${label} endpoint`, 'its instructions', session.instructions);
		} catch (e) {
			results.fail(`MCP ${label} endpoint`, 'tools/list', e.message);
		}
	}
	if (!tools.size) {
		results.fail('tool list', 'from the server', 'no MCP address answered; calling a fixed list of reading tools through the studio instead');
		for (const name of Object.keys(FALLBACK)) tools.set(name, { name, fallback: FALLBACK[name] });
	}

	const call = async (tool, input) => {
		if (tool.via) {
			const result = await tool.via.request('tools/call', { name: tool.name, arguments: input });
			return { text: mcpText(result), isError: Boolean(result?.isError) };
		}
		const response = await get(`${brand.url}/studio/api/act`, { cookie, method: 'POST', headers: { accept: SCRIPT_ACCEPT, 'content-type': 'application/json' }, body: JSON.stringify({ tool: tool.name, input }) });
		if (!response.ok) throw new Error(`act answers ${response.status}`);
		const body = await response.json();
		return { text: body.text ?? '', isError: Boolean(body.isError) };
	};

	// What earlier replies named, for tools that need an id or a name.
	const sourceIds = await get(`${brand.url}/studio/api/sources`, { cookie, headers: { accept: SCRIPT_ACCEPT } })
		.then((r) => (r.ok ? r.json() : { sources: [] }))
		.then((body) => (body.sources ?? []).map((source) => source.id))
		.catch(() => []);
	const replies = new Map();
	const known = (toolName, input) => {
		if (input === 'id' && /source/.test(toolName)) return sourceIds[0];
		if (input === 'id' && /capture/.test(toolName)) return /\b(\d{6,}[-\w]*|[a-z0-9.-]+-\d{8,}[-\w]*)\b/.exec(replies.get('list_captures') ?? '')?.[1];
		if (input === 'name' && toolName === 'get_asset') return firstName(replies.get('list_assets') ?? '');
		if (input === 'name' && toolName === 'get_component') return firstName(replies.get('list_components') ?? '');
		return undefined;
	};
	// Listings first, so the tools that need a name from them can be called.
	const order = [...tools.values()].sort((a, b) => Number(b.name.startsWith('list_')) - Number(a.name.startsWith('list_')));
	for (const tool of order) {
		const inputs = tool.fallback ?? inputsFor(tool, known);
		if (!inputs.length) {
			results.pass(`tool ${tool.name}`, 'not called', 'nothing to call it with in this brand');
			continue;
		}
		for (const input of inputs) {
			const label = `tool ${tool.name}${Object.keys(input).length ? ` ${JSON.stringify(input)}` : ''}`;
			try {
				const reply = await call(tool, input);
				replies.set(tool.name, reply.text);
				await check(label, reply.isError ? 'reply (an error)' : 'reply', reply.text);
			} catch (e) {
				results.fail(label, 'call', e.message);
			}
		}
	}

	// ----- the exports -----
	let listing;
	try {
		listing = await call(edit ? { name: 'export_brand', via: edit } : { name: 'export_brand' }, {});
		await check('tool export_brand', 'reply', listing.text);
	} catch (e) {
		results.fail('tool export_brand', 'call', e.message);
		return;
	}
	// A folder's line names a base and its files: each file is fetched, the base is not a download.
	const files = exportFiles(listing.text, origin, prefix);
	results.add('export_brand', 'lists files', files.length > 0, `${files.length} addresses`);
	for (const address of files) {
		const url = new URL(address);
		const where = url.pathname.slice(prefix.length);
		let response;
		try {
			response = await get(address, { cookie });
		} catch (e) {
			results.fail(where, 'download', e.message);
			continue;
		}
		if (!response.ok) {
			results.fail(where, 'download', `HTTP ${response.status}`);
			await response.body?.cancel().catch(() => {});
			continue;
		}
		const bytes = new Uint8Array(await response.arrayBuffer());
		// The reply also names the brand's pages (the kit, the brand page): the crawl reads those in a browser.
		if (/text\/html/.test(response.headers.get('content-type') ?? '') && !url.pathname.startsWith(`${prefix}/brand/export/`)) {
			results.pass(where, 'page answers', 'read by the crawl');
			continue;
		}
		let parts;
		try {
			parts = await textsOf(url.pathname, bytes, response.headers.get('content-type') ?? '');
		} catch (e) {
			results.fail(where, 'read', e.message);
			continue;
		}
		if (!parts.length) results.pass(where, 'download', `${bytes.length} bytes, nothing to read`);
		const problems = [];
		for (const part of parts) {
			for (const problem of await textProblems(part.text, { origin, prefix, otherNames, answer })) problems.push(`${part.name.includes('!') ? `${part.name.split('!')[1]}: ` : ''}${problem}`);
			if (part.pdf) {
				if (!names(part.text, brand.name)) problems.push(`the PDF does not name ${brand.name}`);
				if (/\bSign in\b/.test(part.text)) problems.push('the PDF shows "Sign in"');
			}
		}
		if (parts.length) results.add(where, parts.length > 1 ? `${parts.length} files inside` : 'text', problems.length === 0, [...new Set(problems)].slice(0, 12).join(' | '));
	}
}

