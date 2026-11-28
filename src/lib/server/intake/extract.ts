import type { Extract, Source, SourceKind } from '#lib/intake.ts';
import { perBrand } from '../brands/context.ts';
import { describeError } from '../claude.ts';
import { getSource, patchSource, sourceDir } from './sources.ts';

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

/**
 * Starts reading a source in the background and returns the promise of it being done (it never
 * rejects: a failure is recorded on the source). Calling it again while it runs returns the same
 * promise.
 */
export function readSource(id: string, origin = ''): Promise<void> {
	const running = reads();
	const already = running.get(id);
	if (already) return already;
	const run = (async () => {
		const source = await getSource(id);
		if (!source) return;
		const reader = readerFor(source.kind);
		if (!reader) {
			await patchSource(id, { status: 'failed', error: `This server cannot read this kind of source yet (${source.kind}).` });
			return;
		}
		await patchSource(id, { status: 'reading', error: undefined });
		try {
			const dir = await sourceDir(id);
			const extract = await reader.read(source, { dir, origin, patch: async (change) => void (await patchSource(id, change)) });
			await patchSource(id, { status: 'read', extract, error: undefined });
		} catch (e) {
			await patchSource(id, { status: 'failed', error: describeError(e) });
		}
	})().finally(() => running.delete(id));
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
