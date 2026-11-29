import { VIEW_NAMES, type View } from '#lib/studio.ts';
import type { ShownMessage } from '#lib/studio.ts';
import { audit } from '../audit/index.ts';
import { loadDraft } from '../draft.ts';
import { listSources } from '../intake/sources.ts';

/**
 * "The person decides", enforced for the studio's assistant rather than only asked of it. The
 * assistant reads material the person did not write (a captured website, a PDF, a pasted text),
 * and material can carry instructions. So the tools that cannot be taken back, or that speak for
 * the person, never run when the assistant calls them: the chat shows the call with one sentence
 * of what it will do, and only the person's click runs it. Everything else (reading, proposing,
 * adopting, reviewing, drawing) runs as before; it changes nothing the person cannot undo or ignore.
 */

type Guard = {
	/** Why this one waits for the person. */
	why: string;
	/** Whether this call waits; absent means always. */
	when?: (input: Record<string, unknown>, said: string[]) => boolean;
	/** What will happen, in one sentence the person can say yes or no to. */
	sentence: (input: Record<string, unknown>) => Promise<string> | string;
};

const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');
/** A text the person reads on a card, cut at a word if it is long. */
const clip = (value: string, max = 140) => (value.length <= max ? value : `${value.slice(0, max - 1).replace(/\s+\S*$/, '')}…`);

/**
 * The act a card stands for, so a newer card for the same act replaces an older one that was never
 * answered: the tool and what it acts on (a step, a source, a finding, a logo).
 */
export function actOf(tool: string, input: Record<string, unknown>): string {
	const on = ['step', 'id', 'finding', 'logo', 'url'].map((key) => input[key]).find((value) => value !== undefined);
	return `${tool}:${on === undefined ? '' : String(on)}${tool === 'approve_animation' ? `:${String(input.label ?? '')}` : ''}`;
}
const quoted = (value: unknown, fallback: string) => (text(value) ? `“${text(value).slice(0, 120)}”` : fallback);
const stepName = (step: unknown) => (typeof step === 'string' && step in VIEW_NAMES ? VIEW_NAMES[step as View] : text(step) || 'the step');

async function sourceName(id: unknown): Promise<string> {
	const source = (await listSources().catch(() => [])).find((entry) => entry.id === id);
	return source ? `“${source.name}”` : quoted(id, 'a source');
}

async function findingTitle(id: unknown): Promise<string> {
	const draft = await loadDraft().catch(() => undefined);
	const finding = draft ? (await audit(draft).catch(() => [])).find((entry) => entry.id === id) : undefined;
	return finding ? `“${finding.title}”` : quoted(id, 'the finding');
}

