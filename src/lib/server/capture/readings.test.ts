// The capture's readings of what pages hold, on page data shaped like what real sites gave:
// declared colours, faces and rules on guideline pages; which inner pages to read; font files'
// own weights; one face registered under many names; motion; colour roles; cards.
import { brotliCompressSync, deflateSync } from 'node:zlib';
import { describe, expect, it, vi } from 'vitest';
import type { RawPage } from './crawl/crawl.ts';

vi.mock('$app/env/private', () => ({ GEMINI_API_KEY: undefined, ANTHROPIC_API_KEY: undefined, MCP_KEY: 'test-key' }));

const { parseDeclared } = await import('./analyze/declared.ts');
const { pickSitePages } = await import('./run.ts');
const { fontInfo, familyStem } = await import('./fontinfo.ts');
const { unifyFamilies, familyEntries, textStyleEntries, motionEntries, motionFacts, colorEntries, aggregateColors, cardEntry } = await import('./analyze/observed.ts');
const { mergeMotion } = await import('./analyze/merge.ts');
const { cleanPlayed } = await import('./crawl/crawl.ts');

/** A page as extract.js returns it, with only what a test sets. */
function raw(over: Partial<RawPage>): RawPage {
	return {
		url: 'https://example.com/',
		title: '',
		docW: 1440,
		docH: 900,
		canvas: '255,255,255,1',
		colors: {},
		textStyles: [],
		fontsUsed: {},
		fontFaces: [],
		loadedFonts: [],
		copy: { headlines: [], buttons: [], body: [] },
		buttons: [],
		cards: [],
		radii: {},
		shadows: {},
		spacing: {},
		durations: {},
		easings: {},
		animations: [],
		keyframes: [],
		cssVars: [],
		logos: [],
		favicons: [],
		images: [],
		links: [],
		headings: [],
		text: '',
		meta: { description: null, ogImage: null, themeColor: null, siteName: null },
		kind: 'site',
		screenshot: '',
		thumb: '',
		viewport: '',
		...over
	} as RawPage;
}

describe('guideline pages, read without a model', () => {
	it('reads the fixture bakery: swatches whose codes run into the next name, faces named once in prose, rules', () => {
		// innerText of the fixture's brand.html: inline-block swatches with no space between them.
		const text = 'Brand guidelines\nHow Lumen & Rye looks and sounds.\nColours\nCrust rust\n#B4472BOven ink\n#2B211BFlour cream\n#F6EFE4Field moss\n#5E6B3AHoney\n#C9892B\nTypography\nHeadlines are set in Fraunces Semibold. Text and interface are set in DM Sans Regular and Bold.\nLogo\nNever stretch the logo. Keep clear space of one loaf-mark around it. Minimum width 96 pixels.\nVoice\nWe write like we talk across the counter: warm, short, a little dry. We never say artisanal.';
		const d = parseDeclared([
			raw({
				kind: 'guideline',
				url: 'http://fixture/brand.html',
				text,
				headings: ['Brand guidelines', 'Colours', 'Typography', 'Logo', 'Voice'],
				fontsUsed: { Fraunces: { chars: 200, weights: { 600: 200 }, loaded: true, stack: 'Fraunces' }, 'DM Sans': { chars: 900, weights: { 400: 800, 700: 100 }, loaded: true, stack: 'DM Sans' } }
			})
		]);
		expect(d.colors.map((c) => `${c.name} ${c.hex}`)).toEqual(['Crust rust #B4472B', 'Oven ink #2B211B', 'Flour cream #F6EFE4', 'Field moss #5E6B3A', 'Honey #C9892B']);
		expect(d.typefaces).toEqual([
			expect.objectContaining({ family: 'Fraunces', role: 'headlines', weights: [600] }),
			expect.objectContaining({ family: 'DM Sans', role: 'body & UI', weights: [400, 700] })
		]);
		expect(d.rules.map((r) => r.text)).toEqual(['Never stretch the logo.', 'Keep clear space of one loaf-mark around it.', 'Minimum width 96 pixels.', 'We never say artisanal.']);
	});

	it('takes the name from the cell before the code in a colour table, not the codes after it', () => {
		const text = 'Primary colors\n\nWhite\n\t#FFFFFF\t255, 255, 255\t0, 0, 0, 0\tWhite\n\nCharcoal\n\t#171321\t23, 19, 33\t90, 68, 41, 90\t433 C / 4280 U\n\nOrange 01p\n\t#FCA326\t252, 161, 33\t0, 40, 80, 5\t143 C / 1365 U';
		const d = parseDeclared([raw({ kind: 'guideline', text, headings: ['Primary colors'] })]);
		expect(d.colors.map((c) => `${c.name} ${c.hex}`)).toEqual(['White #FFFFFF', 'Charcoal #171321', 'Orange 01p #FCA326']);
	});
});

