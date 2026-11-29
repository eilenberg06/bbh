import type { Area } from '#lib/audit.ts';
import { STRATEGY_FIELDS, type Competitor, type Draft, type OptionStep } from '#lib/brand.ts';
import { SECTIONS, readStrategyNote, type Basis, type Field } from '#lib/components/studio/foundation/foundation.ts';
import { stepId, type GuideLocal, type GuideStep } from '#lib/guide.ts';
import { PRESETS } from '#lib/presets.ts';
import { VIEW_NAMES } from '#lib/studio.ts';

/**
 * The small decisions of the guided route's pages that need no page to be made: which piece of the
 * brand at work shows an option whole, the trail of screens for "Back", what the page remembers in
 * the browser, and what each screen is called in the tab. Pure, so they are tested on their own.
 */

/** The names of the kit's application pieces the guide draws (`kit/applications/applications.ts`). */
export type PieceName = 'landing' | 'app-screen' | 'post';

/**
 * The piece that shows a step's option as a whole page: type and colour read best on a landing
 * page, corners, surfaces and motion on an app screen full of controls, words and pictures on a post.
 */
export function pieceFor(step: OptionStep): PieceName {
	if (step === 'fonts' || step === 'colors') return 'landing';
	if (step === 'voice' || step === 'imagery') return 'post';
	return 'app-screen';
}

/**
 * The trail "Back" walks: the ids of the screens shown, oldest first, each once at its latest
 * place. A wait is no screen to go back to, and showing the same screen again adds nothing.
 */
export function visit(trail: string[], id: string): string[] {
	if (id.startsWith('wait:') || trail.at(-1) === id) return trail;
	return [...trail.filter((entry) => entry !== id), id];
}

/**
 * What the page keeps between reloads: `GuideLocal` without what is running, and the person's place:
 * the trail for "Back" and the id of the earlier screen being looked at (`at`), each only when there is one.
 */
export type Kept = Required<Pick<GuideLocal, 'later' | 'seen'>> & Pick<GuideLocal, 'way'> & { trail?: string[]; at?: string };

export const NOTHING_KEPT: Kept = { later: [], seen: [] };

/** Where it is kept in `sessionStorage`, per brand. */
export const keptKey = (slug: string | undefined) => `guide:${slug ?? ''}`;

const strings = (value: unknown): string[] => (Array.isArray(value) ? [...new Set(value.filter((entry): entry is string => typeof entry === 'string'))] : []);

/** Reads what was kept. Anything that is not in the expected shape counts as nothing. */
export function parseKept(raw: string | null | undefined): Kept {
	if (!raw) return { ...NOTHING_KEPT };
	try {
		const value = JSON.parse(raw) as Record<string, unknown> | null;
		if (!value || typeof value !== 'object') return { ...NOTHING_KEPT };
		const way = value.way === 'brand' || value.way === 'idea' ? value.way : undefined;
		const trail = strings(value.trail).filter((id) => !id.startsWith('wait:'));
		const at = typeof value.at === 'string' && trail.includes(value.at) ? value.at : undefined;
		return { ...(way ? { way } : {}), later: strings(value.later), seen: strings(value.seen), ...(trail.length ? { trail } : {}), ...(at ? { at } : {}) };
	} catch {
		return { ...NOTHING_KEPT };
	}
}

/** A screen's name for the tab and for the trail. */
export function screenTitle(step: GuideStep): string {
	switch (step.kind) {
		case 'way':
			return 'A brand or an idea';
		case 'ask-text':
		case 'pick-words':
			return step.id === 'idea' ? 'The idea' : `${step.id.slice('strategy:'.length).replace(/^./, (letter) => letter.toUpperCase())}`;
		case 'pick-many':
			return VIEW_NAMES.values;
		case 'propose':
		case 'pick-one':
			return VIEW_NAMES[step.step];
		case 'add-source':
			return 'The material';
		case 'wait':
			return step.what === 'reading' ? 'Reading' : step.what === 'adopting' ? 'Adopting' : step.what === 'drawing' ? 'Drawing' : 'Writing';
		case 'adopt':
			return 'Adopt the brand';
		case 'show-read':
			return 'What was read';
		case 'confirm-reading':
			return 'A reading to confirm';
		case 'finding':
			return 'Something to settle';
		case 'logo':
			return VIEW_NAMES.logo;
		case 'sign-off':
			return 'Sign-off';
		case 'done':
			return 'Signed off';
	}
}

