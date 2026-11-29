// The identity a browser of this server shows a customer's site: an ordinary Chrome of the
// version that was launched, on the platform it runs on, with nothing that says "headless".
import { describe, expect, it } from 'vitest';
import { ACCEPT_LANGUAGE, LOCALE, OUTWARD_ARGS, brandsFor, fetchHeaders, hintHeaders, identityFrom, majorOf, ordinaryBrands, ordinaryUserAgent, platformName, platformToken, secChUa, userAgentFor } from './identity.ts';

describe('the user agent', () => {
	it('takes its version from the browser, in the reduced form Chrome sends', () => {
		expect(userAgentFor('158.0.8127.36', 'linux')).toBe('Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36');
		expect(userAgentFor('159.0.8154.6', 'darwin')).toBe('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36');
		expect(userAgentFor('201.1.2.3', 'win32')).toContain('(Windows NT 10.0; Win64; x64)');
		expect(userAgentFor('201.1.2.3', 'win32')).toContain('Chrome/201.0.0.0');
		expect(majorOf('158.0.8127.36')).toBe('158');
		expect(majorOf('nonsense')).toBe('');
	});
	it('names the platform the server runs on, the same in the user agent and in the hints', () => {
		for (const [platform, token, name] of [['darwin', 'Macintosh', 'macOS'], ['linux', 'Linux', 'Linux'], ['win32', 'Windows', 'Windows']] as const) {
			expect(platformToken(platform)).toContain(token);
			expect(platformName(platform)).toBe(name);
			expect(userAgentFor('158.0.0.0', platform)).toContain(platformToken(platform));
		}
		expect(userAgentFor('158.0.0.0')).toContain(platformToken(process.platform));
	});
	it("turns a headless browser's own user agent into the ordinary one, keeping its platform", () => {
		expect(ordinaryUserAgent('Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/158.0.8127.36 Safari/537.36')).toBe(userAgentFor('158.0.8127.36', 'linux'));
		expect(ordinaryUserAgent('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/159.0.0.0 Safari/537.36')).toBe(userAgentFor('159.0.0.0', 'darwin'));
	});
});

describe('the identity of a browser', () => {
	it('is built from what the full browser says of itself and corrects no hints', () => {
		const identity = identityFrom({ version: '158.0.8127.36', product: 'Chrome/158.0.8127.36', userAgent: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/158.0.0.0 Safari/537.36' }, 'linux');
		expect(identity.userAgent).toBe(userAgentFor('158.0.8127.36', 'linux'));
		expect(identity.userAgent).not.toMatch(/headless/i);
		expect(identity.major).toBe('158');
		expect(identity.hints).toBeUndefined();
	});
	it('gives the headless shell hints without the headless brand, on the same platform as its user agent', () => {
		const identity = identityFrom({ version: '158.0.8127.36', product: 'HeadlessChrome/158.0.8127.36', userAgent: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/158.0.8127.36 Safari/537.36' }, 'linux');
		expect(JSON.stringify(identity)).not.toMatch(/headless/i);
		expect(identity.hints?.platform).toBe('Linux');
		expect(identity.hints?.brands).toContainEqual({ brand: 'Chromium', version: '158' });
		expect(identity.hints?.fullVersionList).toContainEqual({ brand: 'Chromium', version: '158.0.8127.36' });
	});
	it('falls back to the version alone when the browser says nothing more', () => {
		expect(identityFrom({ version: '160.0.1.2' }, 'darwin').userAgent).toBe(userAgentFor('160.0.1.2', 'darwin'));
	});
});

describe('the client hints', () => {
	it("keep the browser's own brands but the headless one", () => {
		const own = [{ brand: 'Chromium', version: '158' }, { brand: 'Not.A/Brand', version: '24' }, { brand: 'HeadlessChrome', version: '158' }];
		expect(ordinaryBrands(own)).toEqual([{ brand: 'Chromium', version: '158' }, { brand: 'Not.A/Brand', version: '24' }]);
	});
	it('are written as the headers a browser sends', () => {
		expect(secChUa(brandsFor('158.0.8127.36'))).toBe('"Chromium";v="158", "Not.A/Brand";v="24"');
		expect(hintHeaders({ brands: brandsFor('158.0.8127.36'), platform: platformName('darwin'), mobile: false })).toEqual({
			'sec-ch-ua': '"Chromium";v="158", "Not.A/Brand";v="24"',
			'sec-ch-ua-mobile': '?0',
			'sec-ch-ua-platform': '"macOS"'
		});
		// A quote in a brand cannot break out of the header.
		expect(secChUa([{ brand: 'a"b', version: '1' }])).toBe('"ab";v="1"');
	});
});

describe("the server's own fetches", () => {
	it("send the browser's user agent and a language that matches the browser's", () => {
		const identity = identityFrom({ version: '158.0.8127.36' }, 'linux');
		const headers = fetchHeaders('image/*', identity);
		expect(headers['user-agent']).toBe(identity.userAgent);
		expect(headers.accept).toBe('image/*');
		expect(headers['accept-language'].startsWith(LOCALE)).toBe(true);
		expect(ACCEPT_LANGUAGE).toBe(LOCALE);
	});
	it('announce no automation, and nothing else', () => {
		expect(OUTWARD_ARGS).toEqual(['--disable-blink-features=AutomationControlled']);
	});
});