describe('which inner pages a capture reads', () => {
	const links = (base: string, paths: string[]) => paths.map((p) => ({ href: new URL(p, base).href, text: '', nav: true }));

	it('follows the host the homepage redirected to, and its language path', () => {
		// ritter-sport.de -> www.ritter-sport.com/de: every link starts with /de/.
		const home = { url: 'https://www.ritter-sport.com/de', links: links('https://www.ritter-sport.com/', ['/de/produkte', '/de/nachhaltigkeit', '/de/ueber-uns', '/en/products', '/de/shop', '/de/rezepte']) };
		const picked = pickSitePages(home, 'https://ritter-sport.de/').map((u) => new URL(u).pathname);
		expect(picked).toHaveLength(5);
		expect(picked.every((p) => p.startsWith('/de/'))).toBe(true);
	});

	it('stays inside the homepage locale (no /be/fr/ or /fr/en/ on klarna.com/us/)', () => {
		const home = { url: 'https://www.klarna.com/us/?grs=x', links: links('https://www.klarna.com/', ['/us/what-is-klarna/', '/us/shopping/', '/be/fr/', '/fr/en/', '/de/en/', '/international/enterprise/']) };
		const picked = pickSitePages(home, 'https://klarna.com/').map((u) => new URL(u).pathname);
		expect(picked.sort()).toEqual(['/us/shopping', '/us/what-is-klarna']);
	});

	it('leaves other language versions out of a site without a locale path', () => {
		const home = { url: 'https://telli.com/', links: links('https://telli.com/', ['/pricing', '/product', '/de/pricing', '/fr', '/customers']) };
		expect(pickSitePages(home, 'https://telli.com/').map((u) => new URL(u).pathname).sort()).toEqual(['/customers', '/pricing', '/product']);
	});
});

