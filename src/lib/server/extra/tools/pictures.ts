import { sourceFileUrl } from '#lib/intake.ts';
import { loadDraft } from '../../draft.ts';
import { requireSource } from '../../intake/sources.ts';
import { brandUrl } from '../../links.ts';
import {
	DEFAULT_COUNT,
	DEFAULT_FORMAT,
	FORMATS,
	MAX_COUNT,
	defaultSubjects,
	generate,
	imageModel,
	redo,
	whyNot,
	type Format,
	type Made
} from '../../pictures/index.ts';
import { object, type Tool } from '../../tool.ts';

/**
 * The tools for a fresh brand's first pictures: generate_pictures and redo_picture. Removing one
 * is the intake's remove_source. Each picture takes seconds, so several are made at once and the
 * call waits for all of them.
 */

/** One line per picture: where it is, or why it is not there. */
function lines(made: Made[], origin: string): string[] {
	return made.map((entry, i) =>
		entry.source
			? `${i + 1}. Made: ${entry.source.id}, "${entry.source.name}", ${brandUrl(origin, sourceFileUrl(entry.source.id, entry.source.file!.path))}${entry.source.extract ? ` (${entry.source.extract.summary})` : ''}`
			: `${i + 1}. Not made ("${entry.subject}"): ${entry.error}.`
	);
}

function formatOf(value: unknown): Format {
	if (value === undefined || value === null || value === '') return DEFAULT_FORMAT;
	if (!(FORMATS as readonly unknown[]).includes(value)) throw new Error(`format must be one of ${FORMATS.join(', ')}.`);
	return value as Format;
}

const NEXT =
	'Next: show the person the pictures (the addresses above, or /kit/imagery). For one they do not like, redo_picture with what to change; remove_source takes one away; pictures of their own go in with add_source or get_upload_link.';

export const tools: Tool[] = [
	{
		name: 'generate_pictures',
		description: `Make a brand's first pictures with an image model, in its decided imagery style, for a brand that starts from an idea and has no pictures yet. Only once the imagery is decided; never for a brand that already exists (its own photography must not sit next to generated pictures: ask for its pictures instead). Makes 1 to ${MAX_COUNT} pictures at once (default ${DEFAULT_COUNT}) and waits for all of them, about 15 seconds; each costs money, so do not make more than the person wants. Give subjects: one short line each on what a picture shows, in the person's words, or your own that fit the brand's idea and audience (the server's fallbacks are generic). The style, colours and mood come from the brand; no text, logos or real people. Each picture becomes an image source marked as generated, shown in the kit. Then show them to the person: they keep them, redo one with redo_picture, remove one with remove_source, or upload their own.`,
		input_schema: object(
			{
				count: { type: 'integer', minimum: 1, maximum: MAX_COUNT, description: `How many pictures (default ${DEFAULT_COUNT}). Ignored when subjects are given: one picture per subject.` },
				subjects: {
					type: 'array',
					items: { type: 'string' },
					minItems: 1,
					maxItems: MAX_COUNT,
					description: 'What each picture shows, one short line each, without style words (the style is added): "a worn hammer drill with its service tag". Best from the person, or worked out from the brand idea and audience.'
				},
				format: { type: 'string', enum: [...FORMATS], description: `The picture's shape (default ${DEFAULT_FORMAT}): 3:2 landscape, 1:1 square, 4:5 portrait for social posts, 16:9 wide, 9:16 a phone screen.` }
			},
			['count', 'subjects', 'format']
		),
		standalone: true,
		async run(input, { origin }) {
			const draft = await loadDraft();
			const refused = whyNot(draft);
			if (refused) throw new Error(refused);
			const format = formatOf(input.format);
			const given = Array.isArray(input.subjects) ? input.subjects.map((subject: unknown) => String(subject ?? '').trim()).filter(Boolean) : [];
			if (given.length > MAX_COUNT) throw new Error(`At most ${MAX_COUNT} pictures at once; ${given.length} subjects were given.`);
			const count = input.count === undefined ? DEFAULT_COUNT : Number(input.count);
			if (!given.length && (!Number.isInteger(count) || count < 1 || count > MAX_COUNT)) throw new Error(`count must be a whole number from 1 to ${MAX_COUNT}.`);
			const subjects = given.length ? given : defaultSubjects(draft!, count);
			const made = await generate(draft!, subjects, format, origin);
			const good = made.filter((entry) => entry.source).length;
			const head =
				good === made.length
					? `Made ${good} picture${good === 1 ? '' : 's'} in ${draft!.name}'s imagery style (${format}, ${imageModel()}):`
					: good
						? `Made ${good} of ${made.length} pictures (${format}, ${imageModel()}):`
						: `No picture could be made (${imageModel()}):`;
			return { text: [head, ...lines(made, origin), good ? NEXT : 'Next: tell the person why, in plain words. Upload pictures instead with add_source or get_upload_link, or try other subjects.'].join('\n'), isError: !good };
		}
	},
	{
		name: 'redo_picture',
		description:
			'Make one generated picture again, for a picture the person does not like: from the same subject and style, with the change they asked for in their words ("closer, and the tool more worn"). The new picture takes the old one\'s place once it is made; if it cannot be made, the old one stays. About 15 seconds, and it costs money like the first. Only for pictures made by generate_pictures; the brand\'s own pictures are never redone.',
		input_schema: object(
			{
				id: { type: 'string', description: 'The id of the generated picture\'s source, as generate_pictures or list_sources gave it (for example "image-1a2b3c4d").' },
				change: { type: 'string', description: 'What to change, in the person\'s words. Leave it out for simply another attempt.' }
			},
			['change']
		),
		standalone: true,
		async run(input, { origin }) {
			const draft = await loadDraft();
			const refused = whyNot(draft);
			if (refused) throw new Error(refused);
			const source = await requireSource(String(input.id ?? '').trim());
			const made = await redo(source, typeof input.change === 'string' ? input.change : undefined, origin);
			if (!made.source) return { text: `${source.name} was not made again: ${made.error}. The picture that was there stays.`, isError: true };
			return {
				text: [`Made again, in place of ${made.replaced}:`, ...lines([made], origin).map((line) => line.replace(/^1\. /, '')), NEXT].join('\n')
			};
		}
	}
];
