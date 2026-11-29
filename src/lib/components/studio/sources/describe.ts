import { SOURCE_NAMES, sourceFileUrl, type Extract, type Source, type SourceStatus } from '#lib/intake.ts';

/**
 * The words and small decisions the collecting pieces share (the start page and the studio's
 * Collect panel): how a source's status is said, what an extract found in a line, which file of a
 * source can be shown as a picture. Nothing here touches the page, so it is tested on its own.
 */

/** A colour from outside, only if it really is a hex colour: it goes into an inline style. */
export function safeHex(hex: string | undefined): string | undefined {
	const value = hex?.trim().toLowerCase();
	return value && /^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/.test(value) ? value : undefined;
}

export function fileSize(bytes: number): string {
	if (!Number.isFinite(bytes) || bytes < 0) return '';
	if (bytes < 1000) return `${bytes} B`;
	if (bytes < 1e6) return `${Math.round(bytes / 1000)} KB`;
	return `${(bytes / 1e6).toFixed(bytes < 1e7 ? 1 : 0)} MB`;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export const STATUS_NAMES: Record<SourceStatus, string> = {
	queued: 'Waiting',
	reading: 'Reading',
	read: 'Read',
	failed: 'Failed'
};

/** What is happening to a source that is not read yet, in a line for the person. */
export function waitingLine(source: Source): string {
	if (source.status === 'queued') return 'Waiting to be read.';
	if (source.status !== 'reading') return '';
	if (source.kind === 'website')
		return 'Opening the site and its pages, measuring colours, type and shapes. This takes a minute or two.';
	if (source.kind === 'social') return 'Opening the profile and its latest posts.';
	if (source.kind === 'pdf') return 'Reading the pages, their type and colours.';
	if (source.kind === 'video') return 'Looking for a poster frame and the colours.';
	return 'Reading it now.';
}

/** The second line under a source's name: its kind, and where it is or how big. */
export function detailLine(source: Source): string {
	const parts: string[] = [SOURCE_NAMES[source.kind]];
	if (source.file) parts.push(fileSize(source.file.size));
	if (source.kind === 'text' && source.text) parts.push(plural(words(source.text), 'word'));
	if (source.guidelineUrl) parts.push('with guidelines');
	return parts.filter(Boolean).join(' · ');
}

const words = (text: string) => text.split(/\s+/).filter(Boolean).length;

/** What reading found, as short counts: "6 colours", "2 typefaces", ... in a fixed order. */
export function foundCounts(extract: Extract): string[] {
	const counts: string[] = [];
	if (extract.colors?.length) counts.push(plural(extract.colors.length, 'colour'));
	if (extract.fonts?.length) counts.push(plural(extract.fonts.length, 'typeface'));
	if (extract.logos?.length) counts.push(plural(extract.logos.length, 'logo'));
	if (extract.images?.length) counts.push(plural(extract.images.length, 'picture'));
	if (extract.videos?.length) counts.push(plural(extract.videos.length, 'video'));
	const copy = extract.copy ? extract.copy.headlines.length + extract.copy.body.length + extract.copy.buttons.length : 0;
	if (copy) counts.push(plural(copy, 'line') + ' of copy');
	if (extract.radii?.length) counts.push(plural(extract.radii.length, 'radius', 'radii'));
	if (extract.shadows?.length) counts.push(plural(extract.shadows.length, 'shadow'));
	if (extract.motion?.durations.length) counts.push(plural(extract.motion.durations.length, 'duration'));
	return counts;
}

/** The shape a source showed (radii, shadows, motion) as small labels. */
export function shapeLabels(extract: Extract): string[] {
	const labels: string[] = [];
	const radii = (extract.radii ?? []).filter(Number.isFinite).slice(0, 4);
	if (radii.length) labels.push(`Radius ${radii.map((r) => `${Math.round(r)} px`).join(', ')}`);
	if (extract.shadows?.length) labels.push(plural(extract.shadows.length, 'shadow'));
	const durations = (extract.motion?.durations ?? []).filter(Number.isFinite).slice(0, 3);
	if (durations.length) labels.push(`Motion ${durations.map((d) => `${Math.round(d)} ms`).join(', ')}`);
	return labels;
}

export type Tally = { total: number; queued: number; reading: number; read: number; failed: number };

export function tally(sources: Source[]): Tally {
	const counts: Tally = { total: sources.length, queued: 0, reading: 0, read: 0, failed: 0 };
	for (const source of sources) counts[source.status]++;
	return counts;
}

/** The list's heading line: "4 sources: 2 read, 1 being read, 1 failed". */
export function tallyLine(sources: Source[]): string {
	const t = tally(sources);
	if (!t.total) return 'Nothing collected yet.';
	const parts = [
		t.read && `${t.read} read`,
		t.reading + t.queued && `${t.reading + t.queued} being read`,
		t.failed && `${t.failed} failed`
	].filter(Boolean);
	return `${plural(t.total, 'source')}: ${parts.join(', ')}`;
}

/** Whether adopting makes sense now, and if not, why not. */
export function adoptReadiness(sources: Source[]): { ready: boolean; why: string } {
	const t = tally(sources);
	if (!t.total) return { ready: false, why: 'Add the brand’s material first.' };
	if (!t.read) {
		if (t.reading + t.queued) return { ready: false, why: 'Adopting can start as soon as one source is read.' };
		return { ready: false, why: 'No source could be read. Read one again or add another.' };
	}
	const waiting = t.reading + t.queued;
	if (waiting)
		return {
			ready: true,
			why: `${plural(waiting, 'source is', 'sources are')} still being read. Adopt now, or wait and get everything at once.`
		};
	return { ready: true, why: `${plural(t.read, 'source')} read and ready.` };
}

/** The uploaded file itself, if it can be shown as a picture while (or instead of) reading. */
export function filePreview(source: Source): string | undefined {
	if (!source.file) return undefined;
	if (source.kind !== 'image' && source.kind !== 'logo') return undefined;
	if (!/^image\//.test(source.file.type) && !/\.(svg|png|jpe?g|webp|gif|avif)$/i.test(source.file.path)) return undefined;
	return sourceFileUrl(source.id, source.file.path);
}

/** What `adopt_brand` answered, as the brand's name and one line per area. */
export function adoptionLines(text: string): { title: string; lines: { area: string; text: string }[] } {
	const [first = '', ...rest] = text.split('\n');
	const lines = rest.flatMap((line) => {
		const match = line.match(/^\s*-\s*([^:]+):\s*(.*)$/);
		return match ? [{ area: match[1].trim(), text: match[2].trim() }] : line.trim() ? [{ area: '', text: line.trim() }] : [];
	});
	return { title: first.replace(/:\s*$/, ''), lines };
}

/** Several addresses pasted at once (one per line, or separated by commas or spaces). */
export const splitAddresses = (text: string) =>
	[...new Set(text.split(/[\s,]+/).map((part) => part.trim()).filter(Boolean))];

/** A loose check before sending: something with a dot in its host, or localhost. The server checks properly. */
export function looksLikeAddress(text: string): boolean {
	const value = text.trim();
	if (!value || /\s/.test(value)) return false;
	try {
		const url = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`);
		return /^https?:$/.test(url.protocol) && (url.hostname.includes('.') || url.hostname === 'localhost');
	} catch {
		return false;
	}
}

/** How many sentences a text has, roughly, for the hint under the idea. */
export const sentences = (text: string) => text.split(/[.!?]+(?:\s|$)/).filter((part) => part.trim().length > 2).length;

/** Newest first: what was just added is what the person looks for. */
export const newestFirst = (sources: Source[]) => [...sources].sort((a, b) => b.addedAt.localeCompare(a.addedAt));

/**
 * Notes that say the reading fell short (a part could not be opened, the model could not read it,
 * a wall was in the way): they belong on the row as a line with what to do, not among the quiet notes.
 */
const SHORT = /could not|did not describe|^not read:|stopped|failed|behind a|login|consent|blocked/i;

/** The fewest pages of a website that count as a real reading; below it the row says so. */
const FEW_PAGES = 3;

/**
 * Where reading a source fell short, each in a line for the person: the notes that say so, and a
 * website of which only one or two pages were read (a redirect to another address, say). Empty
 * for a source that was read well, or is not read yet.
 */
export function readingTroubles(source: Source): string[] {
	if (source.status !== 'read' || !source.extract) return [];
	const troubles = (source.extract.notes ?? []).filter((note) => SHORT.test(note));
	const pages = source.kind === 'website' ? Number(source.extract.summary?.match(/(\d+) pages? read/)?.[1] ?? NaN) : NaN;
	if (pages < FEW_PAGES)
		troubles.unshift(
			`Only ${plural(pages, 'page')} of the site ${pages === 1 ? 'was' : 'were'} read. If the site moved to another address or language, add that address as a website too; otherwise read it again.`
		);
	return troubles;
}

/**
 * Which sources changed since the last look, by name, for the one line a screen reader hears:
 * "Leaflet.pdf read." or "2 sources read: a, b." Empty when nothing changed that is worth saying.
 */
export function changedLine(sources: Source[], before: Map<string, string>): string {
	const said = (status: SourceStatus) =>
		sources.filter((source) => before.has(source.id) && before.get(source.id) !== status && source.status === status).map((source) => source.name);
	const parts = (['read', 'failed'] as const).flatMap((status) => {
		const names = said(status);
		const word = status === 'read' ? 'read' : 'could not be read';
		if (!names.length) return [];
		return [names.length === 1 ? `${names[0]} ${word}.` : `${plural(names.length, 'source')} ${word}: ${names.slice(0, 3).join(', ')}${names.length > 3 ? ', …' : ''}.`];
	});
	return parts.join(' ');
}
