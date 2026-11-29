import { formatHex, parse } from 'culori';
import type { Draft } from '#lib/brand.ts';
import { sourceFileUrl, type Source, type SourceKind } from '#lib/intake.ts';

/**
 * What the kit's Imagery page is made of, worked out from the brand and its sources: the brand's
 * own pictures and films as one list, and the words a person hands to an image model or a
 * photographer. Plain functions, so they can be tested without a page.
 */

/** One picture or film of the brand, from one of its sources. */
export type MediaItem = {
	/** Unique on the page: the source and the file. */
	key: string;
	kind: 'image' | 'video';
	/** Where the browser loads it from (`/sources/<id>/<file>`). */
	src: string;
	/** A still for a film, if the reading made one. */
	poster?: string;
	/** A smaller copy of a picture for lists, if the reading made one (`SeenImage.preview`). Never an item of its own. */
	preview?: string;
	/** The file name a download is saved under. */
	download: string;
	/** What to call it: its alt text, the uploaded name, or the file name. */
	title: string;
	/** Where it was found inside the source (a page address, "hero"), if the reading said. */
	where?: string;
	alt: string;
	width?: number;
	height?: number;
	seconds?: number;
	sourceId: string;
	sourceName: string;
	sourceKind: SourceKind;
	/** True for a file the person uploaded themselves, not one found inside a website or PDF. */
	uploaded: boolean;
	/** True for a picture an image model made in the brand's style (`Source.generated`), not one of the brand's own. */
	generated?: boolean;
};

const IMAGE = /\.(png|jpe?g|webp|gif|avif|svg)$/i;
const VIDEO = /\.(mp4|m4v|mov|webm)$/i;

const baseName = (file: string) => file.split('/').pop() || file;

/** A file name without its folder and extension, with separators as spaces: "hero-loaf_2.jpg" is "hero loaf 2". */
export function readableName(file: string): string {
	const name = baseName(file).replace(/\.[a-z0-9]+$/i, '').replace(/[-_.]+/g, ' ').trim();
	return name || baseName(file);
}

/**
 * Every picture and film the sources hold, the person's own uploads first, then what was found
 * inside websites, PDFs and profiles, each source in the order it was added. A file listed twice
 * (an uploaded picture that its reading lists again) appears once. Logos are left out: they have
 * a page of their own.
 */
export function mediaOf(sources: Source[]): MediaItem[] {
	const items = new Map<string, MediaItem>();
	const ordered = [...sources].sort((a, b) => Number(isUpload(b)) - Number(isUpload(a)));
	for (const source of ordered) {
		const add = (item: Omit<MediaItem, 'key' | 'sourceId' | 'sourceName' | 'sourceKind' | 'src' | 'download'> & { file: string; name?: string }) => {
			const key = `${source.id}/${item.file}`;
			const before = items.get(key);
			const { file, name, ...rest } = item;
			const next: MediaItem = {
				key,
				src: sourceFileUrl(source.id, file),
				download: name ?? baseName(file),
				sourceId: source.id,
				sourceName: source.name,
				sourceKind: source.kind,
				...(source.generated && { generated: true }),
				...rest
			};
			// The second mention of a file fills in what the first did not know (size, poster), and
			// keeps the name the person gave it.
			items.set(key, before ? { ...next, ...definedOf(before) } : next);
		};

		const upload = source.file;
		if (upload && (source.kind === 'image' || source.kind === 'video')) {
			add({
				file: upload.path,
				name: upload.name,
				kind: source.kind,
				// A generated picture is named after its subject; its file name is only a slug of it.
				title: source.generated ? source.name : readableName(upload.name),
				alt: source.generated ? source.name : readableName(upload.name),
				uploaded: !source.generated
			});
		}
		const extract = source.status === 'read' ? source.extract : undefined;
		// A preview is a copy of another picture, so it is never shown as a picture of its own.
		const previews = new Set((extract?.images ?? []).flatMap((image) => (image?.preview ? [image.preview] : [])));
		for (const image of extract?.images ?? []) {
			if (!image?.file || !IMAGE.test(image.file) || previews.has(image.file)) continue;
			add({
				file: image.file,
				kind: 'image',
				preview: image.preview ? sourceFileUrl(source.id, image.preview) : undefined,
				title: image.alt?.trim() || readableName(image.file),
				alt: image.alt?.trim() || readableName(image.file),
				// The image reader calls every file it was given "uploaded", which a generated picture was not.
				where: source.generated ? undefined : image.where,
				width: positive(image.width),
				height: positive(image.height),
				uploaded: upload?.path === image.file
			});
		}
		for (const video of extract?.videos ?? []) {
			if (!video?.file || !VIDEO.test(video.file)) continue;
			add({
				file: video.file,
				kind: 'video',
				title: readableName(video.file),
				alt: readableName(video.file),
				poster: video.poster ? sourceFileUrl(source.id, video.poster) : undefined,
				width: positive(video.width),
				height: positive(video.height),
				seconds: positive(video.seconds),
				uploaded: upload?.path === video.file
			});
		}
	}
	return [...items.values()];
}

