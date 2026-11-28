import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Finding } from '#lib/audit.ts';
import type { Draft, Value, Voice } from '#lib/brand.ts';
import type { Brand } from '#lib/brand-json.ts';
import type { Source } from '#lib/intake.ts';
import type { AuditContext } from '../../index.ts';
import { languageOf, looksLikeTagline, rules, specificMeaning, uses, wordRules } from '../words.ts';
import { CAPTURE_DIR, CAPTURE_ID } from '#lib/existing-fixture.ts';

/**
 * The word rules against the two fixtures: the finished Halde brand (fresh) and the bakery Lumen &
 * Rye as it stands after its sources are adopted (built here by hand, the way the adopters would
 * leave it), plus small cases in German and other languages.
 *
 * It lives in a folder of its own because the audit loads every `rules/*.ts` as a rule file, and a
 * test file loaded by the server breaks the whole audit.
 */

const read = <T>(file: string) => JSON.parse(readFileSync(file, 'utf8')) as T;

const halde = () => read<Draft>('fixtures/fresh/draft.json');

const CAPTURE = `${CAPTURE_DIR}/brand.json`;

/** The guideline page's voice paragraph, as a reader of the website (or of a PDF of it) gives it. */
const GUIDELINE_VOICE = 'We write like we talk across the counter: warm, short, a little dry. We never say artisanal.';

function bakerySources(): Source[] {
	const sources = read<Source[]>('fixtures/existing/sources.json');
	const site = sources.find((source) => source.kind === 'website')!;
	site.extract = { ...site.extract!, text: `Brand guidelines. How Lumen & Rye looks and sounds. ${GUIDELINE_VOICE}` };
	return sources;
}

/** The bakery after adoption: what its material says, decided where it says it clearly. */
function bakery(): Draft {
	const draft = halde();
	draft.name = 'Lumen & Rye';
	draft.path = 'existing';
	draft.idea = 'Lumen & Rye is a neighbourhood sourdough bakery in Berlin. Four loaves, three days each, flour from one mill.';
	draft.material = 'Adopted from: lumenandrye.example, About us (leaflet), lumen-and-rye-logo.svg.';
	draft.strategy = {
		mission: 'We bake four loaves, each fermented for three days, with flour from the Kremmen mill, and sell them until they are gone.',
		audience: 'People from the street: families, the cafes on Kastanienallee, and a few restaurants.',
		competitors: [
			{ name: 'Zeit fuer Brot', colors: 'brown and white', note: 'cinnamon buns, busy' },
			{ name: 'Sironi', colors: 'black and white', note: 'Italian' },
			{ name: 'Brot ist Gold', colors: 'gold and black', note: 'premium' }
		]
	};
	draft.chosen.values = [
		{ value: 'Patience', meaning: 'Nothing is hurried.', keywords: ['slow', 'calm'] },
		{ value: 'Honesty', meaning: 'Every ingredient is on the label.', keywords: ['open', 'plain'] },
		{ value: 'Craft', meaning: 'Hands, not machines.', keywords: ['handmade'] },
		{ value: 'Neighbourhood', meaning: 'We know our regulars by name.', keywords: ['local', 'warm'] }
	];
	draft.chosen.voice = {
		traits: [
			{ trait: 'Warm', description: 'Writes like talking across the counter.' },
			{ trait: 'Short', description: 'Short sentences, the point first.' },
			{ trait: 'Dry', description: 'A little dry humour, never a show.' }
		],
		samples: {
			headline: 'Slow bread, baked before sunrise.',
			body: 'Four loaves, three days each, flour from one mill in Brandenburg. We bake what we would eat ourselves, and when it is gone, it is gone.',
			button: "See today's loaves"
		}
	};
	draft.origins = {};
	return draft;
}

function context(draft: Draft, extra: Partial<AuditContext> = {}): AuditContext {
	const sources = extra.sources ?? [];
	return {
		draft,
		sources,
		extracts: sources.flatMap((source) => (source.status === 'read' && source.extract ? [{ source, extract: source.extract }] : [])),
		...extra
	};
}

