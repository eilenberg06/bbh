// The words a website source shows the person: its name beside another source of the same host,
// and the capture's failures as plain sentences, never the browser's own error text.
import { describe, expect, it } from 'vitest';
import { plainReason } from './failure.ts';
import { skippedLine } from './extract.ts';
import { websiteName } from '../sources.ts';

describe('the name of a website source', () => {
	it('is the host, and the host with its first path segment where another source has that host', () => {
		expect(websiteName('http://127.0.0.1:43123/', undefined, [])).toBe('127.0.0.1:43123');
		expect(websiteName('http://127.0.0.1:43123/guide/colours', undefined, [{ url: 'http://127.0.0.1:43123/' }])).toBe('127.0.0.1:43123/guide');
		expect(websiteName('https://www.example.com/de/', undefined, [{ url: 'https://example.com/' }])).toBe('example.com/de');
	});
	it('names its guideline address', () => {
		expect(websiteName('https://example.com/', 'https://brand.example.com/colours', [])).toBe('example.com, with guidelines at brand.example.com/colours');
	});
});

describe('failures said plainly', () => {
	it('turns browser errors into one plain reason, never their own words', () => {
		expect(plainReason('page.goto: net::ERR_UNSAFE_PORT at http://127.0.0.1:6000/')).toBe('the browser does not open addresses on that port');
		expect(plainReason('page.goto: Timeout 30000ms exceeded.\nCall log:\n  - navigating')).toBe('the site did not answer in time');
		expect(plainReason('page.goto: net::ERR_SOMETHING_NEW at x')).toBe('it could not be read');
		expect(plainReason('The site has no pages that could be read.')).toBe('The site has no pages that could be read');
	});
	it("splits the capture's skipped lines into what and why", () => {
		expect(skippedLine('/shop on the site (page.goto: Timeout 30000ms exceeded.)')).toEqual({ what: '/shop on the site', reason: 'the site did not answer in time', guideline: false });
		expect(skippedLine('the guideline site 127.0.0.1:6000/ (page.goto: net::ERR_UNSAFE_PORT at http://127.0.0.1:6000/)')).toEqual({
			what: 'the guideline site 127.0.0.1:6000/',
			reason: 'the browser does not open addresses on that port',
			guideline: true
		});
	});
});
