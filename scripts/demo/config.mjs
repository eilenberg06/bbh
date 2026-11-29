// Everything about the demo video that belongs to the brands or the timing: where the data
// snapshots are, which brands, what is typed, what is clicked in each scene, how long each scene
// is and when each narration line starts. The scenes read all of it from here, so real data drops
// in by changing this one file.
import path from 'node:path';

/** Where every output and every piece of captured data lives; never inside the repository. */
export const DEMO = process.env.DEMO_DIR || '/tmp/claude-0/-home-user-bbh/4be17b6e-9c29-52d8-8a3b-15b0a1ad220f/scratchpad/demo';

/** DEMO_STANDIN=1: the fixtures' brands under the real slugs, made by make-standin.mjs. */
export const STANDIN = process.env.DEMO_STANDIN === '1';
const data = STANDIN ? path.join(DEMO, 'standin') : DEMO;

/** The data-folder snapshots (each holds brands/<slug>/...). A server always runs on a copy. */
export const stages = {
	1: path.join(data, 'stage1-read'),
	2: path.join(data, 'stage2-deciding'),
	3: path.join(data, 'stage3-final')
};

/** Real MCP requests and answers, one folder per brand (see README for the shape). */
export const mcpDir = path.join(data, 'mcp');

export const output = path.join(DEMO, 'out', STANDIN ? 'demo-standin.mp4' : 'demo.mp4');
export const clipsDir = path.join(DEMO, STANDIN ? 'clips-standin' : 'clips');
export const voDir = path.join(DEMO, 'vo');

/** The three brands, left to right. `address` is typed into the website field in scene 2. */
export const brands = [
	// `mode`: 'light' or 'dark' to force one (adds ?mode=); null leaves the brand's own.
	// `logoGround`: the tile the logo sits on in the end card.
	{ slug: 'atreum', name: 'Atreum', address: 'atreum.de', mode: null, logoGround: 'light' },
	{ slug: 'code', name: 'CODE', address: 'code.berlin/en', mode: null, logoGround: STANDIN ? 'light' : 'dark' },
	{ slug: 'reson8', name: 'Reson8', address: 'reson8.dev', mode: null, logoGround: STANDIN ? 'light' : 'dark' }
];
/** The brand of the full-screen scenes (6, 7, 8, 9). */
export const hero = STANDIN ? 'reson8' : 'code';

/**
 * A three-pane scene is recorded at this CSS size per pane and scaled to 640x1080. At 640 the
 * guide falls into its phone layout (one option in view); from 768 the options stand side by side.
 */
export const pane = { width: 800, height: 1350 };
/**
 * A full-screen scene of the product is laid out at this CSS size and drawn `scale` times larger
 * (1280x720 at 1.5 is 1920x1080): at a real 1920 px the kit's column fills less than half the screen.
 */
export const full = { width: 1280, height: 720, scale: 1.5 };

/** Seconds per scene; they must add up to 120. */
export const lengths = { 1: 6, 2: 8, 3: 8, 4: 18, 5: 9, 6: 18, 7: 13, 8: 15, 9: 20, 10: 5 };

/** The second of the video at which a scene starts. */
export const startOf = (scene) => Object.entries(lengths).reduce((sum, [n, seconds]) => (Number(n) < scene ? sum + seconds : sum), 0);

/** How far into its scene each narration clip (vo/NN.wav, caption vo/NN.txt) starts, in seconds. */
export const voiceAfter = { 1: 1, 2: 1, 3: 1, 4: 1, 5: 1, 6: 1, 7: 1, 8: 1, 9: 1, 10: 1 };
export const narration = Object.fromEntries(Object.entries(voiceAfter).map(([n, after]) => [n, startOf(Number(n)) + after]));

/** Scene 3: the page that shows the look read from the site (the studio's Collect view wears colours, faces and logo). */
export const readPage = '/studio?view=collect';
export const readScroll = 420;

/**
 * Scenes 4 and 5: the clicks in the guide, done in all three panes in step. Each step waits for
 * its target in every pane, glides the pointer there, clicks, then rests `pause` ms (default `pace`).
 *   { tile: 'B' }                  an option tile by its letter
 *   { button: 'Choose' }           a button whose name starts with these words
 *   { text: 'Yes, that is right' } a tile, button or link by its visible words
 *   { css: '...' }                 any selector
 * `heading`: words the screen's h1 must contain first (makes the wait exact).
 * `hover: true`: the pointer goes there and nothing is clicked (for pacing).
 * `perBrand: { reson8: { tile: 'B' } }` replaces the step for one brand.
 */
