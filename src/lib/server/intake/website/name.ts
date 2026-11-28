/**
 * What a website calls its brand. A page title often carries a tagline next to the name ("Lumen &
 * Rye: slow bread, baked before sunrise"), and taking the wrong half names the brand after its
 * tagline. The name is taken from what a site states most plainly: its `og:site_name`, then the
 * label of its logo, then the part of the page titles that recurs on every page, and only then
 * from guesses. Pure functions, shared by the capture (`capture/run.ts`) and the website reader.
 */

export type NameFrom = 'site name' | 'logo' | 'page titles' | 'Claude' | 'title' | 'address';

export type NameClues = {
	/** The homepage's `og:site_name`. */
	siteName?: string | null;
	/** Labels of the logo: an SVG's `aria-label` or `<title>`, an image's alt text. */
	logoLabels?: string[];
	/** The titles of the pages read, homepage first. Repeats are fine. */
	titles: string[];
	/** The host name of the site, to recognise the part of a single title that names it. */
	host?: string;
	/** The name Claude read from the site, when the analysis ran. */
	claude?: string | null;
};

/** The separators sites put between the parts of a title: "Name | Page", "Page – Name", "Name: tagline". */
const SEPARATOR = /\s+[|–—·•»/-]\s+|\s*[|·•»]\s*|:\s+/;

/** Words that label a logo or a page without being a name. */
const GENERIC = /^(logo|home|homepage|start|startseite|welcome|menu|brand|index|untitled|page|website|site)$/i;

const decode = (text: string) =>
	text
		.replace(/&#x([0-9a-f]+);/gi, (_, code: string) => String.fromCodePoint(parseInt(code, 16)))
		.replace(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(Number(code)))
		.replace(/&quot;/g, '"')
		.replace(/&apos;|&#39;/g, "'")
		.replace(/&lt;/g, '<')
		.replace(/&gt;/g, '>')
		.replace(/&nbsp;/g, ' ')
		.replace(/&amp;/g, '&');

const tidy = (text: string) => decode(text).replace(/\s+/g, ' ').trim();

/** Letters and digits only, `&` as "and": "Lumen & Rye" and lumenandrye.com compare equal. */
const compact = (text: string) => text.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]/g, '');

/** True for a phrase that reads as a tagline or a sentence rather than a name. */
export function looksLikeTagline(text: string): boolean {
	const words = text.trim().split(/\s+/).filter(Boolean);
	if (!words.length) return false;
	if (words.length >= 5) return true;
	if (/[,;!?]/.test(text) || /\.$/.test(text.trim())) return true;
	// "slow bread": a name starts with a capital or a digit; two lowercase words are a phrase.
	return words.length >= 2 && /^[a-z]/.test(words[0]) && words.every((word) => !/[A-Z]/.test(word));
}

/** A label cleaned of "logo" and the like, or `undefined` if nothing that could be a name is left. */
export function cleanLabel(given: string | null | undefined): string | undefined {
	if (!given) return undefined;
	const text = tidy(given)
		.replace(/^(the\s+)?logo\s+(of|for|von)\s+/i, '')
		.replace(/\s*[-–—|:]?\s*(logo(type)?|wordmark|home(page)?|startseite)$/i, '')
		.replace(/^(logo|home)\s*[-–—|:]\s*/i, '')
		.trim();
	if (!text || text.length > 40 || GENERIC.test(text) || looksLikeTagline(text)) return undefined;
	return text;
}

/** The label an SVG logo carries for screen readers or as its title, or its live text. */
export function logoLabel(svg: string): string | undefined {
	const root = svg.match(/<svg\b[^>]*>/i)?.[0] ?? '';
	const aria = root.match(/\saria-label\s*=\s*("([^"]*)"|'([^']*)')/i);
	const title = svg.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1];
	const text = [...svg.matchAll(/<text\b[^>]*>([\s\S]*?)<\/text>/gi)].map((match) => match[1].replace(/<[^>]+>/g, '')).join(' ');
	return cleanLabel(aria?.[2] ?? aria?.[3]) ?? cleanLabel(title) ?? cleanLabel(text);
}