/** Each option step as the question the person answers. */
export const STEP_QUESTIONS: Record<OptionStep, { title: string; why: string }> = {
	fonts: { title: 'Which typefaces fit the brand?', why: 'The faces for headings, text and code.' },
	colors: { title: 'Which colours are the brand’s?', why: 'The brand colour and every colour of the interface, in light and dark.' },
	roundness: { title: 'How round are its corners?', why: 'Buttons, cards and fields all follow this.' },
	surface: { title: 'How do its surfaces stand off the page?', why: 'By lines, by shadows or by bold outlines.' },
	motion: { title: 'How does it move?', why: 'How long things take, and how they ease.' },
	voice: { title: 'How does it sound?', why: 'The way the brand writes, everywhere.' },
	imagery: { title: 'What do its pictures look like?', why: 'The style of its photographs and illustrations.' }
};

/** What keys a screen on the page: the same work in another form (asking, then picking) is another screen. */
export const screenKey = (step: GuideStep) => `${step.kind}:${stepId(step)}`;

// ---------------------------------------------------------------- a reading to confirm

/** What a reading of each area is, after "Is this …" or "Are these …". */
const READING: Partial<Record<Area, { verb: 'Is' | 'Are'; thing: string }>> = {
	values: { verb: 'Are', thing: 'values' },
	fonts: { verb: 'Are', thing: 'typefaces' },
	colors: { verb: 'Are', thing: 'colours' },
	roundness: { verb: 'Are', thing: 'corners' },
	surface: { verb: 'Are', thing: 'surfaces' },
	motion: { verb: 'Is', thing: 'motion' },
	imagery: { verb: 'Is', thing: 'imagery' },
	logo: { verb: 'Is', thing: 'logo' }
};

/** A name in the possessive: "Halde's", "Lumen & Rye's", "Atlas'". */
export const possessive = (name: string) => {
	const plain = name.trim() || 'the brand';
	return /s$/i.test(plain) ? `${plain}’` : `${plain}’s`;
};

/** The question a reading the audit is unsure of puts to the person, as a short heading. */
export function readingQuestion(area: Area, name: string): string {
	const brand = name.trim() || 'the brand';
	if (area === 'strategy') return `Is this what ${brand} says about itself?`;
	if (area === 'voice') return `Is this how ${brand} sounds?`;
	const what = READING[area];
	if (!what) return `Is this right for ${brand}?`;
	return `${what.verb} ${what.verb === 'Is' ? 'this' : 'these'} ${possessive(brand)} ${what.thing}?`;
}

/**
 * The small note under a reading, after the thing itself: where it was read, and that it was not
 * said plainly (for the strategy: that some of it was read between the lines). No numbers.
 * `where` is "from lumenandrye.example and About us", as `fromSources` writes it.
 */
export function readingWhy(area: Area, where = '', between = false): string {
	const from = where.trim() || 'from your material';
	if (area === 'strategy') return between ? `Read ${from}; some of it between the lines.` : `Read ${from}, but not all of it said plainly.`;
	return `Read ${from}, but not said plainly there.`;
}

/** One section of the strategy as the reading shows it. `basis` is undefined where the note does not say. */
export type StrategyRow = { field: Field; label: string; words: string; basis?: Basis };

const wordsOf = (value: unknown): string => {
	if (typeof value === 'string') return value.trim();
	if (!Array.isArray(value)) return '';
	return value
		.map((entry) => (typeof entry === 'string' ? entry : (entry as Competitor)?.name ?? ''))
		.map((entry) => entry.trim())
		.filter(Boolean)
		.join(', ');
};

/**
 * The strategy as it was read, for the reading's "Yes" tile: each filled section in the brand's
 * own words, those the material states first, then those read between the lines; and the names of
 * the sections nothing answered, which the guide asks next.
 */
export function strategyRows(draft: Pick<Draft, 'strategy' | 'origins'>): { rows: StrategyRow[]; missing: string[] } {
	const reading = readStrategyNote(draft.origins?.strategy?.note);
	const rank = (basis?: Basis) => (basis === 'stated' ? 0 : basis === 'implied' ? 1 : 2);
	const rows = STRATEGY_FIELDS.map((field, index) => ({ field, index, label: SECTIONS[field].title, words: wordsOf(draft.strategy[field]), basis: reading.basis[field] }))
		.filter((row) => row.words)
		.sort((a, b) => rank(a.basis) - rank(b.basis) || a.index - b.index)
		.map(({ field, label, words, basis }) => ({ field, label, words, ...(basis ? { basis } : {}) }));
	const missing = STRATEGY_FIELDS.filter((field) => !wordsOf(draft.strategy[field])).map((field) => SECTIONS[field].title.toLowerCase());
	return { rows, missing };
}

/** "vision and competitors", "purpose, vision and competitors". */
export const listed = (words: string[]) => (words.length <= 1 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`);

// ---------------------------------------------------------------- an option on a tile

/**
 * An option's reason cut to the one line a tile carries: its first sentence, and that cut at a
 * word when long. The whole reason stays behind "Details".
 */
export function optionLine(reason: string, max = 110): string {
	const plain = reason.replace(/\s+/g, ' ').trim();
	if (!plain) return '';
	const first = plain.match(/^.+?[.!?](?=\s|$)/)?.[0] ?? plain;
	if (first.length <= max) return first;
	const cut = first.slice(0, max - 1);
	return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), max / 2)).replace(/[,;:\s]+$/, '')}…`;
}

