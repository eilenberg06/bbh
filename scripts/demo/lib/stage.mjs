// What a scene works with: the browser, panes that record themselves and know where their
// recording starts, a pointer that can be seen, steady scrolling, and clicks done in step.
import { launchChromium } from './chromium.mjs';
import { mkdir, rm } from 'node:fs/promises';
import path from 'node:path';
import * as config from '../config.mjs';

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
export const BASE = process.env.BASE_URL;
export const brandUrl = (slug, to = '') => `${BASE}/b/${slug}${to}`;
export const rawDir = path.join(config.clipsDir, 'raw');

/** Runs in every page before its own scripts: no scrollbars, and a pointer the video can show. */
const INIT = `(() => {
	const dress = () => {
		if (document.getElementById('demo-style') || !document.documentElement) return;
		const style = document.createElement('style');
		style.id = 'demo-style';
		style.textContent = '*{scrollbar-width:none!important}*::-webkit-scrollbar{display:none!important}' +
			'#demo-pointer{position:fixed;left:0;top:0;width:26px;height:26px;margin:-13px 0 0 -13px;border-radius:50%;z-index:2147483647;pointer-events:none;' +
			'background:rgba(255,255,255,.55);border:2px solid rgba(20,20,20,.85);box-shadow:0 0 0 2px rgba(255,255,255,.9),0 2px 10px rgba(0,0,0,.45);' +
			'transition:transform var(--ptr-ms,500ms) cubic-bezier(.45,0,.2,1),opacity .2s;opacity:0}' +
			'#demo-pointer.press::after{content:"";position:absolute;inset:-2px;border-radius:50%;border:3px solid rgba(20,20,20,.8);box-shadow:0 0 0 2px rgba(255,255,255,.8);animation:demo-pulse .45s ease-out forwards}' +
			'@keyframes demo-pulse{from{transform:scale(.6);opacity:1}to{transform:scale(2.6);opacity:0}}';
		document.documentElement.appendChild(style);
		const dot = document.createElement('div');
		dot.id = 'demo-pointer';
		document.documentElement.appendChild(dot);
		const at = JSON.parse(sessionStorage.getItem('demo-pointer') || 'null');
		if (at) { dot.style.transform = 'translate(' + at.x + 'px,' + at.y + 'px)'; dot.style.opacity = 1; }
	};
	window.__demo = {
		move(x, y, ms) {
			dress();
			const dot = document.getElementById('demo-pointer');
			dot.style.setProperty('--ptr-ms', ms + 'ms');
			if (dot.style.opacity !== '1') { dot.style.transform = 'translate(' + (x + 120) + 'px,' + (y + 160) + 'px)'; dot.getBoundingClientRect(); }
			dot.style.opacity = 1;
			dot.style.transform = 'translate(' + x + 'px,' + y + 'px)';
			try { sessionStorage.setItem('demo-pointer', JSON.stringify({ x, y })); } catch {}
		},
		press() {
			const dot = document.getElementById('demo-pointer');
			if (!dot) return;
			dot.classList.remove('press'); dot.getBoundingClientRect(); dot.classList.add('press');
		},
		hide() { const dot = document.getElementById('demo-pointer'); if (dot) dot.style.opacity = 0; try { sessionStorage.removeItem('demo-pointer'); } catch {} },
		// Scrolls the page (or the tallest scrolling box in it) by dy px in ms, eased.
		scroll(dy, ms, linear) {
			const boxes = [document.scrollingElement, ...document.querySelectorAll('main, [data-scroll], div')].filter((el) => {
				if (!el) return false;
				if (el === document.scrollingElement) return el.scrollHeight > el.clientHeight + 4;
				const o = getComputedStyle(el).overflowY;
				return (o === 'auto' || o === 'scroll') && el.scrollHeight > el.clientHeight + 4 && el.clientHeight > innerHeight / 2;
			});
			const box = boxes[0];
			if (!box) return Promise.resolve(0);
			const from = box.scrollTop;
			const start = performance.now();
			return new Promise((done) => {
				const step = (now) => {
					const t = Math.min(1, (now - start) / ms);
					const e = linear ? t : t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
					box.scrollTop = from + dy * e;
					if (t < 1) requestAnimationFrame(step); else done(box.scrollTop - from);
				};
				requestAnimationFrame(step);
			});
		}
	};
	if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', dress); else dress();
	new MutationObserver(dress).observe(document, { childList: true, subtree: false });
})();`;

