/**
 * Thrown by an adopter that could not run for want of a model. `adoptBrand` reports the area as
 * skipped, not as failed: nothing went wrong, and the message says how to get it read. A file of
 * its own, so adopters can import it without importing `index.ts`, which loads every adopter.
 */
export class Skipped extends Error {
	override name = 'Skipped';
}