const bakeryContext = (draft = bakery()) =>
	context(draft, { sources: bakerySources(), captured: read<Brand>(CAPTURE) });

async function run(ctx: AuditContext): Promise<Finding[]> {
	const found: Finding[] = [];
	for (const rule of rules) found.push(...(await rule.check(ctx)));
	return found;
}

const ids = (findings: Finding[]) => findings.map((finding) => finding.id);

describe('the finished Halde brand', () => {
	it('has no blocker and nothing that should be fixed', async () => {
		const findings = await run(context(halde()));
		expect(findings.filter((finding) => finding.severity !== 'nice')).toEqual([]);
	});
});

describe('the bakery after adoption', () => {
	it("notices that the capture calls it by its tagline, and offers to fix the capture's name", async () => {
		// As captures named it before they wrote site.json: by the tagline of its home page.
		const old = read<Brand>(CAPTURE);
		old.meta.name = 'slow bread, baked before sunrise';
		const findings = await run({ ...bakeryContext(), captured: old });
		const name = findings.find((finding) => finding.id === 'brand-name:slow-bread-baked-before-sunrise');
		expect(name?.severity).toBe('should');
		expect(name?.title).toContain('reads like a tagline');
		expect(name?.alternatives?.[0].action).toEqual({
			tool: 'curate_capture',
			input: { id: CAPTURE_ID, title: 'Lumen & Rye' }
		});
		// The logo's label and the page titles agree with the brand's name: nothing to say about them.
		expect(findings.filter((finding) => finding.rule === 'brand-name')).toHaveLength(1);
	});

	it('blocks when the brand itself got the tagline for a name, and offers the real one', async () => {
		const draft = bakery();
		draft.name = 'slow bread, baked before sunrise';
		const findings = await run(bakeryContext(draft));
		const name = findings.find((finding) => finding.id === 'brand-name:tagline');
		expect(name?.severity).toBe('blocker');
		expect(name?.alternatives?.map((alternative) => alternative.title)).toContain('Call it "Lumen & Rye"');
		const fix = name?.alternatives?.find((alternative) => alternative.title === 'Call it "Lumen & Rye"');
		expect(fix?.action).toEqual({ tool: 'rename_brand', input: { name: 'Lumen & Rye' } });
	});

	it('catches "We never say artisanal" that the voice does not carry', async () => {
		const findings = await run(bakeryContext());
		const rule = findings.find((finding) => finding.id === 'guideline-words:artisanal');
		expect(rule?.kind).toBe('missing');
		expect(rule?.severity).toBe('should');
		expect(rule?.evidence?.[0]).toContain('We never say artisanal.');
	});

	it('is satisfied once a trait carries the rule, and says so when a sample breaks it', async () => {
		const draft = bakery();
		draft.chosen.voice!.traits[2].description = 'A little dry humour; says bread, never artisanal.';
		expect(ids(await run(bakeryContext(draft)))).not.toContain('guideline-words:artisanal');
		draft.chosen.voice!.samples.body = 'Artisanal sourdough from Berlin.';
		const broken = (await run(bakeryContext(draft))).find((finding) => finding.id === 'guideline-words:artisanal');
		expect(broken?.kind).toBe('wrong');
	});

	it('checks the options on the table when the voice is not decided yet', async () => {
		const draft = bakery();
		const voice = draft.chosen.voice!;
		delete draft.chosen.voice;
		draft.options.voice = [{ label: 'A', title: 'As on the site', reason: 'read from the copy', value: voice }];
		const rule = (await run(bakeryContext(draft))).find((finding) => finding.id === 'guideline-words:artisanal');
		expect(rule?.title).toContain('option A does not carry it');
		expect(rule?.severity).toBe('nice');
	});

	it('counts four stated values as too few', async () => {
		const findings = await run(bakeryContext());
		expect(findings.find((finding) => finding.id === 'values-count')?.title).toBe('The brand has 4 values, not five or six');
	});

	it('does not call specific values generic: "Honesty: every ingredient is on the label"', async () => {
		expect(ids(await run(bakeryContext())).filter((id) => id.startsWith('values-generic'))).toEqual([]);
	});

	it('has no blocker from these rules', async () => {
		const findings = await run(bakeryContext());
		expect(findings.filter((finding) => finding.severity === 'blocker')).toEqual([]);
	});
});

