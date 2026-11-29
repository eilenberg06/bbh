import type { Finding } from '#lib/audit.ts';
import type { GuideStep } from '#lib/guide.ts';
import { VIEW_NAMES, type StudioState } from '#lib/studio.ts';

/**
 * What the studio's assistant is told about the guide's screen when the person speaks there: one
 * line, so that "the second one" or "this is wrong" has something to refer to. Pure, and built only
 * from the step and the studio's state; which tile the person has marked is known to the page alone
 * and is not said here.
 */

/** The whole line stays under this, whatever titles a model or the material wrote. */
const LIMIT = 400;
const START = '[screen] ';
const END = ' The person is speaking about this screen.';

/**
 * Words that came from outside (a model's option titles, a finding's title, names from material),
 * made safe to stand inside the line: one line, no quotation marks that would end the quote, no
 * square brackets that could pass for a `[screen]` mark of their own, and cut short.
 */
function quoted(text: string, most = 60): string {
	const plain = String(text ?? '')
		.replace(/[\u0000-\u001f\u007f\u0085\u2028\u2029]+/g, ' ')
		.replace(/"/g, '’')
		.replace(/\[/g, '(')
		.replace(/\]/g, ')')
		.replace(/\s+/g, ' ')
		.trim();
	const cut = plain.length > most ? `${plain.slice(0, most - 1).trimEnd()}…` : plain;
	return `"${cut}"`;
}

/** "A "…", B "…" and 2 more": the first few of a list, so a long one cannot fill the line. */
function some<T>(items: T[], say: (item: T) => string, most = 3): string {
	const shown = items.slice(0, most).map(say).join(', ');
	return items.length > most ? `${shown} and ${items.length - most} more` : shown;
}

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** A step by the name the person sees and the name the tools use: "the Colour step (colors)". */
const stepName = (step: keyof typeof VIEW_NAMES) => `the ${VIEW_NAMES[step]} step (${step})`;

const findingName = (finding: Finding) => `${quoted(finding.id, 80)}, ${quoted(finding.title, 90)}`;

/** What the screen shows, as one or two sentences without the mark in front. */
function body(step: GuideStep, state: StudioState): string {
	const draft = state.draft;
	switch (step.kind) {
		case 'way':
			return 'The guide asks the first question: is there a brand already, or is it an idea? Nothing is started yet.';
		case 'ask-text': {
			if (step.id === 'idea') return 'The guide asks the person to describe the idea the brand starts from, as a text. No brand is started yet.';
			const field = step.id.slice('strategy:'.length) as keyof NonNullable<typeof draft>['strategy'];
			const now = draft?.strategy?.[field];
			const filled = typeof now === 'string' && now.trim() !== '';
			return `The guide asks for the strategy section "${field}", a text the person writes; ${filled ? 'it has a text now' : 'it is empty'}.`;
		}
		case 'pick-words': {
			const field = step.id.slice('strategy:'.length) as 'competitors' | 'personality';
			const now = draft?.strategy?.[field] ?? [];
			const what = field === 'competitors' ? 'the brand’s competitors' : 'the words of the brand’s personality';
			return `The guide asks for the strategy section "${field}", a list: ${what}; ${now.length ? `${count(now.length, 'entry', 'entries')} so far` : 'it is empty'}.`;
		}
		case 'pick-many': {
			const candidates = draft?.candidates ?? [];
			const approved = draft?.chosen.values;
			const table = candidates.length
				? `${count(candidates.length, 'candidate')} on the table (${some(candidates, (value) => quoted(value.value, 30), 4)}), of which the person approves five or six`
				: 'no candidates are on the table yet';
			return `The guide shows ${stepName('values')}: ${table}; ${approved ? `${count(approved.length, 'value')} are approved now` : 'none are approved yet'}.`;
		}
		case 'propose':
			return `The guide shows ${stepName(step.step)} with nothing on the table: three options are to be asked for.`;
		case 'pick-one': {
			const options = step.options.length
				? `options ${some(step.options, (option) => `${option.label} ${quoted(option.title)}`)} are on the table`
				: 'no other options are on the table';
			return `The guide shows ${stepName(step.step)}: ${options}; ${step.decided ? 'a decision stands, which a pick would replace' : 'nothing is decided yet'}.`;
		}
		case 'add-source':
			return `The guide asks for the brand’s material (a website address, files or text); ${state.sources.length ? `${count(state.sources.length, 'source')} added so far` : 'nothing is added yet'}.`;
		case 'adopt': {
			const read = state.sources.filter((source) => source.status === 'read').length;
			const failed = state.sources.filter((source) => source.status === 'failed').length;
			return `The guide offers to adopt the brand from its material: ${count(read, 'source')} read${failed ? `, ${failed} could not be read` : ''}. Nothing is adopted yet.`;
		}
		case 'show-read':
			return `The guide shows, once after adoption, what was read from the material of ${quoted(state.name || draft?.name || 'the brand', 40)}, before anything is changed.`;
		case 'confirm-reading':
			return `The guide asks whether a reading of the ${step.finding.area} is right, one the review is not sure of: finding ${findingName(step.finding)}. The answers are "Yes, that is right" and "No, change it".`;
		case 'finding': {
			const ways = step.finding.alternatives ?? [];
			const out = ways.length
				? `Ways out: ${some(ways, (way) => `${quoted(way.label, 4).slice(1, -1)} ${quoted(way.title, 50)}${way.action ? '' : ' (advice only)'}`)}.`
				: 'It has no ready-made ways out.';
			const state_ = step.finding.accepted ? ' It is accepted as it is.' : step.finding.severity === 'blocker' ? ' It blocks the sign-off.' : '';
			return `The guide shows a finding of the review about the ${step.finding.area}: ${findingName(step.finding)}.${state_} ${out}`;
		}
		case 'logo': {
			if (step.phase === 'ideas') {
				const ideas = state.board.ideas;
				return `The guide shows ${stepName('logo')}, nothing drawn yet: ${ideas.length ? `${count(ideas.length, 'idea')} on the board (${some(ideas, (idea) => quoted(idea.subject, 50))})` : 'no ideas are on the board yet'}.`;
			}
			const drawn = state.board.logos.filter((logo) => logo.drawn);
			const chosen = draft?.chosen.logo;
			return `The guide shows ${stepName('logo')} with ${count(drawn.length, 'drawing')} to choose from (${some(drawn, (logo) => `logo ${logo.n} ${quoted(logo.subject, 40)}`)}); ${chosen === undefined ? 'none is chosen yet' : `logo ${chosen} is chosen`}.`;
		}
		case 'sign-off': {
			const left = step.leftOpen;
			return `The guide shows the sign-off, which only the person can give by its button; ${left.length ? `${count(left.length, 'finding')} would stay open (${some(left, (finding) => quoted(finding.title, 50), 2)})` : 'no finding is left open'}.`;
		}
		case 'done':
			return `The guide shows its last screen: ${quoted(state.name || draft?.name || 'the brand', 40)} is signed off and its kit is public.`;
		case 'wait': {
			const what = { reading: 'the material is being read', adopting: 'the brand is being adopted from its material', writing: 'options or ideas are being written', drawing: 'a logo is being drawn' }[step.what];
			return `The guide shows a wait screen (${step.what}): ${what}, and nothing can be decided until it is done.`;
		}
		default: {
			// A new kind of screen must get its sentence here: this line fails the type check until it has.
			const never: never = step;
			return never;
		}
	}
}

/** One line telling the studio's assistant which screen of the guide the person is looking at when they speak. */
export function screenLine(step: GuideStep, state: StudioState): string {
	const room = LIMIT - START.length - END.length;
	const said = body(step, state).replace(/\s+/g, ' ').trim();
	return `${START}${said.length > room ? `${said.slice(0, room - 1).trimEnd()}…` : said}${END}`;
}
