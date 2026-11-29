import type { BoardLogo } from '#lib/studio.ts';

/**
 * The words and small decisions of the studio's Logo panel: what the reviewer's verdict on a
 * drawing means for the person, which letter an animation option of their own gets, what a tool's
 * answer says about which logo it was, and whether a subject can be drawn at all. Nothing here
 * touches the page, so it is tested on its own.
 */

type Attempt = BoardLogo['attempts'][number];

/**
 * clean: the reviewer passed it. problems: the reviewer saw something. unreviewed: there was no
 * verdict (no model, or the review failed). failed: this drawing could not be made.
 */
export type Tone = 'clean' | 'problems' | 'unreviewed' | 'failed';

export type Verdict = { tone: Tone; title: string; detail: string };

/** The reason inside "not reviewed (...)" or "could not be drawn (...)", or the whole text. */
function inner(text: string, prefix: string): string {
	const rest = text.slice(prefix.length).trim();
	return rest.startsWith('(') && rest.endsWith(')') ? rest.slice(1, -1).trim() : rest;
}

/** What one drawing's review came to, said plainly. */
export function verdictOf(attempt: Attempt): Verdict {
	const problems = attempt.problems?.trim() ?? '';
	if (!attempt.drawn) return { tone: 'failed', title: 'Could not be drawn', detail: inner(problems, 'could not be drawn') };
	if (/^not reviewed\b/i.test(problems))
		return { tone: 'unreviewed', title: 'Not reviewed', detail: inner(problems, 'not reviewed') };
	if (attempt.clean) return { tone: 'clean', title: 'Passed review', detail: /^none\.?$/i.test(problems) ? '' : problems };
	return { tone: 'problems', title: 'The reviewer saw problems', detail: problems };
}

/** The drawing that is on screen: the last one that was drawn (a failed redraw keeps the one before). */
export function shownAttempt(attempts: Attempt[]): number {
	for (let i = attempts.length - 1; i >= 0; i--) if (attempts[i].drawn) return i;
	return -1;
}

/** One line for the whole review of a logo, for its card. */
export function reviewLine(logo: BoardLogo): Verdict {
	const { attempts } = logo;
	const shown = shownAttempt(attempts);
	if (shown < 0) return { tone: 'unreviewed', title: imported(logo) ? 'Taken from the material' : 'No review recorded', detail: '' };
	const verdict = verdictOf(attempts[shown]);
	const drawings = attempts.filter((attempt) => attempt.drawn).length;
	const redrawn = drawings > 1 ? `Drawn ${drawings} times; the last drawing is shown.` : '';
	return { ...verdict, detail: [verdict.detail, redrawn].filter(Boolean).join(' ') };
}

/**
 * A logo that was not drawn here but put on the board from the brand's own material: it is drawn
 * and has no drawing attempts. Such a logo usually carries the name already, so the panel does not
 * set the name beside it.
 */
export const imported = (logo: BoardLogo) => logo.drawn && logo.attempts.length === 0;

/**
 * Where a logo is: drawn, still being drawn, or failed with the reason. The server records a
 * failure on the logo (`failed`); a drawing this page started and saw fail may know it first.
 */
export type LogoStatus = { status: 'drawn' } | { status: 'drawing' } | { status: 'failed'; why: string };

export function logoStatus(logo: Pick<BoardLogo, 'drawn' | 'url' | 'failed'>, failedHere?: string): LogoStatus {
	if (logo.drawn && logo.url) return { status: 'drawn' };
	const why = logo.failed?.trim() || failedHere?.trim();
	return why ? { status: 'failed', why: plainFailure(why) } : { status: 'drawing' };
}

/**
 * Why a drawing failed, in plain words for the person. The board records what the service said
 * ("F13 502 generation_failed: ..."), which is for the logs, not for a customer.
 */
export function plainFailure(raw: string): string {
	// The pipeline's own sentence (`DRAWING_SERVICE_DOWN` in `providers/f13.ts`) is plain already.
	if (serviceDown(raw)) return 'The drawing service is not answering right now. Try again later, or draw it as a stylised mark.';
	if (/\b422\b|unsupported|refuse/i.test(raw)) return 'The drawing service would not draw this subject. Describe one concrete thing instead.';
	if (/\b5\d\d\b|generation_failed|did not answer|timed? ?out|timeout|ECONN|fetch failed|network|overloaded|unavailable/i.test(raw))
		return 'The drawing service is not answering right now. Try again later, or draw it as a stylised mark.';
	if (/\b40[13]\b|api key|expired/i.test(raw)) return 'The drawing service is not set up on this server right now.';
	if (/too (?:large|detailed)/i.test(raw)) return 'The drawing came out too detailed to use.';
	return 'It could not be drawn. Try again, or describe the subject differently.';
}

