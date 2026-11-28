import type { FontFace, FontSystem, Motion, Roundness, Surface } from './brand.ts';

/**
 * The fixed sets options are picked from. The font systems were selected with the user from
 * Fonttrio (MIT), a registry of heading / body / mono trios for shadcn/ui; all faces are on
 * Google Fonts. They are kept here so the app does not depend on fonttrio.xyz being up.
 */

const SANS = 'ui-sans-serif, system-ui, sans-serif';
const SERIF = 'ui-serif, Georgia, serif';
const MONO = 'ui-monospace, SFMono-Regular, Menlo, monospace';

const face = (family: string, fallback = SANS, weights = [400, 500, 600, 700]): FontFace => ({
	family,
	weights,
	fallback
});
const mono = (family: string) => face(family, MONO, [400, 500]);

export const FONT_SYSTEMS: FontSystem[] = [
	{
		id: 'minimal',
		character: 'modern',
		heading: face('Geist'),
		body: face('Geist'),
		mono: mono('Geist Mono'),
		moods: ['modern', 'minimal'],
		note: 'One family for everything. Very reduced.'
	},
	{
		id: 'product',
		character: 'modern',
		heading: face('Plus Jakarta Sans'),
		body: face('Inter'),
		mono: mono('JetBrains Mono'),
		moods: ['friendly', 'professional'],
		note: 'Slightly warmer geometry in headings, Inter for text.'
	},
	{
		id: 'launch',
		character: 'modern',
		heading: face('Sora'),
		body: face('Public Sans'),
		mono: mono('Fira Code'),
		moods: ['modern', 'confident'],
		note: 'Geometric and self-assured.'
	},
	{
		id: 'swiss',
		character: 'modern',
		heading: face('Inter Tight'),
		body: face('Open Sans'),
		mono: mono('IBM Plex Mono'),
		moods: ['neutral', 'systematic'],
		note: 'Dense neo-grotesque, matter-of-fact.'
	},
	{
		id: 'instrument',
		character: 'premium',
		heading: face('Instrument Serif', SERIF, [400]),
		body: face('Instrument Sans'),
		mono: mono('IBM Plex Mono'),
		moods: ['contemporary', 'refined', 'design-led'],
		note: 'A narrow, current serif over a calm sans.'
	},
	{
		id: 'newspaper',
		character: 'premium',
		heading: face('Playfair Display', SERIF),
		body: face('DM Sans'),
		mono: mono('JetBrains Mono'),
		moods: ['sophisticated', 'editorial'],
		note: 'High-contrast serif with a modern sans.'
	},
	{
		id: 'fraunces',
		character: 'premium',
		heading: face('Fraunces', SERIF),
		body: face('Space Grotesk'),
		mono: mono('JetBrains Mono'),
		moods: ['editorial', 'approachable', 'warm'],
		note: 'A warm serif with character over a clear sans.'
	},
	{
		id: 'gazette',
		character: 'premium',
		heading: face('Cormorant Garamond', SERIF),
		body: face('Raleway'),
		mono: mono('Roboto Mono'),
		moods: ['elegant', 'dramatic', 'classic'],
		note: 'A fine, dramatic serif. Classic luxury.'
	},
	{
		id: 'startup',
		character: 'friendly',
		heading: face('Nunito'),
		body: face('Nunito Sans'),
		mono: mono('Fira Code'),
		moods: ['friendly', 'approachable'],
		note: 'Rounded terminals in the headings.'
	},
	{
		id: 'health',
		character: 'friendly',
		heading: face('Figtree'),
		body: face('Overpass'),
		mono: mono('Inconsolata'),
		moods: ['calm', 'clear'],
		note: 'Friendly geometry, quiet.'
	},
	{
		id: 'playful',
		character: 'friendly',
		heading: face('Quicksand'),
		body: face('Cabin'),
		mono: mono('Inconsolata'),
		moods: ['playful', 'approachable'],
		note: 'Very round, playful headings.'
	},
	{
		id: 'studio',
		character: 'bold',
		heading: face('Bricolage Grotesque'),
		body: face('Figtree'),
		mono: mono('Fira Code'),
		moods: ['creative', 'distinctive'],
		note: 'Idiosyncratic headings with ink traps.'
	},
	{
		id: 'headline',
		character: 'bold',
		heading: face('Anton', SANS, [400]),
		body: face('Work Sans'),
		mono: mono('Roboto Mono'),
		moods: ['bold', 'impactful'],
		note: 'Narrow, very loud headings.'
	}
];

