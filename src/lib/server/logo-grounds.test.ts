// A stylised mark must hold on the page, on the dark background and on the brand colour. Measured
// on marks from a customer trial (Liftlog's rails and Woolgather's legs vanished on dark and the
// reviewer passed them) and on marks that hold; the designer is told the grounds and the corners,
// and a mark the model calls clean but that vanishes is redrawn.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { standIn, type StandIn } from './llm/standin.ts';

vi.mock('$app/env/private', () => ({ GEMINI_API_KEY: 'test', ANTHROPIC_API_KEY: undefined, GEMINI_MODEL: undefined, ESPRESSO_API_KEY: undefined }));

const { drawReviewed, onGround, onGrounds } = await import('./logo.ts');

const LIFTLOG = { primary: '#1a5e5b', accent: '#52b3d0', foreground: '#080b0b', page: '#ffffff', dark: '#080b0b', onPrimary: '#f2fdfc' };
const WOOLGATHER = { primary: '#2f5238', accent: '#6eb07f', foreground: '#0d0906', page: '#fcfaf7', dark: '#0d0906', onPrimary: '#f5fdf6' };

const RAILS = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <rect x="8" y="6" width="5" height="52" rx="2.5" fill="#080b0b"/>
  <rect x="51" y="6" width="5" height="52" rx="2.5" fill="#080b0b"/>
  <path d="M32 6 L40 14 L24 14 Z" fill="#52b3d0"/>
  <rect x="16" y="18" width="32" height="7" rx="2" fill="#1a5e5b"/>
  <rect x="16" y="28" width="14.5" height="26" rx="2" fill="#1a5e5b"/>
  <rect x="33.5" y="28" width="14.5" height="26" rx="2" fill="#1a5e5b"/>
</svg>`;
const EWE = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <rect x="14" y="36" width="4" height="16" rx="2" fill="#0d0906"/>
  <rect x="31.5" y="36" width="4" height="16" rx="2" fill="#0d0906"/>
  <rect x="20.5" y="36" width="4" height="16" rx="2" fill="#2f5238"/>
  <rect x="38" y="36" width="4" height="16" rx="2" fill="#2f5238"/>
  <circle cx="10" cy="30" r="4" fill="#2f5238"/>
  <rect x="11" y="22" width="32" height="18" rx="9" fill="#2f5238"/>
  <circle cx="19" cy="23" r="6.5" fill="#2f5238"/>
  <circle cx="31" cy="22.5" r="7" fill="#2f5238"/>
  <path d="M 21 29 A 5 5 0 1 1 29 33" fill="none" stroke="#6eb07f" stroke-width="4" stroke-linecap="round"/>
</svg>`;
// A dark eye inside a coloured head is enclosed: it does not count as lost on dark.
const HEAD = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="32" r="24" fill="#1a5e5b"/><circle cx="24" cy="28" r="4" fill="#080b0b"/><rect x="24" y="40" width="16" height="4" fill="#52b3d0"/></svg>`;

describe('onGround', () => {
	it('finds the parts that vanish into a ground, and not enclosed ones', () => {
		const rails = onGround(RAILS, LIFTLOG.dark);
		expect(rails.lost).toBeGreaterThan(0.25);
		expect(rails.paints[0]).toBe('#080b0b');
		expect(onGround(EWE, WOOLGATHER.dark).paints).toEqual(['#0d0906']);
		expect(onGround(HEAD, LIFTLOG.dark).lost).toBeLessThan(0.02); // only anti-aliased edge pixels
		expect(onGround(RAILS, LIFTLOG.page).lost).toBeLessThan(0.02);
	});

	it('reads soft edges as their own colour: a white one-colour logo on a mid blue loses nothing', () => {
		// Thin slanted strokes: most pixels are anti-aliased edges at 96 px. Read as plain colour,
		// resvg's premultiplied edge pixels looked blue-grey and about a fifth counted as lost.
		const lines = Array.from({ length: 8 }, (_, i) => `<path d="M${8 + i * 6.3} 8 L${12 + i * 6.3} 56" stroke="#ffffff" stroke-width="1.1"/>`).join('');
		const white = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">${lines}<circle cx="32" cy="32" r="3" fill="#ffffff"/></svg>`;
		expect(onGround(white, '#1f6fd1').lost).toBeLessThan(0.01);
	});

	it('puts a mark mostly in the brand colour on it in one colour, and says what fails', () => {
		const head = onGrounds(HEAD, LIFTLOG);
		expect(head.problems).toEqual([]);
		expect(head.onPrimary).toBe('one colour');
		const rails = onGrounds(RAILS, LIFTLOG);
		expect(rails.problems).toHaveLength(1);
		expect(rails.problems[0]).toMatch(/^on the dark background \(#080b0b\) \d+% of it vanishes: the parts in #080b0b/);
	});
});

describe('the designer and the review', () => {
	let server: StandIn;
	beforeAll(async () => {
		server = await standIn();
		process.env.GEMINI_BASE_URL = `${server.url}/v1beta/openai/`;
		vi.spyOn(console, 'log').mockImplementation(() => {});
	});
	afterAll(() => server.close());
	beforeEach(() => (server.seen.length = 0));
	const answer = (content: string) => ({ events: [{ choices: [{ delta: { role: 'assistant', content }, index: 0, finish_reason: 'stop' }] }] });
	const clean = answer(JSON.stringify({ clean: true, problems: 'none', better_request: 'a lift' }));

	it('tells the grounds and the corners, measures, and redraws a mark the model passed', async () => {
		server.script(answer(RAILS), clean, answer(HEAD), clean);
		const result = await drawReviewed('a lift cab between rails', 'Liftlog', true, LIFTLOG, { id: 'square' });
		const design = server.seen[0].body.messages[0].content as string;
		expect(design).toContain('on the dark background (#080b0b)');
		expect(design).toContain('#080b0b would vanish on one of them: use it only inside a shape of another colour');
		expect(design).toContain('shown in #f2fdfc alone');
		expect(design).toContain('square-cornered: no rx or ry');
		expect(design).toContain('square caps');
		// The review sees it on the dark background and on the brand colour too.
		expect(server.seen[1].body.messages[0].content.filter((part: { type: string }) => part.type === 'image_url')).toHaveLength(4);
		expect(result.attempts[0].clean).toBe(false);
		expect(result.attempts[0].problems).toMatch(/^on the dark background/);
		expect(server.seen[2].body.messages[0].content).toContain('avoid them: on the dark background');
		expect(result.shown).toBe(1);
		expect(result.attempts[1]).toMatchObject({ clean: true, problems: 'none' });
	});

	it('asks the voice page designer exactly as before, without grounds or corners', async () => {
		server.script(answer(HEAD), clean);
		await drawReviewed('a head', 'Heady', true);
		const design = server.seen[0].body.messages[0].content as string;
		expect(design).toContain('White only inside a coloured shape, never touching the page.');
		expect(design).toContain('round caps');
		expect(design).not.toMatch(/dark background|corner/);
	});
});
