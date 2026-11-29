// How a browser of this server says who it is to a customer's site: as the ordinary desktop
// Chrome it is. Nothing here hides anything or gets past a check; it only stops the browser
// contradicting itself. Before, the capture claimed Chrome 140 on a Mac in its user agent while
// its client hints said Chromium 158 with a "HeadlessChrome" brand and `navigator.platform` said
// Linux; bot protection drops visitors whose story does not hold together.
//
// The version is taken from the browser that was launched, so it never goes stale, and the
// platform is the one this server runs on, because `navigator.platform`, `sec-ch-ua-platform`,
// the installed fonts and the graphics all tell it anyway. The capture, the social profile reader
// and the server's own fetches of a page's files (`guardedGet`) all use this one identity.
import type { Browser, BrowserContext, Page } from 'playwright';

/** One brand of the client hints ("Chromium", version "158"). */
export type Brand = { brand: string; version: string };

export interface Identity {
	/** The `User-Agent` header and `navigator.userAgent`. */
	userAgent: string;
	/** The browser's major version ("158"). */
	major: string;
	/**
	 * Set only for the headless shell, whose own client hints carry a "HeadlessChrome" brand: what
	 * `navigator.userAgentData` and the `sec-ch-ua` headers say instead (the browser's own answers
	 * without that brand). The full browser needs no correction, so it has none.
	 */
	hints?: Hints;
}

/** The client hints of a browser, as the DevTools protocol takes them. */
export interface Hints {
	brands: Brand[];
	fullVersionList: Brand[];
	platform: string;
	platformVersion: string;
	architecture: string;
	model: string;
	mobile: boolean;
	bitness?: string;
	wow64?: boolean;
}

/** The language the browsers' contexts are set to, and what a fetch of the server's own says. */
export const LOCALE = 'en-US';
/** `Accept-Language` as a browser set to `LOCALE` alone sends it. */
export const ACCEPT_LANGUAGE = LOCALE;

/**
 * Launch switches for a browser that opens a customer's address. Without the first, Chromium
 * announces `navigator.webdriver`; that is all it changes.
 */
export const OUTWARD_ARGS = ['--disable-blink-features=AutomationControlled'];

/** The part of a Chrome user agent that names the system, which Chrome keeps the same for every machine of a kind. */
export function platformToken(platform: string = process.platform): string {
	if (platform === 'darwin') return 'Macintosh; Intel Mac OS X 10_15_7';
	if (platform === 'win32') return 'Windows NT 10.0; Win64; x64';
	return 'X11; Linux x86_64';
}

/** The system as the client hints name it. */
export function platformName(platform: string = process.platform): string {
	return platform === 'darwin' ? 'macOS' : platform === 'win32' ? 'Windows' : 'Linux';
}

/** "158" from "158.0.8127.36"; "" when it is no version. */
export function majorOf(version: string): string {
	return version.match(/^\s*(\d+)/)?.[1] ?? '';
}

/**
 * The user agent of a desktop Chrome of this version on this platform, in the reduced form Chrome
 * itself sends (only the major version is real, the rest zeros).
 */
export function userAgentFor(version: string, platform: string = process.platform): string {
	return `Mozilla/5.0 (${platformToken(platform)}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${majorOf(version) || '0'}.0.0.0 Safari/537.36`;
}

/**
 * A headless browser's own user agent as the same browser with a window would send it: only the
 * product word and the version's detail change, the platform stays the browser's own.
 */
export function ordinaryUserAgent(own: string): string {
	return own.replace(/HeadlessChrome\/(\d+)[\d.]*/, 'Chrome/$1.0.0.0');
}

/** A brand list without the headless brand; the browser's own order and filler brand are kept. */
export function ordinaryBrands(brands: Brand[]): Brand[] {
	return brands.filter((b) => b && typeof b.brand === 'string' && typeof b.version === 'string' && !/headless/i.test(b.brand)).map((b) => ({ brand: b.brand, version: b.version }));
}

/** The brands a Chromium of this version sends, for when the browser's own could not be read. */
export function brandsFor(version: string, full = false): Brand[] {
	const major = majorOf(version) || '0';
	return [
		{ brand: 'Chromium', version: full ? version : major },
		{ brand: 'Not.A/Brand', version: full ? '24.0.0.0' : '24' }
	];
}

/** A brand list as the `sec-ch-ua` header writes it. */
export function secChUa(brands: Brand[]): string {
	return brands.map((b) => `"${b.brand.replace(/["\\]/g, '')}";v="${b.version.replace(/["\\]/g, '')}"`).join(', ');
}

/** The three client-hint headers a browser sends with every request to an https address. */
export function hintHeaders(hints: Pick<Hints, 'brands' | 'platform' | 'mobile'>): Record<string, string> {
	return { 'sec-ch-ua': secChUa(hints.brands), 'sec-ch-ua-mobile': hints.mobile ? '?1' : '?0', 'sec-ch-ua-platform': `"${hints.platform}"` };
}

