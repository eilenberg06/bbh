// Tests for naming a brand from what its website states.
import { describe, expect, it } from 'vitest';
import { brandName, cleanLabel, logoLabel, logoText, looksLikeTagline, taglineOf, titleParts } from './name.ts';
import { socialHandles } from './site.ts';

const FIXTURE_TITLES = [
	'Lumen &amp; Rye: slow bread, baked before sunrise',
	'Our bread: Lumen & Rye',
	'About: Lumen & Rye',
	'Brand guidelines: Lumen & Rye',
	'Brand guidelines: Lumen & Rye'
];

describe('brandName', () => {
	it('names the fixture bakery after the recurring part of its titles, not its tagline', () => {
		expect(brandName({ titles: FIXTURE_TITLES, host: '127.0.0.1:36465' })).toEqual({ name: 'Lumen & Rye', from: 'page titles' });
	});

	it('prefers og:site_name, then the recurring part of the titles, then the logo label', () => {
		expect(brandName({ siteName: 'Acme', logoLabels: ['Acme Inc.'], titles: ['Home | Something'] }).name).toBe('Acme');
		expect(brandName({ siteName: null, logoLabels: ['LUMEN AND RYE logo'], titles: FIXTURE_TITLES })).toEqual({ name: 'Lumen & Rye', from: 'page titles' });
		expect(brandName({ siteName: null, logoLabels: ['Lumen &amp; Rye logo'], titles: ['Slow bread, baked before sunrise'] })).toEqual({ name: 'Lumen & Rye', from: 'logo' });
	});

	// The adoption bench's made-up brands: titles without a separator ("About X"), logos that set the
	// name in capitals or beside a monogram letter. Each is named as the brand calls itself.
	const BENCH: [string, string[], string, string][] = [
		['Maison Aurèle', ['Maison Aurèle: Maison Aurèle makes fine jewellery by hand in Paris, in gold and in very small numbers.', 'About Maison Aurèle'], 'MAISON AURÈLE', '<svg><text>MAISON AURÈLE</text></svg>'],
		['Kranz Haustechnik', ['Kranz Haustechnik: Kranz Haustechnik plant und baut Heizungen, Wärmepumpen und Bäder in Stuttgart.', 'About Kranz Haustechnik'], 'Kranz Haustechnik', '<svg><text fill="#fff">K</text><text>KRANZ Haustechnik</text></svg>'],
		['Lichtwerk', ['Lichtwerk: Lichtwerk is a photography studio for architecture and interiors.', 'About Lichtwerk'], 'Lichtwerk', '<svg><text>LICHTWERK</text></svg>'],
		['Voltline', ['Voltline: Voltline is an observability platform for teams that run edge functions. Traces in under a second.', 'Docs: Voltline', 'About Voltline'], 'Voltline', '<svg><text>voltline</text></svg>'],
		['Pip & Pop', ['Pip &amp; Pop: Pip &amp; Pop makes wooden toys in four colours for children from one to six.', 'About Pip &amp; Pop'], 'Pip & Pop', '<svg><text>Pip &amp; Pop</text></svg>'],
		['Sonnig', ['Sonnig: Sonnig sells solar panels for balconies, plugged in in five minutes.', 'About Sonnig'], 'Sonnig', '<svg><text>sonnig</text></svg>'],
		['Fjord Outdoor', ['Fjord Outdoor: Fjord Outdoor makes waterproof jackets and packs that are repaired for free, for life.', 'About Fjord Outdoor', 'Brand guidelines: Fjord Outdoor'], 'Fjord Outdoor', '<svg><text>Fjord Outdoor</text></svg>'],
		['Nordbank', ['Nordbank: Nordbank is a cooperative bank for people and businesses in the north of Germany.', 'About Nordbank'], 'Nordbank', '<svg><text>Nordbank</text></svg>']
	];
	for (const [name, titles, alt, svg] of BENCH)
		it(`names ${name} from its titles, before its logo`, () => {
			const clues = { logoLabels: [alt], logoTexts: [logoText(svg) ?? ''], host: '127.0.0.1:4000' };
			expect(brandName({ ...clues, titles })).toEqual({ name, from: 'page titles' });
			// With one page read, the alt text; with nothing but the logo, its letters in the titles' casing or alone.
			expect(brandName({ ...clues, titles: [titles[0]] }).name).toBe(name);
			expect(brandName({ logoTexts: [logoText(svg) ?? ''], titles: [] }).name).not.toMatch(/^K /);
		});

	it('puts the recurring title part before what Claude read', () => {
		expect(brandName({ titles: FIXTURE_TITLES, claude: 'Lumen and Rye Bakery' }).from).toBe('page titles');
		expect(brandName({ titles: ['Lumen & Rye: slow bread, baked before sunrise'], claude: 'Lumen & Rye' })).toEqual({ name: 'Lumen & Rye', from: 'Claude' });
	});

	it('finds the name in a single title by the host, or by leaving the tagline out', () => {
		expect(brandName({ titles: ['Slow bread, baked before sunrise | Lumen & Rye'], host: 'www.lumenandrye.com' }).name).toBe('Lumen & Rye');
		expect(brandName({ titles: ['Lumen & Rye: slow bread, baked before sunrise'], host: '127.0.0.1:5173' }).name).toBe('Lumen & Rye');
		expect(brandName({ titles: ['Home – Telli'], host: 'telli.com' }).name).toBe('Telli');
		expect(brandName({ titles: ['Pricing – Telli'] }).name).toBe('Telli');
	});

	it('falls back to the address, and never returns nothing', () => {
		expect(brandName({ titles: [''], host: 'www.kremmen-muehle.de' })).toEqual({ name: 'Kremmen-muehle', from: 'address' });
		expect(brandName({ titles: [] }).name).toBe('Website');
	});

	it('does not count one page read twice (site and guideline) as recurring', () => {
		expect(brandName({ titles: ['Colours: slow and warm', 'Colours: slow and warm'], host: 'localhost:4000' }).from).not.toBe('page titles');
	});
});