let browser;
/** Every pane opened since the last closeAll(), so a scene need not close its own. */
const open = new Set();
export async function closeAll() {
	for (const pane of open) await pane.close();
	open.clear();
}
export async function launch() {
	browser ??= await launchChromium();
	return browser;
}
export async function quit() {
	await browser?.close();
	browser = undefined;
}

/**
 * A page that records itself. `name` names its WebM; `mark()` returns the second of the recording
 * that is "now", which is where a piece of the scene is later cut from.
 */
export async function openPane(name, { width = 1920, height = 1080, zoom = 1, signedIn = true, scheme } = {}) {
	await launch();
	const dir = path.join(rawDir, name);
	await rm(dir, { recursive: true, force: true });
	await mkdir(dir, { recursive: true });
	const context = await browser.newContext({
		viewport: { width, height },
		recordVideo: { dir, size: { width, height } },
		colorScheme: scheme,
		reducedMotion: 'no-preference',
		ignoreHTTPSErrors: true
	});
	if (signedIn && BASE) {
		const [cookieName, ...value] = process.env.AUTH_COOKIE.split('=');
		await context.addCookies([{ name: cookieName, value: value.join('='), url: BASE }]);
	}
	await context.addInitScript(INIT);
	// `zoom`: everything drawn that many times larger, sharp (the pointer and px scroll amounts are not adjusted for it).
	if (zoom !== 1) await context.addInitScript(`(() => { const z = () => document.documentElement && (document.documentElement.style.zoom = '${zoom}'); z(); document.addEventListener('DOMContentLoaded', z); })();`);
	const started = Date.now();
	const page = await context.newPage();
	const pane = {
		page,
		context,
		name,
		started,
		mark: () => (Date.now() - started) / 1000,
		async close() {
			if (pane.file) return pane.file;
			const video = page.video();
			await context.close();
			pane.file = await video.path();
			return pane.file;
		}
	};
	open.add(pane);
	return pane;
}

/** Three panes, one per brand, opened together. */
export const openPanes = (scene, options = {}) =>
	Promise.all(config.brands.map((brand) => openPane(`${scene}-${brand.slug}`, { ...config.pane, ...options }).then((pane) => Object.assign(pane, { brand }))));

/** The piece of a scene that starts now in these panes and lasts `seconds`. Call close() on the panes before writing. */
export const cutHere = (panes, seconds, lead = 0) => ({ panes, froms: panes.map((p) => p.mark() + lead), seconds });
export const segmentsOf = (cuts) => cuts.map((cut) => ({ seconds: cut.seconds, inputs: cut.panes.map((p, i) => ({ file: p.file, from: cut.froms[i] })) }));

export const withMode = (address, brand) => (brand?.mode ? `${address}${address.includes('?') ? '&' : '?'}mode=${brand.mode}` : address);

/** Opens an address and waits until the page is drawn and its fonts are there. */
export async function show(page, address, { ready = 'h1' } = {}) {
	await page.goto(address, { waitUntil: 'load' });
	if (ready) await page.locator(ready).first().waitFor({ state: 'visible', timeout: 30000 });
	await page.evaluate(() => document.fonts.ready.then(() => true)).catch(() => {});
	await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
}

/** The element a step of a click list means. */
export function target(page, step) {
	// A screen of the guide that is leaving stays in the page for a moment, inert: never that one.
	const live = page.locator(':not([inert] *)');
	if (step.css) return page.locator(step.css).and(live).first();
	// The letter stands alone in the tile's mark; a decision that stands ("Now: ...") has none.
	if (step.tile) return page.locator('[role="radio"]:visible').and(live).filter({ has: page.getByText(step.tile, { exact: true }) }).first();
	if (step.button) return page.getByRole('button', { name: new RegExp(`^\\s*${escape(step.button)}${step.exact ? '\\s*$' : ''}`, 'i') }).locator('visible=true').and(live).first();
	if (step.text) return page.locator('button:visible, a:visible, [role="radio"]:visible').and(live).filter({ hasText: new RegExp(escape(step.text), 'i') }).first();
	throw new Error(`A step needs tile, button, text or css: ${JSON.stringify(step)}`);
}
const escape = (words) => words.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Moves the visible pointer to the middle of an element and returns where that is. */
export async function pointAt(page, locator, ms = 500) {
	let box;
	// A screen that is just changing can take the element away once: look again.
	for (let tries = 0; !box; tries++) {
		try {
			await locator.waitFor({ state: 'visible', timeout: 60000 });
			await locator.scrollIntoViewIfNeeded({ timeout: 5000 });
			box = await locator.boundingBox();
		} catch (error) {
			if (tries > 4) throw error;
			await sleep(300);
		}
	}
	const x = Math.round(box.x + box.width / 2);
	const y = Math.round(box.y + Math.min(box.height / 2, 200));
	await page.evaluate(([x, y, ms]) => window.__demo.move(x, y, ms), [x, y, ms]);
	return { x, y };
}