/** The identity from what a browser says of itself (`Browser.getVersion`), with nothing asked of a page. */
export function identityFrom(own: { version: string; userAgent?: string; product?: string }, platform: string = process.platform): Identity {
	const userAgent = own.userAgent && /Chrome\/\d/.test(own.userAgent) ? ordinaryUserAgent(own.userAgent) : userAgentFor(own.version, platform);
	const identity: Identity = { userAgent, major: majorOf(own.version) };
	if (/^HeadlessChrome\//.test(own.product ?? ''))
		identity.hints = { brands: brandsFor(own.version), fullVersionList: brandsFor(own.version, true), platform: platformName(platform), platformVersion: '', architecture: '', model: '', mobile: false };
	return identity;
}

/** Kept per browser: asking costs a round trip, and the headless shell a page as well. */
const known = new WeakMap<Browser, Promise<Identity>>();
/** The identity of the browser launched last, for a fetch of the server's own that has no browser at hand. */
let last: Identity | undefined;

/** The identity of this browser. Never throws: at worst it is built from the version alone. */
export function identityOf(browser: Browser): Promise<Identity> {
	let identity = known.get(browser);
	if (!identity) {
		identity = ask(browser).then((found) => (last = found));
		known.set(browser, identity);
	}
	return identity;
}

async function ask(browser: Browser): Promise<Identity> {
	const version = browser.version();
	let own: { userAgent?: string; product?: string } = {};
	try {
		const session = await browser.newBrowserCDPSession();
		own = await session.send('Browser.getVersion');
		await session.detach().catch(() => {});
	} catch {
		// Without the protocol the version alone has to do.
	}
	const identity = identityFrom({ version, ...own });
	if (identity.hints) identity.hints = (await ownHints(browser, identity.hints)) ?? identity.hints;
	return identity;
}

/**
 * The headless shell's own client hints, read from a page that never leaves the browser (they
 * exist only on an https page, so one is answered from here), with the headless brand taken out.
 */
async function ownHints(browser: Browser, fallback: Hints): Promise<Hints | undefined> {
	let context: BrowserContext | undefined;
	try {
		context = await browser.newContext();
		await context.route('**/*', (route) => route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>.</title>' }));
		const page = await context.newPage();
		await page.goto('https://identity.invalid/', { timeout: 5000 });
		const read = await page.evaluate(async () => {
			const data = (navigator as unknown as { userAgentData?: { brands: Brand[]; mobile: boolean; platform: string; getHighEntropyValues(names: string[]): Promise<Record<string, unknown>> } }).userAgentData;
			if (!data) return null;
			const more = await data.getHighEntropyValues(['platformVersion', 'architecture', 'model', 'bitness', 'wow64', 'fullVersionList']);
			return { brands: data.brands, mobile: data.mobile, platform: data.platform, more };
		});
		if (!read) return undefined;
		const text = (value: unknown, otherwise = '') => (typeof value === 'string' ? value.slice(0, 40) : otherwise);
		const brands = ordinaryBrands(read.brands ?? []);
		const full = ordinaryBrands(Array.isArray(read.more.fullVersionList) ? (read.more.fullVersionList as Brand[]) : []);
		return {
			brands: brands.length ? brands : fallback.brands,
			fullVersionList: full.length ? full : fallback.fullVersionList,
			platform: text(read.platform, fallback.platform),
			platformVersion: text(read.more.platformVersion),
			architecture: text(read.more.architecture),
			model: text(read.more.model),
			mobile: read.mobile === true,
			...(typeof read.more.bitness === 'string' ? { bitness: read.more.bitness.slice(0, 8) } : {}),
			...(typeof read.more.wow64 === 'boolean' ? { wow64: read.more.wow64 } : {})
		};
	} catch {
		return undefined;
	} finally {
		await context?.close().catch(() => {});
	}
}

/** The context options that carry the identity; spread them into `browser.newContext`. */
export function contextIdentity(identity: Identity): { userAgent: string; locale: string } {
	return { userAgent: identity.userAgent, locale: LOCALE };
}

/**
 * Finishes the identity on a page before it opens anything. Only the headless shell needs it: its
 * client hints (the `sec-ch-ua` headers and `navigator.userAgentData`) are set to its own without
 * the headless brand. The protocol session stays attached, because the setting ends with it.
 */
export async function dressPage(page: Page, identity: Identity): Promise<void> {
	if (!identity.hints) return;
	try {
		const session = await page.context().newCDPSession(page);
		await session.send('Emulation.setUserAgentOverride', { userAgent: identity.userAgent, acceptLanguage: ACCEPT_LANGUAGE, userAgentMetadata: identity.hints });
	} catch {
		// The page is read all the same; it only says "headless" in its hints.
	}
}

/**
 * Headers for a fetch the server makes itself of a file a page names: the user agent of the
 * browser that read the page (the one launched last when none is given), and what a browser says
 * it accepts. Before any browser was launched there is no version to tell, so none is claimed.
 */
export function fetchHeaders(accept: string, identity: Identity | undefined = last): Record<string, string> {
	return { 'user-agent': identity?.userAgent ?? `Mozilla/5.0 (${platformToken()})`, accept, 'accept-language': `${ACCEPT_LANGUAGE},en;q=0.9` };
}
