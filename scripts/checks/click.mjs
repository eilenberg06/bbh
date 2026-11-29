// Part 2, the click-through (docs/plan-brands.md, section 8): in each studio view one real action,
// and in the kit a copy button, a download and the light and dark switch, in a signed-in browser.
// Unprefixed routes are refused, so a request that misses the prefix shows as a 404 (and as an
// address outside the brand); the watcher of browser.mjs catches both, plus console and page
// errors. A control that cannot be found fails too: the check says so, so it is not mistaken
// for a missed address.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { watch } from './browser.mjs';
import { addressProblem, answerCache, isBad, ROOT, sameOrigin, tinyPng, waitFor } from './lib.mjs';
import { act } from './together.mjs';

/** Serves a folder on a free local port (the fixture website, for a capture). */
export async function serveFolder(dir) {
	const server = createServer(async (request, response) => {
		const name = path.basename(new URL(request.url, 'http://x').pathname) || 'index.html';
		try {
			const body = await readFile(path.join(dir, name));
			const type = name.endsWith('.css') ? 'text/css' : name.endsWith('.svg') ? 'image/svg+xml' : 'text/html; charset=utf-8';
			response.writeHead(200, { 'content-type': type }).end(body);
		} catch {
			response.writeHead(404).end('not found');
		}
	});
	await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
	return { url: `http://127.0.0.1:${server.address().port}`, close: () => new Promise((resolve) => server.close(resolve)) };
}

const button = (page, name, exact = false) => page.getByRole('button', { name, exact }).first();

/** Waits for a request to this server whose path matches, made while `run` runs; returns its answer. */
async function expectRequest(page, pattern, run, method) {
	const answer = page.waitForResponse((response) => pattern.test(new URL(response.url()).pathname) && (!method || response.request().method() === method), { timeout: 120_000 });
	await run();
	return answer;
}

/** The actions per studio view: each returns a few words on what it did. */
function studioActions({ model }) {
	const stepChange = async (page) => {
		await button(page, 'Change', true).click({ timeout: 10_000 });
		await waitFor(async () => (await page.getByRole('button', { name: /^Propose|Ask the agent|^Show|^Make|three/i }).count()) > 0 || (await page.locator('textarea, input[type=text]').count()) > 0, {
			what: 'the panel to offer new options'
		});
		return 'opened "Change"';
	};
	return {
		collect: async (page, { brandUrl }) => {
			const note = `check-click note ${Date.now()}`;
			await button(page, 'Paste a text').click();
			await page.getByPlaceholder(/An about page/).fill('A short note from the click-through check.');
			await page.getByLabel('What the text is').fill(note);
			await expectRequest(page, /\/studio\/api\/sources$/, () => button(page, 'Add the text').click(), 'POST');
			await page.getByRole('button', { name: `Remove ${note}` }).waitFor({ timeout: 60_000 });
			await expectRequest(page, /\/studio\/api\/sources$/, () => page.locator('input[type=file][multiple]').setInputFiles({ name: 'check-click.png', mimeType: 'image/png', buffer: tinyPng() }), 'POST');
			await page.getByRole('button', { name: 'Remove check-click.png' }).waitFor({ timeout: 60_000 });
			for (const name of ['check-click.png', note]) {
				await page.getByRole('button', { name: `Remove ${name}` }).click();
				await expectRequest(page, /\/studio\/api\/sources\/[^/]+$/, () => button(page, 'Remove', true).click(), 'DELETE');
				await page.getByRole('button', { name: `Remove ${name}` }).waitFor({ state: 'detached', timeout: 60_000 });
			}
			await page.getByRole('button', { name: 'Switch to dark' }).click();
			await waitFor(() => page.evaluate(() => document.body.classList.contains('dark')), { what: 'dark mode' });
			await page.getByRole('button', { name: 'Switch to light' }).click();
			await waitFor(() => page.evaluate(() => !document.body.classList.contains('dark')), { what: 'light mode' });
			void brandUrl;
			return 'added a text, uploaded a picture, removed both, switched to dark and back';
		},
		review: async (page) => {
			const accept = button(page, 'Accept as it is', true);
			if (!(await accept.count())) return 'nothing to accept';
			await expectRequest(page, /\/studio\/api\/act$/, () => accept.click(), 'POST');
			return 'accepted a finding (accept_finding)';
		},
		strategy: async (page) => {
			// The purpose is the first section; its button is enabled once the text changes.
			const box = page.locator('main textarea').first();
			const before = await box.inputValue();
			await box.fill(`${before} Checked.`);
			await expectRequest(page, /\/studio\/api\/act$/, () => button(page, /^Save purpose/).click(), 'POST');
			await box.fill(before);
			await expectRequest(page, /\/studio\/api\/act$/, () => button(page, /^Save purpose/).click(), 'POST');
			return 'saved the purpose twice (set_strategy)';
		},
		values: stepChange,
		fonts: stepChange,
		colors: stepChange,
		roundness: stepChange,
		surface: stepChange,
		motion: stepChange,
		voice: stepChange,
		imagery: stepChange,
		logo: async (page) => {
			// Drawing costs an F13 drawing and a review; opening an animation's options does not.
			const pick = button(page, /^Pick or add an option/);
			if (await pick.count()) return 'looked only (drawing costs a call to F13)';
			return 'looked only';
		},
		finish: async (page, { brandUrl, cookie }) => {
			await expectRequest(page, /\/studio\/api\/act$/, () => button(page, /^Sign off the design system/).click(), 'POST');
			await act(brandUrl, cookie, 'unpublish_brand').catch(() => {});
			return 'signed off (publish_brand), then unpublished again';
		},
		chat: async (page) => {
			// On a wide screen the conversation may already be open beside the panel.
			const box = page.getByPlaceholder(/Write to the assistant|Speak, or write here/).first();
			if (!(await box.isVisible())) await page.getByRole('button', { name: 'Conversation' }).first().click();
			await box.waitFor({ timeout: 15_000 });
			if (!model) return 'opened the conversation (no model, nothing sent)';
			await box.fill('Say hello in five words.');
			const answered = await expectRequest(page, /\/studio\/api\/chat$/, () => page.getByRole('button', { name: 'Send' }).click(), 'POST');
			await answered.finished();
			return `sent a message (HTTP ${answered.status()})`;
		}
	};
}