export const pace = STANDIN ? 900 : 1500;
export const guideSteps = STANDIN
	? [
			{ heading: 'typefaces', tile: 'B', pause: 700 },
			{ button: 'Choose', pause: 1100 },
			{ heading: 'colours', tile: 'A', pause: 700 },
			{ button: 'Choose', pause: 1100 },
			{ text: 'Accept it as it is', pause: 800 },
			{ text: 'Accept it as it is', pause: 800 },
			{ text: 'Accept it as it is', pause: 800 },
			{ text: 'Accept it as it is', pause: 800 },
			{ text: 'Accept it as it is', pause: 800 }
		]
	: [
			{ heading: 'typefaces', tile: 'B', hover: true, pause: 1100 },
			{ tile: 'C', hover: true, pause: 1100 },
			{ button: 'Keep what is decided', pause: 2300 },
			{ heading: 'colours', tile: 'C', hover: true, pause: 900 },
			{ tile: 'A', perBrand: { reson8: { tile: 'B' } }, pause: 1500 },
			{ button: 'Use', pause: 2500 }
		];

/** Scene 5: the sign-off screen's heading, the click, the heading that follows, then the kit. */
export const signOff = { heading: 'Sign off', text: 'Sign off the design system' };
export const signedOff = 'signed off';

/** Scene 6: the kit pages shown full screen, with seconds on each and how far each scrolls (px). */
export const kitTour = [
	{ path: '/kit', seconds: 4.5, scroll: 520 },
	{ path: '/kit/logos', seconds: 4.5, scroll: 620 },
	{ path: '/kit/colors', seconds: 4.5, scroll: 700 },
	{ path: '/kit/typography', seconds: 4.5, scroll: 700 }
];

/** Scene 7: the kitchen sink. Full screen it scrolls `scroll` px; the three-way split lasts `split` s, starting `splitFrom` px down. */
export const sink = { path: '/kit/components', scroll: 4200, split: 2.5, splitFrom: 1400, splitScroll: 500 };

/** The host shown in place of the local server's address, wherever an answer of the server is put on screen. */
export const shownHost = 'https://brand.studio';

/** Scene 8: the exports shown as code: seconds on each and the words scrolled to, in turn. */
export const exportsShown = [
	{ file: 'brand.json', seconds: 8.5, find: ['"typography"', '"colors"', '"motion"'] },
	{ file: 'tailwind.css', seconds: 6.5, find: ['--color-primary', '--radius', '--ease'] }
];

/**
 * Scene 9: the MCP calls played in the terminal, from mcpDir/<brand>/<file> (each
 * `{ endpoint, request, response }`, as the server answered). `lines`: how many lines of an
 * answer are printed before "…".
 */
export const mcp = {
	brand: STANDIN ? 'reson8' : 'code',
	server: STANDIN ? 'reson8-brand' : 'code-brand',
	design: { file: '03-get_design_system.json', lines: 6 },
	off: { file: '06-check_on_brand-off.json', lines: 6 },
	fixed: { file: '07-check_on_brand-fixed.json', lines: 3 },
	/** Seconds: typing speed per character, and the rest after each answer. */
	typing: 0.018,
	rest: [1.2, 2.6, 4.2, 4]
};

/** The snippets our own calls check (make-mcp.mjs; the real transcripts carry their own). */
export const mcpSnippets = {
	file: 'PricingCard.tsx',
	off: `export function PricingCard() {
  return (
    <div className="rounded-[20px] border bg-white p-6 shadow-lg">
      <h3 className="text-xl font-semibold text-[#ff3366]">Pro plan</h3>
      <p className="text-gray-500">Everything in Starter, plus priority support.</p>
      <button className="mt-4 rounded-full bg-[#ff3366] px-4 py-2 text-white hover:bg-pink-600">Upgrade</button>
    </div>
  );
}
`,
	on: `export function PricingCard() {
  return (
    <div className="rounded-xl border bg-card p-6 text-card-foreground shadow-sm">
      <h3 className="font-heading text-xl font-semibold text-foreground">Pro plan</h3>
      <p className="text-muted-foreground">Everything in Starter, plus priority support.</p>
      <button className="mt-4 rounded-md bg-primary px-4 py-2 text-primary-foreground hover:bg-primary/90">Upgrade</button>
    </div>
  );
}
`
};

/** The title and end cards. */
export const title = { name: 'Brand studio', line: 'From a website to a brand that agents can build with.' };
