import { perBrand } from './brands/context.ts';
import { describeError } from './claude.ts';
import { announceChange, loadDraft } from './draft.ts';
import { animate, drawReviewed, markColours, paints, type Attempt, type MarkColours } from './logo.ts';
import { rename } from 'node:fs/promises';
import { DamagedFile, read, readJson, remove, write, writeJson } from './store.ts';
import type { Action, Idea, Option, Screen } from './tools.ts';

/**
 * For MCP callers this module does what the page does for the voice agent: it remembers the ideas,
 * logos and animations, and does the slow work an action asks for. One board for the whole server,
 * shared by every MCP client. It lives in the store, so it is still there after a restart:
 * `board.json` says what exists, and each drawing and animation is an SVG file of its own.
 */

/** `step` says what a build is doing while it runs ("building"), and is gone once it is built or failed. */
export type Animation = Option & { built: boolean; approved: boolean; step?: string };
export type Logo = {
	n: number;
	name: string;
	subject: string;
	stylised: boolean;
	/** False while the drawing is being made, and for good if it failed. */
	drawn: boolean;
	/**
	 * While the drawing is being made: what it is doing, in a few words for the chat and the logo
	 * panel ("designing a stylised mark", "drawing and reviewing"). Gone once it is drawn.
	 */
	step?: string;
	/**
	 * Why the drawing failed, on boards from before a failed drawing was taken off the board
	 * (`lastFailed` holds the failure now). Not set while it is being made.
	 */
	failed?: string;
	attempts?: Attempt[];
	/** Set if the mark was drawn in the brand's palette. */
	colours?: MarkColours;
	animationIdeas: (Option & { pitch: string })[];
	animations: Animation[];
};
/** The last drawing that never came to exist: what was asked for and why, in plain words. */
export type FailedDrawing = { subject: string; stylised: boolean; why: string; at: string };
type Board = { ideas: Idea[]; logos: Logo[]; lastFailed?: FailedDrawing };

/**
 * The next logo number. Numbers follow the drawings that exist, in drawing order; a drawing that
 * failed gives its number back (it is taken off the board), so taking the highest number in use
 * keeps two drawings that run at once from sharing one.
 */
const nextNumber = (board: Board) => Math.max(0, ...board.logos.map((logo) => logo.n)) + 1;

const KEY = 'board.json';

/**
 * The stored board. A board.json that cannot be read must not take the kit and the exports down
 * with it: the file is moved aside (`board.json.damaged-<time>`, never overwritten or deleted, so
 * it can be restored by hand), the log says so loudly, and the brand goes on with an empty board.
 */
async function load(): Promise<Board> {
	try {
		return (await readJson<Board>(KEY)) ?? { ideas: [], logos: [] };
	} catch (e) {
		if (!(e instanceof DamagedFile)) throw e;
		const aside = `${e.file}.damaged-${new Date().toISOString().replace(/[:.]/g, '-')}`;
		try {
			await rename(e.file, aside);
			console.error(`[board] DAMAGED: ${e.message} Moved aside to ${aside}; the brand goes on with an empty board.`);
		} catch (moved) {
			console.error(`[board] DAMAGED: ${e.message} It could not be moved aside (${moved instanceof Error ? moved.message : String(moved)}).`);
		}
		return { ideas: [], logos: [] };
	}
}

/**
 * Store keys are plain file names, and a label comes from the caller. Capital letters and digits
 * (A, B, C ...) are kept readable; anything else is written as hex, so no label can leave the
 * folder, and two labels never share a file, also where file names ignore case.
 */
const svgKey = (logo: number, label?: string) =>
	label === undefined
		? `logo-${logo}.svg`
		: `logo-${logo}-${/^[A-Z0-9]+$/.test(label) ? label : `_${Buffer.from(label).toString('hex')}`}.svg`;

/** The end of each brand's queue of changes: brands do not wait for each other. */
const queue = perBrand(() => ({ last: Promise.resolve() as Promise<unknown> }));

/**
 * Changes the stored board: reads it, lets `change` edit it, writes it back. Changes run one after
 * the other, each on what the one before it wrote. Two calls working at the same time (two
 * drawings, several animation options) each only hold this for their own small change, never
 * during the slow work, so neither overwrites what the other recorded. Every change is announced,
 * so open pages show a logo as soon as it is started, drawn or animated, whoever asked for it.
 */
function update<T>(change: (board: Board) => T): Promise<T> {
	const mine = queue();
	const run = mine.last.then(async () => {
		const board = await load();
		const result = change(board);
		await writeJson(KEY, board);
		announceChange();
		return result;
	});
	mine.last = run.catch(() => {});
	return run;
}

/** A finished drawing or animation, under the name `file()` serves it by. */
export type Shown = { file: string; svg: string };

export type Done = { note: string; shown: Shown[]; failed?: boolean };

/** Sent with every SVG the server hands out as a file: nothing in it may run or load anything. */
export const SVG_HEADERS = {
	'content-type': 'image/svg+xml',
	'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
	'x-content-type-options': 'nosniff',
	'cache-control': 'no-store'
};