export async function click({ context, base, brand, cookie, model, capture = true }, results) {
	const origin = new URL(base).origin;
	const prefix = new URL(brand.url).pathname;
	const page = await context.newPage();
	const watcher = watch(page, { origin, prefix });
	const run = async (where, address, action) => {
		watcher.reset();
		let done = '';
		const problems = [];
		try {
			const response = await page.goto(address, { waitUntil: 'load', timeout: 90_000 });
			if (response && isBad(response.status())) problems.push(`the page answers ${response.status()}`);
			await watcher.settled();
			done = await action(page);
			await watcher.settled();
		} catch (e) {
			problems.push(`the action did not complete: ${e.message.split('\n')[0].slice(0, 200)}`);
		}
		for (const problem of watcher.problems) problems.push(`${problem.what}: ${problem.detail}`);
		const unique = [...new Set(problems)];
		results.add(where, done || 'action', unique.length === 0, unique.join(' | '));
	};

	const actions = studioActions({ model });
	const options = { brandUrl: brand.url, cookie };
	for (const [view, action] of Object.entries(actions)) {
		const address = view === 'chat' ? `${brand.url}/studio` : `${brand.url}/studio?view=${view}`;
		await run(`studio ${view}`, address, (p) => action(p, options));
	}

	// The kit: a copy button (its address must be the brand's and answer), a download, the modes.
	const answer = answerCache(cookie);
	await run('kit downloads: copy', `${brand.url}/kit/downloads`, async (p) => {
		await p.getByRole('button', { name: /^Copy link/ }).first().click();
		const copied = await waitFor(() => p.evaluate(() => navigator.clipboard.readText()), { what: 'something on the clipboard' });
		const why = addressProblem(copied, { origin, prefix });
		if (why) throw new Error(`the copied address ${copied} is ${why}`);
		if (sameOrigin(new URL(copied), origin) && isBad((await answer(copied)).status)) throw new Error(`the copied address ${copied} does not answer`);
		return `copied ${new URL(copied).pathname}`;
	});
	await run('kit downloads: download', `${brand.url}/kit/downloads`, async (p) => {
		const link = p.locator(`a[download], a[href*="/brand/export/"]`).first();
		const [download] = await Promise.all([p.waitForEvent('download', { timeout: 120_000 }), link.click({ modifiers: [] })]);
		const failure = await download.failure();
		if (failure) throw new Error(`the download failed: ${failure}`);
		const why = addressProblem(download.url(), { origin, prefix });
		if (why) throw new Error(`downloaded from ${download.url()}: ${why}`);
		return `downloaded ${download.suggestedFilename()}`;
	});
	await run('kit colours: dark and light', `${brand.url}/kit/colors`, async (p) => {
		const modes = p.getByRole('navigation', { name: 'Colour mode' }).first();
		await modes.getByRole('link', { name: 'Dark' }).click();
		await p.waitForURL(/mode=dark/, { timeout: 30_000 });
		await watcher.settled();
		await modes.getByRole('link', { name: 'Light' }).click();
		await p.waitForURL((url) => !url.searchParams.has('mode') || url.searchParams.get('mode') === 'light', { timeout: 30_000 });
		return 'switched to dark and back';
	});

	// A capture of the fixture website, served here, from the brand's capture page.
	if (capture) {
		const site = await serveFolder(path.join(ROOT, 'fixtures/site'));
		try {
			let id;
			await run('capture: start', `${brand.url}/capture`, async (p) => {
				await p.locator('input[type=text]').first().fill(`${site.url}/index.html`);
				await button(p, 'Capture brand').click();
				await p.waitForURL(/\/capture\/[^/?]+$/, { timeout: 60_000 });
				id = new URL(p.url()).pathname.split('/').pop();
				return `started capture ${id}`;
			});
			if (id) {
				// The capture's brand.json answers once the run is done.
				const status = async () => {
					const response = await fetch(`${brand.url}/capture/api/${encodeURIComponent(id)}`, { headers: { cookie } });
					await response.body?.cancel().catch(() => {});
					return response.ok ? 'done' : null;
				};
				let ended;
				try {
					ended = await waitFor(status, { timeout: 240_000, what: 'the capture to end' });
				} catch (e) {
					results.fail('capture: run', 'ends', e.message);
				}
				if (ended) results.add('capture: run', 'ends', ended !== 'failed' && ended !== 'error', `ended ${ended}`);
				await run('capture: board', `${brand.url}/capture/${encodeURIComponent(id)}`, async () => 'opened the board');
			}
		} finally {
			await site.close();
		}
	}
	await page.close();
}
