import type { Held } from './foundation.ts';

/**
 * What the person is typing in the Strategy and Values panels, kept outside the components: a
 * panel that is closed and opened again (or a section that is drawn again after a refresh) finds
 * the unsaved text where it was. Keys start with the brand's `createdAt`, so a brand started anew
 * does not inherit the old brand's edits. Lives as long as the page.
 */
export const held: Record<string, Held<unknown>> = $state({});

/** Sections saved from this page, by key: the reading's "from the material" no longer describes them. */
export const savedHere: Record<string, true> = $state({});

/** Panels that are in the middle of something (changing decided values), by key, so it stays open across a visit elsewhere. */
export const open: Record<string, true> = $state({});

export const keyOf = (createdAt: string | undefined, what: string) => `${createdAt ?? 'none'}|${what}`;

let last: Promise<unknown> = Promise.resolve();

/**
 * Runs the panels' saves one after another. `set_strategy` reads, changes and writes the whole
 * draft, so two sections saved at the same moment (a click here, Ctrl+Enter there) could each
 * write over the other's change.
 */
export function inTurn<T>(work: () => Promise<T>): Promise<T> {
	const run = last.then(work, work);
	last = run.catch(() => {});
	return run;
}
