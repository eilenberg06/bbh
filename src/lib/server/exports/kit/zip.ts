import { readFile } from 'node:fs/promises';
import { strToU8, zipSync, type Zippable } from 'fflate';
import { longDate } from '#lib/components/kit/shell/nav.ts';
import { EXPORT_GROUPS, EXPORT_GROUP_NAMES, type ExportEntry, type ExportGroup } from '#lib/exports.ts';
import { NotAvailable, exportFile, listExports } from '../../export.ts';
import { brandUrl } from '../../links.ts';
import { RenderBusy } from '../../render.ts';
import { sourcePath } from '../../intake/sources.ts';
import { visibleSources } from '../../public-view.ts';
import { exporterFor, slug, type ExportContext } from '../index.ts';

/**
 * `brand-kit.zip`: every export of the brand that can be had, in one file, in a folder per group
 * (`brand-data/`, `theme/`, `tokens/`, ...), with a README that says what each file is, how to
 * install the theme, and which exports are not in it and why.
 *
 * Each file is made the way its own address makes it (`exportFile`), inside this server, so
 * nothing goes out to the network. The brand's pictures go in `imagery/`, as whoever asks may see
 * them (`visibleSources`: the public gets what the public kit shows), so a designer has them in
 * one go. The zip leaves out itself, and a zip whose every file is in it
 * already (the logo pack beside its versions).
 */

export const KIT_ZIP = 'brand-kit.zip';

/** The folder of each group inside the zip. */
export const FOLDERS: Record<ExportGroup, string> = {
	data: 'brand-data',
	theme: 'theme',
	tokens: 'tokens',
	components: 'components',
	logo: 'logo',
	kit: 'guidelines',
	ai: 'for-ai-agents'
};

/** Files that are already compressed; storing them again costs time and saves nothing. */
const PACKED = /\.(zip|png|jpe?g|webp|gif|avif|woff2?|pdf|mp4|webm)$/i;

export type Packed = { file: string; group: ExportGroup; title: string; what: string; install?: string; size: number };
export type Picture = { file: string; alt: string; size: number };

/** At most this many pictures, and this many bytes of them, go into the zip; the rest stay online. */
const MAX_PICTURES = 60;
const MAX_PICTURE_BYTES = 80 * 1024 * 1024;
const PICTURE = /\.(png|jpe?g|webp|gif|avif|svg)$/i;

/** A file name inside `imagery/`: the source's id before the picture's own name, nothing that leaves the folder. */
const pictureName = (sourceId: string, file: string) => `${sourceId}-${file.split('/').pop()!.replace(/[^\w.-]+/g, '-')}`;

/** The brand's pictures as whoever asks may see them: uploaded and generated pictures, and those read out of its sources. */
export async function pictures(): Promise<{ files: Zippable; list: Picture[]; more: number }> {
	const files: Zippable = {};
	const list: Picture[] = [];
	let bytes = 0;
	let more = 0;
	for (const source of await visibleSources()) {
		if (source.status !== 'read') continue;
		const found = source.extract?.images?.length
			? source.extract.images.map((image) => ({ file: image.file, alt: image.alt ?? '' }))
			: source.kind === 'image' && source.file
				? [{ file: source.file.path, alt: source.name }]
				: [];
		for (const picture of found) {
			if (!picture.file || !PICTURE.test(picture.file)) continue;
			if (list.length >= MAX_PICTURES) {
				more++;
				continue;
			}
			let data: Uint8Array;
			try {
				data = new Uint8Array(await readFile(sourcePath(source.id, ...picture.file.split('/'))));
			} catch {
				continue;
			}
			if (bytes + data.byteLength > MAX_PICTURE_BYTES) {
				more++;
				continue;
			}
			bytes += data.byteLength;
			const name = pictureName(source.id, picture.file);
			files[`imagery/${name}`] = [data, { level: PACKED.test(name) ? 0 : 9 }];
			list.push({ file: name, alt: picture.alt, size: data.byteLength });
		}
	}
	return { files, list, more };
}
export type Left = { file: string; title: string; why: string };

/**
 * A zip of a family whose every other file is in the kit already (`logos.zip` beside the logo
 * versions): one exporter serves the zip and the files, and all of those files were taken.
 */
function bundled(file: string, entries: ExportEntry[], taken: Set<string>): boolean {
	if (!file.endsWith('.zip')) return false;
	const exporter = exporterFor(file);
	if (!exporter?.entries) return false;
	const members = entries.filter((entry) => entry.file !== file && exporterFor(entry.file) === exporter);
	return members.length > 0 && members.every((entry) => taken.has(entry.file));
}

