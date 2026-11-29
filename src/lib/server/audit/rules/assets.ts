import type { Alternative, Finding } from '#lib/audit.ts';
import { SOURCE_NAMES, type Source, type SourceKind } from '#lib/intake.ts';
import type { DecisionArea } from '#lib/brand.ts';
import type { AuditContext, Rule } from '../index.ts';

/**
 * What the person brought along, looked at as material: imagery that is described but has no
 * picture to show it, sources that could not be read or are still being read, videos without a
 * poster frame, and uploaded files no decision draws on. None of it blocks: the gate "Collect"
 * already waits for the reading, and a brand can be complete without pictures of its own.
 */

/** The decision an uploaded file of this kind is read into, if it is one area. */
const AREA_OF: Partial<Record<SourceKind, DecisionArea>> = { logo: 'logo', font: 'fonts', image: 'imagery', video: 'imagery' };

const UPLOADS: SourceKind[] = ['pdf', 'image', 'video', 'logo', 'font'];

const readAgain = (source: Source, label: string): Alternative => ({
	label,
	title: 'Read it again',
	note: 'Worth it if the cause was passing: a site that was down, a file that was still uploading.',
	action: { tool: 'read_source_again', input: { id: source.id } }
});

const remove = (source: Source, label: string, note: string): Alternative => ({
	label,
	title: 'Remove it',
	note,
	action: { tool: 'remove_source', input: { id: source.id } }
});

/** Everything that can show what the brand's pictures look like. */
function pictures({ sources, extracts, captured }: AuditContext): string[] {
	const found: string[] = [];
	for (const { source, extract } of extracts) {
		for (const image of extract.images ?? []) found.push(`${source.name}: ${image.file}`);
		for (const video of extract.videos ?? []) if (video.poster) found.push(`${source.name}: ${video.poster}`);
	}
	for (const source of sources)
		if ((source.kind === 'image' || source.kind === 'video') && source.status === 'read' && !found.some((where) => where.startsWith(`${source.name}:`)))
			found.push(source.name);
	for (const entry of captured?.assets.images ?? []) found.push(`${captured!.meta.url}: ${entry.value.src}`);
	return found;
}

/** Ids of every source a decision, or an option on the table, was read from. */
function usedSources({ draft }: AuditContext): Set<string> {
	const used = new Set<string>();
	for (const origin of Object.values(draft.origins ?? {})) for (const id of origin?.sources ?? []) used.add(id);
	for (const options of Object.values(draft.options)) for (const option of options ?? []) for (const id of option.origin?.sources ?? []) used.add(id);
	return used;
}

const kindName = (source: Source) => SOURCE_NAMES[source.kind].toLowerCase();

