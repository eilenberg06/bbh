import { stat } from 'node:fs/promises';
import type { Draft } from '#lib/brand.ts';
import type { ExportEntry } from '#lib/exports.ts';
import { sourceFileUrl, type Source } from '#lib/intake.ts';
import { listExports } from '../../export.ts';
import { listSources, sourcePath } from '../../intake/sources.ts';
import { brandUrl } from '../../links.ts';
import { object, type Tool } from '../../tool.ts';
import { answer, brandFor, exportUrl, fetchExport, statusLine } from './design-system.ts';

/**
 * The brand's files for a coding agent: the logo in every version the exports make, and the
 * pictures, logos and films from the brand's own sources, each with a real address, what it is
 * for and the line of code that uses it. The agent uses these files as they are and never draws
 * a logo of its own.
 */

/** What a logo file is for and how a page uses it, by file name (the logo pack's names are a contract). */
const USES: [RegExp, string, (url: string, name: string) => string][] = [
	[/^logo\.svg$/, 'The logo, for light backgrounds.', (url, name) => `<img src="${url}" alt="${name}">`],
	[/^logo-on-light\.svg$/, 'The logo checked against the light page: for light backgrounds where logo.svg would lose a part.', (url, name) => `<img src="${url}" alt="${name}" class="dark:hidden">`],
	[/^logo-on-primary\.svg$/, 'The logo for a ground of the brand colour (bg-primary): a hero band, a button-coloured header.', (url, name) => `<div class="bg-primary"><img src="${url}" alt="${name}"></div>`],
	[/^logo-on-dark\.svg$/, 'The logo drawn to read on dark backgrounds and in dark mode.', (url, name) => `<img src="${url}" alt="${name}" class="hidden dark:block">`],
	[/^logo-mono-black\.svg$/, 'The logo in black only: one-colour print, light photos.', (url, name) => `<img src="${url}" alt="${name}">`],
	[/^logo-mono-white\.svg$/, 'The logo in white only: on dark photos and on the brand colour.', (url, name) => `<img src="${url}" alt="${name}">`],
	[/^logo\.png$/, 'The logo as a picture, 1024 px wide, where SVG cannot go (email, some documents).', (url, name) => `<img src="${url}" alt="${name}" width="200">`],
	[/^logo-animated\.svg$/, 'The logo with its approved animation (CSS inside the SVG; it plays in <img>).', (url, name) => `<img src="${url}" alt="${name}">`],
	[/^favicon\.svg$/, 'The browser tab icon.', (url) => `<link rel="icon" href="${url}" type="image/svg+xml">`],
	[/^favicon\.ico$/, 'The browser tab icon for old browsers.', (url) => `<link rel="icon" href="${url}" sizes="any">`],
	[/^favicon-32\.png$/, 'The browser tab icon as a 32 px picture.', (url) => `<link rel="icon" href="${url}" type="image/png" sizes="32x32">`],
	[/^apple-touch-icon\.png$/, 'The home-screen icon on iPhone and iPad (180 px).', (url) => `<link rel="apple-touch-icon" href="${url}">`],
	[/^icon-(192|512)\.png$/, 'An app icon for the web app manifest.', (url) => `{ "src": "${url}", "sizes": "${url.match(/icon-(\d+)/)?.[1]}x${url.match(/icon-(\d+)/)?.[1]}", "type": "image/png" }`],
	[/^avatar\.png$/, 'The profile picture for social accounts (800 px square).', (url, name) => `<img src="${url}" alt="${name}" class="rounded-full">`],
	[/^og-image\.png$/, 'The link preview picture (1200 by 630).', (url) => `<meta property="og:image" content="${url}">`],
	[/\.zip$/, 'Every logo file in one archive.', (url) => `curl -fsSL ${url} -o logos.zip`]
];

const useOf = (file: string) => USES.find(([pattern]) => pattern.test(file));

/** A file from the brand's sources: a picture, a logo found on its site, a film. */
type SourceAsset = { name: string; kind: 'picture' | 'logo' | 'video'; url: string; source: Source; path: string; note: string };