/** The parts of a title, cleaned: "About: Lumen &amp; Rye" gives "About" and "Lumen & Rye". */
export const titleParts = (title: string) =>
	tidy(title)
		.split(SEPARATOR)
		.map((part) => part.trim())
		.filter(Boolean);

/** The part that recurs across the titles of different pages, if one does. */
function recurringPart(titles: string[]): string | undefined {
	const distinct = [...new Set(titles.map(tidy).filter(Boolean))];
	if (distinct.length < 2) return undefined;
	const counts = new Map<string, { text: string; count: number }>();
	for (const title of distinct)
		for (const part of new Set(titleParts(title))) {
			const key = compact(part);
			if (!key) continue;
			const entry = counts.get(key) ?? { text: part, count: 0 };
			entry.count++;
			counts.set(key, entry);
		}
	const best = [...counts.values()]
		.filter((entry) => entry.count >= 2 && cleanLabel(entry.text))
		.sort((a, b) => b.count - a.count || a.text.length - b.text.length)[0];
	return best && cleanLabel(best.text);
}

const isAddress = (host: string) => /^(localhost|\d+\.\d+\.\d+\.\d+|\[[0-9a-f:]+\])$/i.test(host);

/** The main label of a host: "www.lumenandrye.com" gives "lumenandrye". Nothing for a local address. */
const hostLabel = (host?: string) => {
	const plain = host?.replace(/^www\./, '').replace(/:\d+$/, '');
	if (!plain || isAddress(plain)) return undefined;
	return plain.split('.')[0];
};

/** The part of one title that names the brand. */
function fromTitle(title: string, host?: string): string | undefined {
	const parts = titleParts(title);
	const label = hostLabel(host);
	if (label) {
		const key = compact(label);
		const named = parts.find((part) => {
			const own = compact(part);
			return own && (own === key || (own.length >= 3 && key.includes(own)) || (key.length >= 3 && own.includes(key)));
		});
		if (named && cleanLabel(named)) return cleanLabel(named);
	}
	const names = parts.map(cleanLabel).filter((part): part is string => !!part);
	// "Home | Acme" and "Acme: bread for everyone" both leave one plain candidate.
	if (names.length === 1) return names[0];
	// Several plain parts ("Bread – Acme"): sites put the page first and the name last more often.
	return names.length ? names.at(-1) : undefined;
}

/** The brand's name, and what it was taken from. */
export function brandName(clues: NameClues): { name: string; from: NameFrom } {
	const site = cleanLabel(clues.siteName);
	if (site) return { name: site, from: 'site name' };
	const logo = (clues.logoLabels ?? []).map(cleanLabel).find(Boolean);
	if (logo) return { name: logo, from: 'logo' };
	const recurring = recurringPart(clues.titles);
	if (recurring) return { name: recurring, from: 'page titles' };
	const claude = cleanLabel(clues.claude);
	if (claude) return { name: claude, from: 'Claude' };
	const home = clues.titles.map((title) => fromTitle(title, clues.host)).find(Boolean);
	if (home) return { name: home, from: 'title' };
	const label = hostLabel(clues.host);
	if (label) return { name: label.charAt(0).toUpperCase() + label.slice(1), from: 'address' };
	const first = clues.titles.map(tidy).find(Boolean);
	return { name: (first ?? clues.host ?? 'Website').slice(0, 40), from: 'title' };
}

const plain = (text: string) => compact(text.replace(/[.!?]+$/, ''));

/**
 * The tagline the homepage title carries beside the name, if it carries one: "Lumen & Rye: slow
 * bread, baked before sunrise" gives the tagline. A headline with the same words is preferred, for
 * the way the site writes it ("Slow bread, baked before sunrise.").
 */
export function taglineOf(homeTitle: string, name: string, headlines: string[] = []): string | undefined {
	const parts = titleParts(homeTitle);
	if (parts.length < 2 || !parts.some((part) => compact(part) === compact(name))) return undefined;
	const rest = parts.filter((part) => compact(part) !== compact(name));
	const tagline = rest.find((part) => looksLikeTagline(part) || part.split(/\s+/).length >= 2);
	if (!tagline || tagline.length > 120) return undefined;
	const written = headlines.map(tidy).find((headline) => plain(headline) === plain(tagline));
	return written ?? tagline.charAt(0).toUpperCase() + tagline.slice(1);
}
