import { suggest } from '#lib/components/studio/steps/suggest.ts';
import { guideStep, stepId, stepOf, type GuideLocal, type GuideStep } from '#lib/guide.ts';
import type { Studio } from '#lib/studio/client.svelte.ts';
import { beat } from './motion.ts';
import { NOTHING_KEPT, keptKey, parseKept, visit, type Kept } from './screens.ts';

/**
 * The guided route in the browser: the studio object plus the little the guide itself knows. Which
 * way in the person chose before any brand says it, what they put off, what was shown once, what
 * the guide started and is waiting for, and the trail of screens for "Back". The screen to show is
 * always worked out from the studio's state (`guideStep`); nothing here decides anything about the
 * brand. Screens get this object as `guide` and act through `guide.studio`.
 */
export class Guide {
	studio: Studio;
	/** The name the brand goes by before it has a draft (typed at `/new`). */
	name: string;
	/** Kept in `sessionStorage` per brand, so a reload goes on where the person was. */
	kept = $state<Kept>({ ...NOTHING_KEPT });
	/** Work the guide started that the studio's own `busy` does not name (`suggest`). */
	own = $state<string[]>([]);
	/** The ids of the screens shown so far, oldest first. */
	trail = $state<string[]>([]);
	/** While looking back: the place in the trail that is shown. */
	back = $state<number | null>(null);
	/** On the Adopt screen, "add another source" opens the material again until the person is done. */
	adding = $state(false);
	/** Requests the guide made by itself, once each, so one that fails is not asked again in a loop. */
	tried = $state<string[]>([]);
	/** Which way the last change of screen went, so the screens move the right way. */
	direction = $state<'on' | 'back'>('on');
	/** The screen held on the page for the beat after an answer, while the work has moved on. */
	held = $state<GuideStep | null>(null);
	/** Screens to look at one after the other (correcting a reading section by section), after the one shown. */
	walk = $state<string[]>([]);
	/** A walk is on: the screens it opens stay on the page while the work moves underneath. */
	walking = $state(false);
	/** Per step, the ids of the presets the person has been shown here, so "three others" are others. */
	shownPresets = $state<Record<string, string[]>>({});

	#slug: string | undefined;

	constructor(studio: Studio, name: string) {
		this.studio = studio;
		this.name = name;
	}

	local = $derived.by<GuideLocal>(() => ({ ...this.kept, busy: [...this.studio.busy, ...this.own] }));
	/** The screen the work is at. */
	step = $derived.by<GuideStep>(() => guideStep(this.studio.state, this.local));
	/** The earlier screen being looked at, as the state has it now, or nothing. */
	earlier = $derived.by<GuideStep | undefined>(() => (this.back === null ? undefined : stepOf(this.studio.state, this.trail[this.back] ?? '')));
	/** The screen on the page. */
	shown = $derived.by<GuideStep>(() => this.held ?? this.earlier ?? this.step);
	lookingBack = $derived.by(() => this.earlier !== undefined);

