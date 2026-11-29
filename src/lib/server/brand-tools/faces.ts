import { existsSync } from 'node:fs';
import type { Draft, FontFace, FontFile, FontSystem } from '#lib/brand.ts';
import { sourceFileUrl } from '#lib/intake.ts';
import { characterOf, fallbackOf, traitsOf } from '../adopt/fonts/character.ts';
import { familyKey, googleFamily, nearestWeight } from '../adopt/fonts/google.ts';
import { cleanFamily } from '../adopt/fonts/read.ts';
import { updateDraft } from '../draft.ts';
import { extracts, sourcePath } from '../intake/sources.ts';
import { object, type Tool } from '../tool.ts';

/**
 * Setting the typefaces by name, as the person says, instead of picking one of the thirteen
 * presets: for a brand that already exists, whose headings are set in one face and its text in
 * another, when the reading took the wrong one for a role (it saw Diatype everywhere, the person
 * says the headlines are Tiempos). A face is taken from what the brand already has (the faces of
 * the decision and of the options read from the material, the fonts its sources carried as files)
 * or from Google Fonts by its family name. A face that cannot be loaded either way is refused,
 * with the families that can, so nothing is recorded that the kit could not show.
 */

const FORMATS: Record<string, string> = { woff2: 'woff2', woff: 'woff', ttf: 'truetype', otf: 'opentype' };
const formatOf = (file: string) => FORMATS[file.toLowerCase().match(/\.([a-z0-9]+)$/)?.[1] ?? ''];

type Role = 'heading' | 'body' | 'mono';

/** Every face the brand already has as a built face: the decision and the options on the table. */
function builtFaces(draft: Draft): FontFace[] {
	const systems: FontSystem[] = [draft.chosen.fonts, ...(draft.options.fonts ?? []).map((option) => option.value)].filter(
		(system): system is FontSystem => Boolean(system)
	);
	return systems.flatMap((system) => [system.heading, system.body, system.mono]);
}

/** The font files the sources carried for a family, as a face served from the source's folder. */
async function filesFace(family: string): Promise<FontFace | undefined> {
	const key = familyKey(family);
	const files: FontFile[] = [];
	const weights = new Set<number>();
	let name = '';
	for (const { source, extract } of await extracts())
		for (const font of extract.fonts ?? []) {
			if (!font.file || familyKey(cleanFamily(font.family)) !== key || !formatOf(font.file)) continue;
			if (!existsSync(sourcePath(source.id, ...font.file.split('/')))) continue;
			name ||= cleanFamily(font.family);
			const seen = font.weights.length ? font.weights : [400];
			for (const weight of seen) weights.add(weight);
			files.push({
				url: sourceFileUrl(source.id, font.file),
				weight: seen.length > 1 ? `${Math.min(...seen)} ${Math.max(...seen)}` : String(seen[0]),
				style: font.style === 'italic' || /italic|oblique/i.test(font.file) ? 'italic' : 'normal',
				format: formatOf(font.file)
			});
		}
	if (!files.length) return undefined;
	return { family: name, weights: [...weights].sort((a, b) => a - b), fallback: fallbackOf(traitsOf({ family: name })), source: 'files', files };
}

/** Everything the material holds by family, for the refusal: what could be named instead. */
async function knownFamilies(draft: Draft): Promise<string[]> {
	const names = new Set(builtFaces(draft).filter((face) => face.source !== 'system').map((face) => face.family));
	for (const { extract } of await extracts()) for (const font of extract.fonts ?? []) if (font.file && formatOf(font.file)) names.add(cleanFamily(font.family));
	return [...names].sort();
}