/** Every file of the sources worth building with, named `<source id>/<path>`. Exported for the tests. */
export function sourceAssets(sources: Source[], origin: string): SourceAsset[] {
	const out: SourceAsset[] = [];
	const add = (source: Source, path: string, kind: SourceAsset['kind'], note: string) => {
		const name = `${source.id}/${path}`;
		if (!out.some((asset) => asset.name === name))
			out.push({ name, kind, url: brandUrl(origin, sourceFileUrl(source.id, path)), source, path, note });
	};
	for (const source of sources) {
		const extract = source.extract;
		for (const logo of extract?.logos ?? [])
			add(source, logo.file, 'logo', [logo.kind !== 'unknown' ? logo.kind : '', logo.format, logo.width && logo.height ? `${logo.width}×${logo.height}` : '', logo.onDark ? 'for dark backgrounds' : ''].filter(Boolean).join(', '));
		for (const image of extract?.images ?? [])
			add(source, image.file, 'picture', [`${image.width}×${image.height}`, image.alt ? `"${image.alt}"` : '', image.where ?? ''].filter(Boolean).join(', '));
		for (const video of extract?.videos ?? [])
			add(source, video.file, 'video', [video.seconds ? `${Math.round(video.seconds)} s` : '', video.width && video.height ? `${video.width}×${video.height}` : '', video.poster ? `poster ${brandUrl(origin, sourceFileUrl(source.id, video.poster))}` : ''].filter(Boolean).join(', '));
		// The uploaded file itself, also when reading it found nothing to list.
		if (source.file && (source.kind === 'image' || source.kind === 'logo' || source.kind === 'video'))
			add(source, source.file.path, source.kind === 'image' ? 'picture' : source.kind, `uploaded as ${source.file.name}${source.status === 'failed' ? ', could not be read' : ''}`);
	}
	return out;
}

/** How many source files a list shows; the rest are counted. */
const LISTED = 24;

/** The list of assets. Exported for the tests. */
export function assetsText(draft: Draft, logos: ExportEntry[], found: SourceAsset[], origin: string): string {
	const ready = logos.filter((entry) => !entry.unavailable);
	const missing = logos.filter((entry) => entry.unavailable);
	const lines = [statusLine(draft), '', '## Logo'];
	if (ready.length) for (const entry of ready) lines.push(`- ${entry.file}: ${exportUrl(origin, entry.file)} — ${useOf(entry.file)?.[1] ?? entry.what}`);
	else lines.push(`No logo file yet. Set the name "${draft.name}" as text in font-heading where a logo goes, and tell the person the logo is still to come; never draw one.`);
	// Each version that cannot be had says why on its own line, so an agent does not reach for it.
	if (missing.length) lines.push('Not available yet:', ...missing.map((entry) => `- ${entry.file}: ${entry.unavailable!.replace(/\.$/, '')}.`));
	if (ready.some((entry) => entry.file === 'logo-on-dark.svg') && ready.some((entry) => entry.file === 'logo.svg'))
		lines.push('Light and dark: <img src="…/logo.svg" class="dark:hidden"> next to <img src="…/logo-on-dark.svg" class="hidden dark:block">.');
	lines.push('Save a file into the project with curl -fsSL <address> -o public/<file>, or get_asset for its details and the code that uses it.');

	const groups: [SourceAsset['kind'], string][] = [
		['logo', 'Logos found in the brand’s own material'],
		['picture', 'Pictures from the brand’s own material'],
		['video', 'Films']
	];
	for (const [kind, title] of groups) {
		const of = found.filter((asset) => asset.kind === kind);
		if (!of.length) continue;
		lines.push('', `## ${title}`);
		for (const asset of of.slice(0, LISTED)) lines.push(`- ${asset.name}: ${asset.url}${asset.note ? ` (${asset.note})` : ''}`);
		if (of.length > LISTED) lines.push(`… and ${of.length - LISTED} more.`);
	}
	if (!found.some((asset) => asset.kind === 'picture'))
		lines.push('', draft.chosen.imagery ? `No pictures of the brand's own here. If a page needs one, leave a marked placeholder in this style: ${draft.chosen.imagery.summary}` : 'No pictures of the brand’s own here; leave a marked placeholder where a page needs one.');
	return lines.join('\n');
}

