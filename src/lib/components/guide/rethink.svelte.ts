import type { Confirmation, ShownMessage } from '#lib/studio.ts';
import { firstSentence } from '#lib/studio/client.svelte.ts';
import { personError } from '#lib/components/studio/shell/frame.ts';
import type { Guide } from './guide.svelte.ts';

/**
 * "None of these" on a screen whose new options come from the studio's assistant: the person's
 * words go to it as a turn of the studio's conversation, and the screen stays while it works. New
 * options then arrive on the table by themselves. Where it answers without new options, its first
 * sentence is shown under the field; where it asks for something only the person may do (a card of
 * the studio's chat), the card's one sentence is shown with "Do it" and "No", answered through the
 * same endpoint the chat uses.
 */
export class Rethink {
	/** The assistant's answer, when it put nothing new on the table. */
	reply = $state<string | null>(null);
	problem = $state<string | null>(null);
	/** The reply the cards belong to; read live, so a card answered elsewhere updates here too. */
	message = $state<ShownMessage | null>(null);

	#guide: Guide;
	#table: () => string;

	/** `table` says what is on the table now, so the screen can tell whether anything new arrived. */
	constructor(guide: Guide, table: () => string) {
		this.#guide = guide;
		this.#table = table;
	}

	get asking(): boolean {
		return this.#guide.own.includes('note');
	}

	/** The cards of the last reply that still wait for the person. */
	get cards(): Confirmation[] {
		return (this.message?.confirm ?? []).filter((card) => card.state === 'waiting');
	}

	async ask(words: string): Promise<boolean> {
		const studio = this.#guide.studio;
		if (this.asking || studio.isBusy('chat')) return false;
		this.reply = null;
		this.problem = null;
		this.message = null;
		const before = this.#table();
		studio.error = null;
		await this.#guide.during('note', () => studio.send(words));
		const last = studio.messages.findLast((message) => message.role === 'assistant') ?? null;
		this.message = last;
		if (studio.error) {
			this.problem = personError(studio.error);
			studio.error = null;
		} else if (this.#table() === before && last?.text.trim()) this.reply = firstSentence(last.text);
		else if (this.#table() === before && !this.cards.length) this.reply = 'Nothing new came back. Say it another way, or pick one of these.';
		return !this.problem;
	}

	async answer(card: Confirmation, yes: boolean): Promise<void> {
		const studio = this.#guide.studio;
		const result = await studio.answer(card.id, yes);
		if (!result && studio.error) {
			this.problem = personError(studio.error);
			studio.error = null;
		}
	}
}