/** A minimal font: an sfnt with only an OS/2 table (and fvar when variable). */
function sfnt(weight: number, italic: boolean, variable = false): Buffer {
	const os2 = Buffer.alloc(96);
	os2.writeUInt16BE(weight, 4);
	os2.writeUInt16BE(italic ? 1 : 0, 62);
	const tables: [string, Buffer][] = [['OS/2', os2], ...(variable ? ([['fvar', Buffer.alloc(16)]] as [string, Buffer][]) : [])];
	const head = Buffer.alloc(12 + tables.length * 16);
	head.writeUInt32BE(0x00010000, 0);
	head.writeUInt16BE(tables.length, 4);
	let offset = head.length;
	tables.forEach(([tag, data], i) => {
		head.write(tag, 12 + i * 16, 'latin1');
		head.writeUInt32BE(offset, 12 + i * 16 + 8);
		head.writeUInt32BE(data.length, 12 + i * 16 + 12);
		offset += data.length;
	});
	return Buffer.concat([head, ...tables.map(([, d]) => d)]);
}
function woff(weight: number): Buffer {
	const os2 = Buffer.alloc(96);
	os2.writeUInt16BE(weight, 4);
	const packed = deflateSync(os2);
	const head = Buffer.alloc(44 + 20);
	head.write('wOFF', 0, 'latin1');
	head.writeUInt16BE(1, 12);
	head.write('OS/2', 44, 'latin1');
	head.writeUInt32BE(64, 48);
	head.writeUInt32BE(packed.length, 52);
	head.writeUInt32BE(os2.length, 56);
	return Buffer.concat([head, packed]);
}
function woff2(weight: number, italic: boolean): Buffer {
	const head = Buffer.alloc(14);
	head.writeUInt32BE(0x5f0f3cf5, 0);
	const os2 = Buffer.alloc(96);
	os2.writeUInt16BE(weight, 4);
	os2.writeUInt16BE(italic ? 1 : 0, 62);
	const stream = brotliCompressSync(Buffer.concat([head, os2]));
	const header = Buffer.alloc(48);
	header.write('wOF2', 0, 'latin1');
	header.writeUInt32BE(0x00010000, 4);
	header.writeUInt16BE(2, 12);
	header.writeUInt32BE(stream.length, 20);
	// head (index 1, 14 bytes), then OS/2 (index 6, 96 bytes), neither transformed.
	const dir = Buffer.from([1, 14, 6, 96]);
	return Buffer.concat([header, dir, stream]);
}

describe('font files', () => {
	it("read their own weight and style from TrueType, WOFF and WOFF2", () => {
		expect(fontInfo(sfnt(300, false))).toEqual({ weight: 300, italic: false, variable: false });
		expect(fontInfo(sfnt(400, true, true))).toEqual({ weight: 400, italic: true, variable: true });
		expect(fontInfo(woff(700))).toEqual({ weight: 700, italic: false, variable: false });
		expect(fontInfo(woff2(500, true))).toEqual({ weight: 500, italic: true, variable: false });
		expect(fontInfo(Buffer.from('<html>not a font</html>'.repeat(4)))).toBeNull();
	});

	it('cut off a decompression bomb: a tiny file whose table inflates far beyond what it declares', () => {
		const zeros = Buffer.alloc(16 * 1024 * 1024);
		// WOFF2: head (14 bytes) and OS/2 (96 bytes) declared, a brotli stream of 16 MB behind them.
		const stream = brotliCompressSync(zeros);
		const header = Buffer.alloc(48);
		header.write('wOF2', 0, 'latin1');
		header.writeUInt32BE(0x00010000, 4);
		header.writeUInt16BE(2, 12);
		header.writeUInt32BE(stream.length, 20);
		const bomb2 = Buffer.concat([header, Buffer.from([1, 14, 6, 96]), stream]);
		// WOFF: an OS/2 table declared as 96 bytes that inflates to 16 MB.
		const packed = deflateSync(zeros);
		const head = Buffer.alloc(64);
		head.write('wOFF', 0, 'latin1');
		head.writeUInt16BE(1, 12);
		head.write('OS/2', 44, 'latin1');
		head.writeUInt32BE(64, 48);
		head.writeUInt32BE(packed.length, 52);
		head.writeUInt32BE(96, 56);
		const bomb1 = Buffer.concat([head, packed]);
		expect(bomb2.length).toBeLessThan(2000);
		const started = Date.now();
		expect(fontInfo(bomb2)).toBeNull();
		expect(fontInfo(bomb1)).toBeNull();
		expect(Date.now() - started).toBeLessThan(1000);
	});

	it('name stems drop weight and style words only', () => {
		expect(familyStem('FuturaRS20_EL_Light')).toMatchObject({ key: 'futurars20 el', weight: 300 });
		expect(familyStem('FuturaRS20_el_bold')).toMatchObject({ key: 'futurars20 el', weight: 700 });
		expect(familyStem('Brand Sans Semi Bold Italic')).toMatchObject({ stem: 'Brand Sans', weight: 600, italic: true });
		for (const n of ['Klarna Text', 'Inter Variable', 'Tiempos Headline', 'DegularDisplay']) expect(familyStem(n)).toEqual({ stem: n, key: expect.any(String), weight: undefined, italic: undefined });
	});
});

