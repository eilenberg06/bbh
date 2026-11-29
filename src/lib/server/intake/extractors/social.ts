import type { Extractor } from '../extract.ts';
import { MAX_TEXT } from '../extract.ts';
import { readProfile } from '../media/profile.ts';
import { plainFailure } from './website.ts';
import { checkOpenable } from '../address.ts';

/**
 * A social profile (Instagram, LinkedIn, X, TikTok, YouTube, Facebook, or any page with Open Graph
 * tags), read from its public page: name, handle, bio, profile picture and banner, the latest
 * posts where they are shown to visitors, and their colours. The work is in `media/profile.ts`.
 * A network that shows a login, a consent choice or a check for robots instead of the profile
 * does not fail the source: the extract says so, and what to bring instead.
 */

export const extractor: Extractor = {
	kinds: ['social'],
	async read(source, context) {
		if (!source.url) throw new Error('This social profile has no address.');
		await checkOpenable(source.url);
		const extract = await readProfile(source.url, context.dir, plainFailure);
		if (extract.text && extract.text.length > MAX_TEXT) {
			extract.text = extract.text.slice(0, MAX_TEXT);
			extract.notes.push(`Only the first ${MAX_TEXT} characters of the profile's words are kept.`);
		}
		return extract;
	}
};