describe('strategy', () => {
	it('reports a section that is too short, and a placeholder as a blocker', async () => {
		const draft = halde();
		draft.strategy.vision = 'Better tools.';
		draft.strategy.audience = 'tbd';
		const findings = await run(context(draft));
		expect(findings.find((finding) => finding.id === 'strategy-thin:vision')?.severity).toBe('should');
		expect(findings.find((finding) => finding.id === 'strategy-thin:audience')?.severity).toBe('blocker');
	});

	it('leaves an empty section to strategy-missing', async () => {
		const draft = halde();
		draft.strategy.vision = '';
		expect(ids(await run(context(draft))).filter((id) => id.startsWith('strategy-thin'))).toEqual([]);
	});

	it('judges a Japanese section by its characters, not by its words', async () => {
		const draft = halde();
		draft.strategy.vision = '誰もが良い道具を長く使える街をつくる。';
		draft.strategy.mission = '道具';
		const found = ids(await run(context(draft)));
		expect(found).not.toContain('strategy-thin:vision');
		expect(found).toContain('strategy-thin:mission');
	});

	it('reports two sections that say the same', async () => {
		const draft = halde();
		draft.strategy.vision = draft.strategy.mission;
		expect(ids(await run(context(draft)))).toContain('strategy-same:mission-vision');
	});

	it('reports a thin personality and a lone competitor', async () => {
		const draft = halde();
		draft.strategy.personality = ['nice'];
		draft.strategy.competitors = draft.strategy.competitors!.slice(0, 1);
		const found = ids(await run(context(draft)));
		expect(found).toContain('strategy-thin:personality');
		expect(found).toContain('strategy-thin:competitors');
	});

	it('reports competitors without colours, "unknown" more gently', async () => {
		const draft = halde();
		draft.strategy.competitors![0].colors = '';
		draft.strategy.competitors![1].colors = 'unbekannt';
		const finding = (await run(context(draft))).find((entry) => entry.id === 'competitors-colors');
		expect(finding?.severity).toBe('should');
		expect(finding?.title).toBe('2 competitors without colours');
		draft.strategy.competitors![0].colors = 'unknown';
		expect((await run(context(draft))).find((entry) => entry.id === 'competitors-colors')?.severity).toBe('nice');
	});
});

describe('values', () => {
	const value = (name: string, meaning: string): Value => ({ value: name, meaning, keywords: ['x'] });

	it('tells a generic meaning from a specific one, in English and German', () => {
		expect(specificMeaning(value('Quality', 'We deliver the highest quality in everything we do.'))).toBe(false);
		expect(specificMeaning(value('Qualität', 'Wir legen höchsten Wert auf Qualität.'))).toBe(false);
		expect(specificMeaning(value('Qualität', 'Jedes Werkzeug wird nach der Rückgabe geprüft, geschärft und protokolliert.'))).toBe(true);
		expect(specificMeaning(value('Honesty', 'Every ingredient is on the label.'))).toBe(true);
	});

	it('stays silent on a meaning in a language it has no list for', () => {
		expect(specificMeaning(value('Qualité', 'Nous offrons toujours la meilleure qualité à nos clients.'))).toBeUndefined();
	});

	it('reports a generic value with an empty meaning, and leaves specific ones alone', async () => {
		const draft = halde();
		draft.chosen.values![0] = value('Innovation', 'We always strive for innovation.');
		draft.chosen.values![1] = value('Quality', 'Every drill is stripped, cleaned and tested on a bench before it goes out again.');
		const found = ids(await run(context(draft)));
		expect(found).toContain('values-generic:innovation');
		expect(found).not.toContain('values-generic:quality');
	});

	it('offers to keep six of eight values with a real set_values call', async () => {
		const draft = halde();
		draft.chosen.values = [...draft.chosen.values!, value('Local', 'Depots in three cities.'), value('Open', 'Prices on the page.')];
		const finding = (await run(context(draft))).find((entry) => entry.id === 'values-count');
		expect(finding?.kind).toBe('wrong');
		expect(finding?.alternatives?.[0].action?.tool).toBe('set_values');
		expect((finding?.alternatives?.[0].action?.input.values as Value[]).length).toBe(6);
	});

	it('reports too few candidates to pick five from', async () => {
		const draft = halde();
		delete draft.chosen.values;
		draft.candidates = [value('Patience', 'Nothing is hurried.')];
		expect((await run(context(draft))).find((entry) => entry.id === 'values-count')?.title).toBe('Only 1 candidate value to pick from');
	});
});