export async function screen(): Promise<Screen> {
	const { logos } = await load();
	return {
		count: Math.max(0, ...logos.map((logo) => logo.n)),
		ready: logos.filter((logo) => logo.drawn).map((logo) => logo.n),
		built: logos.flatMap((logo) => logo.animations.filter((a) => a.built).map((a) => `${logo.n}${a.label}`))
	};
}

const fileName = (logo: number, label?: string) =>
	label === undefined ? `logo-${logo}.svg` : `logo-${logo}-${encodeURIComponent(label)}.svg`;

/** The SVG stored under a name from `Shown.file`, already URL-decoded. */
export async function file(name: string): Promise<string | undefined> {
	const match = name.match(/^logo-(\d+)(?:-(.+))?\.svg$/);
	if (!match) return undefined;
	const [, n, label] = match;
	const logo = (await load()).logos.find((l) => l.n === Number(n));
	const there = label === undefined ? logo?.drawn : logo?.animations.find((a) => a.label === label)?.built;
	return there ? read(svgKey(logo!.n, label)) : undefined;
}

/** A drawn logo with its SVG and, if one is approved, its final animation. For the exports. */
export async function finished(
	n: number
): Promise<{ logo: Logo; svg: string; animation?: Animation & { svg: string } } | undefined> {
	const logo = (await load()).logos.find((l) => l.n === n);
	const svg = logo?.drawn ? await read(svgKey(n)) : undefined;
	if (!logo || !svg) return undefined;
	const approved = logo.animations.find((a) => a.approved && a.built);
	const animated = approved && (await read(svgKey(n, approved.label)));
	return { logo, svg, animation: animated ? { ...approved, svg: animated } : undefined };
}

/** Everything on the board, for a page that shows the logo work: ideas, logos, animation options. */
export const board = load;

/**
 * Puts a logo that already exists (uploaded, or found on the brand's site) on the board as the
 * next number, as if it had been drawn. `svg` must be checked SVG (`checkedSvg` in `logo.ts`).
 */
export async function importLogo(svg: string, name: string, subject: string): Promise<number> {
	const n = await update((board) => {
		const n = nextNumber(board);
		board.logos.push({ n, name, subject, stylised: false, drawn: false, animationIdeas: [], animations: [] });
		return n;
	});
	await write(svgKey(n), svg);
	await update((board) => {
		const logo = board.logos.find((l) => l.n === n);
		if (logo) logo.drawn = true;
	});
	return n;
}

/** Empties the board and deletes its files. For starting a new brand in place of the old one. */
export async function reset(): Promise<void> {
	const { logos } = await update((board) => {
		const old = { ...board };
		board.ideas = [];
		board.logos = [];
		delete board.lastFailed;
		return old;
	});
	for (const logo of logos) {
		await remove(svgKey(logo.n));
		for (const animation of logo.animations) await remove(svgKey(logo.n, animation.label));
	}
}

/**
 * How long one drawing or one animation may take. A host behind a proxy closes a request at
 * fifteen minutes whatever happens (Railway does), and a call that is cut there leaves the caller
 * with nothing to say; well before that, the work is given up and the caller gets a sentence.
 * The SDK keeps the connection itself alive meanwhile (a comment line on the event stream every
 * fifteen seconds), so the five-minute idle limit of such a proxy is not what ends it.
 */
const LIMIT_MINUTES = 12;

/** The work's result, or an error with `why` once the limit has passed. A late result is dropped. */
function within<T>(work: Promise<T>, why: string, ms = LIMIT_MINUTES * 60_000): Promise<T> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	const limit = new Promise<never>((_, reject) => (timer = setTimeout(() => reject(new Error(why)), ms)));
	return Promise.race([work, limit]).finally(() => clearTimeout(timer));
}

const gone = (logo: number): Done => ({ note: `Logo ${logo} is not on screen yet.`, shown: [], failed: true });

/** Does what the action asks and waits for it. `tools.ts` has already checked that the logo exists. */
export async function perform(action: Action): Promise<Done> {
	if (action.type === 'ideas') {
		await update((board) => void (board.ideas = action.ideas));
		return { note: `Ideas 1 to ${action.ideas.length} noted.`, shown: [] };
	}
	if (action.type === 'draw') return draw(action);
	const n = action.logo;
	if (action.type === 'animation_ideas') {
		const found = await update((board) => {
			const logo = board.logos.find((l) => l.n === n);
			if (logo) logo.animationIdeas = action.ideas;
			return !!logo;
		});
		if (!found) return gone(n);
		const labels = action.ideas.map((idea) => idea.label).join(', ');
		return { note: `Options ${labels} for logo ${n} noted.`, shown: [] };
	}
	if (action.type === 'animate') return build(n, action.options);
	const approved = await update((board) => {
		const animations = board.logos.find((l) => l.n === n)?.animations ?? [];
		if (!animations.some((a) => a.label === action.label && a.built)) return false;
		for (const a of animations) a.approved = a.label === action.label;
		return true;
	});
	const svg = approved && (await read(svgKey(n, action.label)));
	if (!svg) return { note: `Option ${action.label} of logo ${n} is not built yet.`, shown: [], failed: true };
	return {
		note: `Option ${action.label} of logo ${n} is marked as final.`,
		shown: [{ file: fileName(n, action.label), svg }]
	};
}

