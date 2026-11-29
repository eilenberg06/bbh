// Part 4, two brands at once (docs/plan-brands.md, section 9, the first failure): the same requests
// to both brands at the same moment, and each answer must carry its own brand's name and
// addresses and not the other's; pictures must differ. A chat turn in one brand must not be
// refused because the other is answering (only with a model). A listener on one brand's event
// stream must hear nothing while the other changes. What the server keeps must be made again when
// either brand changes; an upload link, a capture (finished or still running) and a signed link
// to a capture's files of one brand open nothing under the other. Afterwards each brand's data
// folder is searched for the other brand's name, and for the captured website's name in the
// brand that did not capture it.
import { cp, readdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { exportFiles, filesUnder, get, getRetrying, hash, names, originAddresses, SCRIPT_ACCEPT, serveSite, SITE_NAME, textsOf, waitFor } from './lib.mjs';

/**
 * Server-sent events from `url`, collected in `events` (names in order: an `event:` line's name,
 * `beat` for a comment line, `data` for a block with only data) and, for blocks with data, the
 * parsed payloads in `data`. `close()` stops it; `ended` says whether the server ended it.
 */
export function listen(url, cookie) {
	const controller = new AbortController();
	const events = [];
	const data = [];
	let failure;
	let ended = false;
	const done = (async () => {
		const response = await fetch(url, { headers: cookie ? { cookie, accept: 'text/event-stream' } : { accept: 'text/event-stream' }, signal: controller.signal });
		if (!response.ok) throw new Error(`the event stream answers ${response.status}`);
		const reader = response.body.getReader();
		const decoder = new TextDecoder();
		let buffer = '';
		for (;;) {
			const { value, done } = await reader.read();
			if (done) {
				ended = true;
				return;
			}
			buffer += decoder.decode(value, { stream: true });
			let end;
			while ((end = buffer.indexOf('\n\n')) >= 0) {
				const block = buffer.slice(0, end);
				buffer = buffer.slice(end + 2);
				const name = /^event:\s*(.+)$/m.exec(block)?.[1];
				const payload = /^data:\s*(.*)$/m.exec(block)?.[1];
				if (payload !== undefined)
					try {
						data.push(JSON.parse(payload));
					} catch {
						data.push(payload);
					}
				if (name) events.push(name.trim());
				else if (block.startsWith(':')) events.push('beat');
				else if (payload !== undefined) events.push('data');
			}
		}
	})().catch((e) => {
		if (e.name !== 'AbortError') failure = e;
	});
	return {
		events,
		data,
		get failure() {
			return failure;
		},
		get ended() {
			return ended;
		},
		close: () => (controller.abort(), done)
	};
}

/** A tool call through the studio's act endpoint. */
export async function act(brandUrl, cookie, tool, input = {}) {
	// As the studio's script sends it: JSON, and this site's Origin (added by `get`).
	const response = await get(`${brandUrl}/studio/api/act`, { cookie, method: 'POST', headers: { accept: SCRIPT_ACCEPT, 'content-type': 'application/json' }, body: JSON.stringify({ tool, input }) });
	const text = await response.text();
	if (!response.ok) throw new Error(`${tool} answers ${response.status}: ${text.slice(0, 160)}`);
	return JSON.parse(text);
}

/**
 * The addresses to ask both brands for: fixed ones, plus the application picture, the printed
 * guidelines and the kit zip as each brand's own export_brand lists them.
 */
async function targetsOf(brand, cookie) {
	const fixed = [
		{ id: 'state', path: '/studio/api/state' },
		{ id: 'tool call', path: '/studio/api/act', method: 'POST', body: JSON.stringify({ tool: 'get_brand', input: {} }) },
		{ id: 'brand.json', path: '/brand/export/brand.json' },
		{ id: 'brand.html', path: '/brand/export/brand.html' },
		{ id: 'llms.txt', path: '/llms.txt' }
	];
	let listed = [];
	try {
		const reply = await act(brand.url, cookie, 'export_brand');
		listed = exportFiles(reply.text, brand.url, new URL(brand.url).pathname).map((address) => new URL(address).pathname);
	} catch {}
	const prefix = new URL(brand.url).pathname;
	const pick = (pattern) => listed.find((p) => p.startsWith(prefix) && pattern.test(p))?.slice(prefix.length);
	const png = pick(/applications?.*\.png$/i) ?? pick(/\.png$/i);
	const pdf = pick(/guideline.*\.pdf$/i) ?? pick(/\.pdf$/i);
	const zip = pick(/kit.*\.zip$/i) ?? pick(/\.zip$/i);
	return [
		...fixed,
		{ id: 'application PNG', path: png, picture: true },
		{ id: 'guidelines PDF', path: pdf },
		{ id: 'kit zip', path: zip }
	];
}

async function fetchText(url, { cookie, method = 'GET', body }) {
	const response = await get(url, { cookie, method, body, headers: body ? { 'content-type': 'application/json' } : {} });
	const bytes = new Uint8Array(await response.arrayBuffer());
	const parts = response.ok ? await textsOf(new URL(url).pathname, bytes, response.headers.get('content-type') ?? '').catch(() => []) : [];
	return { status: response.status, bytes, text: parts.map((part) => part.text).join('\n') };
}

/** How a page request is answered, in a few words: the status, and for a redirect where it leads (without the address asked for). */
async function answerOf(url, cookie) {
	const response = await get(url, { cookie });
	await response.body?.cancel().catch(() => {});
	const location = response.headers.get('location');
	const to = location ? new URL(location, url).pathname : '';
	return { status: response.status, said: `HTTP ${response.status}${to ? ` to ${to}` : ''}` };
}

/**
 * A capture board's answer. The board's route may not have been rendered yet in this run (the
 * crawl visits boards that existed before it), and a dev server can answer the first render of a
 * route with a 5xx while it optimises dependencies: a 5xx is asked again once after a pause, and
 * the row says so.
 */
async function boardAt(url, cookie) {
	const { response, retried } = await getRetrying(url, { cookie });
	await response.body?.cancel().catch(() => {});
	return { status: response.status, said: `HTTP ${response.status}${retried ? ` (the first try answered ${retried}; asked again after a pause)` : ''}` };
}

/** The status of a request, its body thrown away. */
async function statusAt(url, options = {}) {
	const response = await get(url, options);
	await response.body?.cancel().catch(() => {});
	return response.status;
}

/**
 * The types of a capture's events asked for under a brand. For a run it does not serve the
 * stream says so and ends; read until it ends or until it sends anything else (a live run it
 * should not serve would keep it open).
 */
async function captureKinds(url, cookie) {
	const ear = listen(url, cookie);
	try {
		await waitFor(() => ear.ended || ear.failure || ear.data.some((event) => event?.type !== 'error'), { timeout: 60_000, what: `${new URL(url).pathname} to end` });
	} catch {}
	await ear.close();
	return [...ear.data.map((event) => event?.type ?? String(event)), ...(ear.failure ? [`failure (${ear.failure.message})`] : [])];
}

/**
 * Events: a listener on one brand must hear nothing while the other changes, and neither may
 * wait on a clock for it. Both brands are listened to while the first is renamed twice (to a new
 * name and back) and the second four times. Each rename sends the same number of change events
 * to its own brand's listeners, so with nothing crossing over the second hears exactly twice as
 * many as the first; a change heard by the other brand breaks that in either direction (A's to B:
 * B hears more than twice A; B's to A: A hears more than half of B; both ways: 6 and 6). The
 * counts are read only when they are complete: once each stream has shown two keep-alive lines
 * after the last rename returned (a change's event is sent before its tool call returns, and a
 * stream is in order; the first line after the call may have been on its way already, the second
 * cannot have been). Both streams wait at once, so this costs one wait of 25 to 50 seconds.
 */
async function streams({ brands, cookie }, results) {
	const [a, b] = brands;
	const ears = brands.map((brand) => ({ brand, ear: listen(`${brand.url}/studio/api/events`, cookie) }));
	const rename = async (brand, name) => {
		const renamed = await act(brand.url, cookie, 'rename_brand', { name });
		if (renamed.isError) throw new Error(`rename_brand on ${brand.slug}: ${renamed.text.slice(0, 120)}`);
	};
	/** The index just after the second keep-alive line that arrives on `ear` after index `mark`. */
	const afterTwoBeats = async (ear, mark, slug) => {
		const beats = () => ear.events.slice(mark).filter((name) => name === 'beat').length;
		await waitFor(() => beats() >= 2 || ear.failure, { timeout: 70_000, what: `two keep-alive lines on ${slug}'s stream` });
		if (ear.failure) throw new Error(`${slug}: ${ear.failure.message}`);
		let end = mark;
		for (let seen = 0; seen < 2; end++) if (ear.events[end] === 'beat') seen++;
		return end;
	};
	try {
		await waitFor(() => ears.every(({ ear }) => ear.events.includes('ready') || ear.failure), { what: 'both event streams to open' });
		for (const { brand, ear } of ears) if (ear.failure) throw new Error(`${brand.slug}: ${ear.failure.message}`);
		const marks = ears.map(({ ear }) => ear.events.length);
		const renames = [2, 4];
		await rename(a, `${a.name} Check`);
		await rename(a, a.name);
		for (const word of ['Check', 'Check again']) {
			await rename(b, `${b.name} ${word}`);
			await rename(b, b.name);
		}
		const ends = await Promise.all(ears.map(({ brand, ear }) => afterTwoBeats(ear, ear.events.length, brand.slug)));
		const heard = ears.map(({ ear }, n) => ear.events.slice(marks[n], ends[n]).filter((name) => name === 'change').length);
		for (const [n, { brand }] of ears.entries()) results.add(`${brand.slug} event stream`, `hears its own ${renames[n]} renames`, heard[n] >= renames[n], `${heard[n]} change events`);
		const said = `${a.slug} heard ${heard[0]} for its 2 renames, ${b.slug} ${heard[1]} for its 4`;
		results.add(`${b.slug} event stream`, `hears nothing while ${a.slug} changes`, heard[1] <= 2 * heard[0], heard[1] > 2 * heard[0] ? `${said}: ${heard[1] - 2 * heard[0]} from the other brand` : said);
		results.add(`${a.slug} event stream`, `hears nothing while ${b.slug} changes`, 2 * heard[0] <= heard[1], 2 * heard[0] > heard[1] ? `${said}: ${heard[0] - heard[1] / 2} from the other brand` : said);
	} catch (e) {
		results.fail('event streams', 'listen', e.message);
	} finally {
		await Promise.all(ears.map(({ ear }) => ear.close()));
	}
}

/**
 * A capture that is still running in one brand is not served under the other: the website it
 * captures is held (serveSite) until the other brand has been asked, so the run is live for
 * certain while it is asked. Then a signed link to one of its exported files opens under its own
 * brand and not under the other, even with the same capture in the other brand's folder (copied
 * there for the check and removed again), so only the signature can refuse it.
 */
async function liveCapture({ brands, cookie, dataDir }, results) {
	const [a, b] = brands;
	const where = `${a.slug}'s live capture`;
	const site = await serveSite({ hold: true });
	let ear;
	let twin;
	try {
		const startedAt = await get(`${a.url}/capture/api`, { cookie, method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ url: `${site.url}/index.html` }) });
		const started = await startedAt.json().catch(() => ({}));
		if (!startedAt.ok || !started.id) return results.fail(where, 'starts', `HTTP ${startedAt.status}: ${JSON.stringify(started).slice(0, 160)}`);
		const id = started.id;
		const at = (brand, rest = '') => `${brand.url}/capture/api/${encodeURIComponent(id)}${rest}`;
		ear = listen(at(a, '/events'), cookie);
		try {
			// Its first step is reported before the browser has asked the site for anything: wait for both,
			// or the row below races the capture's own start.
			await waitFor(() => (ear.data.some((event) => event?.type === 'step') && site.requests.length > 0) || ear.failure || ear.ended, {
				timeout: 60_000,
				what: 'the capture to report its first step and ask the site'
			});
		} catch (e) {
			return results.fail(where, 'streams its own events', e.message);
		}
		const live = ear.data.some((event) => event?.type === 'step') && !ear.ended && site.requests.length > 0;
		results.add(where, 'is live while asked for', live, live ? `held at ${ear.data.length} events, the site asked for ${site.requests.join(', ')}` : `ended ${ear.ended}, ${ear.failure?.message ?? ''}`);
		const kinds = await captureKinds(at(b, '/events'), cookie);
		results.add(`${where} under ${b.slug}`, 'its events are not served', kinds.length > 0 && kinds.every((kind) => kind === 'error'), `events: ${[...new Set(kinds)].join(', ') || 'none'}`);
		const data = await statusAt(at(b), { cookie });
		results.add(`${where} under ${b.slug}`, 'brand.json is not found', data === 404, `HTTP ${data}`);
		const board = await boardAt(`${b.url}/capture/${encodeURIComponent(id)}`, cookie);
		results.add(`${where} under ${b.slug}`, 'the board is not found', board.status === 404, board.said);
		site.release();
		try {
			await waitFor(() => ear.ended || ear.data.some((event) => event?.type === 'done' || event?.type === 'error'), { timeout: 240_000, what: 'the capture to end' });
		} catch (e) {
			return results.fail(where, 'ends', e.message);
		}
		const end = ear.data.find((event) => event?.type === 'done' || event?.type === 'error');
		results.add(where, 'ends', end?.type === 'done', end ? `${end.type}${end.message ? `: ${end.message}` : ''}` : 'the stream ended without done');
		if (end?.type !== 'done') return;

		// A signed link to an exported file.
		const linkWhere = `${a.slug} capture file link`;
		const exported = await act(a.url, cookie, 'export_claude_design', { id, systemUrl: '', existingIndexJson: '' }).catch((e) => ({ isError: true, text: e.message }));
		const link = originAddresses(exported.text ?? '', a.url).find((address) => /\/capture\/files\//.test(new URL(address).pathname) && new URL(address).searchParams.has('sig'));
		if (!link) return results.fail(linkWhere, 'export_claude_design gives one', (exported.text ?? '').slice(0, 200));
		const prefixA = new URL(a.url).pathname;
		const prefixB = new URL(b.url).pathname;
		const url = new URL(link);
		const own = await statusAt(link);
		results.add(linkWhere, `opens under ${a.slug}, signed out`, own === 200, `HTTP ${own} for ${url.pathname.slice(prefixA.length)}`);
		const tampered = new URL(link);
		tampered.searchParams.set('sig', `${tampered.searchParams.get('sig').slice(0, -2)}xx`);
		// Refused, signed out, the way an address of a brand that does not exist is (sent to sign in):
		// a made-up link says nothing about what is there.
		const unknown = new URL(link);
		unknown.pathname = `/b/no-such-brand-${Date.now().toString(36)}${url.pathname.slice(prefixA.length)}`;
		const none = await answerOf(unknown.href);
		const forged = await answerOf(tampered.href);
		results.add(linkWhere, 'opens nothing with a changed signature', forged.status >= 300 && forged.said === none.said, `${forged.said} (an unknown brand: ${none.said})`);
		// The same capture in the other brand, so the only difference left is the brand in the signature.
		twin = path.join(dataDir, 'brands', b.id, 'captures', id);
		await cp(path.join(dataDir, 'brands', a.id, 'captures', id), twin, { recursive: true });
		const copy = await statusAt(at(b), { cookie });
		results.add(linkWhere, `the capture copied into ${b.slug} is found there`, copy === 200, `HTTP ${copy} for its brand.json under ${b.slug}`);
		const crossed = new URL(link);
		crossed.pathname = `${prefixB}${url.pathname.slice(prefixA.length)}`;
		const cross = await answerOf(crossed.href);
		results.add(linkWhere, `opens nothing under ${b.slug}`, cross.status >= 300 && cross.said === none.said, `${cross.said} (an unknown brand: ${none.said})`);
	} catch (e) {
		results.fail(where, 'the check itself', e.message);
	} finally {
		await ear?.close();
		if (twin) await rm(twin, { recursive: true, force: true });
		await site.close();
	}
}

