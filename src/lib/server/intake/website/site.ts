import fs from 'node:fs';
import path from 'node:path';
import type { NameFrom } from './name.ts';

/**
 * What a capture keeps beside its `brand.json` for the website reader: the facts a page states
 * (its name and where that came from, the description, the tagline) and the readable words of
 * every page, which `brand.json` does not hold. Written by `capture/run.ts` as `site.json` in the
 * capture's folder. A capture made before this file existed has none; the reader then works from
 * `brand.json` alone.
 */

export const SITE_FILE = 'site.json';

export type SitePage = { url: string; title: string; kind: 'site' | 'guideline'; text: string };

export type SiteFacts = {
	name: string;
	nameFrom: NameFrom;
	/** `og:site_name` of the homepage, as it stands. */
	siteName?: string;
	/** The homepage's meta description. */
	description?: string;
	tagline?: string;
	themeColor?: string;
	/** Profile addresses on social networks the pages link to ("instagram.com/lumenandrye"). */
	handles?: string[];
	/** Every page read, homepage first, with its text (capped per page). */
	pages: SitePage[];
	/** What the capture could not open, in plain words ("/shop: Timeout 30000ms exceeded"). */
	skipped: string[];
	/** Set when the address given cut the connection and its other form (www or bare) was read. */
	readInstead?: { given: string; read: string };
};

/** The most text kept per page: enough for voice and strategy, small enough to keep many pages. */
export const PAGE_TEXT = 8_000;

/** The site facts of a capture, or `undefined` if it has none or they cannot be read. */
export function readSiteFacts(captureDir: string): SiteFacts | undefined {
	try {
		const facts = JSON.parse(fs.readFileSync(path.join(captureDir, SITE_FILE), 'utf8')) as SiteFacts;
		return facts && typeof facts.name === 'string' && Array.isArray(facts.pages) ? facts : undefined;
	} catch {
		return undefined;
	}
}

const SOCIAL = /^(?:www\.|m\.)?(instagram\.com|facebook\.com|linkedin\.com|x\.com|twitter\.com|tiktok\.com|youtube\.com|threads\.net|pinterest\.com|bsky\.app)$/i;

/** Paths on those networks that are not a profile: sharing, logins, the network's own pages. */
const NOT_A_PROFILE = /^\/(share|sharer|intent|login|signup|home|explore|watch|hashtag|search|legal|policies|help|about|privacy|terms)(\/|\.|$)/i;

/**
 * The brand's profiles on social networks, from the links of its pages: "instagram.com/lumenandrye".
 * At most one per network, the most linked first; links to share a page or to log in are left out.
 */
export function socialHandles(hrefs: string[]): string[] {
	const counts = new Map<string, { handle: string; count: number }>();
	for (const href of hrefs) {
		let url: URL;
		try {
			url = new URL(href);
		} catch {
			continue;
		}
		const network = url.host.match(SOCIAL)?.[1]?.toLowerCase().replace('twitter.com', 'x.com');
		const first = url.pathname.split('/').filter(Boolean).slice(0, url.host.includes('linkedin') || url.host.includes('youtube') ? 2 : 1);
		if (!network || !first.length || NOT_A_PROFILE.test(url.pathname)) continue;
		const handle = `${network}/${first.join('/')}`;
		const entry = counts.get(network) ?? { handle, count: 0 };
		if (entry.handle === handle) entry.count++;
		counts.set(network, entry);
	}
	return [...counts.values()].sort((a, b) => b.count - a.count).map((entry) => entry.handle);
}
