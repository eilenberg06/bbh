/**
 * What a social network's profile page says, in plain facts: which network it is, the handle, the
 * name without the network's own words around it, the bio without follower counts and slogans,
 * and whether the page is a wall (a login, a consent choice, a check for robots) rather than the
 * profile. Pure: it works on what `profile.ts` collected from the page, so every network's quirks
 * can be tested without opening it.
 */

export type NetworkId = 'instagram' | 'linkedin' | 'x' | 'tiktok' | 'youtube' | 'facebook' | 'threads' | 'pinterest' | 'bluesky' | 'web';

export type Network = { id: NetworkId; name: string };

const NETWORKS: { id: NetworkId; name: string; hosts: RegExp }[] = [
	{ id: 'instagram', name: 'Instagram', hosts: /(^|\.)instagram\.com$/ },
	{ id: 'linkedin', name: 'LinkedIn', hosts: /(^|\.)linkedin\.com$/ },
	{ id: 'x', name: 'X', hosts: /(^|\.)(x|twitter)\.com$/ },
	{ id: 'tiktok', name: 'TikTok', hosts: /(^|\.)tiktok\.com$/ },
	{ id: 'youtube', name: 'YouTube', hosts: /(^|\.)(youtube\.com|youtu\.be)$/ },
	{ id: 'facebook', name: 'Facebook', hosts: /(^|\.)(facebook\.com|fb\.com)$/ },
	{ id: 'threads', name: 'Threads', hosts: /(^|\.)threads\.(net|com)$/ },
	{ id: 'pinterest', name: 'Pinterest', hosts: /(^|\.)pinterest\.[a-z.]+$/ },
	{ id: 'bluesky', name: 'Bluesky', hosts: /(^|\.)bsky\.app$/ }
];

/** The network an address belongs to; any other site is `web`, read by its Open Graph tags. */
export function networkOf(url: string): Network {
	let host = '';
	try {
		host = new URL(url).hostname.toLowerCase();
	} catch {
		// Not an address: read as a plain web page.
	}
	const known = NETWORKS.find((network) => network.hosts.test(host));
	return known ? { id: known.id, name: known.name } : { id: 'web', name: host.replace(/^www\./, '') || 'the site' };
}

/** First path segments that are a network's own pages, not a profile. */
const NOT_HANDLES = /^(p|reel|reels|stories|explore|accounts|tv|status|i|home|search|hashtag|watch|shorts|feed|groups|pages|events|login|signup|share|intent|about|legal|privacy|help)$/i;

/**
 * The profile's handle as networks write it in links ("instagram.com/lumenandrye",
 * "youtube.com/@lumenandrye", "linkedin.com/company/lumen-rye"), from its address. The same form
 * the website reader finds in a site's links, so the two can be matched. `undefined` for an
 * address that is not a profile.
 */
export function handleOf(url: string): string | undefined {
	let parsed: URL;
	try {
		parsed = new URL(url);
	} catch {
		return undefined;
	}
	const network = networkOf(url);
	const parts = parsed.pathname.split('/').filter(Boolean).map(decodeURIComponent);
	const host = network.id === 'x' ? 'x.com' : parsed.hostname.replace(/^(www|m|mobile)\./, '');
	if (network.id === 'web' || !parts.length) return undefined;
	if (network.id === 'linkedin') return /^(company|in|school|showcase)$/.test(parts[0]) && parts[1] ? `${host}/${parts[0]}/${parts[1]}` : undefined;
	if (network.id === 'youtube') {
		if (parts[0].startsWith('@')) return `${host}/${parts[0]}`;
		return /^(c|user|channel)$/.test(parts[0]) && parts[1] ? `${host}/${parts[0]}/${parts[1]}` : undefined;
	}
	if (network.id === 'facebook' && parts[0] === 'profile.php') {
		const id = parsed.searchParams.get('id');
		return id ? `${host}/profile.php?id=${id}` : undefined;
	}
	if (network.id === 'bluesky') return parts[0] === 'profile' && parts[1] ? `${host}/profile/${parts[1]}` : undefined;
	if (NOT_HANDLES.test(parts[0].replace(/^@/, ''))) return undefined;
	return `${host}/${parts[0]}`;
}

