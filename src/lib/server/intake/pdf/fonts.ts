import type { SeenFont } from '#lib/intake.ts';

/**
 * The typefaces of a PDF. A PDF names each embedded font by its PostScript name
 * ("ABCDEF+DMSans9pt-Regular", "TimesNewRomanPSMT", "Fraunces-SemiBold"); this turns those into
 * families a person would recognise, counts how much text each sets and at what size, and decides
 * which is for headings and which for body text. Guidelines also name their faces in words
 * ("Headlines are set in Fraunces Semibold"), which matters when the PDF itself was set in
 * something else. Pure: no PDF library here, so it can be tested on its own.
 */

/** A run of text as the PDF sets it: the font's PostScript name, its size in points, how many letters. */
export type FontUse = { postscript: string; size: number; letters: number; monospace?: boolean };

export type FaceName = { family: string; weight?: number; italic: boolean };

const WEIGHTS: [RegExp, number][] = [
	[/^(hairline|thin)$/, 100],
	[/^(extra|ultra)light$/, 200],
	[/^light$/, 300],
	[/^(regular|book|roman|normal|plain|text)$/, 400],
	[/^medium$/, 500],
	[/^(semi|demi)bold$/, 600],
	[/^bold$/, 700],
	[/^(extra|ultra)bold$/, 800],
	[/^(black|heavy|ultra|extrablack|fat)$/, 900]
];

/** Words that say the style of a face, never part of its family. */
const STYLE_WORD = /^(hairline|thin|(extra|ultra)?light|regular|book|roman|normal|plain|medium|(semi|demi|extra|ultra)?bold|black|heavy|extrablack|italic|oblique|it|ital|slanted|condensed|cond|narrow|expanded|extended|wide)$/i;

const weightOfWord = (word: string): number | undefined => WEIGHTS.find(([pattern]) => pattern.test(word.toLowerCase()))?.[1];

/** "SemiBoldItalic" -> ["Semi", "Bold", "Italic"]; "DMSans" -> ["DM", "Sans"]; "Source Sans 3" stays apart. */
const camelWords = (text: string) =>
	text
		.replace(/([a-z])([A-Z])/g, '$1 $2')
		.replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
		.split(/[\s_]+/)
		.filter(Boolean);

/** Splits a style part ("SemiBoldItalic", "BoldIt") into its weight and whether it is italic. */
function readStyle(style: string): { weight?: number; italic: boolean } {
	const compact = style.toLowerCase().replace(/[\s_-]+/g, '');
	const italic = /(italic|oblique|ital|it$|slanted)/.test(compact);
	const bare = compact.replace(/(italic|oblique|ital|slanted)/g, '').replace(/it$/, '');
	const weight =
		weightOfWord(bare) ??
		(/(extra|ultra)bold/.test(bare) ? 800 : /(semi|demi)bold/.test(bare) ? 600 : /bold/.test(bare) ? 700 : undefined) ??
		(/(extra|ultra)light/.test(bare) ? 200 : /light/.test(bare) ? 300 : /medium/.test(bare) ? 500 : /black|heavy/.test(bare) ? 900 : /thin|hairline/.test(bare) ? 100 : undefined) ??
		(/regular|book|roman|normal/.test(bare) ? 400 : undefined);
	return { weight, italic };
}

/**
 * The family, weight and slant a PostScript font name stands for. The subset tag ("ABCDEF+") and
 * the optical size of a variable font ("9pt", "72pt", "Opsz") are dropped, "MT" and "PS" makers'
 * marks too, and the family is spaced the way it is written ("DMSans" -> "DM Sans").
 */
export function faceOfName(postscript: string): FaceName {
	let name = postscript.trim().replace(/^[A-Za-z0-9]{1,8}\+/, '');
	let style = '';
	const cut = name.search(/[-,]/);
	if (cut > 0) {
		style = name.slice(cut + 1);
		name = name.slice(0, cut);
	}
	name = name.replace(/(PSMT|PS|MT)$/, '').replace(/[-_]?(\d+(\.\d+)?pt|Opsz\d*|VF|Variable|Var)$/i, '');
	const words = camelWords(name);
	// A style written into the family part ("ArialBold", "HelveticaNeueLight") moves to the style.
	// "Roman" stays: in "TimesNewRoman" it is the family's own word.
	while (words.length > 1 && STYLE_WORD.test(words[words.length - 1]) && !/^roman$/i.test(words[words.length - 1])) style = `${words.pop()}${style}`;
	const family =
		words
			.join(' ')
			.replace(/\s+(\d+(\.\d+)?pt|Opsz|VF)$/i, '')
			// Families whose own name has a capital inside it.
			.replace(/\b(Deja Vu|Jet Brains|Open Dyslexic)\b/, (pair) => pair.replace(' ', ''))
			.trim() || postscript;
	return { family, ...readStyle(style) };
}

