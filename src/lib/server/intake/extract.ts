import { rm } from 'node:fs/promises';
import type { Extract, Source, SourceKind } from '#lib/intake.ts';
import { perBrand } from '../brands/context.ts';
import { describeError } from '../claude.ts';
import { getSource, patchSource, setReadingCheck, sourceDir, sourcePath } from './sources.ts';

/**
 * Reading a source. Each kind of source has a reader in `extractors/`; a file there that exports
 * `extractor` is found by itself. Reading runs in the background: `readSource` returns at once and
 * the source's `status` says how far it is.
 */

export type ReadContext = {
	/** The source's own folder, where its uploaded file is and where the reader may write files. */
	dir: string;
	/** The address this server is reached at, for a reader that needs to name a link. May be empty. */
	origin: string;
	/** Records something on the source while reading goes on (for example `captureId`), so pages can show it. */
	patch(change: Partial<Omit<Source, 'id' | 'kind'>>): Promise<void>;
};

export type Extractor = {
	/** The kinds of source this reader takes. */
	kinds: SourceKind[];
	/** Reads the source. May take minutes. Throws with a message for the person if it cannot. */
	read(source: Source, context: ReadContext): Promise<Extract>;
};

const modules = import.meta.glob<{ extractor?: Extractor }>(['./extractors/*.ts', '!./extractors/*.test.ts'], { eager: true });

const extractors: Extractor[] = Object.entries(modules)
	.sort(([a], [b]) => a.localeCompare(b))
	.flatMap(([, module]) => (module.extractor ? [module.extractor] : []));

export const readerFor = (kind: SourceKind) => extractors.find((extractor) => extractor.kinds.includes(kind));

// One list of running reads per brand (source ids are only unique within a brand). On
// `globalThis` so the lists survive a module reload in dev.
const shared = globalThis as { __bbhReads?: () => Map<string, Promise<void>> };
const reads = (shared.__bbhReads ??= perBrand(() => new Map()));

/** True while the source is being read. */
export const isReading = (id: string) => reads().has(id);
setReadingCheck(isReading);

/**
 * The longest a reading may take, by kind. A reader that runs longer (a PDF pdf.js cannot finish,
 * a film the browser keeps buffering) is given up on: the source fails with a sentence that says
 * so, and whatever the reader finds later is thrown away. A website's capture has its own limit
 * of ten minutes (`extractors/website.ts`), so its limit here only catches a reader that hangs.
 */
export const TIME_LIMITS: Record<SourceKind, number> = {
	text: 30_000,
	font: 60_000,
	image: 120_000,
	logo: 120_000,
	social: 180_000,
	video: 240_000,
	pdf: 300_000,
	website: 720_000
};

/**
 * Readings of files and profiles that run at once in this process, across all brands: each can
 * hold a decoded PDF or a browser, and twenty at once on a small machine run out of memory. The
 * others wait as `queued`. A website is left out: its capture has a queue of its own.
 */
export const AT_ONCE = 2;
const limiter = ((globalThis as { __bbhReadSlots?: { busy: number; waiting: (() => void)[] } }).__bbhReadSlots ??= { busy: 0, waiting: [] });

async function slot(): Promise<() => void> {
	if (limiter.busy >= AT_ONCE) await new Promise<void>((resolve) => limiter.waiting.push(resolve));
	else limiter.busy++;
	let released = false;
	return () => {
		if (released) return;
		released = true;
		const next = limiter.waiting.shift();
		// The slot passes straight to the next reading, so `busy` stays the same.
		if (next) next();
		else limiter.busy--;
	};
}

const minutes = (ms: number) => (ms >= 60_000 ? `${Math.round(ms / 60_000)} minute${ms === 60_000 ? '' : 's'}` : `${Math.round(ms / 1000)} seconds`);

/** Which reading of a source is the current one: a reading given up on must not record its late result. */
const runsOf = globalThis as { __bbhReadRuns?: () => Map<string, symbol> };
const runs = (runsOf.__bbhReadRuns ??= perBrand(() => new Map()));

/** A source removed while it was read: what the reader wrote after the removal goes too. */
async function clearIfRemoved(id: string) {
	try {
		if (!(await getSource(id))) await rm(sourcePath(id), { recursive: true, force: true });
	} catch {
		// Nothing to clear, or the brand's folder is gone with it.
	}
}

/**
 * Starts reading a source in the background and returns the promise of it being done (it never
 * rejects: a failure is recorded on the source). Calling it again while it runs returns the same
 * promise. A reading waits for a free slot (`AT_ONCE`) and is given up after its kind's time limit.
 */
export function readSource(id: string, origin = ''): Promise<void> {
	const running = reads();
	const already = running.get(id);
	if (already) return already;
	const mine = Symbol(id);
	runs().set(id, mine);
	const current = () => runs().get(id) === mine;
	const record = async (patch: Partial<Omit<Source, 'id' | 'kind'>>) => {
		if (current()) await patchSource(id, patch);
	};
	const run = (async () => {
		const first = await getSource(id);
		if (!first) return;
		const reader = readerFor(first.kind);
		if (!reader) {
			await record({ status: 'failed', error: `This server cannot read this kind of source yet (${first.kind}).` });
			return;
		}
		const release = first.kind === 'website' ? () => {} : await slot();
		try {
			// Removed, or read again, while it waited for its turn.
			const source = await getSource(id);
			if (!source || !current()) return;
			await record({ status: 'reading', error: undefined });
			const limit = TIME_LIMITS[source.kind];
			let timer: ReturnType<typeof setTimeout> | undefined;
			const late = new Promise<'late'>((resolve) => (timer = setTimeout(() => resolve('late'), limit)));
			const reading = (async () => {
				const dir = await sourceDir(id);
				return reader.read(source, { dir, origin, patch: (change) => record(change) });
			})();
			// Whenever the reader really ends, a removal in the meantime takes its files with it.
			void reading.then(
				() => clearIfRemoved(id),
				() => clearIfRemoved(id)
			);
			try {
				const outcome = await Promise.race([reading, late]);
				if (outcome === 'late') {
					await record({
						status: 'failed',
						error: `Reading ${source.name} took longer than ${minutes(limit)}, so it was stopped. The file may be very large or damaged: try a smaller or re-exported copy, or read it again.`
					});
					// What it finds later is not this source's any more.
					if (current()) runs().delete(id);
					return;
				}
				await record({ status: 'read', extract: outcome, error: undefined });
			} catch (e) {
				// The failure may be the save itself (a held file, a full disk): then recording it fails too.
				try {
					await record({ status: 'failed', error: describeError(e) });
				} catch (again) {
					console.error(`[sources] the failed reading of ${id} could not be recorded:`, again, 'after', e);
				}
			} finally {
				clearTimeout(timer);
			}
		} finally {
			release();
		}
	})()
		.finally(() => {
			running.delete(id);
			return clearIfRemoved(id);
		})
		// Callers start a reading with `void`: a rejection here would be nobody's and end the process.
		.catch((e) => console.error(`[sources] reading ${id} ended with an error that could not be recorded:`, e));
	running.set(id, run);
	return run;
}

/** Waits until the source is read or `seconds` have passed, whichever comes first. */
export async function waitForRead(id: string, seconds: number): Promise<void> {
	const run = reads().get(id);
	if (!run || seconds <= 0) return;
	await Promise.race([run, new Promise((resolve) => setTimeout(resolve, seconds * 1000))]);
}

/** The most text an extract carries. */
export const MAX_TEXT = 20_000;