export async function together({ brands, cookie, dataDir, model }, results) {
	const [a, b] = brands;
	const plans = await Promise.all(brands.map((brand) => targetsOf(brand, cookie)));
	// The same requests to both brands, all at the same moment.
	const jobs = [];
	for (let i = 0; i < plans[0].length; i++)
		for (const [n, brand] of brands.entries()) {
			const target = plans[n][i];
			jobs.push(
				target.path
					? fetchText(`${brand.url}${target.path}`, { cookie, method: target.method, body: target.body }).then((got) => ({ brand, target, got }))
					: Promise.resolve({ brand, target, got: null })
			);
		}
	const answers = await Promise.all(jobs);
	const pictures = new Map();
	for (const { brand, target, got } of answers) {
		const other = brands.find((x) => x !== brand);
		const where = `${brand.slug} ${target.id}`;
		if (!got) {
			results.fail(where, 'export_brand lists it', 'not in the export list');
			continue;
		}
		if (!got.status || got.status >= 400) {
			results.fail(where, 'answers', `HTTP ${got.status}`);
			continue;
		}
		if (target.picture) {
			pictures.set(brand.slug, hash(got.bytes));
			continue;
		}
		const problems = [];
		if (!names(got.text, brand.name)) problems.push(`does not name ${brand.name}`);
		if (names(got.text, other.name)) problems.push(`names the other brand, ${other.name}`);
		const prefix = new URL(brand.url).pathname;
		const foreign = originAddresses(got.text, brand.url).filter((address) => !new URL(address).pathname.startsWith(`${prefix}/`) && new URL(address).pathname !== prefix);
		if (foreign.length) problems.push(`addresses outside the brand: ${foreign.slice(0, 3).map((x) => new URL(x).pathname).join(', ')}`);
		if (/\.pdf$/.test(target.path) && /\bSign in\b/.test(got.text)) problems.push('the PDF shows "Sign in"');
		results.add(where, 'its own brand', problems.length === 0, problems.join(' | '));
	}
	if (pictures.size === 2) results.add('application PNG', 'differs between the brands', pictures.get(a.slug) !== pictures.get(b.slug), pictures.get(a.slug) === pictures.get(b.slug) ? 'both brands got the same picture' : '');

	// A chat turn in each brand at the same moment: neither may be told the other is answering.
	if (model) {
		const turns = await Promise.all(
			brands.map(async (brand) => {
				const response = await get(`${brand.url}/studio/api/chat`, { cookie, method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: 'In five words: what is this brand called?' }) });
				await response.text();
				return { brand, status: response.status };
			})
		);
		for (const { brand, status } of turns) results.add(`${brand.slug} chat`, 'not blocked by the other brand', status !== 409, `HTTP ${status}`);
	} else results.pass('chat at once', 'not tried', 'no model');

	// The event streams, then a capture while it runs. Not at the same time: a change the capture
	// made would be counted on its brand's stream and look like one heard from the other brand.
	await streams({ brands, cookie }, results);
	await liveCapture({ brands, cookie, dataDir }, results);

	// What the server keeps until a brand changes (the kit zip, the printed guidelines) must be
	// made again when that brand changes, for either brand, not only the first one that asked.
	// One brand at a time: a change of the other must not be what clears it.
	const zipAt = plans.map((plan) => plan.find((target) => target.id === 'kit zip')?.path);
	if (zipAt.every(Boolean))
		for (const [n, brand] of brands.entries()) {
			const fresh = `${brand.name} Fresh`;
			try {
				// Asked for first, so the server has it kept when the change comes.
				await fetchText(`${brand.url}${zipAt[n]}`, { cookie });
				await act(brand.url, cookie, 'rename_brand', { name: fresh });
				const zip = await fetchText(`${brand.url}${zipAt[n]}`, { cookie });
				results.add(`${brand.slug} kit zip after a change`, 'is made again', names(zip.text, fresh), names(zip.text, fresh) ? '' : `HTTP ${zip.status}; without the new name "${fresh}": kept from before the change`);
			} catch (e) {
				results.fail(`${brand.slug} kit zip after a change`, 'is made again', e.message);
			} finally {
				await act(brand.url, cookie, 'rename_brand', { name: brand.name }).catch(() => {});
			}
		}

	// Signed links carry their brand: an upload link of one brand opens nothing under the other.
	for (const brand of brands) {
		const other = brands.find((x) => x !== brand);
		try {
			const reply = await act(brand.url, cookie, 'get_upload_link');
			const address = originAddresses(reply.text, brand.url).find((x) => /\/upload\/[^/\s]+/.test(new URL(x).pathname));
			if (!address) {
				results.fail(`${brand.slug} upload link`, 'is given', reply.text.slice(0, 160));
				continue;
			}
			const token = new URL(address).pathname.split('/upload/')[1];
			const own = await statusAt(`${brand.url}/upload/${token}`);
			results.add(`${brand.slug} upload link`, `opens under ${brand.slug}`, own === 200, `HTTP ${own}`);
			// Under the other brand it must tell nothing: answered as a brand that does not exist is,
			// to the anonymous (sent to sign in) and to someone signed in (here our team: 404).
			const unknown = `${new URL(other.url).origin}/b/no-such-brand-${Date.now().toString(36)}`;
			for (const who of [{ label: 'signed out' }, { label: 'signed in', cookie }]) {
				const [cross, none] = await Promise.all([answerOf(`${other.url}/upload/${token}`, who.cookie), answerOf(`${unknown}/upload/${token}`, who.cookie)]);
				results.add(`${brand.slug} upload link`, `under ${other.slug}, ${who.label}: as an unknown brand`, cross.status >= 300 && cross.said === none.said, `${cross.said} (an unknown brand: ${none.said})`);
			}
		} catch (e) {
			results.fail(`${brand.slug} upload link`, 'is given', e.message);
		}
	}

	// A capture of one brand is not found under the other: not its brand.json, not its events
	// (a capture id is the host and a time, so it can be guessed), not its board.
	for (const brand of brands) {
		const other = brands.find((x) => x !== brand);
		const folder = path.join(dataDir, 'brands', brand.id, 'captures');
		const ids = (await readdir(folder, { withFileTypes: true }).catch(() => [])).filter((entry) => entry.isDirectory()).map((entry) => entry.name);
		for (const id of ids.slice(0, 2)) {
			const where = `${brand.slug}'s capture under ${other.slug}`;
			const data = await statusAt(`${other.url}/capture/api/${encodeURIComponent(id)}`, { cookie });
			results.add(where, 'brand.json is not found', data === 404, `HTTP ${data}`);
			const page = await boardAt(`${other.url}/capture/${encodeURIComponent(id)}`, cookie);
			results.add(where, 'the board is not found', page.status === 404, page.said);
			// The event stream answers every id; for one it does not have it says only that.
			const kinds = await captureKinds(`${other.url}/capture/api/${encodeURIComponent(id)}/events`, cookie);
			results.add(where, 'its events are not served', kinds.every((kind) => kind === 'error'), kinds.length ? `events: ${[...new Set(kinds)].join(', ')}` : '');
		}
	}

	// Each brand's folder must not hold the other's name; and the captured website's name only in
	// the brands that captured it (whose captures/ hold it).
	const folders = await Promise.all(brands.map((brand) => filesUnder(path.join(dataDir, 'brands', brand.id))));
	const captured = brands.map((brand, n) => folders[n].some(({ file, text }) => file.includes(`${path.sep}captures${path.sep}`) && names(text, SITE_NAME)));
	for (const [n, brand] of brands.entries()) {
		const other = brands.find((x) => x !== brand);
		const root = path.join(dataDir, 'brands', brand.id);
		const hits = folders[n].filter(({ text }) => names(text, other.name)).map(({ file }) => path.relative(root, file));
		results.add(`brands/${brand.id}/`, `holds nothing of ${other.name}`, hits.length === 0, hits.slice(0, 5).join(', '));
		if (captured.some(Boolean) && !captured[n]) {
			const site = folders[n].filter(({ text }) => names(text, SITE_NAME)).map(({ file }) => path.relative(root, file));
			results.add(`brands/${brand.id}/`, `holds nothing of ${SITE_NAME} (captured by the other)`, site.length === 0, site.slice(0, 5).join(', '));
		}
	}
}