/** Faces a PDF uses when the right one was not there, or that come with every computer: worth less as a brand's choice. */
const STAND_IN = /^(liberation|dejavu|free ?(sans|serif|mono)|nimbus|arial|helvetica|times( new roman)?|courier( new)?|symbol|zapf ?dingbats|wingdings|tex gyre)/i;
export const isStandIn = (family: string) => STAND_IN.test(family);

const MONO = /mono|code|courier|consol|menlo|fixed/i;

/** The same family written two ways ("DM Sans", "DMSans", "dm-sans") is one family. */
export const familyKey = (family: string) => family.toLowerCase().replace(/[^a-z0-9]/g, '');

/** How much bigger than body text a run must be to count as a heading. */
const HEADING = 1.3;

/**
 * The fonts used, biggest share first: per family the weights seen, how many letters it sets
 * (as `where`), and its role. Body size is the size that sets most letters; a family that sets
 * most of its letters well above it is for headings. A stand-in face only keeps a role when no
 * real face has it.
 */
/** Fonts OCR tools use for their invisible text layer (Acrobat's "Hidden Horz OCR", Tesseract's "GlyphLessFont"). */
const OCR_LAYER = /hidden\s*(horz|vert)?\s*ocr|glyph-?less|\bocr-?[ab]?\b.*invisible|^ocr$/i;

export function fontsUsed(given: FontUse[]): SeenFont[] {
	// The invisible text a scanner's OCR lays over the page pictures is no typeface of the brand.
	const uses = given.filter((use) => !OCR_LAYER.test(use.postscript) && !OCR_LAYER.test(faceOfName(use.postscript).family));
	const total = uses.reduce((sum, use) => sum + use.letters, 0);
	if (!total) return [];
	const bySize = new Map<number, number>();
	for (const use of uses) bySize.set(Math.round(use.size * 2) / 2, (bySize.get(Math.round(use.size * 2) / 2) ?? 0) + use.letters);
	const body = [...bySize].sort((a, b) => b[1] - a[1])[0][0];
	type Tally = { family: string; weights: Set<number>; letters: number; heading: number; mono: boolean };
	const families = new Map<string, Tally>();
	for (const use of uses) {
		const face = faceOfName(use.postscript);
		const key = familyKey(face.family);
		const tally = families.get(key) ?? { family: face.family, weights: new Set<number>(), letters: 0, heading: 0, mono: false };
		tally.weights.add(face.weight ?? 400);
		tally.letters += use.letters;
		if (use.size >= body * HEADING) tally.heading += use.letters;
		tally.mono ||= Boolean(use.monospace) || MONO.test(face.family);
		families.set(key, tally);
	}
	const sorted = [...families.values()].sort((a, b) => b.letters - a.letters);
	const roleOf = (tally: Tally): SeenFont['role'] =>
		tally.mono ? 'mono' : tally.heading * 2 > tally.letters ? 'heading' : 'body';
	const realRoles = new Set(sorted.filter((tally) => !isStandIn(tally.family)).map(roleOf));
	return sorted.map((tally) => {
		const role = roleOf(tally);
		const share = tally.letters / total;
		const standIn = isStandIn(tally.family);
		const keepsRole = !standIn || !realRoles.has(role);
		return {
			family: tally.family,
			weights: [...tally.weights].sort((a, b) => a - b),
			where: `sets ${tally.letters} letters in the PDF (${Math.round(share * 100)}%)${role === 'heading' ? ', mostly large' : ''}${standIn ? '; a common system face, perhaps standing in for the intended one' : ''}`,
			...(keepsRole ? { role } : {})
		};
	});
}

