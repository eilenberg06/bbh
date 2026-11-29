// Scene 8: two exports as readable, coloured code on a page of our own: brand.json, then the
// Tailwind 4 theme. The text is what the server answers at /brand/export/<file>, fetched signed in.
import * as config from '../config.mjs';
import { BASE, brandUrl, cutHere, fetchText, openPane, sleep } from '../lib/stage.mjs';

export const stage = 3;

const PAGE = `<!doctype html><meta charset="utf-8"><style>
	html,body{margin:0;height:100%;background:#0e0e10;color:#d6d6d2;font:22px/1.55 'DejaVu Sans Mono','Liberation Mono',monospace;overflow:hidden}
	header{position:fixed;inset:0 0 auto 0;height:72px;display:flex;align-items:center;gap:18px;padding:0 44px;background:#17171a;border-bottom:1px solid #2a2a2e;font-family:Inter,sans-serif;z-index:2}
	header b{font-size:26px;color:#f4f4f2;font-weight:600} header span{font-size:22px;color:#8b8b88}
	#box{position:absolute;inset:72px 0 0 0;overflow:auto;padding:28px 0 400px}
	.l{display:flex;white-space:pre} .l i{flex:none;width:92px;padding-right:28px;text-align:right;color:#55555a;font-style:normal}
	.l.hit{background:#22222a}
	.k{color:#8fb8ff}.s{color:#b6e08a}.n{color:#f2b36b}.c{color:#6f6f76}.p{color:#d6a8ff}.a{color:#ff9d8a}
</style><header><b id="file"></b><span id="from"></span></header><div id="box"></div><script>
	const esc = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');
	const paint = {
		json: (line) => esc(line).replace(/("(?:[^"\\\\]|\\\\.)*")(\\s*:)?|\\b(true|false|null)\\b|(-?\\b\\d+(?:\\.\\d+)?(?:e[+-]?\\d+)?\\b)/gi, (m, str, colon, word, num) =>
			str ? '<span class="' + (colon ? 'k' : 's') + '">' + str + '</span>' + (colon || '') : word ? '<span class="p">' + word + '</span>' : '<span class="n">' + num + '</span>'),
		css: (line) => /^\\s*(\\/\\*|\\*)/.test(line) ? '<span class="c">' + esc(line) + '</span>' : esc(line)
			.replace(/(@[a-z-]+)/g, '<span class="p">$1</span>')
			.replace(/(--[\\w-]+)(\\s*:)/g, '<span class="k">$1</span>$2')
			.replace(/(:\\s*)([^;{]+)(;)/g, '$1<span class="s">$2</span>$3')
	};
	window.showCode = (name, from, text, kind) => {
		document.getElementById('file').textContent = name;
		document.getElementById('from').textContent = from;
		const box = document.getElementById('box');
		box.innerHTML = text.split('\\n').slice(0, 3000).map((line, i) => '<div class="l"><i>' + (i + 1) + '</i><span>' + paint[kind](line.slice(0, 400)) + '</span></div>').join('');
		box.scrollTop = 0;
	};
	// Scrolls until the first line that holds these words stands a quarter down, and marks it.
	window.scrollToWords = (words, ms) => new Promise((done) => {
		const box = document.getElementById('box');
		const line = [...box.children].find((el) => el.textContent.includes(words));
		if (!line) return done(false);
		document.querySelectorAll('.hit').forEach((el) => el.classList.remove('hit'));
		line.classList.add('hit');
		const from = box.scrollTop, to = Math.max(0, line.offsetTop - box.clientHeight * 0.22), start = performance.now();
		const step = (now) => { const t = Math.min(1, (now - start) / ms); const e = t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; box.scrollTop = from + (to - from) * e; t < 1 ? requestAnimationFrame(step) : done(true); };
		requestAnimationFrame(step);
	});
</script>`;

export default async function exportsScene() {
	const pane = await openPane('08-exports', { signedIn: false });
	await pane.page.setContent(PAGE);
	const cuts = [];
	for (const item of config.exportsShown) {
		const address = brandUrl(config.hero, `/brand/export/${item.file}`);
		let text = (await fetchText(address)).replaceAll(BASE, config.shownHost);
		if (item.file.endsWith('.json')) text = JSON.stringify(JSON.parse(text), null, 2);
		await pane.page.evaluate(([name, from, text, kind]) => window.showCode(name, from, text, kind), [item.file, address.replace(BASE, config.shownHost), text, item.file.endsWith('.json') ? 'json' : 'css']);
		await sleep(250);
		cuts.push(cutHere([pane], item.seconds));
		const each = (item.seconds * 1000 - 900) / item.find.length;
		await sleep(900);
		for (const words of item.find) {
			const found = await pane.page.evaluate(([words, ms]) => window.scrollToWords(words, ms), [words, Math.min(1100, each * 0.55)]);
			if (!found) console.log(`  scene 8: ${item.file} has no line with ${words}`);
			await sleep(found ? each * 0.45 : 0);
		}
		await sleep(400);
	}
	return cuts;
}
