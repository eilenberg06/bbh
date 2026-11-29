import { createHash } from 'node:crypto';
import { mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { Page } from 'playwright';
import type { Extract, SeenImage, SeenLogo } from '#lib/intake.ts';
import { launchOutwardBrowser } from '../../capture/crawl/crawl.ts';
import { contextIdentity, dressPage, identityOf } from '../../capture/identity.ts';
import { palette, type Sample } from './colors.ts';
import { atHandle, bioFromDescription, cleanPost, fromStructuredData, handleOf, isMissing, nameFromTitle, networkOf, wallOf, wallOfFailure, type Counts, type Network, type Wall } from './networks.ts';
import { decode, pictureType } from './pixels.ts';
import { isPublicAddress, privateAddressMessage } from '../address.ts';
import { startGuard } from '../guard-proxy.ts';

/**
 * Reads a public social profile (Instagram, LinkedIn, X, TikTok, YouTube, Facebook, or any page
 * with Open Graph tags): name, handle, bio, the profile picture and banner as files, the latest
 * posts' texts and pictures where the network shows them to visitors, and the colours of those
 * pictures.
 *
 * It is gentle on purpose: the profile is opened once, in the capture's browser, and the pictures
 * are taken from what the page loaded anyway (at most a few more are fetched, such as an
 * `og:image` the page does not show). It never logs in, never clicks a consent away and never
 * tries to pass a check for robots; such a wall ends as a note that says what to do instead.
 */

/** The most posts kept, with their pictures. */
const MOST_POSTS = 6;

/** The most pictures fetched that the page did not load itself. */
const MOST_FETCHES = 3;

/** Pictures larger than this are not kept (a profile picture is far smaller). */
const LARGEST_PICTURE = 8 * 1024 * 1024;

/** The most text kept per post. */
const POST_TEXT = 600;

/** Files this reader writes in the source's folder; cleared before each reading. */
const OWN_FILE = /^(avatar|banner|share)\.[a-z]+$/;
const POSTS_FOLDER = 'posts';

/** A picture on the page, where it is and what is said about it. */
export type PagePicture = {
	src: string;
	alt: string;
	/** Its own size in pixels. */
	width: number;
	height: number;
	/** Where it is shown on the page, in CSS pixels from the top left of the page. */
	x: number;
	y: number;
	w: number;
	h: number;
	/** Shown as a circle (a profile picture usually is). */
	round: boolean;
	/** Inside a post. */
	inPost: boolean;
	/** Its alt text, class, id and link, lower case: words like "avatar" or "banner" are in here. */
	hint: string;
};

/** What the page holds, collected inside the page. */
type Collected = {
	title: string;
	meta: Record<string, string>;
	structured: unknown[];
	pictures: PagePicture[];
	posts: string[];
	text: string;
	viewport: number;
};

/** Runs inside the profile page. Plain DOM reading; nothing on the page is clicked or changed. */
function collect(postText: number): Collected {
	const meta: Record<string, string> = {};
	for (const element of Array.from(document.querySelectorAll('meta[property], meta[name], meta[itemprop]'))) {
		const key = (element.getAttribute('property') || element.getAttribute('name') || element.getAttribute('itemprop') || '').toLowerCase();
		const content = element.getAttribute('content')?.trim();
		if (key && content && !(key in meta)) meta[key] = content;
	}
	const structured: unknown[] = [];
	for (const script of Array.from(document.querySelectorAll('script[type="application/ld+json"]')))
		try {
			structured.push(JSON.parse(script.textContent || ''));
		} catch {
			// A broken block is left out.
		}

	const isRound = (element: Element | null) => {
		for (let at = element, depth = 0; at && depth < 4; at = at.parentElement, depth++) {
			const box = at.getBoundingClientRect();
			const radius = getComputedStyle(at).borderTopLeftRadius;
			const value = parseFloat(radius);
			if (box.width > 0 && (radius.endsWith('%') ? value >= 45 : value >= Math.min(box.width, box.height) / 2 - 1)) return true;
		}
		return false;
	};
	const pictures = Array.from(document.images)
		.filter((image) => (image.currentSrc || image.src) && !(image.currentSrc || image.src).startsWith('data:'))
		.slice(0, 400)
		.map((image) => {
			const box = image.getBoundingClientRect();
			const anchor = image.closest('a');
			const link = anchor?.getAttribute('href') || '';
			const tested = image.closest('[data-testid]')?.getAttribute('data-testid') || '';
			// The elements around a picture often name it ("yt-image-banner-view-model", "profile-photo").
			const around: string[] = [];
			for (let at = image.parentElement, depth = 0; at && depth < 3; at = at.parentElement, depth++)
				around.push(at.tagName, typeof at.className === 'string' ? at.className : '');
			return {
				src: image.currentSrc || image.src,
				alt: (image.alt || anchor?.getAttribute('title') || anchor?.getAttribute('aria-label') || '').trim().slice(0, 300),
				width: image.naturalWidth,
				height: image.naturalHeight,
				x: box.left + window.scrollX,
				y: box.top + window.scrollY,
				w: box.width,
				h: box.height,
				round: isRound(image),
				inPost: !!image.closest('article, [role="article"], [data-testid="tweet"], ytd-rich-item-renderer, ytd-grid-video-renderer'),
				hint: [image.alt, typeof image.className === 'string' ? image.className : '', image.id, link, tested, ...around].join(' ').toLowerCase()
			};
		});

	const posts: string[] = [];
	const seen = new Set<string>();
	// The post's own words first (a tweet's text, a LinkedIn post's commentary, a video's title), then whole posts.
	const selectors = [
		'[data-testid="tweetText"]',
		'[data-test-id="main-feed-activity-card__commentary"]',
		'.attributed-text-segment-list__content',
		'a#video-title',
		'a#video-title-link',
		'h3 a[title]',
		'article',
		'[role="article"]'
	];
	// One selector after the other, so a post's own words are taken before the whole post that holds them.
	for (const element of selectors.flatMap((selector) => Array.from(document.querySelectorAll(selector)).slice(0, 40))) {
		const own = element.matches('a[title]') ? element.getAttribute('title') : '';
		const words = (own || (element as HTMLElement).innerText || element.textContent || '').replace(/\s+/g, ' ').trim().slice(0, postText);
		if (words.length < 8 || seen.has(words) || [...seen].some((other) => other.includes(words) || words.includes(other))) continue;
		seen.add(words);
		posts.push(words);
	}
	return {
		title: document.title,
		meta,
		structured,
		pictures,
		posts,
		text: (document.body?.innerText || '').slice(0, 12_000),
		viewport: window.innerWidth
	};
}

type Role = 'avatar' | 'banner' | 'share' | 'post';
type Wanted = { role: Role; src: string; alt?: string };

const AVATAR_HINT = /avatar|profile[ _-]?(pic|photo|image)|profile_images|profilepic|'s profile picture|channel image|\/photo\/?$/;
const BANNER_HINT = /banner|header_photo|cover[ _-]?(photo|image)|cover photo|channel-header|profile-banner/;

/** Which of the page's pictures is the profile picture, which the banner, which are posts. */
export function choosePictures(pictures: PagePicture[], viewport: number): Wanted[] {
	const near = pictures.filter((picture) => picture.y < 900 && picture.w > 0);
	const squarish = (picture: PagePicture) => picture.h > 0 && Math.abs(picture.w / picture.h - 1) < 0.2;
	const avatar = near
		.filter((picture) => squarish(picture) && picture.w >= 32 && picture.w <= 420 && (AVATAR_HINT.test(picture.hint) || (picture.round && !picture.inPost)))
		.sort((a, b) => Number(AVATAR_HINT.test(b.hint)) - Number(AVATAR_HINT.test(a.hint)) || b.w - a.w)[0];
	const banner = pictures
		.filter(
			(picture) =>
				picture !== avatar &&
				!picture.inPost &&
				picture.y < 1500 &&
				(BANNER_HINT.test(picture.hint) ||
					(picture.y < 700 && picture.w >= viewport * 0.5 && picture.w / Math.max(1, picture.h) >= 2.2) ||
					// Not drawn wide (or not drawn yet), but a banner by its own shape.
					(picture.width >= 1000 && picture.width / Math.max(1, picture.height) >= 3))
		)
		.sort((a, b) => Number(BANNER_HINT.test(b.hint)) - Number(BANNER_HINT.test(a.hint)) || a.y - b.y)[0];
	const taken = new Set([avatar?.src, banner?.src]);
	const posts = pictures
		.filter((picture) => {
			if (taken.has(picture.src) || /\.svg(\?|$)/i.test(picture.src) || AVATAR_HINT.test(picture.hint)) return false;
			const big = Math.min(picture.width, picture.height) >= 150 || Math.min(picture.w, picture.h) >= 120;
			if (!big || picture.round) return false;
			taken.add(picture.src);
			return true;
		})
		.sort((a, b) => Number(b.inPost) - Number(a.inPost) || a.y - b.y || a.x - b.x)
		.slice(0, MOST_POSTS);
	return [
		...(avatar ? [{ role: 'avatar' as const, src: avatar.src, alt: avatar.alt }] : []),
		...(banner ? [{ role: 'banner' as const, src: banner.src, alt: banner.alt }] : []),
		...posts.map((picture) => ({ role: 'post' as const, src: picture.src, alt: picture.alt }))
	];
}

/** Opens the profile once and collects it; the pictures it loads are kept as they arrive. */
async function open(page: Page, url: string): Promise<{ status: number; finalUrl: string; collected: Collected; loaded: Map<string, Buffer>; refused: boolean }> {
	const loaded = new Map<string, Buffer>();
	const pending: Promise<unknown>[] = [];
	page.on('response', (response) => {
		if (response.request().resourceType() !== 'image' || !response.ok() || loaded.size >= 120) return;
		const size = Number(response.headers()['content-length'] ?? 0);
		if (size > LARGEST_PICTURE) return;
		pending.push(
			response
				.body()
				.then((body) => void (body.length <= LARGEST_PICTURE && loaded.set(response.url(), body)))
				.catch(() => {})
		);
	});
	const response = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30_000 });
	await page.waitForLoadState('networkidle', { timeout: 6_000 }).catch(() => {});
	// One scroll, so the first posts below the header load their pictures; no more than a visitor would.
	await page.mouse.wheel(0, 1400).catch(() => {});
	await page.waitForTimeout(1_500);
	await page.waitForLoadState('networkidle', { timeout: 3_000 }).catch(() => {});
	const collected = await page.evaluate(collect, POST_TEXT);
	await Promise.allSettled(pending);
	const refused = Boolean(response?.headers()['x-refused-by']);
	return { status: response?.status() ?? 0, finalUrl: page.url(), collected, loaded, refused };
}

