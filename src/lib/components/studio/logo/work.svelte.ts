import type { Studio } from '#lib/studio/client.svelte.ts';
import { buildFailure, logoNumberIn } from './describe.ts';

/**
 * The slow logo work started from this page: drawings (seconds to minutes) and animation builds.
 * `draw_logo` and `animate_logo` only answer when they are done, so this keeps what is under way
 * and what went wrong, for the cards to show meanwhile. It lives at module level so that it
 * survives the panel being closed and opened again while a drawing runs; the board in the state
 * remains the truth for what exists.
 */

export type Drawing = { id: number; subject: string; stylised: boolean; since: number };
type Build = { since: number; rebuild: boolean };

/** How soon after starting the board is fetched again, so the new logo shows up with its number. */
const LOOK_AGAIN_MS = [700, 2500];

class LogoWork {
	drawings = $state<Drawing[]>([]);
	/** Why a drawing failed, by logo number. */
	failedDrawings = $state<Record<number, string>>({});
	/** Builds under way, by `<logo>:<label>`. */
	builds = $state<Record<string, Build>>({});
	/** Why a build failed, by `<logo>:<label>`. */
	failedBuilds = $state<Record<string, string>>({});
	/** The clock the timers on screen read; ticks once a second while something is under way. */
	now = $state(Date.now());

	#ids = 0;
	#tick: ReturnType<typeof setInterval> | undefined;

	get underWay(): boolean {
		return this.drawings.length > 0 || Object.keys(this.builds).length > 0;
	}

	#clock(): void {
		this.now = Date.now();
		if (this.underWay && !this.#tick) this.#tick = setInterval(() => (this.now = Date.now()), 1000);
		if (!this.underWay && this.#tick) {
			clearInterval(this.#tick);
			this.#tick = undefined;
		}
	}

	#lookAgain(studio: Studio): void {
		for (const ms of LOOK_AGAIN_MS) setTimeout(() => void studio.refresh(), ms);
	}

	/**
	 * Ties the drawings under way to the logos the board lists as not drawn yet, by subject, so a
	 * card can say "being drawn" under its number. The rest have no number on the board yet.
	 */
	placed(logos: { n: number; subject: string; drawn: boolean }[]): { byLogo: Map<number, Drawing>; waiting: Drawing[] } {
		const byLogo = new Map<number, Drawing>();
		const waiting: Drawing[] = [];
		for (const drawing of this.drawings) {
			const logo = logos.find((entry) => !entry.drawn && entry.subject === drawing.subject && !byLogo.has(entry.n));
			if (logo) byLogo.set(logo.n, drawing);
			else waiting.push(drawing);
		}
		return { byLogo, waiting };
	}

	/** Whether this page is drawing this subject right now (so its button does not start a second one). */
	isDrawing = (subject: string) => this.drawings.some((drawing) => drawing.subject === subject.trim());

	/** Draws a subject as a new logo. Resolves when it is drawn or has failed. */
	async draw(studio: Studio, input: { name: string; subject: string; stylised: boolean }): Promise<boolean> {
		const drawing: Drawing = { id: ++this.#ids, subject: input.subject.trim(), stylised: input.stylised, since: Date.now() };
		this.drawings = [...this.drawings, drawing];
		this.#clock();
		this.#lookAgain(studio);
		const result = await studio.act('draw_logo', { ...input, subject: drawing.subject });
		// `act` answers nothing for a refusal and leaves the words in `error`.
		const said = result?.text ?? studio.error ?? '';
		const n = logoNumberIn(said);
		if (!result && n !== undefined) this.failedDrawings = { ...this.failedDrawings, [n]: said.replace(/^Logo \d+ failed:\s*/, '') };
		if (result && n !== undefined && this.failedDrawings[n]) {
			const { [n]: _, ...rest } = this.failedDrawings;
			this.failedDrawings = rest;
		}
		this.drawings = this.drawings.filter((entry) => entry.id !== drawing.id);
		this.#clock();
		return Boolean(result);
	}

	buildOf = (n: number, label: string): Build | undefined => this.builds[`${n}:${label}`];
	buildFailed = (n: number, label: string): string | undefined => this.failedBuilds[`${n}:${label}`];

	/**
	 * Builds animation options of a logo at once (`animate_logo`). For an option that is built
	 * already, `motion` is the change to make on top of it.
	 */
	async build(studio: Studio, n: number, options: { label: string; motion: string; rebuild: boolean }[]): Promise<boolean> {
		const keys = options.map((option) => `${n}:${option.label}`);
		const since = Date.now();
		this.builds = { ...this.builds, ...Object.fromEntries(options.map((option, i) => [keys[i], { since, rebuild: option.rebuild }])) };
		const failed = { ...this.failedBuilds };
		for (const key of keys) delete failed[key];
		this.failedBuilds = failed;
		this.#clock();
		this.#lookAgain(studio);
		const result = await studio.act('animate_logo', { logo: n, options: options.map(({ label, motion }) => ({ label, motion })) });
		const said = result?.text ?? studio.error ?? '';
		const now = { ...this.failedBuilds };
		options.forEach((option, i) => {
			const why = buildFailure(said, option.label) ?? (result ? undefined : said || 'It could not be built.');
			if (why) now[keys[i]] = why;
		});
		this.failedBuilds = now;
		const left = { ...this.builds };
		for (const key of keys) delete left[key];
		this.builds = left;
		this.#clock();
		return Boolean(result);
	}
}

export const work = new LogoWork();