/** A sentence that names a face: "set in X", "typeface: X", "X is our headline font". */
const NAMING = [
	/\b(?:set in|typefaces?(?: is| are|:)?|fonts?(?: is| are|:)|uses?(?: the)? (?:typeface|font))\s+((?:[A-Z][\w]*|\d+)(?:[ -](?:[A-Z][\w]*|\d+)){0,4})/g,
	/\b(?:[Hh]eadlines?|[Hh]eadings?|[Tt]itles?|[Bb]ody(?: text)?|[Tt]ext|[Cc]opy) (?:use|uses|are in|is in)\s+((?:[A-Z][\w]*|\d+)(?:[ -](?:[A-Z][\w]*|\d+)){0,4})/g,
	/\b((?:[A-Z][\w]*)(?: [A-Z][\w]*){0,3}) (?:is|as) (?:our|the) (?:primary |secondary |main |brand |display |headline |heading |body |text )*(?:typeface|font)\b/g
];

/** Capitalised words that start a naming phrase but are never a family. */
const NOT_A_FAMILY = /^(the|our|a|an|this|these|all|it|and|or|for|in|of|headlines?|headings?|text|body|interface|copy|titles?|typography)$/i;

/**
 * Typefaces a text names in words, with the weights it gives them and the role the sentence
 * suggests (headlines, body text). Only names written with capitals count, so ordinary words
 * after "set in" do not become fonts.
 */
export function fontsNamed(text: string): SeenFont[] {
	const found = new Map<string, SeenFont>();
	for (const sentence of text.split(/\n+/).flatMap((paragraph) => paragraph.replace(/\s+/g, ' ').split(/(?<=[.!?;])\s+/))) {
		for (const pattern of NAMING) {
			for (const match of sentence.matchAll(pattern)) {
				const words = match[1].split(/[ -]/);
				const weights: number[] = [];
				// "DM Sans Regular and Bold": the style words after the family are its weights.
				while (words.length > 1 && STYLE_WORD.test(words[words.length - 1])) {
					const weight = readStyle(words.pop()!).weight;
					if (weight) weights.push(weight);
				}
				const after = sentence.slice((match.index ?? 0) + match[0].length);
				const more = after.match(/^(?:\s*(?:,|and|or)?\s*(?:Thin|Light|Regular|Book|Medium|Semibold|SemiBold|Bold|Black|Heavy|Italic)\b)+/)?.[0] ?? '';
				for (const word of more.match(/[A-Za-z]+/g) ?? []) {
					const weight = readStyle(word).weight;
					if (weight && !/^(and|or)$/i.test(word)) weights.push(weight);
				}
				while (words.length && NOT_A_FAMILY.test(words[0])) words.shift();
				const family = words.join(' ').trim();
				if (!family || family.length < 3 || !/[a-z]/.test(family)) continue;
				const before = sentence.slice(0, match.index ?? 0) + match[0];
				const role: SeenFont['role'] = /mono|code/i.test(before)
					? 'mono'
					: /head|display|title/i.test(before)
						? 'heading'
						: /\b(text|body|copy|interface|paragraph)/i.test(before)
							? 'body'
							: undefined;
				const key = familyKey(family);
				const seen = found.get(key);
				const allWeights = [...new Set([...(seen?.weights ?? []), ...(weights.length ? weights : [])])].sort((a, b) => a - b);
				found.set(key, {
					family,
					weights: allWeights,
					where: `named in the text: "${sentence.trim().slice(0, 160)}"`,
					...((role ?? seen?.role) ? { role: role ?? seen?.role } : {})
				});
			}
		}
	}
	return [...found.values()];
}

/**
 * The fonts a PDF uses and the ones it names, as one list. A named face that is also used keeps
 * what was measured and says it is named too; a named face the PDF does not use is added after
 * the measured ones (the guideline may have been set in something else).
 */
export function mergeFonts(used: SeenFont[], named: SeenFont[]): SeenFont[] {
	const result = used.map((font) => ({ ...font }));
	for (const font of named) {
		const same = result.find((entry) => familyKey(entry.family) === familyKey(font.family));
		if (same) {
			same.where = `${same.where}; also ${font.where}`;
			same.weights = [...new Set([...same.weights, ...font.weights])].sort((a, b) => a - b);
			if (font.role && (!same.role || isStandIn(same.family))) same.role = font.role;
		} else {
			// The guideline names the face for this role, so a stand-in that the PDF happened to be set in gives it up.
			if (font.role) for (const entry of result) if (entry.role === font.role && isStandIn(entry.family)) delete entry.role;
			result.push({ ...font, weights: font.weights.length ? font.weights : [400] });
		}
	}
	return result;
}