const plural = (n: number, word: string, many = `${word}s`) => `${n} ${n === 1 ? word : many}`;

const absolute = (src: string | undefined, base: string) => {
	if (!src) return undefined;
	try {
		const url = new URL(src, base);
		return /^https?:$/.test(url.protocol) ? url.href : undefined;
	} catch {
		return undefined;
	}
};

/** Where a picture of each role came from, for the person. */
const WHERE: Record<Role, string> = { avatar: 'profile picture', banner: 'banner', share: 'share picture of the page', post: 'post' };

/** How much each kind of picture counts in the colours: the profile picture and banner are usually the brand's own. */
const WEIGHT: Record<Role, number> = { avatar: 2, banner: 2, share: 1, post: 1 };

function countLine(counts: Counts): string | undefined {
	const parts = Object.entries(counts).map(([key, value]) => `${value} ${key}`);
	return parts.length ? parts.join(', ') : undefined;
}

/** The page's lines that are not already kept as the bio, the name or a post. */
function ownLines(text: string, kept: (string | undefined)[]): string {
	const known = new Set(kept.filter(Boolean).map((line) => line!.replace(/\s+/g, ' ').trim()));
	return text
		.split(/\n+/)
		.map((line) => line.replace(/\s+/g, ' ').trim())
		.filter((line) => line && !known.has(line))
		.join('\n');
}