describe('the helpers', () => {
	it('tells a tagline from a name', () => {
		expect(looksLikeTagline('slow bread, baked before sunrise')).toBe(true);
		expect(looksLikeTagline('Slow bread.')).toBe(true);
		expect(looksLikeTagline('slow bread')).toBe(true);
		expect(looksLikeTagline('Lumen & Rye')).toBe(false);
		expect(looksLikeTagline('Zeit fuer Brot')).toBe(false);
		expect(looksLikeTagline('iPhone')).toBe(false);
	});

	it('cleans labels', () => {
		expect(cleanLabel('Logo of Acme')).toBe('Acme');
		expect(cleanLabel('Acme - Home')).toBe('Acme');
		expect(cleanLabel('logo')).toBeUndefined();
		expect(cleanLabel('  ')).toBeUndefined();
	});

	it('reads the label of an SVG logo', () => {
		expect(logoLabel('<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Lumen &amp; Rye"><text>x</text></svg>')).toBe('Lumen & Rye');
		expect(logoLabel('<svg><title>Acme logo</title><path d="M0 0"/></svg>')).toBe('Acme');
		expect(logoLabel('<svg><text x="1">Lumen &amp; Rye</text></svg>')).toBeUndefined();
		expect(logoText('<svg><text x="1">Lumen &amp; Rye</text></svg>')).toBe('Lumen & Rye');
		expect(logoText('<svg><text>K</text><text>KRANZ Haustechnik</text></svg>')).toBe('KRANZ Haustechnik');
		expect(logoLabel('<svg><path d="M0 0"/></svg>')).toBeUndefined();
	});

	it('splits titles on the usual separators', () => {
		expect(titleParts('A | B')).toEqual(['A', 'B']);
		expect(titleParts('A – B — C')).toEqual(['A', 'B', 'C']);
		expect(titleParts('Coca-Cola: Refresh')).toEqual(['Coca-Cola', 'Refresh']);
	});

	it('takes the tagline from the homepage title, written as the headline writes it', () => {
		expect(taglineOf('Lumen &amp; Rye: slow bread, baked before sunrise', 'Lumen & Rye', ['Slow bread, baked before sunrise.'])).toBe('Slow bread, baked before sunrise.');
		expect(taglineOf('Lumen & Rye: slow bread, baked before sunrise', 'Lumen & Rye')).toBe('Slow bread, baked before sunrise');
		expect(taglineOf('Lumen & Rye', 'Lumen & Rye')).toBeUndefined();
		expect(taglineOf('About: Something else', 'Lumen & Rye')).toBeUndefined();
	});

	it('finds social profiles among links', () => {
		expect(
			socialHandles([
				'https://www.instagram.com/lumenandrye/',
				'https://instagram.com/lumenandrye',
				'https://twitter.com/intent/tweet?text=hi',
				'https://www.linkedin.com/company/lumen-rye',
				'https://www.facebook.com/sharer/sharer.php?u=x',
				'https://example.com/instagram'
			])
		).toEqual(['instagram.com/lumenandrye', 'linkedin.com/company/lumen-rye']);
	});
});