/** Width and height of a PNG or an SVG, where the file says them. */
function dimensions(body: Buffer, file: string): string {
	if (body.length > 24 && body.readUInt32BE(0) === 0x89504e47) return `${body.readUInt32BE(16)}×${body.readUInt32BE(20)} px`;
	if (file.endsWith('.svg')) {
		const head = body.subarray(0, 4000).toString('utf8');
		const box = head.match(/viewBox="\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/);
		if (box) return `viewBox ${box[1]}×${box[2]}`;
	}
	return '';
}

/** Small SVGs come back whole, so they can go inline; larger ones only as an address. */
const INLINE_SVG = 6_000;

async function exportAsset(draft: Draft, entry: ExportEntry, origin: string): Promise<string> {
	const url = exportUrl(origin, entry.file);
	const lines = [statusLine(draft), `${entry.file}: ${useOf(entry.file)?.[1] ?? entry.what}`, `Address: ${url}`];
	if (entry.unavailable) return [...lines, `Not available yet: ${entry.unavailable}.`].join('\n');
	const got = await fetchExport(entry.file, origin);
	if (!('text' in got)) return [...lines, 'missing' in got ? 'This file is not made on this server.' : got.unavailable].join('\n');
	const size = dimensions(got.body, entry.file);
	lines.push(`${got.type.split(';')[0]}, ${Math.max(1, Math.round(got.bytes / 1024))} KB${size ? `, ${size}` : ''}.`);
	const use = useOf(entry.file);
	if (use) lines.push(`Use: ${use[2](url, draft.name)}`);
	if (entry.file.endsWith('.zip')) return lines.join('\n');
	lines.push(`Save into the project: curl -fsSL ${url} -o public/${entry.file.split('/').pop()}`);
	lines.push('Use the file as it is: never redraw, recolour, stretch or crowd it.');
	if (entry.file.endsWith('.svg') && got.text.length <= INLINE_SVG) lines.push('The SVG, to put inline where an <img> will not do:', '```svg', got.text.trim(), '```');
	return lines.join('\n');
}

async function sourceAsset(draft: Draft, asset: SourceAsset): Promise<string> {
	const lines = [statusLine(draft), `${asset.name}: a ${asset.kind} from the source "${asset.source.name}"${asset.note ? ` (${asset.note})` : ''}.`, `Address: ${asset.url}`];
	const size = await stat(sourcePath(asset.source.id, ...asset.path.split('/'))).then((s) => s.size).catch(() => undefined);
	if (size === undefined) lines.push('The file is listed but not on disk any more; read the source again or use another.');
	else lines.push(`${Math.max(1, Math.round(size / 1024))} KB.`);
	const file = asset.path.split('/').pop()!;
	const alt = asset.note.match(/"([^"]+)"/)?.[1] ?? '';
	lines.push(
		asset.kind === 'video' ? `Use: <video src="${asset.url}" muted playsinline controls></video>` : `Use: <img src="${asset.url}" alt="${alt}">`,
		`Save into the project: curl -fsSL ${asset.url} -o public/${file}`,
		asset.kind === 'logo' ? 'A logo found in the brand’s material; prefer the logo files of the brand’s own exports where there are any.' : 'It is the brand’s own; use it as it is, cropped at most.'
	);
	return lines.join('\n');
}

export const tools: Tool[] = [
	{
		name: 'list_assets',
		description:
			"List the brand's files to build with: the logo in every version this server makes (for light and dark backgrounds, on the brand colour, one colour, favicon, app icons, social picture, link preview), and the pictures, logos and films from the brand's own material, each with its address and what it is for. Call it when a page needs the logo, an icon or a picture. Use these files as they are; never draw or recolour a logo yourself. Next: get_asset for one file's details and the code that uses it.",
		input_schema: object({}),
		run: (_input, { origin }) =>
			answer(async () => {
				const draft = await brandFor(origin);
				const logos = (await listExports(draft, origin)).filter((entry) => entry.group === 'logo');
				return assetsText(draft, logos, sourceAssets(await listSources(), origin), origin);
			})
	},
	{
		name: 'get_asset',
		description:
			"One of the brand's files in detail: its address, type, size, what it is for, the line of HTML that uses it (img, favicon link, og:image), the command that saves it into the project, and for a small SVG the SVG itself to put inline. Call it with a name from list_assets.",
		input_schema: object({ name: { type: 'string', description: 'The file as list_assets names it, for example "logo.svg" or "<source id>/images/hero.jpg".' } }),
		run: ({ name }: { name: string }, { origin }) =>
			answer(async () => {
				const draft = await brandFor(origin);
				const wanted = name.trim().replace(/^.*\/brand\/export\//, '');
				const logos = (await listExports(draft, origin)).filter((entry) => entry.group === 'logo');
				const entry = logos.find((e) => e.file === wanted);
				if (entry) return exportAsset(draft, entry, origin);
				const found = sourceAssets(await listSources(), origin);
				const asset = found.find((a) => a.name === wanted || a.url === name.trim());
				if (asset) return sourceAsset(draft, asset);
				const names = [...logos.map((e) => e.file), ...found.slice(0, LISTED).map((a) => a.name)];
				return `There is no asset "${name}". There are: ${names.join(', ') || 'none yet'}.`;
			})
	}
];