/** The radius steps of the shadcn/ui theme editor. */
export const ROUNDNESS: Roundness[] = [
	{ id: 'square', title: 'Square', note: 'No rounding. Strict, technical, editorial.', radius: '0rem' },
	{ id: 'slight', title: 'Slight', note: 'Barely rounded. Precise, serious.', radius: '0.3rem' },
	{ id: 'medium', title: 'Medium', note: 'Clearly rounded. Balanced, the common default.', radius: '0.5rem' },
	{ id: 'round', title: 'Round', note: 'Soft corners. Approachable.', radius: '0.75rem' },
	{ id: 'very-round', title: 'Very round', note: 'Generous rounding. Friendly, playful.', radius: '1rem' }
];

export const SURFACES: Surface[] = [
	{
		id: 'flat',
		title: 'Flat with lines',
		note: 'Hairline borders, no shadows. Calm and precise.',
		borderWidth: '1px',
		// A shadow of no size, not `none`: Tailwind lists shadows together with focus rings, and
		// `none` in that list makes the browser drop the ring as well.
		shadow: { sm: '0 0 #0000', md: '0 0 #0000', lg: '0 0 #0000' }
	},
	{
		id: 'soft',
		title: 'Soft with shadows',
		note: 'Light borders and soft shadows. Layers feel lifted.',
		borderWidth: '1px',
		// In the text colour, not black: on a near-black page a black shadow cannot be seen, and the
		// soft surface looked flat in dark mode. The text colour is dark in light mode (the same
		// shadow as before) and light in dark mode, where the shadow becomes a faint glow that lifts
		// the layer. The variable resolves where the shadow is used, in the pages (`themeVars`) and in
		// the exports (`@theme inline`), so one value serves both modes.
		shadow: {
			sm: '0 1px 2px 0 color-mix(in oklab, var(--foreground) 7%, transparent)',
			md: '0 4px 12px -2px color-mix(in oklab, var(--foreground) 11%, transparent), 0 2px 4px -2px color-mix(in oklab, var(--foreground) 7%, transparent)',
			lg: '0 16px 32px -8px color-mix(in oklab, var(--foreground) 17%, transparent), 0 4px 8px -4px color-mix(in oklab, var(--foreground) 9%, transparent)'
		}
	},
	{
		id: 'bold',
		title: 'Bold',
		note: 'Thick outlines and hard offset shadows. Loud and graphic.',
		borderWidth: '2px',
		outline: true,
		shadow: {
			sm: '2px 2px 0 0 var(--foreground)',
			md: '4px 4px 0 0 var(--foreground)',
			lg: '8px 8px 0 0 var(--foreground)'
		}
	}
];

export const MOTIONS: Motion[] = [
	{
		id: 'calm',
		title: 'Calm',
		note: 'Slow, even transitions. Unhurried, considered.',
		duration: '300ms',
		easing: 'cubic-bezier(0.4, 0, 0.2, 1)'
	},
	{
		id: 'brisk',
		title: 'Brisk',
		note: 'Short and direct. Efficient, responsive.',
		duration: '150ms',
		easing: 'cubic-bezier(0.2, 0, 0, 1)'
	},
	{
		id: 'expressive',
		title: 'Expressive',
		note: 'Longer, with a slight overshoot. Lively, playful.',
		duration: '400ms',
		easing: 'cubic-bezier(0.34, 1.56, 0.64, 1)'
	}
];

export const PRESETS = { fonts: FONT_SYSTEMS, roundness: ROUNDNESS, surface: SURFACES, motion: MOTIONS };
