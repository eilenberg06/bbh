import type { Draft } from '#lib/brand.ts';
import { imagePrompt } from '#lib/components/kit/media/media.ts';
import type { Source } from '#lib/intake.ts';
import { describeError } from '../llm/errors.ts';
import { readSource } from '../intake/extract.ts';
import { addSource, getSource, patchSource, removeSource } from '../intake/sources.ts';
import { FORMATS, imageModel, imageModelAvailable, makePicture, type Format } from './gemini.ts';

/**
 * A brand that starts from an idea has no pictures. Once its imagery style is decided, an image
 * model makes a first few in that style; each becomes an image source marked `generated`, so
 * everything that shows, reads and exports the brand's pictures takes it as it is. Never for a
 * brand that already exists: its own photography must not end up next to generated pictures.
 */

export { FORMATS, imageModel, type Format } from './gemini.ts';

export const MAX_COUNT = 4;
export const DEFAULT_COUNT = 3;
export const DEFAULT_FORMAT: Format = '3:2';

/**
 * Added to every prompt, beside the "no text, logos" the style prompt already has. A tag or label
 * in a style still drew writing without the last sentence; a style of several scenes ("kids in
 * parks, gardens and backyards") came back as a 2 by 2 collage without the first.
 */
export const SAFE_LINE =
	'One single photograph, one moment, one frame: no collage, grid, split screen or panels. Show no real, recognisable person, and no product, logo or name of a real company or brand. Any tag, label or sign in the picture is blank: no writing at all.';

/**
 * Why this brand may not have pictures generated now, in one sentence for the person, or
 * `undefined` if it may. The order is what the person can do something about first.
 */
export function whyNot(draft: Draft | undefined, keySet = imageModelAvailable()): string | undefined {
	if (!draft) return 'No brand is started yet. Pictures are generated for a brand from an idea, once its imagery style is decided.';
	if (draft.path === 'existing')
		return `${draft.name} is a brand that already exists, so no pictures are generated for it: its own photography must not end up next to generated pictures. Ask the person for pictures the brand uses and add them with add_source or get_upload_link.`;
	if (!draft.chosen.imagery?.summary.trim())
		return 'The imagery style is not decided yet, and generated pictures follow it. Decide the imagery first (propose_imagery, then choose).';
	if (!keySet)
		return 'This server has no Gemini key (GEMINI_API_KEY), so it cannot generate pictures. Upload pictures instead: add_source, or get_upload_link for the person to drop them.';
	return undefined;
}

/** The first sentence of a text, without its full stop. */
function firstSentence(text: string | undefined): string {
	const one = (text ?? '').trim().replace(/\s+/g, ' ').split(/(?<=[.!?])\s/)[0] ?? '';
	return one.replace(/[.!?\s]+$/, '');
}

/** The first part of the audience: "Small trade businesses of one to ten people". */
function firstGroup(text: string | undefined): string {
	return firstSentence(text).split(/[;:]|\band\b/)[0]?.trim().replace(/[,\s]+$/, '') ?? '';
}

/** The first letter in lower case to run on in a sentence, unless the word is an initialism ("UK parents"). */
export const lower = (text: string) => (text && !/^\p{Lu}{2}/u.test(text) ? `${text[0].toLowerCase()}${text.slice(1)}` : text);

/**
 * Subjects for pictures, worked out from the brand without a model: what it offers, a close
 * detail of it, its people's day, and a quiet wide picture with room for a headline. The style
 * prompt that follows decides how each looks. A calling model that knows the brand writes better
 * ones; these are for when none is given.
 */
export function defaultSubjects(draft: Draft, count: number): string[] {
	const offer = firstSentence(draft.strategy.mission) || firstSentence(draft.idea) || draft.name;
	const audience = firstGroup(draft.strategy.audience);
	const subjects = [
		`What ${draft.name} is about, as one clear picture: ${offer}`,
		`A close detail of what ${draft.name} offers, filling most of the frame`,
		audience
			? `Something from the working day of ${lower(audience)}, the people ${draft.name} is for`
			: `What ${draft.name} offers, in the place it is used`,
		`A quiet, wide picture of what ${draft.name} offers, with plenty of empty room around it for a headline`
	];
	return subjects.slice(0, count);
}

