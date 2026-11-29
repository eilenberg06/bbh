// Part 4, two brands at once (docs/plan-brands.md, section 9, the first failure): the same requests
// to both brands at the same moment, and each answer must carry its own brand's name and
// addresses and not the other's; pictures must differ. A chat turn in one brand must not be
// refused because the other is answering (only with a model). A listener on one brand's event
// stream must hear nothing while the other changes. What the server keeps must be made again when
// either brand changes; an upload link and a capture of one brand open nothing under the other.
// Afterwards each brand's data folder is searched for the other brand's name.
import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { filesUnder, get, hash, names, originAddresses, textsOf, waitFor } from './lib.mjs';

/** Server-sent events from `url`, collected in `events` (names, in order); `close()` stops it. */
export function listen(url, cookie) {
	const controller = new AbortController();
	const events = [];
	let failure;
	const done = (async () => {
		const response = await fetch(url, { headers: cookie ? { cookie, accept: 'text/event-stream' } : { accept: 'text/event-stream' }, signal: controller.signal });
		if (!response.ok) throw new Error(`the event stream answers ${response.status}`);
		const reader = response.body.getReader();
		const decoder = new TextDecoder();
		let buffer = '';
		for (;;) {
			const { value, done } = await reader.read();
			if (done) return;
			buffer += decoder.decode(value, { stream: true });
			let end;
			while ((end = buffer.indexOf('\n\n')) >= 0) {
				const block = buffer.slice(0, end);
				buffer = buffer.slice(end + 2);
				const name = /^event:\s*(.+)$/m.exec(block)?.[1];
				if (name) events.push(name.trim());
				else if (block.startsWith(':')) events.push('beat');
			}
		}
	})().catch((e) => {
		if (e.name !== 'AbortError') failure = e;
	});
	return {
		events,
		get failure() {
			return failure;
		},
		close: () => (controller.abort(), done)
	};
}

/** A tool call through the studio's act endpoint. */
export async function act(brandUrl, cookie, tool, input = {}) {
	const response = await get(`${brandUrl}/studio/api/act`, { cookie, method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ tool, input }) });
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
		listed = originAddresses(reply.text, brand.url).map((address) => new URL(address).pathname);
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

	// Events: B must hear nothing while A changes. When A's tool call has returned, the server has
	// already sent whatever it sends for that change, and a stream is in order: an event from A's
	// change on B's stream would arrive before a keep-alive line B's stream was sent after the
	// call (the server sends one every 25 seconds). The first line seen after the call may have
	// been on its way already, the second cannot have been. A must hear its own change, which
	// shows the listener works. Then the other way round, counting from a point on A's stream
	// that lies after everything A's own changes sent.
	const ears = brands.map((brand) => ({ brand, ear: listen(`${brand.url}/studio/api/events`, cookie) }));
	const rename = async (brand, name) => {
		const renamed = await act(brand.url, cookie, 'rename_brand', { name });
		if (renamed.isError) throw new Error(`rename_brand on ${brand.slug}: ${renamed.text.slice(0, 120)}`);
	};
	/** The index just after the second keep-alive line that arrives on `ear` after index `mark`. */
	const afterTwoBeats = async (ear, mark, slug) => {
		const beats = () => ear.events.slice(mark).filter((name) => name === 'beat').length;
		await waitFor(() => beats() >= 2, { timeout: 70_000, what: `two keep-alive lines on ${slug}'s stream` });
		let end = mark;
		for (let seen = 0; seen < 2; end++) if (ear.events[end] === 'beat') seen++;
		return end;
	};
	try {
		await waitFor(() => ears.every(({ ear }) => ear.events.includes('ready') || ear.failure), { what: 'both event streams to open' });
		for (const { brand, ear } of ears) if (ear.failure) throw new Error(`${brand.slug}: ${ear.failure.message}`);
		const starts = ears.map(({ ear }) => ear.events.length);
		for (const [mine, theirs, n] of [
			[ears[0], ears[1], 1],
			[ears[1], ears[0], 0]
		]) {
			const from = starts[n];
			const own = mine.ear.events.length;
			await rename(mine.brand, `${mine.brand.name} Check`);
			await rename(mine.brand, mine.brand.name);
			await waitFor(() => mine.ear.events.slice(own).filter((name) => name === 'change').length >= 2, { what: `${mine.brand.slug} to hear its own two changes` });
			const end = await afterTwoBeats(theirs.ear, theirs.ear.events.length, theirs.brand.slug);
			const heard = theirs.ear.events.slice(from, end).filter((name) => name === 'change').length;
			results.add(`${theirs.brand.slug} event stream`, `hears nothing while ${mine.brand.slug} changes`, heard === 0, heard ? `${heard} change events from the other brand` : '');
			// The next round counts on this brand's stream from after its own changes.
			starts[1 - n] = await afterTwoBeats(mine.ear, mine.ear.events.length, mine.brand.slug);
		}
	} catch (e) {
		results.fail('event streams', 'listen', e.message);
	} finally {
		await Promise.all(ears.map(({ ear }) => ear.close()));
	}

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
			const own = await get(`${brand.url}/upload/${token}`);
			const cross = await get(`${other.url}/upload/${token}`);
			await Promise.all([own.body?.cancel(), cross.body?.cancel()].map((p) => p?.catch(() => {})));
			results.add(`${brand.slug} upload link`, `opens under ${brand.slug}`, own.status === 200, `HTTP ${own.status}`);
			results.add(`${brand.slug} upload link`, `opens nothing under ${other.slug}`, cross.status >= 400, `HTTP ${cross.status}`);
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
			const data = await get(`${other.url}/capture/api/${encodeURIComponent(id)}`, { cookie });
			await data.body?.cancel().catch(() => {});
			results.add(where, 'brand.json is not found', data.status === 404, `HTTP ${data.status}`);
			const page = await get(`${other.url}/capture/${encodeURIComponent(id)}`, { cookie });
			await page.body?.cancel().catch(() => {});
			results.add(where, 'the board is not found', page.status === 404, `HTTP ${page.status}`);
			// The event stream answers every id; for one it does not have it says only that.
			const events = await get(`${other.url}/capture/api/${encodeURIComponent(id)}/events`, { cookie, timeout: 60_000 })
				.then((r) => r.text())
				.catch((e) => `error ${e.message}`);
			const kinds = [...events.matchAll(/^data:\s*(\{.*\})$/gm)].map((m) => JSON.parse(m[1]).type);
			results.add(where, 'its events are not served', kinds.every((kind) => kind === 'error'), kinds.length ? `events: ${[...new Set(kinds)].join(', ')}` : '');
		}
	}

	// Each brand's folder must not hold the other's name.
	for (const brand of brands) {
		const other = brands.find((x) => x !== brand);
		const files = await filesUnder(path.join(dataDir, 'brands', brand.id));
		const hits = files.filter(({ text }) => names(text, other.name)).map(({ file }) => path.relative(path.join(dataDir, 'brands', brand.id), file));
		results.add(`brands/${brand.id}/`, `holds nothing of ${other.name}`, hits.length === 0, hits.slice(0, 5).join(', '));
	}
}
