import { act, state } from './lib.mjs';
const PLAN = {
	atreum: {
		strategy: {
			vision: 'Eine Anwaltschaft, in der auch die kleinste Kanzlei ohne Sekretariat so vorbereitet arbeitet wie eine große: Routine erledigt sich im Hintergrund, und die Zeit gehört den Mandanten.',
			competitors: [
				{ name: 'RA-MICRO', colors: 'blue', note: 'Established German law-office software, installed on Windows' },
				{ name: 'DATEV Anwalt', colors: 'green', note: 'Part of the DATEV suite, built for larger offices with staff' },
				{ name: 'Advoware', colors: 'unknown', note: 'Classic law-office software for small firms, Windows-based' }
			]
		},
		values: ['Entscheidungsfreiheit', 'Privatsphäre', 'Entlastung', 'Einfachheit', 'Sorgfalt', 'Eigenständigkeit'],
		fonts: [
			{ label: 'A', id: 'instrument', title: 'Instrument Serif', reason: 'A narrow serif over a calm sans keeps the considered, lawyerly tone of the current headlines with faces that are free to use everywhere.' },
			{ label: 'B', id: 'fraunces', title: 'Fraunces', reason: 'A warmer serif with more character, for a firm that wants to sound personal rather than institutional.' },
			{ label: 'C', id: 'minimal', title: 'Geist', reason: 'One plain sans for everything: the software speaks, the typography steps back.' }
		]
	},
	code: {
		strategy: {
			vision: 'A higher education in which every student learns by building real things, guided by curiosity instead of a fixed curriculum, and leaves ready to shape the digital world.',
			competitors: [
				{ name: 'TU Berlin', colors: 'red', note: 'Large public university, lecture- and exam-based' },
				{ name: 'ESMT Berlin', colors: 'blue', note: 'Private business school, classic management education' },
				{ name: '42 Berlin', colors: 'black and white', note: 'Tuition-free, peer-to-peer coding school without degrees' }
			]
		},
		values: ['Self-direction', 'Real-world practice', 'Curiosity', 'Entrepreneurial drive', 'Supportive community', 'Radical rethinking'],
		motion: 'A',
		fonts: [
			{ label: 'A', id: 'minimal', title: 'Geist', reason: 'One reduced family for everything, close to how the site works today, with a more technical cut.' },
			{ label: 'B', id: 'launch', title: 'Sora', reason: 'Geometric, self-assured headings for a university that wants to sound like a start-up.' },
			{ label: 'C', id: 'studio', title: 'Bricolage Grotesque', reason: 'Idiosyncratic headings that show the unconventional side of the learning concept.' }
		]
	},
	reson8: {
		strategy: {
			purpose: 'To make speech technology work for the languages, accents and specialist words of Europe, so that people in regulated fields can rely on what was actually said.',
			vision: 'A Europe where voice AI understands every language and every profession’s vocabulary out of the box, runs on European infrastructure, and keeps nothing it hears.'
		},
		values: ['European sovereignty', 'Zero retention', 'Candour', 'Efficiency', 'Linguistic depth', 'Immediate adaptation'],
		fonts: [
			{ label: 'A', id: 'product', title: 'Plus Jakarta Sans', reason: 'Slightly warmer geometry in the headings over Inter: a familiar product voice that is free to use everywhere.' },
			{ label: 'B', id: 'launch', title: 'Sora', reason: 'Geometric and self-assured, close to the confident tone of the benchmarks.' },
			{ label: 'C', id: 'swiss', title: 'Inter Tight', reason: 'Dense and matter-of-fact, for a brand that lets numbers speak.' }
		]
	}
};
const say = (what, r) => console.log(what, r.isError ? 'ERROR' : 'ok', '|', r.text.split('\n')[0].slice(0, 220));
for (const slug of process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(PLAN)) {
	const p = PLAN[slug];
	console.log('\n==', slug);
	if (process.env.ONLY === 'fonts') { say('propose_fonts', await act(slug, 'propose_fonts', { options: p.fonts })); continue; }
	say('set_strategy', await act(slug, 'set_strategy', p.strategy));
	let s = await state(slug);
	const values = p.values.map((v) => s.draft.candidates.find((c) => c.value === v)).filter(Boolean);
	say('set_values', await act(slug, 'set_values', { values }));
	if (p.motion) say('choose motion', await act(slug, 'choose', { step: 'motion', label: p.motion }));
	say('propose_fonts', await act(slug, 'propose_fonts', { options: p.fonts }));
	for (let round = 0; round < 3; round++) {
		s = await state(slug);
		const open = s.findings.filter((f) => !f.accepted && f.severity !== 'blocker');
		if (!open.length) break;
		for (const f of open) say(`accept ${f.id}`, await act(slug, 'accept_finding', { finding: f.id }));
	}
}