/**
 * One step in every pane at once: wait for the target everywhere, glide the pointers together,
 * then click together (the clicks leave within a few ms of each other).
 */
export async function clickTogether(panes, steps, { glide = 500 } = {}) {
	const list = panes.map((pane, i) => (Array.isArray(steps) ? steps[i] : (steps.perBrand?.[pane.brand?.slug] ?? steps)));
	const heading = (step) => (step.heading ? new RegExp(escape(step.heading), 'i') : null);
	await Promise.all(
		panes.map(async (pane, i) => {
			const wanted = heading(list[i]);
			if (wanted) await pane.page.locator('h1:visible:not([inert] *)').filter({ hasText: wanted }).first().waitFor({ timeout: 90000 });
			const it = target(pane.page, list[i]);
			await it.waitFor({ state: 'visible', timeout: 90000 });
			// Enabled as well: a button that waits for a pick or for running work is not ready.
			await it.and(pane.page.locator(':not([disabled])')).waitFor({ timeout: 90000 });
		})
	);
	const spots = await Promise.all(panes.map((pane, i) => pointAt(pane.page, target(pane.page, list[i]), glide)));
	await sleep(glide + 80);
	if (list.every((step) => step.hover)) return;
	await Promise.all(panes.map((pane) => pane.page.evaluate(() => window.__demo.press())));
	await sleep(90);
	await Promise.all(panes.map((pane, i) => pane.page.mouse.click(spots[i].x, spots[i].y)));
}

export const scrollTogether = (panes, dy, ms, linear = false) => Promise.all(panes.map((pane) => pane.page.evaluate(([dy, ms, linear]) => window.__demo.scroll(dy, ms, linear), [dy, ms, linear])));

/** A click list played in every pane: each step, then its rest. `fast` skips the rests (to reach a screen before recording). */
export async function play(panes, steps, { fast = false } = {}) {
	let heading;
	for (const given of steps) {
		// A step that only points is left out when going fast, but the screen it waited for is still waited for.
		heading = given.heading ?? heading;
		if (fast && given.hover) continue;
		const step = fast && heading ? { ...given, heading } : given;
		heading = undefined;
		const before = await headings(panes);
		const began = Date.now();
		await clickTogether(panes, step, { glide: fast ? 0 : 520 });
		// A button or an answer leads to another screen: the next step waits until it is there in
		// every pane, so two steps with the same words never land on one screen (`stay: true` for a
		// click that keeps the screen). A tile only marks.
		if (!step.hover && !step.tile && !step.stay) {
			for (let i = 0; i < 600; i++) {
				const now = await headings(panes);
				if (now.every((text, pane) => text && text !== before[pane])) break;
				await sleep(100);
			}
		}
		const rest = fast ? 500 : (step.pause ?? config.pace);
		await sleep(Math.max(fast ? 500 : 300, rest - (Date.now() - began - (fast ? 0 : 700))));
	}
}

/** The heading of the screen each pane is on (the live one, not one that is leaving). */
const headings = (panes) => Promise.all(panes.map((pane) => pane.page.locator('h1:visible:not([inert] *)').first().textContent({ timeout: 2000 }).catch(() => '')));

/** Waits in every pane for a visible h1 that contains these words. */
export const headingEverywhere = (panes, words) => Promise.all(panes.map((pane) => pane.page.locator('h1:visible:not([inert] *)').filter({ hasText: new RegExp(escape(words), 'i') }).first().waitFor({ timeout: 90000 })));

/** A request to the server as the signed-in visitor, from Node (for exports shown on our own pages). */
export async function fetchText(address) {
	const response = await fetch(address, { headers: { cookie: process.env.AUTH_COOKIE } });
	if (!response.ok) throw new Error(`${response.status} from ${address}`);
	return response.text();
}
