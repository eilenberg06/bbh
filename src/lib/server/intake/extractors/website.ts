import path from 'node:path';
import fs from 'node:fs';
import type { Brand } from '#lib/brand-json.ts';
import type { Extractor } from '../extract.ts';
import { MAX_TEXT } from '../extract.ts';
import { runDir } from '../../capture/runs.ts';
import { captureEnded, captureState, startCapture } from '../../capture/tools.ts';
import { buildExtract } from '../website/extract.ts';
import { isPublicAddress } from '../../capture/address.ts';
import { plainReason } from '../website/failure.ts';

/**
 * A website source is read by the capture of an existing brand (`capture/run.ts`): Playwright
 * opens the site and its guideline pages, measures them and writes `brand.json`. This reader
 * starts that capture, records its id on the source at once (so the studio can link to the live
 * board at `/capture/<id>`), waits for it, and turns the result into the source's `Extract`.
 *
 * A source that already names a capture and has not been read yet (added from the capture's board
 * with "Continue in the studio") reuses that capture instead of opening the site again. Reading a
 * source again that was read before always captures afresh.
 */

/** The longest a capture may take before the reading gives up on it (it usually takes under two minutes). */
const LONGEST = 10 * 60_000;

const hostOf = (url: string) => new URL(url).host.replace(/^www\./, '');

/** The browser's own words for a failure, said plainly (`website/failure.ts`); never the raw text. */
export const plainFailure = (message = '') => plainReason(message);

export const extractor: Extractor = {
	kinds: ['website'],
	async read(source, context) {
		if (!source.url) throw new Error('This website source has no address.');
		const given = source.captureId && !source.extract ? captureState(source.captureId) : undefined;
		let id: string;
		if (source.captureId && (given?.state === 'running' || given?.state === 'done')) id = source.captureId;
		else {
			// The same check the capture makes, so both say the same thing and both let a test run's
			// own local site through (`CAPTURE_ALLOW_LOCAL`). Made here too so nothing starts first.
			const own = [source.url, source.guidelineUrl].filter(Boolean) as string[];
			for (const address of own) {
				const verdict = await isPublicAddress(address, own);
				if (!verdict.public) throw new Error(address === source.url ? verdict.reason : `The guideline address: ${verdict.reason}`);
			}
			id = startCapture(source.url, source.guidelineUrl);
			await context.patch({ captureId: id });
		}

		let timer: ReturnType<typeof setTimeout> | undefined;
		const late = new Promise<'late'>((resolve) => (timer = setTimeout(() => resolve('late'), LONGEST)));
		const ended = await Promise.race([captureEnded(id).then(() => 'ended' as const), late]);
		clearTimeout(timer);
		if (ended === 'late')
			throw new Error(`The capture of ${hostOf(source.url)} has taken more than ${LONGEST / 60_000} minutes; it may still finish on its board at /capture/${id}. Read this source again later.`);

		const state = captureState(id);
		if (state.state === 'failed') throw new Error(`The capture of ${hostOf(source.url)} stopped: ${plainFailure(state.message)}.`);
		if (state.state !== 'done') throw new Error(`The capture of ${hostOf(source.url)} ended without a result. Read this source again.`);

		// Removed while the capture ran: its folder is gone. The capture itself cannot be stopped and
		// stays on its board; nothing of it is copied into a source that no longer exists.
		if (!fs.existsSync(context.dir)) throw new Error(`${source.name} was removed while it was read; the capture of it stays on its board at /capture/${id}.`);
		const captureDir = runDir(id);
		const brand = JSON.parse(fs.readFileSync(path.join(captureDir, 'brand.json'), 'utf8')) as Brand;
		return buildExtract(brand, { captureDir, sourceDir: context.dir, maxText: MAX_TEXT });
	}
};