/** The handle as people write it ("@lumenandrye"), from a `handleOf` value or a title. */
export function atHandle(handle: string | undefined): string | undefined {
	const last = handle?.split('/').pop()?.replace(/^@/, '');
	return last && /^[\w.-]{1,60}$/.test(last) ? `@${last}` : undefined;
}

/** Parts of a title that are the network speaking, not the profile. */
const FILLER = /^(instagram( photos and videos)?|linkedin|x|twitter|tiktok|youtube|facebook|threads(, say more)?|pinterest|bluesky|profile|official|home|posts|videos|on (x|twitter|tiktok|instagram))$/i;

/**
 * The name in a profile page's title ("Lumen & Rye (@lumenandrye) • Instagram photos and videos"
 * is "Lumen & Rye"), and the handle if the title carries one.
 */
export function nameFromTitle(title: string): { name?: string; handle?: string } {
	const text = title.replace(/\s+/g, ' ').trim();
	const handle = text.match(/\(@?([\w.-]{1,60})\)/)?.[1];
	const parts = text
		.split(/\s+(?:[|•·/–—-])\s+/)
		// The part with the handle is the profile's own, even if it is the network's name (Instagram's own account).
		.map((part) => ({ own: /\(@?[\w.-]{1,60}\)/.test(part), part }))
		.map(({ own, part }) => ({ own, part: part.replace(/\(@?[\w.-]{1,60}\)/, '').replace(/\s+on (?:X|Twitter|TikTok|Instagram)$/i, '').replace(/^\(\d+\)\s*/, '').trim() }))
		.filter(({ own, part }) => part && (own || !FILLER.test(part)))
		.map(({ part }) => part);
	return { name: parts[0], handle: handle ? `@${handle}` : undefined };
}

/** Counts a profile states ("1,234 Followers"), kept as they are written. */
export type Counts = Partial<Record<'followers' | 'following' | 'posts' | 'likes' | 'subscribers' | 'videos', string>>;

const COUNT = /(\d[\d.,]*\s?[KkMmBb]?)\s+(followers?|following|posts?|likes?|subscribers?|videos?)\b/gi;