describe('one typeface under many names', () => {
	it('becomes one family, its text counted at the weight of each file (Ritter Sport)', () => {
		const style = (family: string, size: number, weight: number, chars: number, kind = 'body') => ({ family, size, weight, lineHeight: null, letterSpacing: 0, transform: 'none', kind, chars, count: 4, samples: ['Some running text that is long enough to be a sample here.'], color: '0,0,0,1', top: 100 });
		const pages = [
			raw({
				fontsUsed: {
					FuturaRS20_EL_Light: { chars: 3000, weights: { 400: 3000 }, loaded: true, stack: 'FuturaRS20_EL_Light' },
					FuturaRS20_EL_Bold: { chars: 500, weights: { 400: 500 }, loaded: true, stack: 'FuturaRS20_EL_Bold' },
					FuturaRS20_el_light: { chars: 200, weights: { 400: 200 }, loaded: false, stack: 'FuturaRS20_el_light' }
				},
				textStyles: [style('FuturaRS20_EL_Light', 18, 400, 3000), style('FuturaRS20_EL_Bold', 40, 400, 500, 'h1'), style('FuturaRS20_el_light', 14, 400, 200)]
			})
		];
		const files = [
			{ family: 'FuturaRS20_EL_Light', weight: '300', style: 'normal', file: 'fonts/a.woff' },
			{ family: 'FuturaRS20_EL_Bold', weight: '700', style: 'normal', file: 'fonts/b.woff' }
		];
		unifyFamilies(pages, files);
		const families = familyEntries(pages, files);
		expect(families).toHaveLength(1);
		expect(families[0].value.family).toBe('FuturaRS20 EL');
		expect(families[0].value.weights).toEqual([300, 700]);
		expect(families[0].value.files.map((f) => f.weight)).toEqual(['300', '700']);
		const styles = textStyleEntries(pages, families);
		expect(styles.find((s) => s.role === 'Body')?.value).toMatchObject({ family: 'FuturaRS20 EL', weight: 300 });
		expect(styles.find((s) => s.role === 'Heading 1')?.value).toMatchObject({ family: 'FuturaRS20 EL', weight: 700 });
	});

	it('leaves faces that differ in more than weight apart', () => {
		const pages = [raw({ fontsUsed: { 'Klarna Text': { chars: 900, weights: { 400: 900 }, loaded: true, stack: '' }, 'Klarna Title': { chars: 100, weights: { 700: 100 }, loaded: true, stack: '' } } })];
		unifyFamilies(pages, []);
		expect(Object.keys(pages[0].fontsUsed)).toEqual(['Klarna Text', 'Klarna Title']);
	});
});

describe('the body style', () => {
	it('is not the monospaced code of a product mock-up (Linear: Berkeley Mono 610 characters, Inter 505 + 401)', () => {
		const style = (family: string, size: number, chars: number, kind: string) => ({ family, size, weight: 400, lineHeight: null, letterSpacing: 0, transform: 'none', kind, chars, count: 5, samples: ['Purpose-built for planning and building products, designed for teams.'], color: '0,0,0,1', top: 300 });
		const page = raw({ textStyles: [style('Berkeley Mono', 14, 610, 'text'), style('Inter Variable', 13, 505, 'body'), style('Berkeley Mono', 14, 460, 'body'), style('Inter Variable', 15, 401, 'body')] });
		const body = textStyleEntries([page], []).find((s) => s.role === 'Body');
		expect(body?.value.family).toBe('Inter Variable');
	});
});