/** Removes what an earlier reading of the profile wrote. */
async function clearOwn(dir: string) {
	for (const name of await readdir(dir).catch(() => [] as string[])) if (OWN_FILE.test(name)) await rm(path.join(dir, name), { force: true });
	await rm(path.join(dir, POSTS_FOLDER), { recursive: true, force: true });
}

/**
 * Reads the profile at `url` into an extract, writing its pictures into `dir`. Throws only when
 * the address cannot be opened at all or the profile does not exist; a wall is a note.
 * `failure` turns the browser's own error words into plain ones.
 */
export async function readProfile(url: string, dir: string, failure: (message: string) => string = (message) => message): Promise<Extract> {
	const network = networkOf(url);
	await clearOwn(dir);
	// Every request of the profile's browser (the page, each hop of a redirect, frames, pictures)
	// goes through this check, so nothing it names can lead into this machine or its network.
	const guard = await startGuard([url]);
	const refusedAddress = () => (guard.blocked.length ? new Error(`The profile could not be opened: ${privateAddressMessage(guard.blocked[0])}`) : undefined);
	const browser = await launchOutwardBrowser();
	try {
		// The profile sees the same ordinary Chrome as a captured website does (capture/identity.ts).
		const identity = await identityOf(browser);
		const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, ...contextIdentity(identity), proxy: guard.proxy });
		const page = await context.newPage();
		await dressPage(page, identity);
		let opened: Awaited<ReturnType<typeof open>>;
		try {
			opened = await open(page, url);
		} catch (e) {
			const refused = refusedAddress();
			if (refused && /ERR_TUNNEL_CONNECTION_FAILED|ERR_PROXY|ERR_BLOCKED/.test(String(e))) throw refused;
			const message = e instanceof Error ? e.message.split('\n')[0] : String(e);
			const turnedAway = wallOfFailure(message, network);
			if (turnedAway) return emptyWithWall(network, turnedAway, handleOf(url), atHandle(handleOf(url)));
			throw new Error(`The profile could not be opened: ${failure(message)}.`);
		}
		// The page, or a hop on the way to it, was a private address: what it shows is not the profile.
		if (opened.refused) throw refusedAddress() ?? new Error(`The profile could not be opened: ${privateAddressMessage(opened.finalUrl)}`);
		const { status, finalUrl, collected, loaded } = opened;
		const meta = collected.meta;
		const structured = fromStructuredData(collected.structured);

		const titled = nameFromTitle(meta['og:title'] ?? meta['twitter:title'] ?? collected.title);
		const name = structured.name ?? titled.name ?? (network.id === 'web' ? meta['og:site_name'] : undefined);
		const description = meta['og:description'] ?? meta['twitter:description'] ?? meta['description'] ?? '';
		const fromDescription = bioFromDescription(description, name);
		const bio = (structured.bio ?? fromDescription.bio)?.replace(/\r\n?/g, '\n').trim();
		const handle = handleOf(finalUrl) ?? handleOf(url);
		const shownHandle = atHandle(handle) ?? titled.handle ?? structured.handle;
		const postTexts = [
			...new Set([...structured.posts, ...collected.posts].map((post) => cleanPost(post, name)).filter((post) => post.length >= 8 && post !== bio))
		].slice(0, MOST_POSTS);
		const wanted = choosePictures(collected.pictures, collected.viewport);

		const seen = { status, finalUrl, title: collected.title, text: collected.text, readable: !!bio || postTexts.length > 0 || wanted.length > 0 };
		if (!redirectedAway(url, finalUrl) && isMissing(seen) && !seen.readable)
			throw new Error(`${network.name} says there is no such profile${status >= 400 ? ` (HTTP ${status})` : ''}. Check the address.`);
		const wall: Wall | undefined = wallOf(seen, network);
		// Sent elsewhere (a login page, a consent page) or stopped by a check: what the page holds is not the profile.
		const away = !!wall && (wall.kind === 'robots' || wall.kind === 'refused' || redirectedAway(url, finalUrl));
		if (away) return emptyWithWall(network, wall, handleOf(url), atHandle(handleOf(url)));

		// The share picture fills in a profile picture or banner the page did not show.
		const shared = absolute(meta['og:image'] ?? meta['twitter:image'] ?? meta['twitter:image:src'] ?? structured.image, finalUrl);
		if (shared && !wanted.some((picture) => picture.src === shared)) wanted.push({ role: 'share', src: shared });

		const images: SeenImage[] = [];
		const logos: SeenLogo[] = [];
		const samples: Sample[] = [];
		let fetches = 0;
		let skipped = 0;
		let posts = 0;
		const have = new Set<Role>();
		// The share picture is often the profile picture again, under another address.
		const kept = new Set<string>();
		for (const picture of wanted) {
			let bytes = loaded.get(picture.src);
			if (!bytes && fetches >= MOST_FETCHES) skipped++;
			else if (!bytes && !(await isPublicAddress(picture.src, [url]))) skipped++;
			else if (!bytes) {
				fetches++;
				bytes = await context.request
					.get(picture.src, { timeout: 15_000, headers: { referer: finalUrl } })
					.then(async (response) => (response.ok() ? response.body() : undefined))
					.catch(() => undefined);
			}
			const type = bytes && bytes.length <= LARGEST_PICTURE ? pictureType(bytes) : undefined;
			const decoded = bytes && type ? await decode(bytes) : undefined;
			if (!bytes || !type || !decoded) continue;
			const fingerprint = createHash('sha1').update(bytes).digest('hex');
			if (kept.has(fingerprint)) continue;
			kept.add(fingerprint);
			let role = picture.role;
			// A share picture is the profile picture if it is square and there is none, a banner if it is wide.
			if (role === 'share') {
				const ratio = decoded.width / decoded.height;
				if (!have.has('avatar') && Math.abs(ratio - 1) < 0.15 && network.id !== 'web') role = 'avatar';
				else if (!have.has('banner') && ratio >= 2.2 && network.id !== 'web') role = 'banner';
			}
			if (role !== 'post' && have.has(role)) continue;
			have.add(role);
			let file: string;
			if (role === 'post') {
				await mkdir(path.join(dir, POSTS_FOLDER), { recursive: true });
				file = `${POSTS_FOLDER}/post-${++posts}.${type}`;
			} else file = `${role}.${type}`;
			await writeFile(path.join(dir, ...file.split('/')), bytes);
			images.push({ file, width: decoded.width, height: decoded.height, ...(picture.alt ? { alt: picture.alt } : {}), where: WHERE[role] });
			if (role === 'avatar') logos.push({ file, kind: 'unknown', format: 'raster', width: decoded.width, height: decoded.height });
			samples.push({ pixels: decoded.sample, weight: WEIGHT[role] });
		}
		const colors = palette(samples, `pictures of the ${network.id === 'web' ? 'page' : `${network.name} profile`}`);

		const counts = countLine(fromDescription.counts);
		const lines = [
			`${name ?? shownHandle ?? network.name}${shownHandle && name ? ` (${shownHandle})` : ''} on ${network.name}`,
			bio ? `Bio: ${bio}` : undefined,
			counts ? `Counts: ${counts}` : undefined,
			...(postTexts.length ? ['Posts:', ...postTexts.map((post) => `- ${post}`)] : []),
			// The words of a plain web page are its own; on a network they are mostly the network's menus.
			...(network.id === 'web' && collected.text.trim() ? ['Page text:', ownLines(collected.text, [bio, name, ...postTexts])] : [])
		].filter((line): line is string => !!line);

		const notes: string[] = [];
		if (wall) notes.push(wall.note);
		if (!bio && network.id !== 'web')
			notes.push(`${network.name} did not show the bio to this server. If it says something about the brand, paste it as a text source.`);
		else if (!postTexts.length && !images.some((image) => image.where === 'post') && network.id !== 'web')
			notes.push(`${network.name} showed no posts to a visitor who is not logged in. To bring in the posts, upload screenshots of a few as images.`);
		if (logos.length)
			notes.push('The profile picture is listed as a possible logo. It is a small raster picture; the brand kit needs the logo as a vector file (SVG).');
		if (skipped) notes.push('Some pictures were left out, to keep the requests to the network few.');

		const found = [
			bio ? 'the bio' : undefined,
			have.has('avatar') ? 'the profile picture' : undefined,
			have.has('banner') ? 'a banner' : undefined,
			postTexts.length || posts ? plural(Math.max(postTexts.length, posts), 'post') : undefined,
			colors.length ? plural(colors.length, 'colour') : undefined
		].filter(Boolean);
		const whose = name ?? shownHandle;
		const summary = `${network.id === 'web' ? 'Profile page' : `${network.name} profile`}${whose ? ` of ${whose}${shownHandle && name ? ` (${shownHandle})` : ''}` : ''}${
			network.id === 'web' ? ` on ${network.name}` : ''
		}${found.length ? `: ${found.join(', ')}` : ': nothing of it could be read'}${wall ? `, partly behind a wall (see the note)` : ''}.`;

		const copyBody = [bio, ...postTexts].filter((line): line is string => !!line);
		return {
			summary,
			text: lines.join('\n'),
			facts: {
				...(name ? { name } : {}),
				...(bio ? { description: bio } : {}),
				...(handle ? { handles: [handle] } : {})
			},
			...(colors.length ? { colors } : {}),
			...(logos.length ? { logos } : {}),
			...(images.length ? { images } : {}),
			...(copyBody.length ? { copy: { headlines: name ? [name] : [], body: copyBody, buttons: [] } } : {}),
			notes
		};
	} finally {
		await browser.close().catch(() => {});
		await guard.close();
	}
}

/** The path of an address, without a closing slash, for comparing where a page ended up. */
const pathKey = (url: string) => {
	try {
		const parsed = new URL(url);
		return `${parsed.hostname.replace(/^(www|m)\./, '')}${parsed.pathname.replace(/\/+$/, '').toLowerCase()}`;
	} catch {
		return url;
	}
};

/** True if the page ended up somewhere other than the profile (a login page, a consent page). */
function redirectedAway(asked: string, ended: string): boolean {
	const handle = handleOf(asked);
	if (handle) return handleOf(ended)?.toLowerCase() !== handle.toLowerCase();
	return pathKey(asked) !== pathKey(ended);
}

function emptyWithWall(network: Network, wall: Wall, handle: string | undefined, shown: string | undefined): Extract {
	return {
		summary: `${network.name} did not show the profile${shown ? ` ${shown}` : ''} to this server, so nothing of it could be read.`,
		...(handle ? { facts: { handles: [handle] } } : {}),
		notes: [wall.note]
	};
}