/** The face for a family, from the brand's own faces first, then from Google Fonts. */
async function faceFor(draft: Draft, family: string, role: Role, weights: number[] | undefined): Promise<{ face: FontFace; where: string }> {
	const wanted = cleanFamily(family);
	if (!wanted) throw new Error(`"${family}" is not a font family name.`);
	const key = familyKey(wanted);
	const own = builtFaces(draft).find((face) => familyKey(face.family) === key && face.source !== 'system') ?? (await filesFace(wanted));
	if (own) {
		const kept = weights?.length ? own.weights.filter((weight) => weights.includes(weight)) : own.weights;
		const where = own.source === 'files' ? "the brand's own font files" : 'Google Fonts';
		return { face: { ...own, weights: kept.length ? kept : own.weights }, where };
	}
	const google = googleFamily(wanted);
	if (google) {
		const base = role === 'heading' ? [600] : role === 'mono' ? [400, 500] : [400, 500, 600, 700];
		const chosen = new Set((weights?.length ? weights : base).map((weight) => nearestWeight(weight, google.weights)));
		return {
			face: { family: google.family, weights: [...chosen].sort((a, b) => a - b), fallback: fallbackOf(traitsOf({ family: google.family })), source: 'google' },
			where: 'Google Fonts'
		};
	}
	const known = await knownFamilies(draft);
	throw new Error(
		`"${wanted}" cannot be loaded: it is not on Google Fonts, and the brand's material carries no file of it.${known.length ? ` Faces the material holds: ${known.join(', ')}.` : ''} Ask the person for the font files (add_source with kind "font", or get_upload_link), or name a family from Google Fonts.`
	);
}

const FACE = (role: string) => ({ type: 'string', description: `The family that sets ${role}, as it is written ("Tiempos Headline", "DM Sans").` });

export const facesTools: Tool[] = [
	{
		name: 'set_fonts',
		description:
			"Record the brand's typefaces by name, as the person says them, instead of picking a preset: for a brand whose own faces were read wrongly (the headings are in one face, the text in another) or that sets a face the presets do not have. Each face comes from what the brand's material holds (its font files, or the faces read from its site) or from Google Fonts by its family name; one that cannot be loaded is refused with the faces that can. Faces left out stay as they are. Call it only with faces the person named or confirmed; for a choice between typefaces, propose_fonts puts three presets on the table instead. The decision is recorded as the person's.",
		input_schema: object(
			{
				heading: FACE('the headings'),
				body: FACE('the running text'),
				mono: FACE('code and figures'),
				heading_weights: { type: 'array', items: { type: 'integer' }, description: 'The weights headings are set in, if the person said (600). Otherwise those the face has.' }
			},
			['heading', 'body', 'mono', 'heading_weights']
		),
		run: async (input: { heading?: string; body?: string; mono?: string; heading_weights?: number[] }) => {
			const roles = (['heading', 'body', 'mono'] as const).filter((role) => typeof input[role] === 'string' && input[role]!.trim());
			if (!roles.length) throw new Error('Name at least one face: heading, body or mono.');
			return updateDraft(async (draft) => {
				if (draft.path !== 'existing')
					throw new Error('A brand from an idea takes its typefaces from the fixed set: get_presets, then propose_fonts. set_fonts is for a brand that already has faces of its own.');
				const current = draft.chosen.fonts;
				if (!current && !(roles.includes('heading') && roles.includes('body')))
					throw new Error('No typefaces are decided yet, so name at least the heading and the body face.');
				const faces: Partial<Record<Role, FontFace>> = {};
				const lines: string[] = [];
				for (const role of roles) {
					const { face, where } = await faceFor(draft, input[role]!, role, role === 'heading' ? input.heading_weights : undefined);
					faces[role] = face;
					lines.push(`${role}: ${face.family} (${where}, weights ${face.weights.join(', ')})`);
				}
				const heading = faces.heading ?? current!.heading;
				const body = faces.body ?? current!.body;
				const mono = faces.mono ?? current?.mono ?? { family: 'JetBrains Mono', weights: [400, 500], fallback: 'ui-monospace, monospace', source: 'google' as const };
				const system: FontSystem = {
					id: 'captured',
					character: characterOf(traitsOf(heading), Math.max(...heading.weights)),
					heading,
					body,
					mono,
					moods: current?.moods ?? [],
					note: current?.note ?? ''
				};
				draft.chosen.fonts = system;
				delete draft.options.fonts;
				draft.reasons = { ...draft.reasons, fonts: { title: `${heading.family} and ${body.family}`, reason: 'Named by the person.' } };
				draft.origins = { ...draft.origins, fonts: { from: 'person', sources: [], confidence: 1, note: `Set by the person: ${lines.join('; ')}.` } };
				draft.stale = draft.stale.filter((step) => step !== 'fonts');
				return { text: `Recorded the typefaces as the person named them: ${lines.join('; ')}.${roles.length < 3 ? ' The other faces stay as they were.' : ''}` };
			});
		}
	}
];
