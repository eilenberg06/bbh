// Builds the "fresh" fixture: a complete brand for a fresh idea (Halde), made by calling the same
// tools a model would, through the studio's act endpoint of the brand `demo`, and then copies that
// brand's folder over fixtures/fresh/ (without meta.json, which a seed must not carry). Run it on
// an empty brand, without a model, so nothing in it depends on a model's answer:
//
//   GEMINI_API_KEY= ANTHROPIC_API_KEY= scripts/slot node scripts/with-server.mjs -- node scripts/make-fresh-fixture.mjs
//
// Add --build (after `npm run build`) to make it with the production server. The logo is one F13
// drawing (the sandbox's proxy or ESPRESSO_API_KEY); without a model it is kept unreviewed. The
// brand is left ready for sign-off, not signed off.
import { cp, readdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { act as call, studioState } from './lib/as.mjs';

const act = async (tool, input = {}) => {
	const result = await call(tool, input);
	console.log(`${result.isError ? 'FAILED ' : ''}${tool}: ${result.text.split('\n')[0]}`);
	if (result.isError) throw new Error(result.text);
	return result;
};
const pick = (step, label) => act('choose', { step, label });

await act('start_brand', {
	name: 'Halde',
	idea: 'Halde is a subscription for refurbished power tools. Tradespeople and serious hobbyists rent professional tools by the month, swap them when a job changes, and return them to be serviced instead of scrapped. It should exist because good tools spend most of their life unused in a cellar.',
	material: 'A two-page pitch: 12,000 tools in circulation planned by year two, depots in Berlin, Leipzig and Hamburg, every tool serviced after each rental. Competitors named: Hilti Fleet Management (red), Kurts Toolbox (orange), Bauhaus rental (red and white).'
});
await act('set_strategy', {
	purpose: 'Good tools should be worked, not owned: every tool we keep in use is one that does not have to be built.',
	mission: 'Halde rents serviced professional power tools by the month to tradespeople and serious hobbyists in German cities, with a swap whenever the job changes.',
	vision: 'A city where nobody buys a tool they will use four times, and a drill lasts thirty years.',
	audience: 'Small trade businesses of one to ten people and renovators who do serious work themselves; practical, price-aware, short on storage, tired of cheap tools that fail.',
	positioning: 'For people who need professional tools sometimes, Halde is the tool shed that is always serviced and never full. Unlike a hire counter it is a standing subscription, and unlike fleet programmes it is open to a one-person business.',
	competitors: [
		{ name: 'Hilti Fleet Management', colors: 'signal red, white', note: 'Enterprise contracts, premium, out of reach for small firms.' },
		{ name: 'Kurts Toolbox', colors: 'orange, dark grey', note: 'Hourly hire from lockers; convenient, consumer tools.' },
		{ name: 'Bauhaus rental', colors: 'red, white, black', note: 'Day hire at the counter; cheap, queues, worn tools.' }
	],
	personality: ['down-to-earth', 'competent', 'dry-humoured', 'reliable', 'resourceful']
});
const value = (v, meaning, keywords) => ({ value: v, meaning, keywords });
const candidates = [
	value('Serviced', 'Every tool leaves the depot checked, sharpened and logged, and the customer can see the record.', ['precise', 'maintained', 'documented', 'clean']),
	value('Sturdy', 'We choose and say things that hold up under real work, and nothing delicate.', ['solid', 'heavy', 'plain', 'durable']),
	value('Unfussy', 'Renting is three steps and a handshake; no small print, no upselling.', ['direct', 'simple', 'clear', 'quick']),
	value('Thrifty', 'We are proud of using a thing fully; waste, of money or metal, annoys us.', ['economical', 'reused', 'modest', 'sensible']),
	value('Neighbourly', 'A depot is a place where people know your name and what you are building.', ['warm', 'local', 'familiar', 'helpful']),
	value('Capable', 'We talk to customers as people who know their trade.', ['competent', 'confident', 'professional', 'level']),
	value('Long-lived', 'A tool on its fourth owner is a success, and it shows its age with dignity.', ['enduring', 'patinated', 'timeless', 'steady']),
	value('Dry', 'A little humour, never a show; the joke is in the understatement.', ['wry', 'understated', 'calm', 'human']),
	value('Open', 'Prices, service intervals and failure rates are public.', ['transparent', 'honest', 'legible', 'plain'])
];
await act('propose_values', { candidates });
await act('set_values', { values: [candidates[0], candidates[1], candidates[2], candidates[3], candidates[5], candidates[7]] });

await act('propose_fonts', {
	options: [
		{ label: 'A', id: 'swiss', reason: 'Neutral and systematic: reads like a service record, which is what Serviced and Unfussy ask for.' },
		{ label: 'B', id: 'studio', reason: 'A grotesque with character in the headings carries Sturdy and Dry without becoming loud.' },
		{ label: 'C', id: 'headline', reason: 'Heavy condensed headlines like a stencil on a crate: the most Sturdy, the least Unfussy.' }
	]
});
await pick('fonts', 'B');
await act('propose_colors', {
	options: [
		{ label: 'A', title: 'Depot red', anchor: '#C8372D', harmony: 'monochrome', neutral: 'warm', distance: 'close', reason: 'Red is the colour of the category (Hilti, Bauhaus); a darker, warmer red says Sturdy and stays familiar.' },
		{ label: 'B', title: 'Machine green', anchor: '#1F6F54', harmony: 'analogous', neutral: 'warm', distance: 'apart', reason: 'The green of old workshop machines: Long-lived and Thrifty, and nobody in the category owns it.' },
		{ label: 'C', title: 'Burnt ochre', anchor: '#B5651D', harmony: 'complementary', neutral: 'neutral', distance: 'between', reason: 'Close to the orange of Kurts Toolbox but earthier; Capable and warm without the signal tone.' }
	]
});
await pick('colors', 'B');
await act('propose_roundness', {
	options: [
		{ label: 'A', id: 'square', reason: 'No rounding at all: a tool case. The most Sturdy.' },
		{ label: 'B', id: 'slight', reason: 'A filed edge: precise without being hard, fitting Serviced.' },
		{ label: 'C', id: 'round', reason: 'Friendlier corners that make the service feel approachable to hobbyists.' }
	]
});
await pick('roundness', 'B');
await act('propose_surface', {
	options: [
		{ label: 'A', id: 'flat', reason: 'Hairlines and no shadows, like a printed service sheet: Unfussy.' },
		{ label: 'B', id: 'bold', reason: 'Thick outlines and hard shadows like a stamped label: Sturdy, with a wink.' },
		{ label: 'C', id: 'soft', reason: 'Soft shadows make it feel like a consumer app, the furthest from the depot.' }
	]
});
await pick('surface', 'A');
await act('propose_motion', {
	options: [
		{ label: 'A', id: 'brisk', reason: 'Quick and without flourish: things simply happen, as Unfussy demands.' },
		{ label: 'B', id: 'calm', reason: 'Slower and steadier, in the spirit of Long-lived.' },
		{ label: 'C', id: 'expressive', reason: 'A little overshoot adds the Dry wink, at the cost of seriousness.' }
	]
});
await pick('motion', 'A');
const samples = (headline, body, button) => ({ headline, body, button });
await act('propose_voice', {
	options: [
		{
			label: 'A', title: 'Workshop plain', reason: 'Says what is the case, as a colleague would: Unfussy and Capable.',
			traits: [
				{ trait: 'Plain', description: 'Short sentences, the point first, no adjectives that do no work.' },
				{ trait: 'Level', description: 'Talks to the reader as someone who knows their trade.' },
				{ trait: 'Exact', description: 'Names the number, the model and the interval instead of saying "regularly".' }
			],
			samples: samples('The right tool, this month.', 'Rent professional tools by the month. Swap when the job changes. Every tool is serviced before it reaches you, and you can read its record.', 'See the tools')
		},
		{
			label: 'B', title: 'Dry wit', reason: 'The understatement of Dry, on top of the facts of Serviced.',
			traits: [
				{ trait: 'Wry', description: 'One dry remark per page, never two.' },
				{ trait: 'Plain', description: 'The joke never replaces the information.' },
				{ trait: 'Unhurried', description: 'No exclamation marks, no urgency.' },
				{ trait: 'Honest', description: 'Says what a tool cannot do.' }
			],
			samples: samples('Your cellar is full enough.', 'Most drills run for thirteen minutes in their whole life. Ours work for a living. Rent what the job needs, swap when it changes, and send it back to be serviced.', 'Borrow properly')
		},
		{
			label: 'C', title: 'Neighbourly', reason: 'Warm and local; closest to the hobbyist, furthest from the trade.',
			traits: [
				{ trait: 'Warm', description: 'Speaks like the person behind the depot counter.' },
				{ trait: 'Helpful', description: 'Offers the next step before it is asked for.' },
				{ trait: 'Local', description: 'Names the city, the street, the depot.' }
			],
			samples: samples('Come by, we have what you need.', 'Tell us what you are building and we will put the right tools on the bench for you. Take them for a month, swap them whenever you like.', 'Find your depot')
		}
	]
});
await pick('voice', 'B');
await act('propose_imagery', {
	options: [
		{ label: 'A', title: 'Tools at rest', reason: 'The tool as the hero, shown used and cared for: Serviced and Long-lived.', summary: 'Studio photographs of single used tools on a plain warm-grey ground, lit from one side, with visible wear and a service tag.', attributes: ['single object', 'side light', 'patina', 'warm grey ground', 'service tag'] },
		{ label: 'B', title: 'Hands at work', reason: 'Shows Capable people, not products.', summary: 'Close documentary photographs of hands and tools mid-task on real sites, in daylight, slightly desaturated.', attributes: ['documentary', 'close crop', 'daylight', 'desaturated', 'real sites'] },
		{ label: 'C', title: 'Exploded drawings', reason: 'Technical line drawings say Serviced and add the Dry tone of a manual.', summary: 'Monoline exploded-view drawings of tools in the brand green on off-white, with small numbered callouts.', attributes: ['line drawing', 'exploded view', 'one colour', 'numbered callouts'] }
	]
});
await pick('imagery', 'A');

await act('show_ideas', {
	ideas: [
		{ subject: 'a green power drill, side view', pitch: 'The tool everyone knows', stylised: false },
		{ subject: 'a hexagonal nut, front view', pitch: 'Small part, holds everything', stylised: true },
		{ subject: 'a grey steel tool case with a handle, front view', pitch: 'The depot in one object', stylised: false }
	]
});
// F13 now and then answers 502 "Please try again"; one more try, then give up. (In November 2026 it
// refused "a green cordless drill" every time and drew "a green power drill" in about 45 s.)
const draw = () => act('draw_logo', { name: 'Halde', subject: 'a green power drill, side view', stylised: false });
const drawn = await draw().catch((e) => (console.log(`once more: ${e.message.split('\n')[0]}`), draw()));
const n = Number(drawn.text.match(/Logo (\d+)/)?.[1] ?? 1);
await act('choose_logo', { logo: n });
const state = await studioState();
console.log(`done: next=${state.next}, completeness=${state.completeness}%, findings=${state.findings.length}, gates=${state.gates.map((g) => `${g.gate.id}:${g.passed}`).join(' ')}`);

// The brand's folder becomes the fixture. Give the server a moment to finish writing.
await new Promise((resolve) => setTimeout(resolve, 1000));
const from = path.join(process.env.DATA_DIR, 'brands', 'demo');
const to = path.resolve('fixtures/fresh');
await rm(to, { recursive: true, force: true });
await cp(from, to, { recursive: true, filter: (file) => path.basename(file) !== 'meta.json' && !file.endsWith('.tmp') });
console.log(`fixtures/fresh: ${(await readdir(to)).join(', ')}`);