/** The whole prompt for one picture: the subject, then the brand's own image prompt, then what never belongs. */
export function picturePrompt(draft: Draft, subject: string, format: Format): string {
	const style = imagePrompt(draft, format);
	if (!style) throw new Error('The imagery style is not decided yet.');
	const what = subject.trim().replace(/\s+/g, ' ').replace(/[.\s]+$/, '');
	return `A picture for the brand ${draft.name}. Subject: ${what}. The style: ${style} ${SAFE_LINE}`;
}

/** The format a stored prompt was made in ("Aspect ratio 3:2." from `imagePrompt`). */
export function formatOf(prompt: string): Format {
	const found = prompt.match(/Aspect ratio (\d+:\d+)\./)?.[1];
	return (FORMATS as readonly string[]).includes(found ?? '') ? (found as Format) : DEFAULT_FORMAT;
}

/** The subject inside a stored prompt, for names and captions. */
export const subjectOf = (prompt: string) => prompt.match(/Subject: (.*?)\. The style:/)?.[1] ?? 'Generated picture';

/** A short name for the source: the subject, cut at a word near 60 characters. */
export function pictureName(subject: string): string {
	// The first default subject leads with how to read it; the name is what it shows.
	const plain = subject.trim().replace(/\s+/g, ' ').replace(/[.\s]+$/, '').replace(/^What .+? is about, as one clear picture: /, '');
	const name = plain.length <= 64 ? plain : `${plain.slice(0, 60).replace(/\s+\S*$/, '')}…`;
	return name ? `${name[0].toUpperCase()}${name.slice(1)}` : 'Generated picture';
}

/** A file name from the subject: "close-detail-of-what-halde-offers.jpg". */
export function fileName(subject: string, extension: string): string {
	const slug = subject
		.toLowerCase()
		.normalize('NFKD')
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '')
		.slice(0, 48)
		.replace(/-+$/, '');
	return `${slug || 'picture'}.${extension}`;
}

/** What became of one picture: the source it is now, or why there is none. */
export type Made = { subject: string; prompt: string; source?: Source; error?: string };

/** Makes one picture and keeps it as a read image source. Never throws: a failure is in `error`. */
export async function makeOne(subject: string, prompt: string, format: Format, origin: string): Promise<Made> {
	try {
		const picture = await makePicture(prompt, format);
		const added = await addSource({
			kind: 'image',
			file: { name: fileName(subject, picture.extension), type: picture.type, bytes: picture.bytes }
		});
		await patchSource(added.id, { name: pictureName(subject), generated: { prompt, model: imageModel(), at: new Date().toISOString() } });
		await readSource(added.id, origin);
		return { subject, prompt, source: (await getSource(added.id)) ?? added };
	} catch (e) {
		return { subject, prompt, error: describeError(e) };
	}
}

/** Makes several pictures at once and waits for all of them. */
export async function generate(draft: Draft, subjects: string[], format: Format, origin: string): Promise<Made[]> {
	return Promise.all(subjects.map((subject) => makeOne(subject, picturePrompt(draft, subject, format), format, origin)));
}

/**
 * Makes a generated picture again, from the prompt it was made from and the change asked for.
 * The new one takes the old one's place only once it exists; if it fails, the old one stays.
 */
export async function redo(source: Source, change: string | undefined, origin: string): Promise<Made & { replaced?: string }> {
	if (!source.generated) throw new Error(`${source.name} was not generated, so it cannot be made again. Upload another picture instead and remove this one with remove_source.`);
	const subject = subjectOf(source.generated.prompt);
	const note = change?.trim().replace(/\s+/g, ' ').replace(/[.\s]+$/, '');
	// Changes add up: a second redo keeps what the first one asked for.
	const prompt = note ? `${source.generated.prompt} Change: ${note}.` : source.generated.prompt;
	const made = await makeOne(subject, prompt, formatOf(prompt), origin);
	if (!made.source) return made;
	await removeSource(source.id).catch(() => {});
	return { ...made, replaced: source.id };
}
