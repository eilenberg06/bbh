import type { Draft } from '#lib/brand.ts';
import type { ExportEntry, ExportGroup } from '#lib/exports.ts';
import { lookOf, type Look } from '#lib/theme.ts';
import type { finished } from '../board.ts';

/**
 * The exports beyond the first seven (`export.ts`): every further format a brand can be taken away
 * as. Each format is a file in `formats/` that exports `exporters: Exporter[]`; a file there is
 * found by itself, listed by `export_brand` and on the pages, and served under `/brand/export/`.
 */

export type ExportContext = {
	draft: Draft;
	/** The look of the brand: what is decided, shadcn's defaults for the rest. */
	look: Look;
	/** The address this server is reached at, for links inside an export. */
	origin: string;
	/** The chosen logo with its SVG and approved animation, if a logo is chosen. */
	logo: Awaited<ReturnType<typeof finished>>;
	/** The request's own fetch (SvelteKit's): asks this server for a page without going out to the network. */
	fetch: typeof globalThis.fetch;
};

export type Exporter = {
	/**
	 * The file name under `/brand/export/`. A name may contain slashes. An exporter that serves a
	 * family of files (one per component) sets `match` and lists its files with `entries`.
	 */
	file: string;
	title: string;
	what: string;
	group: ExportGroup;
	/** A command that installs it, `{url}` standing for the file's absolute address. */
	install?: string;
	/** Why it cannot be had right now, in words a caller can act on; `undefined` when it can. */
	unavailable?(context: ExportContext): string | undefined;
	/** For a family of files: whether this exporter serves `name`. Without it, only `file` itself. */
	match?(name: string): boolean;
	/** For a family: the files to list (the family's index first). Without it, only `file` is listed. */
	entries?(context: ExportContext): { file: string; title: string; what: string }[];
	/** Makes the file. `name` is the requested name (for a family, which member). */
	build(context: ExportContext, name: string): Response | Promise<Response>;
};

const modules = import.meta.glob<{ exporters?: Exporter[] }>(['./formats/*.ts', '!./formats/*.test.ts'], { eager: true });

export const EXPORTERS: Exporter[] = Object.entries(modules)
	.sort(([a], [b]) => a.localeCompare(b))
	.flatMap(([, module]) => module.exporters ?? []);

export const exporterFor = (name: string) =>
	EXPORTERS.find((exporter) => exporter.file === name) ?? EXPORTERS.find((exporter) => exporter.match?.(name));

export const contextOf = (draft: Draft, origin: string, logo: ExportContext['logo'], fetch: typeof globalThis.fetch): ExportContext => ({
	draft,
	look: lookOf(draft),
	origin,
	logo,
	fetch
});

/** The registry's exports as list entries, in the order of the files in `formats/`. */
export function registryEntries(context: ExportContext): ExportEntry[] {
	return EXPORTERS.flatMap((exporter) => {
		const unavailable = exporter.unavailable?.(context);
		const files = exporter.entries?.(context) ?? [{ file: exporter.file, title: exporter.title, what: exporter.what }];
		return files.map((entry, i) => ({
			...entry,
			group: exporter.group,
			href: `/brand/export/${entry.file}`,
			...(unavailable ? { unavailable } : {}),
			...(exporter.install && i === 0 ? { install: exporter.install } : {})
		}));
	});
}

// ---------- helpers for formats ----------

const NO_STORE = { 'cache-control': 'no-store' };

export const textFile = (body: string, type = 'text/plain') =>
	new Response(body, { headers: { 'content-type': `${type}; charset=utf-8`, ...NO_STORE } });

export const jsonFile = (value: unknown) => textFile(`${JSON.stringify(value, null, 2)}\n`, 'application/json');

/** A file to download under a given name. */
export const download = (body: Uint8Array | string, type: string, filename: string) =>
	new Response(body as BodyInit, {
		headers: { 'content-type': type, 'content-disposition': `attachment; filename="${filename}"`, ...NO_STORE }
	});

/** A file name from a brand name: lower case, dashes. */
export const slug = (name: string) =>
	name
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '') || 'brand';
