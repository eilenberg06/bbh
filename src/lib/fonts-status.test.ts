// Where a look's faces stand (`fonts-status.ts`): a file, Google Fonts, a system face, or missing
// with each reason in a sentence, a licensed service known by its host, and the face shown instead.
import { describe, expect, it } from 'vitest';
import type { FontFace } from './brand.ts';
import { byFamily, fontStatus, licensedService, missingReason, standInOf, standingWords, type FontNote } from './fonts-status.ts';
import { DEFAULT_LOOK } from './theme.ts';

const SANS = 'ui-sans-serif, system-ui, sans-serif';
const face = (family: string, more: Partial<FontFace> = {}): FontFace => ({ family, weights: [400], fallback: SANS, ...more });
const lookWith = (heading: FontFace, body: FontFace = face('DM Sans'), mono: FontFace = face('JetBrains Mono', { fallback: 'ui-monospace, monospace' })) => ({
	fonts: { ...DEFAULT_LOOK.fonts, heading, body, mono }
});
const filed = (family: string) => face(family, { source: 'files', files: [{ url: '/sources/website-1/fonts/a.woff2', weight: '600', style: 'normal', format: 'woff2' }] });
const missing = (family: string, notes: FontNote[] = []) => fontStatus(lookWith(face(family, { source: 'system', fallback: 'Georgia, serif' })), { fonts: notes })[0];

describe('fontStatus', () => {
	it('names the three roles in order', () => {
		expect(fontStatus(DEFAULT_LOOK).map((status) => status.role)).toEqual(['heading', 'body', 'mono']);
	});

	it('says a face with files is loaded from a file, and where the file came from', () => {
		const [heading] = fontStatus(lookWith(filed('Halvard Display')), { fonts: [{ family: 'Halvard Display', kept: true, from: 'website' }] });
		expect(heading).toEqual({ role: 'heading', family: 'Halvard Display', state: 'file', from: 'website' });
		expect(standingWords(heading)).toBe('loaded from the site');
		const [uploaded] = fontStatus(lookWith(filed('Halvard Display')), { fonts: [{ family: 'halvard-display', kept: true, from: 'upload' }] });
		expect(standingWords(uploaded)).toBe('loaded from an uploaded file');
		expect(standingWords(fontStatus(lookWith(filed('Halvard Display')))[0])).toBe("loaded from the brand's own file");
	});

	it('says a preset face and a face marked google are on Google Fonts', () => {
		const [heading, body] = fontStatus(lookWith(face('Fraunces', { source: 'google' }), face('DM Sans')));
		expect(heading.state).toBe('google');
		expect(body.state).toBe('google');
		expect(standingWords(body)).toBe('Google Fonts');
	});

	it('says a face every machine has is a system face, with what shows where it is not installed', () => {
		const [heading] = fontStatus(lookWith(face('Helvetica Neue', { source: 'system' })), { fonts: [{ family: 'Helvetica Neue', kept: false, why: 'no-file' }] });
		expect(heading.state).toBe('system');
		expect(heading.standIn).toBe("the device's own sans-serif");
		expect(standingWords(heading)).toBe("a system face, shown where it is installed, else in the device's own sans-serif");
	});

	it('says a face without a file is missing, in a sentence, with the face shown instead', () => {
		const status = missing('Söhne', [{ family: 'Sohne', kept: false, from: 'website', why: 'no-file' }]);
		expect(status).toEqual({ role: 'heading', family: 'Söhne', state: 'missing', reason: 'No font file could be read from the site for Söhne.', standIn: 'Georgia' });
	});

	it('gives each reason its own sentence', () => {
		const why = (note: Partial<FontNote>) => missing('Okta', [{ family: 'Okta', kept: false, ...note }]).reason;
		expect(why({ why: 'too-large' })).toBe('The font file of Okta was too large to keep.');
		expect(why({ why: 'not-a-font' })).toBe('The file the site served for Okta could not be read as a font.');
		expect(why({ why: 'blocked' })).toBe('The font file of Okta sits at an address the reader does not open.');
		expect(why({ why: 'gone' })).toBe('The font file kept for Okta is no longer there.');
		expect(why({ why: 'no-file', from: 'upload' })).toBe("The brand's material names Okta, but no font file of it came with it.");
		expect(why({ why: 'licensed' })).toBe('Okta comes from a licensed font service, which rents it out to the website only, so its file was not copied.');
		expect(missing('Okta').reason).toBe("No font file of Okta is among the brand's material.");
	});

	it('knows a licensed service by the host the face was loaded from', () => {
		expect(licensedService('https://use.typekit.net/af/abc/l?primer=1')).toBe('Adobe Fonts');
		expect(licensedService('https://p.typekit.net/p.css')).toBe('Adobe Fonts');
		expect(licensedService('https://fast.fonts.net/dv2/14/x.woff2')).toBe('Fonts.com');
		expect(licensedService('https://cloud.typography.com/123/css/fonts.css')).toBe('Cloud.typography');
		expect(licensedService('hello.myfonts.net/count/3a1b')).toBe('MyFonts');
		expect(licensedService('https://nottypekit.net/x.woff2')).toBeUndefined();
		expect(licensedService('https://example.com/fonts/typekit.net.woff2')).toBeUndefined();
		expect(licensedService('not an address')).toBeUndefined();
		expect(missing('Proxima Nova', [{ family: 'Proxima Nova', kept: false, why: 'no-file', url: 'https://use.typekit.net/af/x' }]).reason).toBe(
			'Proxima Nova comes from Adobe Fonts, which rents it out to the website only, so its file was not copied.'
		);
	});

	it('calls a face missing when it is said to load from files and none is named', () => {
		const [heading] = fontStatus(lookWith(face('Okta', { source: 'files', files: [] })), { fonts: [{ family: 'Okta', kept: true }] });
		expect(heading.state).toBe('missing');
		expect(heading.reason).toBe(missingReason('Okta', { family: 'Okta', kept: false, why: 'gone' }));
	});

	it('lets a kept file win over another note on the same family', () => {
		const notes: FontNote[] = [
			{ family: 'Okta', kept: false, why: 'no-file' },
			{ family: 'Okta', kept: true, from: 'upload' }
		];
		expect(fontStatus(lookWith(filed('Okta')), { fonts: notes })[0].from).toBe('upload');
	});

	it('puts the first of a fallback list into plain words', () => {
		expect(standInOf('Georgia, serif')).toBe('Georgia');
		expect(standInOf('"Courier New", monospace')).toBe('Courier New');
		expect(standInOf('ui-monospace, monospace')).toBe("the device's own monospace");
		expect(standInOf('serif')).toBe("the device's own serif");
		expect(standInOf('')).toBe("the device's own face");
	});

	it('says a face that sets headings and text once', () => {
		const one = filed('Okta');
		const entries = byFamily(fontStatus(lookWith(one, one)));
		expect(entries.map((entry) => [entry.family, entry.roles])).toEqual([
			['Okta', 'headings and text'],
			['JetBrains Mono', 'code']
		]);
	});
});