const isUpload = (source: Source) => Boolean(source.file) && (source.kind === 'image' || source.kind === 'video');

const positive = (value: number | undefined) => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : undefined);

/** The fields of an item that are set, so merging two mentions never overwrites a value with nothing. */
function definedOf(item: MediaItem): Partial<MediaItem> {
	return Object.fromEntries(Object.entries(item).filter(([, value]) => value !== undefined)) as Partial<MediaItem>;
}

/** "1920 × 1080", "0:42", or both, for a caption. Empty when nothing is known. */
export function sizeOf(item: Pick<MediaItem, 'width' | 'height' | 'seconds'>): string {
	const parts: string[] = [];
	if (item.width && item.height) parts.push(`${Math.round(item.width)} × ${Math.round(item.height)}`);
	if (item.seconds) {
		const total = Math.round(item.seconds);
		parts.push(`${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`);
	}
	return parts.join(' · ');
}

/** A CSS colour as `#RRGGBB`, or undefined if it cannot be read. */
export function hexOf(color: string | undefined): string | undefined {
	if (!color) return undefined;
	const parsed = parse(color);
	return parsed ? formatHex(parsed)?.toUpperCase() : undefined;
}

/** The colours pictures should sit in: the brand colour, the ground and the text colour, as hex. */
export function pictureColors(draft: Draft): { accent: string; ground: string; ink: string } | undefined {
	const palette = draft.chosen.colors;
	if (!palette) return undefined;
	const accent = hexOf(palette.light.primary);
	const ground = hexOf(palette.light.background);
	const ink = hexOf(palette.light.foreground);
	return accent && ground && ink ? { accent, ground, ink } : undefined;
}

const sentence = (text: string) => {
	const trimmed = text.trim().replace(/\s+/g, ' ');
	if (!trimmed) return '';
	return /[.!?]$/.test(trimmed) ? trimmed : `${trimmed}.`;
};

/** Each word once (a model may list a trait twice), in the order given. */
const once = (words: string[]) => {
	const seen = new Set<string>();
	return words
		.map((word) => word.trim())
		.filter((word) => word && !seen.has(word.toLowerCase()) && seen.add(word.toLowerCase()));
};

const listOf = (words: string[]) => {
	const clean = once(words);
	if (clean.length <= 1) return clean.join('');
	return `${clean.slice(0, -1).join(', ')} and ${clean.at(-1)}`;
};

/**
 * True if the imagery style names the ground its pictures sit on ("on a warm-grey ground", "against
 * black"). Then the style's own ground stands, and the interface's background colour is not given
 * to the image model as a second, competing one.
 */
export const ownGround = (imagery: { summary: string; attributes: string[] }) =>
	/\b(ground|backdrop|background|against|hintergrund|untergrund)\b/i.test(`${imagery.summary} ${imagery.attributes.join(' ')}`);

export const ASPECTS = ['1:1', '4:5', '3:2', '16:9', '9:16'] as const;
export type Aspect = (typeof ASPECTS)[number];