/**
 * Whether a failure is the drawing service being down, when "draw again" would not help at once
 * and a stylised mark (drawn by the model, not the service) is the way on.
 */
export const serviceDown = (raw: string | undefined) =>
	/not answering right now|\b5\d\d\b|generation_failed|did not answer|timed? ?out|timeout|ECONN|fetch failed|overloaded|unavailable/i.test(raw ?? '');

/** The line that stands for every drawing that did not come out, instead of a card for each. */
export function failedLine(failed: Pick<BoardLogo, 'failed'>[]): string {
	if (!failed.length) return '';
	const reasons = [...new Set(failed.map((logo) => plainFailure(logo.failed ?? '')))];
	const count = failed.length === 1 ? 'One drawing did not come out' : `${failed.length} drawings did not come out`;
	return `${count}. ${reasons.join(' ')}`;
}

/** The next free option letter of a logo: A, B, C, then on after every letter in use. */
export function nextLabel(logo: Pick<BoardLogo, 'animationIdeas' | 'animations'>): string {
	const used = new Set([...logo.animationIdeas, ...logo.animations].map((entry) => entry.label.toUpperCase()));
	for (let code = 65; code <= 90; code++) {
		const letter = String.fromCharCode(code);
		if (!used.has(letter)) return letter;
	}
	for (let n = 1; ; n++) if (!used.has(`Z${n}`)) return `Z${n}`;
}

/** The logo a tool's answer is about ("Logo 3 is ready", "Logo 3 failed: ..."). */
export function logoNumberIn(text: string | null | undefined): number | undefined {
	const match = text?.match(/\bLogo (\d+)\b/);
	return match ? Number(match[1]) : undefined;
}

/**
 * Why one option failed in the answer of `animate_logo` ("Animation A of logo 1 ready. B failed
 * (the reason)"), or `undefined` if it did not fail.
 */
export function buildFailure(text: string | null | undefined, label: string): string | undefined {
	if (!text) return undefined;
	const at = text.indexOf(`${label} failed (`);
	if (at < 0) return undefined;
	const start = at + label.length + ' failed ('.length;
	let depth = 1;
	for (let i = start; i < text.length; i++) {
		if (text[i] === '(') depth++;
		else if (text[i] === ')' && --depth === 0) return text.slice(start, i);
	}
	return text.slice(start);
}

/** The most a subject may be: a few words for one thing. */
export const MAX_SUBJECT = 140;

/**
 * What is wrong with a subject the person wrote, before it is sent, or `undefined`. The drawing
 * model draws one real thing and refuses anything asked for as a logo.
 */
export function subjectProblem(subject: string): string | undefined {
	const value = subject.trim();
	if (!value) return 'Say what to draw: one thing, with its colour and view, in a few words.';
	if (value.length > MAX_SUBJECT) return `Keep it to a few words (at most ${MAX_SUBJECT} characters).`;
	if (/\blogos?\b/i.test(value))
		return 'Leave out the word “logo”: the drawing model refuses it. Name the thing itself, with its colour and the view.';
	return undefined;
}

/** Seconds as a short duration for the person: "8 s", "1 min 5 s". */
export function elapsed(seconds: number): string {
	const s = Math.max(0, Math.floor(seconds));
	if (s < 60) return `${s} s`;
	const m = Math.floor(s / 60);
	return s % 60 ? `${m} min ${s % 60} s` : `${m} min`;
}

/**
 * The address of an animation with a mark of its version, so a browser that kept the old file
 * shows the new one after a change (the file keeps its name when an option is rebuilt).
 */
export function versioned(url: string, version: string): string {
	let hash = 0;
	for (const char of version) hash = (Math.imul(hash, 31) + char.charCodeAt(0)) | 0;
	return `${url}${url.includes('?') ? '&' : '?'}v=${(hash >>> 0).toString(36)}`;
}

const SEVERITY_WORDS = { blocker: 'Needed', should: 'Worth fixing', nice: 'A remark' } as const;

/** How a finding's severity is said on the panel. */
export const severityWord = (severity: keyof typeof SEVERITY_WORDS) => SEVERITY_WORDS[severity];

/** How sure a reading is, in words: "sure" from `confident` on, "not quite sure" down to half of it, below that "a guess". */
export function confidenceWord(confidence: number, confident: number): string {
	if (confidence >= confident) return 'sure';
	if (confidence >= confident / 2) return 'not quite sure';
	return 'a guess';
}
