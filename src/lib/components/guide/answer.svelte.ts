import type { Competitor } from '#lib/brand.ts';
import { sectionInput, sectionProblem, type Field } from '#lib/components/studio/foundation/foundation.ts';
import { draftValue, type AnyDraft } from '#lib/components/studio/foundation/suggest.ts';
import { GuideDrafting } from './drafting.svelte.ts';
import type { Guide } from './guide.svelte.ts';

/**
 * One strategy section being answered on a guide screen: what the person has typed, saving it
 * (`set_strategy` with this section only, as the studio's Strategy panel does), and the three
 * drafts a model writes on request. The screen that owns it draws the editor.
 */
export type SectionValue = string | Competitor[] | string[];

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

export class Answer<T extends SectionValue> {
	value = $state() as T;
	saving = $state(false);
	/** Why it could not be saved, in one sentence. */
	problem = $state<string | null>(null);
	drafting: GuideDrafting;

	#guide: Guide;
	#field: Field;
	#saved: string;

	constructor(guide: Guide, field: Field, saved: T) {
		this.#guide = guide;
		this.#field = field;
		this.value = clone(saved);
		this.#saved = JSON.stringify(sectionInput(field, saved));
		this.drafting = new GuideDrafting(guide.studio, field);
	}

	/** Nothing to send: the section has no answer in the editor. */
	get empty(): boolean {
		return !sectionInput(this.#field, this.value)[this.#field]?.length;
	}

	set(value: T): void {
		this.value = value;
		this.problem = null;
	}

	/** Saves the answer; the next screen follows from the new state. True when it is saved (or was already). */
	async save(): Promise<boolean> {
		if (this.saving) return false;
		const why = sectionProblem(this.#field, this.value);
		if (why) {
			this.problem = why;
			return false;
		}
		const input = sectionInput(this.#field, this.value);
		if (JSON.stringify(input) !== this.#saved) {
			this.saving = true;
			const studio = this.#guide.studio;
			// Held for a beat, so the answer is seen taken before the next screen comes.
			const result = await this.#guide.answer(() => studio.act('set_strategy', input));
			this.saving = false;
			if (!result) {
				// Said once, beside the editor.
				this.problem = studio.error ?? 'It could not be saved.';
				studio.error = null;
				return false;
			}
			studio.notice = null;
			this.#saved = JSON.stringify(input);
		}
		this.#guide.resume();
		return true;
	}

	/** Takes a draft: as it is (saved, and on to the next screen), or into the editor to change first. */
	async take(draft: AnyDraft, edit: boolean): Promise<void> {
		this.set(draftValue(draft) as T);
		if (edit) this.drafting.close();
		else if (await this.save()) this.drafting.close();
	}
}