/**
 * A prompt for an image model, in plain sentences that any model reads the same: the style, its
 * attributes, the brand's colours, the mood, and what never belongs in the picture. Undefined
 * while the imagery is not decided: a prompt made from nothing would be invented.
 */
export function imagePrompt(draft: Draft, aspect?: Aspect): string | undefined {
	const imagery = draft.chosen.imagery;
	if (!imagery?.summary.trim()) return undefined;
	const lines = [sentence(imagery.summary)];
	if (imagery.attributes.length) lines.push(sentence(`Make sure of: ${listOf(imagery.attributes)}`));
	const colors = pictureColors(draft);
	if (colors)
		lines.push(
			ownGround(imagery)
				? `Keep the colours close to the brand: darks near ${colors.ink}, and ${colors.accent} as the one accent colour, used sparingly.`
				: `Keep the colours close to the brand: grounds near ${colors.ground}, darks near ${colors.ink}, and ${colors.accent} as the one accent colour, used sparingly.`
		);
	const mood = draft.strategy.personality?.filter((word) => word.trim()) ?? [];
	if (mood.length) lines.push(sentence(`The mood is ${listOf(mood)}`));
	lines.push('No text, lettering, logos or watermarks in the picture.');
	if (aspect) lines.push(`Aspect ratio ${aspect}.`);
	return lines.join(' ');
}

export type BriefPart = { title: string; lines: string[]; list?: boolean };

/**
 * A brief for a photographer or illustrator: who the brand is for, the style, what every picture
 * has, the colours, and what to deliver. Only from what the brand has decided; a part with
 * nothing to say is left out.
 */
export function photoBrief(draft: Draft): BriefPart[] | undefined {
	const imagery = draft.chosen.imagery;
	if (!imagery?.summary.trim()) return undefined;
	const parts: BriefPart[] = [];
	const about = [draft.strategy.purpose, draft.strategy.mission].map((text) => sentence(text ?? '')).filter(Boolean);
	if (!about.length && draft.idea.trim()) about.push(sentence(draft.idea));
	if (draft.strategy.audience?.trim()) about.push(sentence(`Who the pictures are for: ${draft.strategy.audience.trim()}`));
	if (about.length) parts.push({ title: `About ${draft.name}`, lines: about });
	parts.push({ title: 'The style', lines: [sentence(imagery.summary)] });
	if (imagery.attributes.length) parts.push({ title: 'Every picture has', lines: once(imagery.attributes), list: true });
	const colors = pictureColors(draft);
	if (colors)
		parts.push({
			title: 'Colour',
			lines: [
				// A style that names its own ground ("on a warm-grey ground") keeps it; the interface's page colour is not a second one.
				`${ownGround(imagery) ? `Darks near ${colors.ink}.` : `Grounds and surfaces near ${colors.ground}, darks near ${colors.ink}.`} ${colors.accent} is the brand colour: let it appear once at most, in the subject or a prop, never as a coloured light or filter.`
			]
		});
	const mood = draft.strategy.personality?.filter((word) => word.trim()) ?? [];
	const values = draft.chosen.values?.map((value) => value.value) ?? [];
	const feeling: string[] = [];
	if (mood.length) feeling.push(sentence(`The pictures should feel ${listOf(mood)}`));
	if (values.length) feeling.push(sentence(`The brand stands for ${listOf(values)}`));
	if (feeling.length) parts.push({ title: 'Feeling', lines: feeling });
	parts.push({
		title: 'Deliver',
		list: true,
		lines: [
			'Full-resolution files, at least 3000 px on the long side, in colour',
			'Each subject in landscape and in portrait, with room around it for a headline',
			'No text, signs, logos or watermarks in the frame: the logo is set in layout'
		]
	});
	return parts;
}

/** The brief as plain text, to paste into an email or a document. */
export function briefText(name: string, parts: BriefPart[]): string {
	const body = parts.map((part) => [part.title, ...part.lines.map((line) => (part.list ? `- ${line}` : line))].join('\n'));
	return [`Picture brief: ${name}`, ...body].join('\n\n');
}