describe('voice samples', () => {
	const withVoice = (voice: Voice) => {
		const draft = halde();
		draft.chosen.voice = voice;
		return context(draft);
	};

	it('reports a calm voice that shouts', async () => {
		const voice = halde().chosen.voice!;
		voice.samples.headline = 'Your cellar is full enough!';
		const finding = (await run(withVoice(voice))).find((entry) => entry.id === 'voice-samples:breaks-exclamation');
		expect(finding?.title).toContain('"Unhurried"');
		expect(finding?.detail).toContain('1 exclamation mark');
	});

	it('reports missing and overlong samples', async () => {
		const voice = halde().chosen.voice!;
		voice.samples.button = '';
		voice.samples.headline = 'The one tool subscription for every trade, every city, every single job you will ever have';
		const found = ids(await run(withVoice(voice)));
		expect(found).toContain('voice-samples:missing');
		expect(found).toContain('voice-samples:long-headline');
	});

	it('reports du in a German voice that is formal, and stays silent on English', async () => {
		const formal: Voice = {
			traits: [
				{ trait: 'Förmlich', description: 'Wir siezen unsere Kundschaft.' },
				{ trait: 'Klar', description: 'Ein Gedanke pro Satz.' },
				{ trait: 'Ruhig', description: 'Ohne Druck.' }
			],
			samples: {
				headline: 'Werkzeug, wenn Sie es brauchen.',
				body: 'Mieten Sie das Werkzeug für den Auftrag und tauschen Sie es, wenn sich der Auftrag ändert. Hol dir die Bohrmaschine.',
				button: 'Jetzt mieten'
			}
		};
		expect(ids(await run(withVoice(formal)))).toContain('voice-samples:breaks-formal');
		const english = structuredClone(formal);
		english.samples.body = 'Rent the tool for the job, and swap it when the job changes.';
		expect(ids(await run(withVoice(english)))).not.toContain('voice-samples:breaks-formal');
	});

	it('reports hype in a modest German voice', async () => {
		const voice: Voice = {
			traits: [
				{ trait: 'Bodenständig', description: 'Keine Übertreibung.' },
				{ trait: 'Klar', description: 'Ein Gedanke pro Satz.' },
				{ trait: 'Trocken', description: 'Ein Witz pro Seite.' }
			],
			samples: { headline: 'Das beste Werkzeug der Stadt.', body: 'Wir prüfen jedes Gerät nach der Rückgabe.', button: 'Mieten' }
		};
		expect((await run(withVoice(voice))).find((entry) => entry.id === 'voice-samples:breaks-modest')?.detail).toContain('"beste"');
	});

	it("reports a sample that says a word the voice's own trait rules out", async () => {
		const voice = halde().chosen.voice!;
		voice.traits[1].description = 'The joke never replaces the information. We never say "cheap".';
		voice.samples.body = 'Cheap tools break. Ours are serviced.';
		expect(ids(await run(withVoice(voice)))).toContain('voice-samples:uses-cheap');
	});
});