/**
 * A finding's detail as a page shows it: the plain words first, the lines quoted from the material
 * apart (they are the brand's, in its language), and whether there is so much that the quotes and
 * the rest wait behind "Show what was read".
 */
export function detailParts(detail: string): { lead: string; quotes: string[]; long: boolean } {
	const quotes: string[] = [];
	const lead = detail
		// Only the quotes the reading lists as proof ("mission: \"…\""); a quote inside a sentence stays in it.
		.replace(/\b[a-z]+: "([^"]{24,})"[.;,]?/g, (_, quote: string) => {
			quotes.push(quote.trim());
			return '';
		})
		.replace(/\(confidence \d+%\)/g, '')
		.replace(/\bFor example\s*[.:]?\s*(?=$|[A-Z(])/g, '')
		.replace(/\s+([.;,])/g, '$1')
		.replace(/([.;,])[.;,]+/g, '$1')
		.replace(/\s{2,}/g, ' ')
		.trim();
	return { lead, quotes, long: quotes.length > 0 || lead.length > 280 };
}

// ---------------------------------------------------------------- none of these

/**
 * What the field under a row of options does. `ask`: the person's words go to the studio's
 * assistant, which puts new options on the table. `write`: there is no model, so the person writes
 * their own (a brand colour to build from, a voice, an imagery style). `others`: three other presets
 * from the fixed set. `none`: nothing else is there to show, so no field.
 */
export type NoneOfThese = { kind: 'ask' | 'write' | 'others' | 'none'; label: string; hint: string };

export function noneOfThese(step: OptionStep, agent: boolean, unseen: number): NoneOfThese {
	if (agent)
		return {
			kind: 'ask',
			label: 'None of these? Say what to change, or describe another option.',
			hint: 'The assistant puts three new options here.'
		};
	if (step === 'colors') return { kind: 'write', label: 'None of these? Start from another brand colour.', hint: 'Three new palettes are built around it.' };
	if (step === 'voice') return { kind: 'write', label: 'None of these? Describe your own voice.', hint: 'What you write becomes the decision.' };
	if (step === 'imagery') return { kind: 'write', label: 'None of these? Describe your own imagery.', hint: 'What you write becomes the decision.' };
	if (unseen > 0) return { kind: 'others', label: 'None of these?', hint: `Three others from the set${unseen < 3 ? ', with what is left of it' : ''}.` };
	return { kind: 'none', label: '', hint: `These are all the ${VIEW_NAMES[step].toLowerCase()} styles there are.` };
}

/** What the guide says to the studio's assistant for a person's "none of these" on a step. Shown under "You". */
export function noteRequest(step: OptionStep, name: string, note: string): string {
	const thing = VIEW_NAMES[step].toLowerCase();
	const said = note.replace(/\s+/g, ' ').trim();
	return `None of the options for the ${thing} of ${name} fit. ${/[.!?]$/.test(said) ? said : `${said}.`} Please put three new options for the ${thing} on the table that follow this. Please answer in the language we have been speaking, and write the options in the brand’s own language.`;
}

/** The presets of a step a person has not been shown, in the order of the set. */
export function unseenPresets(step: OptionStep, seen: string[]): string[] {
	const set = (PRESETS as Record<string, { id: string }[]>)[step];
	return set ? set.map((preset) => preset.id).filter((id) => !seen.includes(id)) : [];
}

/**
 * Three other options from a step's fixed set, without a model: those not shown yet first, then,
 * where the set has fewer than three left, those shown longest ago. The reasons are the presets'
 * own notes, which stand alone in the kit. `undefined` when the set has nothing new.
 */
export function othersOf(step: OptionStep, seen: string[]): { label: string; id: string; reason: string }[] | undefined {
	const set = (PRESETS as Record<string, { id: string; note: string; moods?: string[]; heading?: { family: string }; body?: { family: string } }[]>)[step];
	if (!set) return undefined;
	const fresh = set.filter((preset) => !seen.includes(preset.id));
	if (!fresh.length || set.length < 3) return undefined;
	const old = seen.map((id) => set.find((preset) => preset.id === id)).filter((preset): preset is (typeof set)[number] => Boolean(preset));
	const three = [...fresh, ...old].slice(0, 3);
	return three.map((preset, index) => {
		const faces = preset.heading && preset.body ? (preset.heading.family === preset.body.family ? preset.heading.family : `${preset.heading.family} over ${preset.body.family}`) : '';
		const reason = faces ? `${faces}: ${(preset.moods ?? []).join(', ')}. ${preset.note}` : preset.note;
		return { label: 'ABC'[index], id: preset.id, reason };
	});
}