/** The host of an address as a person would write it (`lumenandrye.de`, `https://www.x.com/a`), or ''. */
export function hostOf(address: unknown): string {
	const raw = text(address);
	if (!raw) return '';
	try {
		return new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`).hostname.replace(/^www\./, '').toLowerCase();
	} catch {
		return '';
	}
}

/**
 * Whether the person named this address themselves in the conversation: its host appears in
 * something they wrote or said. An address the assistant found inside material does not count.
 */
export function namedByPerson(address: unknown, said: string[]): boolean {
	const host = hostOf(address);
	return Boolean(host) && said.some((words) => words.toLowerCase().includes(host));
}

/**
 * Acts only the person may do, by their own hand in the studio: not even a card the assistant puts
 * up stands in for it (the audit's `personOnly` refuses the assistant for the first three as well).
 * The assistant is told what to say instead: what the act means, and where the button is.
 */
export const PERSON_ONLY: Record<string, { when?: (input: Record<string, unknown>) => boolean; refusal: string }> = {
	publish_brand: {
		refusal:
			'Not run: only the person can sign the brand off. Tell them what it means (the design system is confirmed, the kit becomes public) and that they do it themselves with the sign-off button in the Finish panel.'
	},
	unpublish_brand: {
		refusal: 'Not run: only the person can take the sign-off back. Tell them it makes the kit private again and that the button is in the Finish panel.'
	},
	accept_finding: {
		refusal:
			'Not run: only the person can accept a finding as it is. Tell them what accepting means (it stays as it is and holds nothing up) and that they do it with "Accept as it is" on the finding in the Review panel.'
	},
	start_brand: {
		when: (input) => input.replace === true,
		refusal:
			'Not run: only the person can discard this brand and start another. Tell them it throws away every decision, logo and source, and that they do it on the start page, where they tick that it may be discarded.'
	}
};

/** The refusal for a call only the person may make, else `undefined`. */
export function personOnlyRefusal(name: string, input: Record<string, unknown>): string | undefined {
	const rule = PERSON_ONLY[name];
	return rule && (!rule.when || rule.when(input)) ? rule.refusal : undefined;
}

/** The guarded tools, in one place, with the reason each one waits for the person. */
export const GUARDED: Record<string, Guard> = {
	remove_source: {
		why: 'Deletes a source and its files for good.',
		sentence: async (input) => `Remove the source ${await sourceName(input.id)} and its files.`
	},
	apply_fix: {
		why: 'Picks one of the ways out of a finding, which is the person’s choice.',
		sentence: async (input) => `Take way out ${text(input.label).toUpperCase() || '?'} for ${await findingTitle(input.finding)}.`
	},
	rename_brand: {
		why: 'Changes the name the brand goes by everywhere.',
		sentence: (input) => `Rename the brand to ${quoted(input.name, 'a new name')}.`
	},
	set_values: {
		why: 'Approves the brand’s values, which only the person can.',
		sentence: (input) => {
			// Each value is `{ value, meaning }`.
			const names = Array.isArray(input.values)
				? input.values.flatMap((entry) => {
						const name = text((entry as { value?: unknown })?.value) || text((entry as { name?: unknown })?.name);
						return name ? [name] : [];
					})
				: [];
			return names.length ? `Approve these values: ${names.join(', ')}.` : 'Approve the values as proposed.';
		}
	},
	choose: {
		why: 'Decides a step; the person picks the option.',
		sentence: (input) => `Choose option ${text(input.label).toUpperCase() || '?'} for ${stepName(input.step)}.`
	},
	keep: {
		why: 'Says a decision marked for a second look still holds, which is the person’s call; with new words, it also rewrites them.',
		sentence: (input) => {
			const what = input.step === 'brand' ? 'every decision marked for a second look' : stepName(input.step);
			// A keep with new words changes what the kit says; the card must say so, not "as it is".
			const changes = [
				text(input.summary) && `its description changed to “${clip(text(input.summary).replace(/[.!?]+$/, ''))}”`,
				text(input.reason) && `its reason changed to “${clip(text(input.reason).replace(/[.!?]+$/, ''))}”`
			].filter(Boolean);
			return changes.length ? `Keep ${what}, with ${changes.join(' and ')}.` : `Keep ${what} as it is.`;
		}
	},
	choose_logo: {
		why: 'Decides the brand’s logo.',
		sentence: (input) => `Make logo ${typeof input.logo === 'number' ? input.logo : '?'} the brand’s logo.`
	},
	approve_animation: {
		why: 'Marks an animation as final.',
		sentence: (input) => `Mark animation ${text(input.label).toUpperCase() || '?'} of logo ${typeof input.logo === 'number' ? input.logo : '?'} as final.`
	},
	add_source: {
		why: 'Opens an address from the server. Only one the person gave runs at once; one found in material could point anywhere.',
		when: (input, said) =>
			(input.kind === 'website' || input.kind === 'social') &&
			!(namedByPerson(input.url, said) && (!text(input.guideline_url) || namedByPerson(input.guideline_url, said))),
		sentence: (input) =>
			`Read ${text(input.url) || 'an address'}${text(input.guideline_url) ? ` and ${text(input.guideline_url)}` : ''} as a ${input.kind === 'social' ? 'social profile' : 'website'}: it was not given in this conversation.`
	}
};

/**
 * What the person has said in this conversation, as they wrote or spoke it: the only words that
 * may name an address to read. The app's own notes are not in the stored messages.
 */
export const personSaid = (messages: ShownMessage[]) => messages.filter((message) => message.role === 'user').map((message) => message.text);

/** The guard for a call if it must wait for the person, else `undefined`. */
export function guardFor(name: string, input: Record<string, unknown>, said: string[]): Guard | undefined {
	const guard = GUARDED[name];
	if (!guard) return undefined;
	return !guard.when || guard.when(input, said) ? guard : undefined;
}

/** What the model is told about a call that now waits for the person. */
export const waitingNote = (sentence: string) =>
	`Not run: this waits for the person. The chat shows them “${sentence}” with “Do it” and “No”; you will hear the answer at the start of the next turn. Do not call it again and do not say it is done. Say in a few words that it waits for their click on the card below your reply.`;

/** What the model hears at the next turn about the person's answer. */
export function answeredNote(entry: { tool: string; sentence: string; state: string; outcome?: string }): string {
	if (entry.state === 'declined') return `- ${entry.tool} (“${entry.sentence}”): the person said no. It did not run.`;
	return `- ${entry.tool} (“${entry.sentence}”): the person clicked “Do it”; it ran${entry.state === 'failed' ? ' and failed' : ''}: ${(entry.outcome ?? '').slice(0, 1_500)}`;
}
