import { avoidLines, writeThree, type Drafts } from '#lib/components/studio/foundation/suggest.ts';
import type { Field } from '#lib/components/studio/foundation/foundation.ts';
import type { Studio } from '#lib/studio/client.svelte.ts';

/**
 * "Write three for me" on a guide screen: whether the drafts are open, being written, what
 * arrived, and why nothing did. As the studio's own, with one more way in: the person's words under
 * the drafts ("none of these"), which the next three follow (`note`). What a pick does stays with
 * the screen.
 */
export class GuideDrafting {
	open = $state(false);
	writing = $state(false);
	drafts = $state<Drafts | null>(null);
	problem = $state<string | null>(null);

	/** Every draft shown so far as a line, so the next three differ from all of them. */
	#seen: string[] = [];
	#studio: Studio;
	#section: Field;

	constructor(studio: Studio, section: Field) {
		this.#studio = studio;
		this.#section = section;
	}

	/** Opens the drafts; writes three unless some are there from before. */
	async start(): Promise<void> {
		this.open = true;
		if (!this.drafts) await this.#write();
	}

	/** Writes three others, following what the person said when they said something. */
	async others(note?: string): Promise<boolean> {
		this.open = true;
		return this.#write(note);
	}

	close(): void {
		this.open = false;
		this.problem = null;
	}

	async #write(note?: string): Promise<boolean> {
		if (this.writing) return false;
		this.#seen = avoidLines(this.#seen, this.drafts);
		this.writing = true;
		this.problem = null;
		try {
			this.drafts = await writeThree(this.#studio, this.#section, { avoid: this.#seen, ...(note?.trim() ? { note } : {}) });
			return true;
		} catch (e) {
			this.problem = e instanceof Error ? e.message : String(e);
			return false;
		} finally {
			this.writing = false;
		}
	}
}