/** Sentences networks put into every profile's description, around or instead of the bio. */
const BOILERPLATE = [
	/see instagram photos and videos from [^.:"]*(\([^)]*\))?/i,
	/watch the latest videos? (?:from|about) [^.]*(\([^)]*\))?\.?/i,
	/share your videos with friends, family,? and the world\.?/i,
	/enjoy the videos and music you love[^.]*\.?/i,
	/\bon tiktok\b\s*\|?/i,
	/\bfollowers on linkedin\.?/i,
	/\btalking about this\b\.?/i,
	/\bwere here\b\.?/i,
	/\bthe latest posts from @?[\w.-]+\.?/i,
	/^[^.:"]*\(@?[\w.-]+\)\s+on\s+(?:instagram|tiktok|x|twitter|threads):\s*/i,
	/^log into facebook[^.]*\.?/i
];

/**
 * The bio in a profile's description, without the counts and the network's own sentences, and the
 * counts it stated. `bio` is `undefined` if nothing of the profile's own words is left.
 */
export function bioFromDescription(description: string, name?: string): { bio?: string; counts: Counts } {
	const counts: Counts = {};
	let text = description.replace(/\s+/g, ' ').trim();
	for (const [, value, word] of text.matchAll(COUNT)) {
		const key = word.toLowerCase().replace(/s$/, '') as string;
		const field = (key === 'following' ? 'following' : `${key}s`) as keyof Counts;
		counts[field] ??= value.replace(/\s/g, '');
	}
	text = text.replace(COUNT, ' ');
	for (const pattern of BOILERPLATE) text = text.replace(pattern, ' ');
	// What is left of a count list is punctuation: "1,234 Followers, 56 Following, 78 Posts - ".
	text = text
		.replace(/^\s*(?:[,.;:|·•-]\s*)+/, '')
		.replace(/\s*(?:[,;|·•-]\s*)+$/, '')
		.replace(/\s{2,}/g, ' ')
		.replace(/^"(.*)"$/, '$1')
		.trim();
	// The name alone, or the name with a place ("Lumen & Rye, Berlin."), is no bio.
	if (name && text.replace(/[.,\s]+$/, '').toLowerCase().startsWith(name.toLowerCase()) && text.length < name.length + 30 && !/[.!?].+/.test(text.slice(name.length)))
		text = '';
	return { bio: /[\p{L}]{2}/u.test(text) && text.length >= 3 ? text : undefined, counts };
}

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** A post's age or date as networks print it: "4h", "1d", "2w", "Nov 26", "Nov 26, 2025", "Edited". */
const AGE = /^(?:\d+\s?(?:s|m|h|d|w|mo|y)\b|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? \d{1,2}(?:, \d{4})?|edited\b|•)\s*/i;

/**
 * A post's own words, without what the network prints around them when the whole post is read:
 * the author and handle before, the follower count and age, and the counts and buttons after
 * ("2.2K 15K 2.1M", "Like Comment Share").
 */
export function cleanPost(text: string, name?: string): string {
	let words = text.replace(/\s+/g, ' ').trim();
	if (name) words = words.replace(new RegExp(`^${escape(name)}\\s+`, 'i'), '');
	for (let i = 0; i < 4; i++)
		words = words
			.replace(/^@[\w.-]+\s+/, '')
			.replace(/^[\d.,]+[KMB]?\s+followers\s+/i, '')
			.replace(AGE, '');
	for (let i = 0; i < 4; i++)
		words = words
			.replace(/\s+(?:like|comment|share|repost|send|play video)$/i, '')
			.replace(/(?:\s+\d(?:[\d.,]*\d)?[KMB]?)*\s+\d(?:[\d.,]*\d)?\s*comments?$/i, '')
			// Two or more counts in a row (replies, reposts, likes, views); a single number may be the post's own.
			.replace(/(?:\s+\d(?:[\d.,]*\d)?[KMB]?){2,}$/, '')
			.replace(/\s+\d{1,2}:\d{2}$/, '');
	return words.trim();
}

/** What the page collected, as far as the wall check needs it. */
export type PageSeen = {
	status: number;
	/** The address the page ended up at, after redirects. */
	finalUrl: string;
	title: string;
	/** The page's visible words (the start is enough). */
	text: string;
	/** True if the profile's own words or pictures were found (a bio, a post, an avatar). */
	readable: boolean;
};

export type Wall = { kind: 'login' | 'consent' | 'robots' | 'refused'; note: string };

const INSTEAD = 'To bring it in anyway, upload screenshots of the profile and a few posts as images, and paste the bio as a text source.';

/**
 * Whether the page is a wall instead of the profile, and the note that tells the person what to do.
 * A wall is never worked around: no logging in, no consent clicked, no check for robots passed.
 * `undefined` if the page is the profile (or as much of it as the network shows to visitors).
 */
export function wallOf(page: PageSeen, network: Network): Wall | undefined {
	const where = network.name;
	const url = page.finalUrl.toLowerCase();
	const start = `${page.title}\n${page.text.slice(0, 3000)}`;
	if (/consent\.(youtube|google)\.|\/consent\b|\bprivacy-?consent\b/.test(url) || (!page.readable && /before you continue|cookie(s)? (settings|consent|choices)|accept (all )?cookies/i.test(start)))
		return { kind: 'consent', note: `${where} asks for a cookie or consent choice before it shows the profile, and this server does not make that choice for you. ${INSTEAD}` };
	if (/captcha|\/challenge|\/checkpoint\b|cdn-cgi\/challenge/.test(url) || /verify (that )?you('re| are) (a )?human|are you a robot|unusual traffic|checking (if the site connection is secure|your browser)|just a moment\.\.\.|enable js and disable any ad ?blocker|press (&|and) hold/i.test(start))
		return { kind: 'robots', note: `${where} answered with a check for robots instead of the profile, so it was not read. ${INSTEAD}` };
	if (/\/(accounts\/)?login\b|\/signin\b|\/authwall\b|\/i\/flow\/login|\/uas\/login|\/signup\b/.test(new URL(page.finalUrl, 'http://x').pathname.toLowerCase()) || /authwall/.test(url))
		return { kind: 'login', note: `${where} shows a login page instead of the profile to visitors who are not logged in. ${INSTEAD}` };
	if ([401, 403, 429, 999].includes(page.status))
		return {
			kind: 'refused',
			note: `${where} refused to show the profile to this server (HTTP ${page.status}${page.status === 429 ? ', too many requests' : ''}). ${INSTEAD}`
		};
	if (!page.readable && /\b(log ?in|sign ?in|sign up|join (now|linkedin))\b.{0,40}\b(to (see|view|continue)|to keep)|you must (log|sign) in|log into facebook|create an account to/i.test(start))
		return { kind: 'login', note: `${where} shows this profile only to people who are logged in. ${INSTEAD}` };
	return undefined;
}

/**
 * A browser failure that is the network turning the visit away (an empty error page, a loop of
 * redirects to a login), rather than a wrong address. `undefined` for any other failure.
 */
export function wallOfFailure(message: string, network: Network): Wall | undefined {
	if (/ERR_HTTP_RESPONSE_CODE_FAILURE|ERR_BLOCKED_BY_RESPONSE|ERR_INVALID_RESPONSE/.test(message))
		return {
			kind: 'refused',
			note: `${network.name} answered with an error page instead of the profile; it may be limiting how often this server visits. Try reading it again later. ${INSTEAD}`
		};
	if (/ERR_TOO_MANY_REDIRECTS/.test(message))
		return { kind: 'login', note: `${network.name} kept sending this server to another page (usually a login) instead of the profile. ${INSTEAD}` };
	return undefined;
}

/** True if the page says the profile does not exist (an address that is wrong, not a wall). */
export function isMissing(page: Pick<PageSeen, 'status' | 'title' | 'text'>): boolean {
	if (page.status === 404 || page.status === 410) return true;
	return /this (page|account) (isn't|is not|doesn't|does not) (available|exist)|sorry, this page isn't available|this account doesn't exist|page not found|couldn't find this account|this content isn't available/i.test(
		`${page.title}\n${page.text.slice(0, 1500)}`
	);
}

type Ld = Record<string, unknown>;

const text = (value: unknown) => (typeof value === 'string' && value.trim() ? value.trim() : undefined);
const imageUrl = (value: unknown): string | undefined =>
	text(value) ?? (Array.isArray(value) ? imageUrl(value[0]) : value && typeof value === 'object' ? (text((value as Ld).url) ?? text((value as Ld).contentUrl)) : undefined);
const types = (item: Ld) => [item['@type']].flat().map(String);

/**
 * The profile in the page's structured data (JSON-LD: a `ProfilePage` with its person or
 * organisation, or one of those alone), and the texts of posts it lists.
 */
export function fromStructuredData(blocks: unknown[]): { name?: string; handle?: string; bio?: string; image?: string; posts: string[] } {
	const items: Ld[] = [];
	const visit = (value: unknown) => {
		if (Array.isArray(value)) value.forEach(visit);
		else if (value && typeof value === 'object') {
			const item = value as Ld;
			items.push(item);
			if (item['@graph']) visit(item['@graph']);
			if (item.mainEntity) visit(item.mainEntity);
		}
	};
	visit(blocks);
	const who = items.find((item) => types(item).some((type) => /^(Person|Organization|Corporation|LocalBusiness|Brand)$/.test(type)));
	const posts = items
		.filter((item) => types(item).some((type) => /Posting|Article|VideoObject|ImageObject/.test(type)))
		.map((item) => text(item.articleBody) ?? text(item.description) ?? text(item.headline) ?? text(item.name))
		.filter((post): post is string => !!post);
	return {
		name: text(who?.name),
		handle: atHandle(text(who?.alternateName) ?? text(who?.identifier)),
		bio: text(who?.description),
		image: imageUrl(who?.image) ?? imageUrl(who?.logo),
		posts: [...new Set(posts)]
	};
}