/**
 * F13 (or Claude, for a stylised mark) draws, Claude reviews and redraws if needed. A stylised
 * mark is drawn in the brand's colours once they are chosen.
 */
async function draw({ name, subject, stylised }: Extract<Action, { type: 'draw' }>): Promise<Done> {
	// The number is taken here and not from the action: two calls that start together are both
	// told the same next number, and each must get its own.
	const n = await update((board) => {
		const n = nextNumber(board);
		board.logos.push({
			n,
			name,
			subject,
			stylised,
			drawn: false,
			step: stylised ? 'designing a stylised mark, then reviewing it' : 'drawing, then reviewing (up to three drawings)',
			animationIdeas: [],
			animations: []
		});
		return n;
	});
	try {
		const draft = await loadDraft();
		const palette = stylised ? draft?.chosen.colors : undefined;
		const colours = palette && markColours(palette);
		const { svg, attempts, shown: index } = await within(
			drawReviewed(subject, name, stylised, colours, draft?.chosen.roundness),
			`The drawing took more than ${LIMIT_MINUTES} minutes and was stopped, so nothing was drawn. Try again, or draw it as a stylised mark`
		);
		await write(svgKey(n), svg);
		await update((board) => {
			const logo = board.logos.find((l) => l.n === n);
			if (logo) {
				Object.assign(logo, { drawn: true, attempts, colours });
				delete logo.step;
			}
			delete board.lastFailed;
		});
		const shown = attempts[index];
		const redraws = attempts.filter((a) => a.drawn).length - 1;
		const failed = attempts.find((a) => !a.drawn);
		return {
			note:
				`Logo ${n} is ready: ${shown.subject}.` +
				(colours ? ` Drawn in the brand's colours (${paints(colours).join(', ')}).` : '') +
				(redraws ? ` Redrawn ${redraws} time${redraws > 1 ? 's' : ''} after review.` : '') +
				(shown.clean ? '' : ` Review: ${shown.problems}.`) +
				(failed ? ` A redraw as "${failed.subject}" ${failed.problems}.` : ''),
			shown: [{ file: fileName(n), svg }]
		};
	} catch (e) {
		const why = describeError(e);
		// Nothing was drawn, so there is no logo: the number goes back and no empty card stays on
		// the board; only the last failure is kept, so a page can say what went wrong. The drawing
		// service being down (`DrawingServiceDown`) is such a failure, and is not tried again here.
		await update((board) => {
			board.logos = board.logos.filter((l) => l.n !== n);
			board.lastFailed = { subject, stylised, why, at: new Date().toISOString() };
		});
		return { note: `Nothing was drawn for "${subject}": ${why.replace(/\.?$/, '.')} No logo number was used; draw_logo can try again.`, shown: [], failed: true };
	}
}

/**
 * Builds the chosen animation options at once. An option that is already built gets the motion as
 * a change on top of its current version; if that fails, the version there is stays.
 */
async function build(n: number, options: Option[]): Promise<Done> {
	const still = await read(svgKey(n));
	// Note the options first, and learn which of them have a version to change.
	const had = await update((board) => {
		const logo = board.logos.find((l) => l.n === n);
		return logo?.drawn
			? options.map(({ label, motion }) => {
					const animation = logo.animations.find((a) => a.label === label);
					const step = animation?.built ? 'changing the animation' : 'building the animation';
					if (!animation) logo.animations.push({ label, motion, built: false, approved: false, step });
					else {
						animation.motion = animation.built ? `${animation.motion}; then: ${motion}` : motion;
						animation.approved = false;
						animation.step = step;
					}
					return animation?.built ?? false;
				})
			: undefined;
	});
	if (!still || !had) return gone(n);
	const jobs = options.map(async ({ label, motion }, i) => {
		try {
			const previous = had[i] ? await read(svgKey(n, label)) : undefined;
			const svg = await within(animate(still, motion, previous), `it took more than ${LIMIT_MINUTES} minutes and was stopped`);
			await write(svgKey(n, label), svg);
			await update((board) => {
				const animation = board.logos.find((l) => l.n === n)?.animations.find((a) => a.label === label);
				if (animation) {
					animation.built = true;
					delete animation.step;
				}
			});
			return { label, svg };
		} catch (e) {
			await update((board) => {
				const animation = board.logos.find((l) => l.n === n)?.animations.find((a) => a.label === label);
				if (animation) delete animation.step;
			});
			return { label, error: describeError(e) };
		}
	});
	const done = await Promise.all(jobs);
	const ready = done.filter((a) => a.svg);
	const failed = done.filter((a) => a.error).map((a) => `${a.label} failed (${a.error})`);
	return {
		note: [ready.length ? `Animation ${ready.map((a) => a.label).join(', ')} of logo ${n} ready.` : '', ...failed]
			.filter(Boolean)
			.join(' '),
		shown: ready.map((a) => ({ file: fileName(n, a.label), svg: a.svg! })),
		failed: !ready.length
	};
}