/** Fetches every available export; says for each one left out why. */
export async function collect(context: ExportContext): Promise<{ packed: Packed[]; files: Zippable; left: Left[] }> {
	const entries = await listExports(context.draft, context.origin, context.fetch);
	const packed: Packed[] = [];
	const left: Left[] = [];
	const files: Zippable = {};
	const taken = new Set<string>();
	const seen = new Set<string>();
	for (const entry of entries) {
		if (entry.file === KIT_ZIP || seen.has(entry.file)) continue;
		seen.add(entry.file);
		if (entry.unavailable) {
			left.push({ file: entry.file, title: entry.title, why: entry.unavailable });
			continue;
		}
		let response: Response;
		try {
			response = await exportFile(entry.file, context.origin, context.fetch);
		} catch (e) {
			// Busy is not a reason to leave a file out of a zip that is then kept: the whole zip waits.
			if (e instanceof RenderBusy) throw e;
			// The error's own words can name a folder of the server; they go to the log, not into the zip.
			if (!(e instanceof NotAvailable)) console.error(`[kit zip] ${entry.file} could not be made:`, e);
			const why = e instanceof NotAvailable ? e.message : 'it could not be made on this server';
			left.push({ file: entry.file, title: entry.title, why });
			continue;
		}
		if (response.status === 503 && response.headers.has('retry-after')) throw new RenderBusy();
		if (!response.ok) {
			const text = (await response.text().catch(() => '')).trim();
			left.push({ file: entry.file, title: entry.title, why: text || `it could not be made (${response.status})` });
			continue;
		}
		const bytes = new Uint8Array(await response.arrayBuffer());
		files[`${FOLDERS[entry.group]}/${entry.file}`] = [bytes, { level: PACKED.test(entry.file) ? 0 : 9 }];
		taken.add(entry.file);
		packed.push({ file: entry.file, group: entry.group, title: entry.title, what: entry.what, install: entry.install, size: bytes.byteLength });
	}
	// A zip of files that are all in here already only doubles them.
	for (const item of [...packed]) {
		if (!bundled(item.file, entries, taken)) continue;
		delete files[`${FOLDERS[item.group]}/${item.file}`];
		packed.splice(packed.indexOf(item), 1);
		left.push({ file: item.file, title: item.title, why: `every file in it is in ${FOLDERS[item.group]}/ already` });
	}
	return { packed, files, left };
}

const size = (bytes: number) =>
	bytes < 1024 ? `${bytes} B` : bytes < 1024 * 1024 ? `${Math.round(bytes / 1024)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;

/** The README at the top of the zip. */
export function readme(context: ExportContext, packed: Packed[], left: Left[], asOf: string, shown: { list: Picture[]; more: number } = { list: [], more: 0 }): string {
	const { draft, origin } = context;
	const name = draft.name;
	const date = longDate(draft.published?.at ?? asOf);
	const has = (file: string) => packed.find((item) => item.file === file);
	const lines = [
		`# ${name} brand kit`,
		'',
		draft.published ? `Published ${date}.` : `As of ${date}. The brand is still a draft: some parts may change.`,
		'',
		`Everything ${name}'s brand can be taken away as, in one folder. The same files, always the`,
		`current version, are online at ${brandUrl(origin, '/kit/downloads')}.`,
		''
	];
	const start = [
		has('brand-guidelines.pdf') && `- \`${FOLDERS.kit}/brand-guidelines.pdf\`: the guidelines to read or print.`,
		has('brand-guidelines.md') && `- \`${FOLDERS.kit}/brand-guidelines.md\`: the same as text.`,
		has('logo.svg') && `- \`${FOLDERS.logo}/logo.svg\`: the logo, and every other version beside it.`,
		has('brand.json') && `- \`${FOLDERS.data}/brand.json\`: the whole brand as data.`
	].filter(Boolean) as string[];
	if (start.length) lines.push('## Start here', '', ...start, '');
	const theme = has('theme.json');
	if (theme)
		lines.push(
			'## Put the theme into a project',
			'',
			'In a project with shadcn/ui set up:',
			'',
			`    npx shadcn@latest add ${brandUrl(origin, '/brand/export/theme.json')}`,
			'',
			`Or paste \`${FOLDERS.theme}/theme.css\` into its globals.css; the file says how.`,
			''
		);
	lines.push('## What is in here', '');
	for (const group of EXPORT_GROUPS) {
		const items = packed.filter((item) => item.group === group);
		if (!items.length) continue;
		lines.push(`### ${EXPORT_GROUP_NAMES[group]} (\`${FOLDERS[group]}/\`)`, '');
		for (const item of items) lines.push(`- \`${item.file}\` (${size(item.size)}): ${item.what}`);
		lines.push('');
	}
	if (shown.list.length) {
		lines.push(`### Pictures (\`imagery/\`)`, '', `The brand's own pictures, as they are shown in the kit at ${brandUrl(origin, '/kit/imagery')}.`, '');
		for (const picture of shown.list) lines.push(`- \`${picture.file}\` (${size(picture.size)})${picture.alt ? `: ${picture.alt.replace(/\s+/g, ' ').trim()}` : ''}`);
		if (shown.more) lines.push(`- ${shown.more} more on the kit's Imagery page, left out here to keep the zip small.`);
		lines.push('');
	}
	if (left.length) {
		lines.push('## Not in here', '');
		for (const item of left) lines.push(`- \`${item.file}\`: ${item.why.replace(/\.$/, '')}.`);
		lines.push('');
	}
	return `${lines.join('\n').trim()}\n`;
}

/** The zip itself, and its file name. */
export async function brandKitZip(context: ExportContext, asOf = new Date().toISOString()): Promise<{ bytes: Uint8Array; filename: string }> {
	const { packed, files, left } = await collect(context);
	const shown = await pictures();
	const folder = `${slug(context.draft.name)}-brand-kit`;
	const named: Zippable = { [`${folder}/README.md`]: strToU8(readme(context, packed, left, asOf, shown)) };
	for (const [path, data] of Object.entries({ ...files, ...shown.files })) named[`${folder}/${path}`] = data;
	return { bytes: zipSync(named, { level: 9 }), filename: `${folder}.zip` };
}
