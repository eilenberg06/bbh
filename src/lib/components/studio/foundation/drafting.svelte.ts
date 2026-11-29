import type { Studio } from '#lib/studio/client.svelte.ts';
import type { Field } from './foundation.ts';
import { avoidLines, writeThree, type Drafts } from './suggest.ts';

/**
 * One section's "Write three for me" as it stands on a page: whether the drafts are open, being
 * written, what arrived, and the sentence to show when it did not work. The page that owns it
 * renders `ThreeDrafts` from these fields and calls `start`, `others` and `close`; what a pick
 * does (save it, put it into an editor) stays with the page.
 */
export class Drafting {
	/** Whether the drafts (or their being written) are on screen. */
	open = $state(false);
	writing = $state(false);
	drafts = $state<Drafts | null>(null);
	/** Why nothing could be written, in one sentence for the person, or nothing. */
	problem = $state<string | null>(null);

	/** Every draft shown so far as a line, so "three others" differ from all of them, not only the last three. */
	#seen: string[] = [];
	#studio: Studio;
	#section: () => Field;
	#finding: () => string | undefined;

	/** `section` and `finding` are read at each request, so they may follow a prop. */
	constructor(studio: Studio, section: () => Field, finding: () => string | undefined = () => undefined) {
		this.#studio = studio;
		this.#section = section;
		this.#finding = finding;
	}

	/** Opens the drafts; writes three unless some are there from before. */
	async start(): Promise<void> {
		this.open = true;
		if (!this.drafts) await this.#write();
	}

	/** Writes three that differ from everything shown so far. */
	async others(): Promise<void> {
		this.open = true;
		await this.#write();
	}

	close(): void {
		this.open = false;
		this.problem = null;
	}

	async #write(): Promise<void> {
		if (this.writing) return;
		this.#seen = avoidLines(this.#seen, this.drafts);
		this.writing = true;
		this.problem = null;
		try {
			this.drafts = await writeThree(this.#studio, this.#section(), { avoid: this.#seen, finding: this.#finding() });
		} catch (e) {
			this.problem = e instanceof Error ? e.message : String(e);
		} finally {
			this.writing = false;
		}
	}
}