	/** Where "Back" would start from: the place of the open screen in the trail, or its end during a wait. */
	#place(): number {
		if (this.back !== null) return this.back;
		return this.trail.at(-1) === stepId(this.step) ? this.trail.length - 1 : this.trail.length;
	}

	/** The place of the nearest earlier screen that still exists, or -1. */
	#before(): number {
		for (let index = this.#place() - 1; index >= 0; index--) if (stepOf(this.studio.state, this.trail[index])) return index;
		return -1;
	}

	canGoBack = $derived.by(() => this.step.kind !== 'wait' && this.#before() >= 0);

	goBack(): void {
		const index = this.#before();
		if (index >= 0) {
			this.direction = 'back';
			this.walk = [];
			this.walking = false;
			this.back = index;
		}
	}

	/** Back to where the work is, or on to the next screen of a walk. */
	resume(): void {
		this.direction = 'on';
		const [next, ...rest] = this.walk;
		this.walk = rest;
		if (next && stepOf(this.studio.state, next)) this.#open(next);
		else {
			this.walking = false;
			this.back = null;
		}
	}

	/** Leaves a walk and goes back to where the work is. */
	leave(): void {
		this.walk = [];
		this.resume();
	}

	/** Shows earlier screens one after the other (each `resume` goes on to the next), then the work again. */
	look(ids: string[]): void {
		const [first, ...rest] = ids.filter((id) => stepOf(this.studio.state, id));
		if (!first) return;
		this.direction = 'on';
		this.walk = rest;
		this.walking = true;
		this.#open(first);
	}

	#open(id: string): void {
		this.trail = [...this.trail.filter((entry) => entry !== id), id];
		this.back = this.trail.length - 1;
	}

	/**
	 * Runs an answer and, when it went through, keeps the screen on the page for a short beat, so
	 * the person sees their pick marked before the next screen comes.
	 */
	async answer<T>(work: () => Promise<T>): Promise<T> {
		this.held = this.shown;
		try {
			const result = await work();
			if (result) await beat();
			return result;
		} finally {
			this.direction = 'on';
			this.held = null;
		}
	}

	/** Notes the presets shown for a step. */
	sawPresets(step: string, ids: string[]): void {
		const known = this.shownPresets[step] ?? [];
		const fresh = ids.filter((id) => !known.includes(id));
		if (fresh.length) this.shownPresets = { ...this.shownPresets, [step]: [...known, ...fresh] };
	}

	/** Called by the page whenever the screen the work is at changes: it joins the trail, and looking back ends. */
	arrive(id: string, first = false): void {
		this.trail = visit(this.trail, id);
		if (!first && !this.walking) this.back = null;
		if (id !== 'adopt' && !id.startsWith('wait:')) this.adding = false;
	}

	// ---------- what is kept ----------

	/** Reads what an earlier visit kept. Works without storage (a private window): nothing is kept then. */
	load(slug: string | undefined): void {
		this.#slug = slug;
		try {
			this.kept = parseKept(sessionStorage.getItem(keptKey(slug)));
		} catch {
			// No storage: the guide still works, a reload only starts at the first open screen.
		}
	}

	#keep(kept: Kept): void {
		this.kept = kept;
		try {
			sessionStorage.setItem(keptKey(this.#slug), JSON.stringify(kept));
		} catch {
			// Kept for this page only.
		}
	}

	setWay(way: 'brand' | 'idea' | undefined): void {
		this.#keep({ ...this.kept, way });
	}

	/** Puts a screen off: it comes back after the others, and is listed at the sign-off. */
	putOff(id: string): void {
		if (!this.kept.later.includes(id)) this.#keep({ ...this.kept, later: [...this.kept.later, id] });
	}

	markSeen(id: string): void {
		if (!this.kept.seen.includes(id)) this.#keep({ ...this.kept, seen: [...this.kept.seen, id] });
	}

	// ---------- what the guide starts ----------

	/** Runs work under a name the guide waits on, and takes the name away when it ends, however it ends. */
	async during<T>(what: string, work: () => Promise<T>): Promise<T> {
		this.own = [...this.own, what];
		try {
			return await work();
		} finally {
			const index = this.own.indexOf(what);
			this.own = this.own.filter((_, i) => i !== index);
		}
	}

	hasTried = (what: string) => this.tried.includes(what);

	/** Three options without a model (`/studio/api/suggest`), shown as a wait until they are on the table. */
	async suggest(body: { step: string } & Record<string, unknown>): Promise<boolean> {
		this.tried = [...this.tried, `step:${body.step}`];
		return Boolean(await this.during('suggest', () => suggest(this.studio, body)));
	}

	/** Asks the studio's assistant for something that lands on the table (a voice, ideas for a logo). */
	async ask(what: string, words: string): Promise<void> {
		this.tried = [...this.tried, what];
		await this.during('suggest', () => this.studio.send(words));
	}
}