describe('motion', () => {
	it('puts transitions first and keeps entrance animations apart (telli: 150 ms on 97 transitions, 700 ms on 132 fade-ins)', () => {
		const animations = Array.from({ length: 132 }, () => ({ name: 'Animation', duration: 700, easing: 'ease-out', iterations: 1 }));
		const page = raw({ durations: { 150: { count: 97, props: { color: 97 } }, 300: { count: 71, props: { transform: 71 } } }, easings: { 'cubic-bezier(0.4, 0, 0.2, 1)': 120 }, animations });
		const { durations } = motionEntries([page]);
		expect(durations.map((d) => `${d.value.value} ${d.role}`)).toEqual(['150ms micro', '300ms standard', '700ms entrance']);
		expect(durations[2].value.name).toBe('entrance animations');
	});

	/** One thing the motion watcher saw start. */
	const seen = (over: Partial<NonNullable<RawPage['played']>[number]>) => ({ type: 'transition' as const, name: 'background-color', duration: 220, delay: 0, easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)', iterations: 1, element: 'button' as const, phase: 'hover' as const, target: 1, ...over });

	it('reads a page captured before the motion watcher exactly as it was read then', () => {
		const old = raw({
			durations: { 150: { count: 97, props: { color: 97 } }, 300: { count: 71, props: { transform: 71 } }, 700: { count: 5, props: { animation: 5 } } },
			easings: { 'cubic-bezier(0.4, 0, 0.2, 1)': 120, linear: 4 },
			animations: [{ name: 'fade', duration: 700, easing: 'ease-out', iterations: 1 }, { name: 'spin', duration: 900, easing: 'linear', iterations: Infinity }]
		});
		// The same page as a capture stores it now when nothing moved: the new fields there, and empty.
		const still = { ...old, played: [], declaredAnimations: [], reveals: {}, libraries: [], reducedMotion: false };
		const strip = (m: ReturnType<typeof motionEntries>) => JSON.parse(JSON.stringify(m, (k, v) => (k === 'id' ? undefined : v)));
		const before = strip(motionEntries([old]));
		expect(strip(motionEntries([still]))).toEqual(before);
		expect(before.durations).toEqual([
			{ value: { value: '150ms', ms: 150, name: 'color' }, role: 'micro', source: 'observed', confidence: 0.9, evidence: [{ page: 'https://example.com/', where: 'transition on color', count: 97 }] },
			{ value: { value: '300ms', ms: 300, name: 'transform' }, role: 'standard', source: 'observed', confidence: 0.9, evidence: [{ page: 'https://example.com/', where: 'transition on transform', count: 71 }] },
			{ value: { value: '700ms', ms: 700, name: 'entrance animations' }, role: 'entrance', source: 'observed', confidence: 0.5, evidence: [{ page: 'https://example.com/', where: 'entrance animation on 6 elements', count: 6 }] }
		]);
		expect(before.easings.map((e: { value: { value: string } }) => e.value.value)).toEqual(['cubic-bezier(0.4, 0, 0.2, 1)', 'ease-out']);
		expect(motionFacts([old])).toEqual({ libraries: [], reducedMotion: false });
	});

	it('gives a transition seen on a hover the role "hover", and three times the weight of a declaration', () => {
		const page = raw({
			// 300 ms is declared on six cards, 220 ms on two buttons only: by declarations 300 ms leads.
			durations: { 300: { count: 6, props: { 'box-shadow': 6 } }, 220: { count: 2, props: { 'background-color': 2 } } },
			easings: { 'cubic-bezier(0.2, 0.7, 0.2, 1)': 8 },
			// Two properties of one button are one button; the same button hovered twice is still one.
			played: [seen({ target: 1 }), seen({ target: 1, name: 'transform' }), seen({ target: 1 }), seen({ target: 2 }), seen({ target: 3, element: 'link' })]
		});
		const { durations } = motionEntries([page]);
		expect(durations.map((d) => `${d.value.value} ${d.role}`)).toEqual(['220ms hover', '300ms standard']);
		expect(durations[0].value).toEqual({ value: '220ms', ms: 220, name: 'background color', trigger: 'hover', plays: 3, easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)' });
		expect(durations[0].evidence.map((e) => e.where)).toEqual(['seen on hovering 2 buttons and 1 link', 'transition on background color']);
		expect(durations[1].value).toEqual({ value: '300ms', ms: 300, name: 'box shadow' });
		// One play is not enough against six declarations: 2 + 3 against 6 keeps the declared order.
		const once = motionEntries([{ ...page, played: [seen({ target: 1 })] }]).durations;
		expect(once.map((d) => `${d.value.value} ${d.role}`)).toEqual(['300ms standard', '220ms hover']);
		expect(once[1].evidence[0].where).toBe('seen on hovering 1 button');
	});

	it('tells what plays on scroll (a reveal) from what plays as the page loads (an entrance)', () => {
		const page = raw({
			// The revealed section still declares its 500 ms on opacity and transform; that is the reveal, not an interaction.
			durations: { 150: { count: 3, props: { color: 3 } }, 500: { count: 2, props: { opacity: 1, transform: 1 } } },
			easings: {},
			animations: [{ name: 'rise', duration: 600, easing: 'ease-out', iterations: 1 }],
			declaredAnimations: [
				{ name: 'rise', duration: 600, delay: 0, easing: 'ease-out', iterations: 1, count: 1 },
				{ name: 'spin', duration: 800, delay: 0, easing: 'linear', iterations: -1, count: 4 }
			],
			played: [
				seen({ type: 'animation', name: 'rise', duration: 600, easing: 'ease-out', phase: 'load', element: 'section', target: 1 }),
				seen({ name: 'opacity', duration: 500, phase: 'scroll', element: 'section', target: 2 }),
				seen({ name: 'transform', duration: 500, phase: 'scroll', element: 'section', target: 2 }),
				// A header that changes colour as the page scrolls is not something appearing.
				seen({ name: 'background-color', duration: 150, phase: 'scroll', element: 'section', target: 3 })
			]
		});
		const { durations } = motionEntries([page]);
		expect(durations.map((d) => `${d.value.value} ${d.role} ${d.value.trigger ?? '-'} ${d.value.plays ?? '-'}`)).toEqual(['150ms micro - -', '600ms entrance load 1', '500ms reveal scroll 1']);
		expect(durations[1].evidence[0].where).toBe('entrance animation on 1 element');
		expect(durations[2].value.name).toBe('scroll reveal');
		expect(durations[2].evidence[0].where).toBe('entrance on scroll, seen on 1 section');
	});

	it('takes elements still waiting at opacity 0 for a reveal only as a weak guess', () => {
		const waiting = motionEntries([raw({ reveals: { 200: { count: 9, easings: {} }, 600: { count: 4, easings: { 'ease-out': 4 } } } })]).durations;
		// 200 ms is how a hover overlay waits; 600 ms on four elements may be a reveal the scroll did not reach.
		expect(waiting.map((d) => `${d.value.value} ${d.role} ${d.confidence}`)).toEqual(['600ms reveal 0.3']);
		expect(waiting[0].value.trigger).toBeUndefined();
		expect(motionEntries([raw({ reveals: { 600: { count: 1, easings: {} } } })]).durations).toEqual([]);
	});

	it('names the animation libraries and the reduced-motion rule a site has', () => {
		expect(motionFacts([raw({ libraries: ['swiper', 'gsap'] }), raw({ libraries: ['gsap', 'not-a-library'], reducedMotion: true })])).toEqual({ libraries: ['gsap', 'swiper'], reducedMotion: true });
		// A stylesheet from another origin is read from the text the capture kept.
		expect(motionFacts([raw({})], ['@media (prefers-reduced-motion: reduce) { * { animation: none } }'])).toEqual({ libraries: [], reducedMotion: true });
	});

	it('keeps of the watcher\'s list only entries that are what they should be', () => {
		const good = seen({});
		const cleaned = cleanPlayed([good, { ...good, name: '<script>alert(1)</script>' }, { ...good, element: 'h1.secret-headline' }, { ...good, phase: 'click' }, { ...good, duration: 'long' }, { ...good, easing: 'x'.repeat(200) }, null, 'text', ...Array.from({ length: 500 }, () => good)]);
		expect(cleaned).toHaveLength(395);
		expect(cleaned[1].name).toBe('');
		expect(cleaned[2].easing).toBe('');
		expect(cleanPlayed({ length: 3 })).toEqual([]);
	});

	it('reads motion a guideline states, and joins it with what the site does', () => {
		const guide = raw({ kind: 'guideline', url: 'http://fixture/brand.html', text: 'Motion\nButtons and links answer a hover with a 220 ms transition on cubic-bezier(0.2, 0.7, 0.2, 1). Nothing bounces.\nLogo\nMinimum width 96 pixels. Dough rests for 72 hours, never 3 s less.\nPage sections animate in over 0.6s with ease-out.' });
		const declared = parseDeclared([guide]);
		expect(declared.motion).toEqual({
			durations: [{ ms: 220, hover: true, page: 'http://fixture/brand.html' }, { ms: 600, hover: false, page: 'http://fixture/brand.html' }],
			easings: [{ value: 'cubic-bezier(0.2, 0.7, 0.2, 1)', page: 'http://fixture/brand.html' }, { value: 'ease-out', page: 'http://fixture/brand.html' }]
		});
		expect(parseDeclared([raw({ kind: 'guideline', text: 'Colours\nCrust rust\n#B4472B' })]).motion).toBeUndefined();
		const observed = motionEntries([raw({ durations: { 220: { count: 2, props: { 'background-color': 2 } } }, easings: { 'cubic-bezier(0.2, 0.7, 0.2, 1)': 2 }, played: [seen({})] })]);
		const merged = mergeMotion(observed, declared);
		expect(merged.durations.map((d) => `${d.value.value} ${d.role} ${d.source}`)).toEqual(['220ms hover both', '600ms expressive declared']);
		expect(merged.durations[0].evidence[0].where).toBe('guidelines · motion · 220 ms on hover');
		expect(merged.easings.map((e) => `${e.value.value} ${e.source}`)).toEqual(['cubic-bezier(0.2, 0.7, 0.2, 1) both', 'ease-out declared']);
		expect(mergeMotion(observed, null)).toBe(observed);
	});
});

describe('colour roles', () => {
	it('never takes a colour that cannot be read on the page as the text colour', () => {
		const stat = (area: number, kind: 'background' | 'text') => ({ area, count: 10, kinds: { background: kind === 'background' ? area : 0, text: kind === 'text' ? area : 0, border: 0, graphic: 0 }, interactive: 0, where: {} });
		// A cream page whose dark bands carry a lot of white text, and dark running text on the cream.
		const page = raw({ canvas: '252,250,245,1', colors: { '252,250,245,1': stat(600_000, 'background'), '23,23,23,1': stat(200_000, 'background'), '255,255,255,1': stat(60_000, 'text'), '37,37,37,1': stat(40_000, 'text') } });
		const colors = colorEntries(aggregateColors([page]).clusters);
		expect(colors.find((c) => c.role === 'text')?.value.hex).toBe('#252525');
	});
});

describe('cards', () => {
	it('prefer a rounded or bordered container to a plain coloured block', () => {
		const block = { background: '255,255,255,1', borderColor: null, borderWidth: 0, radius: 0, shadow: null, padding: 36, canvas: '252,250,245,1', w: 600, h: 438 };
		const card = { background: '255,255,255,1', borderColor: '233,228,221,1', borderWidth: 1, radius: 12, shadow: null, padding: 24, canvas: '252,250,245,1', w: 360, h: 280 };
		const page = raw({ cards: [block, block, block, block, block, card, card] });
		expect(cardEntry([page])?.value.radius).toBe(12);
	});
});