export const rules: Rule[] = [
	{
		id: 'imagery-pictures',
		area: 'assets',
		check(context) {
			const { draft } = context;
			const described = draft.chosen.imagery ?? draft.options.imagery?.[0]?.value;
			if (!described || pictures(context).length) return [];
			const adopted = draft.origins?.imagery?.from === 'captured' || draft.path === 'existing';
			// A brand from an idea may have its first pictures made in its decided style; a brand
			// that exists never is (its own photography must not sit next to generated pictures).
			const generate = !adopted && Boolean(draft.chosen.imagery);
			const alternatives: Alternative[] | undefined = generate
				? [
						{
							label: 'A',
							title: 'Generate three pictures in this style',
							note: 'An image model makes three first pictures from the decided imagery, the colours and the mood; keep them, redo one, or replace them with your own later.',
							action: { tool: 'generate_pictures', input: { count: 3 } }
						},
						{
							label: 'B',
							title: 'Upload pictures of your own',
							note: 'If the brand already has photographs or illustrations that fit the style.',
							action: { tool: 'get_upload_link', input: { kind: 'image' } }
						}
					]
				: undefined;
			return [
				{
					id: 'imagery-pictures',
					rule: 'imagery-pictures',
					area: 'assets',
					kind: 'missing',
					severity: adopted ? 'should' : 'nice',
					title: draft.chosen.imagery ? 'The imagery is decided, but there is no picture to show it' : 'The imagery is described, but there is no picture to show it',
					detail:
						`The imagery says "${described.summary}", and no source holds a photograph or an illustration of the brand. The kit can only describe it in words.` +
						(adopted ? ' For a brand that exists, its own pictures are the best evidence of what its imagery is.' : ''),
					fix: adopted
						? 'Ask the person for a few pictures the brand uses (website, campaigns, social posts) and add them with add_source, or hand them get_upload_link to drop the files.'
						: generate
							? 'Offer to generate a first few pictures in the decided style with generate_pictures, or add pictures the brand has with add_source. Until then the description stands on its own; accept this finding if that is fine.'
							: 'When the brand has its first pictures, add a few with add_source. Until then the description stands on its own; accept this finding if that is fine.',
				todo: adopted
					? 'Upload a few pictures the brand uses: from the website, campaigns or social posts.'
					: generate
						? 'Have three first pictures made in this style, or upload pictures of your own; or leave it at the description for now.'
						: 'Upload a few pictures once the brand has some; until then the description stands on its own.',
					...(alternatives && { alternatives })
				}
			];
		}
	},
	{
		id: 'source-failed',
		area: 'sources',
		check({ sources }) {
			return sources
				.filter((source) => source.status === 'failed')
				.map(
					(source): Finding => ({
						id: `source-failed:${source.id}`,
						rule: 'source-failed',
						area: 'sources',
						kind: 'wrong',
						severity: 'should',
						title: `${source.name} could not be read`,
						detail:
							`The ${kindName(source)} failed: ${source.error?.trim().replace(/\.+$/, '') || 'no reason was given'}. Nothing in it reaches the brand.` +
							(source.kind === 'logo' ? ' It is a logo file, so the brand may lose its own logo.' : ''),
						evidence: [source.url ?? source.file?.name ?? source.name],
						fix: `Try read_source_again; if it fails again, ask the person for the same material in another form (a PDF instead of a link, a PNG instead of a HEIC) and add it with add_source, or remove_source if it does not matter.`,
						todo: 'Try reading it again; if it fails again, upload the same thing in another form (a PDF instead of a link, a PNG instead of a HEIC), or remove it.',
						alternatives: [readAgain(source, 'A'), remove(source, 'B', 'If it does not matter for the brand, so the list stays clean.')]
					})
				);
		}
	},
	{
		id: 'source-unread',
		area: 'sources',
		check({ sources }) {
			return sources
				.filter((source) => source.status === 'queued' || source.status === 'reading')
				.map(
					(source): Finding => ({
						id: `source-unread:${source.id}`,
						rule: 'source-unread',
						area: 'sources',
						kind: 'unclear',
						severity: 'should',
						title: `${source.name} is ${source.status === 'queued' ? 'waiting to be read' : 'still being read'}`,
						detail: `What the ${kindName(source)} says is not known yet, so what was adopted so far may miss it. A website takes a minute or two, a file seconds.`,
						evidence: [source.url ?? source.file?.name ?? source.name],
						fix: 'Wait for it (list_sources shows the status), then call adopt_brand so it is taken into the brand.',
						todo: 'Wait until it is read; then take it into the brand.',
						alternatives: [remove(source, 'A', 'If it is not needed after all, so nothing waits for it.')]
					})
				);
		}
	},
	{
		id: 'video-poster',
		area: 'assets',
		check({ sources, extracts }) {
			const findings: Finding[] = [];
			for (const { source, extract } of extracts)
				for (const video of extract.videos ?? [])
					if (!video.poster)
						findings.push({
							id: `video-poster:${source.id}:${video.file}`,
							rule: 'video-poster',
							area: 'assets',
							kind: 'missing',
							severity: 'should',
							title: `A video in ${source.name} has no poster frame`,
							detail: `${video.file}${video.seconds ? `, ${Math.round(video.seconds)} s` : ''}: without a poster the kit shows an empty frame until it plays, and its colours are not known.`,
							evidence: [`${source.name}: ${video.file}`],
							fix: 'Ask the person for a still of the video (a screenshot of a good frame) and add it with add_source, or for the video as WebM, which the server can take a frame from, and read it again.',
							todo: 'Upload a still of the video (a screenshot of a good frame), or the video as WebM.',
							alternatives: source.kind === 'video' ? [readAgain(source, 'A')] : undefined
						});
			// A video file that was read but in which no video could be opened.
			for (const source of sources)
				if (source.kind === 'video' && source.status === 'read' && !source.extract?.videos?.length)
					findings.push({
						id: `video-poster:${source.id}`,
						rule: 'video-poster',
						area: 'assets',
						kind: 'missing',
						severity: 'should',
						title: `${source.name} has no poster frame`,
						detail: `The video could not be opened to take a frame from it${source.extract?.notes.length ? ` (${source.extract.notes.join(' ')})` : ''}, so the kit shows an empty frame until it plays.`,
						evidence: [source.file?.name ?? source.name],
						fix: 'Ask the person for a still of the video and add it with add_source, or for the video as WebM and add that instead.',
						todo: 'Upload a still of the video, or the video as WebM.',
						alternatives: [remove(source, 'A', 'If the video is not needed for the brand.')]
					});
			return findings;
		}
	},
	{
		id: 'upload-unused',
		area: 'assets',
		check(context) {
			const { draft, sources } = context;
			const used = usedSources(context);
			const nothingAdopted = used.size === 0;
			return sources
				// A picture made for the brand (generate_pictures) is the imagery at work, not material waiting to be adopted.
				.filter((source) => source.file && !source.generated && UPLOADS.includes(source.kind) && source.status === 'read' && !used.has(source.id))
				.map((source): Finding => {
					const area = AREA_OF[source.kind];
					const decided = area && (area === 'logo' ? draft.chosen.logo !== undefined : draft.chosen[area as Exclude<DecisionArea, 'strategy' | 'logo'>] !== undefined);
					const adopt: Alternative = decided
						? {
								label: 'A',
								title: `Read ${area} again from the material`,
								note: `Replaces the ${area} decision that stands with what the material says, this file included. Only if the person wants that.`,
								action: { tool: 'adopt_brand', input: { redo: [area] } }
							}
						: {
								label: 'A',
								title: 'Adopt the material',
								note: 'Takes what this file says into every decision that is still open.',
								action: { tool: 'adopt_brand', input: {} }
							};
					return {
						id: `upload-unused:${source.id}`,
						rule: 'upload-unused',
						area: 'assets',
						kind: 'unclear',
						severity: 'nice',
						title: `${source.name} is not used by any decision`,
						detail: nothingAdopted
							? `The ${kindName(source)} is read, but nothing has been adopted from the material yet.`
							: `The ${kindName(source)} is read, but no decision of the brand was taken from it${decided ? ` (the ${area} were decided from something else)` : ''}. Either it says something the brand does not reflect yet, or it does not belong.`,
						evidence: [source.file!.name],
						fix: nothingAdopted
							? 'Call adopt_brand to take the material into the brand.'
							: `Ask the person what the file is for: adopt_brand${decided ? ` with redo ["${area}"]` : ''} takes it in, remove_source drops it.`,
						todo: nothingAdopted ? 'Take what this file says into the brand, or remove it if it does not belong.' : 'Say what this file is for: read the brand again with it, or remove it if it does not belong.',
						alternatives: [adopt, remove(source, 'B', 'If it does not belong to the brand.')]
					};
				});
		}
	}
];
