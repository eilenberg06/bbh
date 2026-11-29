// Scene 9: the MCP server in action, as a terminal page of our own. It types the commands and
// prints only what the server answered (config.mcpDir, recorded requests and answers), cut short
// with "…". The key in the address is never shown, and the local server's address is replaced by
// config.shownHost.
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import * as config from '../config.mjs';
import { cutHere, openPane, sleep } from '../lib/stage.mjs';

export const stage = null;

const PAGE = `<!doctype html><meta charset="utf-8"><style>
	html,body{margin:0;height:100%;background:#0b0b0d;overflow:hidden}
	#bar{height:56px;background:#1a1a1e;display:flex;align-items:center;gap:10px;padding:0 24px;font:500 20px Inter,sans-serif;color:#8b8b88}
	#bar i{width:14px;height:14px;border-radius:50%;background:#3a3a40} #bar span{margin-left:16px}
	#term{position:absolute;inset:56px 0 0 0;overflow:hidden;padding:30px 48px 0;font:23px/1.5 'DejaVu Sans Mono','Liberation Mono',monospace;color:#d8d8d4;white-space:pre-wrap;word-break:break-word}
	.cmd{color:#f4f4f2;margin-top:18px}.cmd::before{content:attr(data-p);color:#7aa2f7}
	.dim{color:#77777c}.out{color:#b9b9b5}.red{color:#ff6b6b}.green{color:#6bdc8c}.head{color:#f4f4f2}
	.cursor::after{content:'▍';color:#f4f4f2;animation:blink 1s steps(1) infinite}@keyframes blink{50%{opacity:0}}
</style><div id="bar"><i></i><i></i><i></i><span id="title"></span></div><div id="term"></div><script>
	const term = document.getElementById('term');
	const wait = (ms) => new Promise((r) => setTimeout(r, ms));
	const bottom = () => { const over = term.scrollHeight - term.clientHeight; if (over > 0) term.scrollTop = over; };
	window.typeLine = async (prompt, text, ms) => {
		const line = document.createElement('div');
		line.className = 'cmd cursor'; line.dataset.p = prompt;
		term.appendChild(line); bottom();
		await wait(350);
		for (const ch of text) { line.textContent += ch; bottom(); await wait(ms); }
		await wait(300);
		line.classList.remove('cursor');
	};
	window.printLines = async (lines, cls, ms) => {
		for (const text of lines) { const line = document.createElement('div'); line.className = cls; line.textContent = text; term.appendChild(line); bottom(); await wait(ms); }
	};
</script>`;

/** A recorded call: `{ endpoint, request, response }`. */
async function call(file) {
	const record = JSON.parse(await readFile(path.join(config.mcpDir, config.mcp.brand, file), 'utf8'));
	const text = (record.response?.result?.content ?? []).filter((part) => part.type === 'text').map((part) => part.text).join('\n');
	if (!text) throw new Error(`${file} holds no answer text`);
	return { record, args: record.request.params.arguments ?? {}, tool: record.request.params.name, text: shown(text) };
}
/** What may be put on screen: no key, no local address. */
const shown = (text) => text.replace(/https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/g, config.shownHost).replace(/\/mcp\/[^/\s"]+/g, '/mcp/••••••••');
/** The first lines of an answer, each cut to fit, with "…" where something was left out. */
const first = (text, count, width = 140) => {
	const lines = text.split('\n').filter((line) => line.trim());
	const kept = lines.slice(0, count).map((line) => (line.length > width ? `${line.slice(0, width - 1)}…` : line));
	return lines.length > count ? [...kept, '…'] : kept;
};

export default async function mcp(length) {
	const { mcp } = config;
	const [design, off, fixed] = await Promise.all([call(mcp.design.file), call(mcp.off.file), call(mcp.fixed.file)]);
	const endpoint = shown(`${config.shownHost}${design.record.endpoint.replace(/^https?:\/\/[^/]+/, '').replace(/\/mcp\/[^/]+/, '/mcp/key')}`);
	const pane = await openPane('09-mcp', { signedIn: false });
	await pane.page.setContent(PAGE);
	await pane.page.evaluate((title) => (document.getElementById('title').textContent = title), `${mcp.server} · MCP`);
	const cut = cutHere([pane], length);
	const began = Date.now();
	const ms = mcp.typing * 1000;
	const type = (prompt, text) => pane.page.evaluate(([prompt, text, ms]) => window.typeLine(prompt, text, ms), [prompt, text, ms]);
	const print = (lines, cls, each = 45) => pane.page.evaluate(([lines, cls, each]) => window.printLines(lines, cls, each), [lines, cls, each]);
	const snippet = (code) => code.trimEnd().split('\n').map((line) => `  ${line}`);

	await sleep(500);
	await type('$ ', `claude mcp add --transport http ${mcp.server} ${endpoint}`);
	await sleep(mcp.rest[0] * 1000);
	await type('> ', 'get_design_system');
	await print(first(design.text, mcp.design.lines), 'out');
	await sleep(mcp.rest[1] * 1000);
	await type('> ', `check_on_brand ${off.args.file ?? ''}`);
	await print(snippet(off.args.code), 'dim', 25);
	await sleep(500);
	await print(first(off.text, mcp.off.lines), 'red', 110);
	await sleep(mcp.rest[2] * 1000);
	await type('> ', `check_on_brand ${fixed.args.file ?? ''}`);
	await print(snippet(fixed.args.code), 'dim', 25);
	await sleep(500);
	await print(first(fixed.text, mcp.fixed.lines), 'green', 110);
	console.log(`  scene 9: played in ${((Date.now() - began) / 1000).toFixed(1)} s of ${length} s`);
	await sleep(Math.max(500, length * 1000 + 300 - (Date.now() - began)));
	return [cut];
}