describe('the capture', () => {
	it('lists open questions the colour and type rules do not judge, with answers through curate_capture', async () => {
		const captured = read<Brand>(CAPTURE);
		captured.conflicts = [
			{ id: 'q1', topic: 'colour', question: 'Which red?', related: [], evidence: [] },
			{
				id: 'q2',
				topic: 'logo',
				question: 'The guidelines show the logo with a loaf mark, but the site header uses the wordmark alone. Which is the primary logo?',
				declared: 'mark and wordmark',
				observed: 'wordmark alone',
				related: [],
				evidence: [{ page: 'http://127.0.0.1:36465/brand.html', where: 'Logo section' }]
			}
		];
		const findings = await run(context(bakery(), { sources: bakerySources(), captured }));
		const conflicts = findings.filter((finding) => finding.rule === 'capture-conflicts');
		expect(conflicts.map((finding) => finding.id)).toEqual(['capture-conflicts:q2']);
		expect(conflicts[0].area).toBe('logo');
		expect(conflicts[0].alternatives?.map((alternative) => alternative.action)).toEqual([
			{ tool: 'curate_capture', input: { id: CAPTURE_ID, answers: { q2: 'Follow the guidelines: mark and wordmark' } } },
			{ tool: 'curate_capture', input: { id: CAPTURE_ID, answers: { q2: 'Follow the site: wordmark alone' } } }
		]);
	});
});

describe('reading rules about words', () => {
	it('finds words to avoid in English and German, quoted or not', () => {
		const terms = (text: string) => wordRules(text).flatMap((rule) => (rule.kind === 'word' ? [rule.term] : []));
		expect(terms('We write warm. We never say artisanal.')).toEqual(['artisanal']);
		expect(terms('Never use the word “cheap”.')).toEqual(['cheap']);
		expect(terms('Wir sagen nie „handgemacht“.')).toEqual(['handgemacht']);
		expect(terms('Wir nennen uns niemals Start-up.')).toEqual(['Start-up']);
		expect(terms('„Kunde“ sagen wir nicht, wir sagen Nachbar.')).toEqual(['Kunde']);
		expect(terms('Words to avoid: deal, bargain, artisanal.')).toEqual(['deal', 'bargain', 'artisanal']);
		expect(terms('Tabuwörter: günstig, Schnäppchen')).toEqual(['günstig', 'Schnäppchen']);
	});

	it('does not read mottos or names as bans', () => {
		const terms = (text: string) => wordRules(text).flatMap((rule) => (rule.kind === 'word' ? [rule.term] : []));
		expect(terms('We never say no to a challenge.')).toEqual([]);
		expect(terms('Our "Country loaf" has no additives.')).toEqual([]);
		expect(terms('We never say never.')).toEqual([]);
	});

	it('finds a ban on exclamation marks in German', () => {
		expect(wordRules('Bitte keine Ausrufezeichen.').map((rule) => rule.kind)).toEqual(['exclamation']);
	});

	it('matches whole words in any script, with short endings', () => {
		expect(uses('Unser handgemachtes Brot', 'handgemacht')).toBe(true);
		expect(uses('Artisanal bread', 'artisanal')).toBe(true);
		expect(uses('Partisanal', 'artisanal')).toBe(false);
		expect(uses('Ein günstiges Angebot', 'günstig')).toBe(true);
	});
});

describe('names and languages', () => {
	it('tells taglines from names', () => {
		expect(looksLikeTagline('slow bread, baked before sunrise')).toBe(true);
		expect(looksLikeTagline('Slow bread, baked before sunrise.')).toBe(true);
		expect(looksLikeTagline('Four loaves', ['Four loaves'])).toBe(true);
		for (const name of ['Lumen & Rye', 'Halde', 'Zeit für Brot', 'Brot ist Gold', 'Smith, Jones & Partners', 'Bank of the West', 'Acme Inc.'])
			expect(looksLikeTagline(name), name).toBe(false);
	});

	it('names a language only with clear evidence', () => {
		expect(languageOf('Wir prüfen jedes Gerät nach der Rückgabe und schärfen es.')).toBe('de');
		expect(languageOf('Rent what the job needs and swap it when it changes.')).toBe('en');
		expect(languageOf('Halde')).toBeUndefined();
	});
});
