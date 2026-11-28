/**
 * The families Google Fonts serves, with the upright weights it serves for each. Adopting a brand's
 * typefaces asks this list whether a face can be loaded from Google instead of from files. The
 * weights matter as much as the name: Google answers a stylesheet request that names one weight a
 * family does not have with an error for the whole request, so every face on the page would fail.
 *
 * Kept by hand (the app does not call Google's API): the families of the presets and the ones
 * brand sites use most. Each entry was checked against fonts.googleapis.com with all its weights.
 * A family that is not here is treated as not on Google; the worst that does is load it from the
 * brand's files, or offer presets.
 */

/** A variable family's weight axis as `'lightest..heaviest'`, or the static weights it has. */
type Weights = `${number}..${number}` | number[];

const FAMILIES: Record<string, Weights> = {
	// The presets' faces.
	Geist: '100..900',
	'Geist Mono': '100..900',
	Inter: '100..900',
	'Inter Tight': '100..900',
	'Plus Jakarta Sans': '200..800',
	'JetBrains Mono': '100..800',
	Sora: '100..800',
	'Public Sans': '100..900',
	'Fira Code': '300..700',
	'Open Sans': '300..800',
	'IBM Plex Mono': [100, 200, 300, 400, 500, 600, 700],
	'Instrument Serif': [400],
	'Instrument Sans': '400..700',
	'Playfair Display': '400..900',
	'DM Sans': '100..1000',
	Fraunces: '100..900',
	'Space Grotesk': '300..700',
	'Cormorant Garamond': '300..700',
	Raleway: '100..900',
	'Roboto Mono': '100..700',
	Nunito: '200..1000',
	'Nunito Sans': '200..1000',
	Figtree: '300..900',
	Overpass: '100..900',
	Inconsolata: '200..900',
	Quicksand: '300..700',
	Cabin: '400..700',
	'Bricolage Grotesque': '200..800',
	Anton: [400],
	'Work Sans': '100..900',

	// Sans faces brand sites use often.
	Roboto: '100..900',
	'Roboto Condensed': '100..900',
	'Roboto Flex': '100..1000',
	Lato: [100, 300, 400, 700, 900],
	Montserrat: '100..900',
	Poppins: [100, 200, 300, 400, 500, 600, 700, 800, 900],
	'Source Sans 3': '200..900',
	'Noto Sans': '100..900',
	'Noto Sans Display': '100..900',
	Oswald: '200..700',
	Rubik: '300..900',
	Manrope: '200..800',
	Outfit: '100..900',
	'PT Sans': [400, 700],
	Karla: '200..800',
	Mulish: '200..1000',
	Barlow: [100, 200, 300, 400, 500, 600, 700, 800, 900],
	'Barlow Condensed': [100, 200, 300, 400, 500, 600, 700, 800, 900],
	'IBM Plex Sans': '100..700',
	'IBM Plex Sans Condensed': [100, 200, 300, 400, 500, 600, 700],
	Archivo: '100..900',
	'Archivo Black': [400],
	'Josefin Sans': '100..700',
	'Bebas Neue': [400],
	'Libre Franklin': '100..900',
	'Red Hat Display': '300..900',
	'Red Hat Text': '300..700',
	Lexend: '100..900',
	Urbanist: '100..900',
	Epilogue: '100..900',
	Syne: '400..800',
	Unbounded: '200..900',
	'Hanken Grotesk': '100..900',
	'Schibsted Grotesk': '400..900',
	Onest: '100..900',
	'Albert Sans': '100..900',
	'Be Vietnam Pro': [100, 200, 300, 400, 500, 600, 700, 800, 900],
	Ubuntu: [300, 400, 500, 700],
	'Varela Round': [400],
	Comfortaa: '300..700',
	'Exo 2': '100..900',
	'Titillium Web': [200, 300, 400, 600, 700, 900],
	Hind: [300, 400, 500, 600, 700],
	Heebo: '100..900',
	Assistant: '200..800',
	Kanit: [100, 200, 300, 400, 500, 600, 700, 800, 900],
	Prompt: [100, 200, 300, 400, 500, 600, 700, 800, 900],
	Cairo: '200..1000',
	'Atkinson Hyperlegible': [400, 700],
	'Alegreya Sans': [100, 300, 400, 500, 700, 800, 900],
	'Fira Sans': [100, 200, 300, 400, 500, 600, 700, 800, 900],
	'Fira Sans Condensed': [100, 200, 300, 400, 500, 600, 700, 800, 900],
	'Space Mono': [400, 700],
	Questrial: [400],
	Jost: '100..900',
	'Encode Sans': '100..900',
	Dosis: '200..800',
	Signika: '300..700',
	Asap: '100..900',
	Catamaran: '100..900',
	Chivo: '100..900',
	Mukta: [200, 300, 400, 500, 600, 700, 800],
	Arimo: '400..700',
	Tinos: [400, 700],
	'M PLUS Rounded 1c': [100, 300, 400, 500, 700, 800, 900],
	'Sofia Sans': '1..1000',
	'Big Shoulders Display': '100..900',
	'Familjen Grotesk': '400..700',
	'Darker Grotesque': '300..900',
	'Host Grotesk': '300..800',
	'Funnel Sans': '300..800',
	'Funnel Display': '300..800',
	Gabarito: '400..900',
	'Wix Madefor Display': '400..800',
	'Wix Madefor Text': '400..800',
	Geologica: '100..900',
	'Golos Text': '400..900',
	'Readex Pro': '160..700',
	'League Spartan': '100..900',
	Spartan: '100..900',

	// Serifs and slabs.
	'Source Serif 4': '200..900',
	'Noto Serif': '100..900',
	'Noto Serif Display': '100..900',
	Merriweather: '300..900',
	Lora: '400..700',
	'PT Serif': [400, 700],
	'Libre Baskerville': '400..700',
	'EB Garamond': '400..800',
	'Crimson Text': [400, 600, 700],
	'Crimson Pro': '200..900',
	'DM Serif Display': [400],
	'DM Serif Text': [400],
	Cormorant: '300..700',
	'Libre Caslon Text': '400..700',
	'Libre Caslon Display': [400],
	Newsreader: '200..800',
	Literata: '200..900',
	Bitter: '100..900',
	'Roboto Slab': '100..900',
	'Roboto Serif': '100..900',
	Spectral: [200, 300, 400, 500, 600, 700, 800],
	Alegreya: '400..900',
	'Zilla Slab': [300, 400, 500, 600, 700],
	Arvo: [400, 700],
	'Abril Fatface': [400],
	'Bodoni Moda': '400..900',
	'Young Serif': [400],
	Gloock: [400],
	'Gentium Book Plus': [400, 700],
	Vollkorn: '400..900',
	'Old Standard TT': [400, 700],
	Cardo: [400, 700],
	'Josefin Slab': '100..700',
	Rokkitt: '100..900',
	Domine: '400..700',
	'Frank Ruhl Libre': '300..900',
	Prata: [400],
	Marcellus: [400],
	Cinzel: '400..900',
	Petrona: '100..900',
	'Brygada 1918': '400..700',
	Besley: '400..900',
	Castoro: [400],
	Gelasio: '400..700',
	Eczar: '400..800',
	Piazzolla: '100..900',
	'Ibarra Real Nova': '400..700',
	'Hedvig Letters Serif': [400],

	// Monospace.
	'Source Code Pro': '200..900',
	'Ubuntu Mono': [400, 700],
	'DM Mono': [300, 400, 500],
	'Noto Sans Mono': '100..900',
	'Courier Prime': [400, 700],
	'Red Hat Mono': '300..700',
	'Martian Mono': '100..800',
	'Azeret Mono': '100..900',
	'Spline Sans Mono': '300..700',
	'IBM Plex Serif': [100, 200, 300, 400, 500, 600, 700],

	// Script and display.
	Pacifico: [400],
	Caveat: '400..700',
	'Dancing Script': '400..700',
	Lobster: [400],
	'Permanent Marker': [400],
	'Shadows Into Light': [400],
	'Great Vibes': [400],
	Satisfy: [400],
	'Playfair Display SC': [400, 700, 900],
	Playfair: '300..900',
	Righteous: [400],
	Fredoka: '300..700',
	'Baloo 2': '400..800',
	'Chakra Petch': [300, 400, 500, 600, 700],
	Rajdhani: [300, 400, 500, 600, 700],
	Teko: '300..700',
	'Alfa Slab One': [400],
	'Passion One': [400, 700, 900]
};

/** Folds a family name for looking it up: "DM Sans", "dm-sans" and "DMSans" are the same. */
export const familyKey = (family: string) => family.toLowerCase().replace(/[^a-z0-9]/g, '');

const BY_KEY = new Map(
	Object.entries(FAMILIES).map(([family, weights]) => [familyKey(family), { family, weights }] as const)
);

/** Every weight in steps of 100 that a family serves. */
function served(weights: Weights): number[] {
	if (Array.isArray(weights)) return [...weights];
	const [low, high] = weights.split('..').map(Number);
	const steps: number[] = [];
	for (let weight = Math.ceil(low / 100) * 100; weight <= high; weight += 100) steps.push(weight);
	return steps;
}

/**
 * The family as Google names it and the weights it serves (in steps of 100), or `undefined` if
 * Google Fonts does not serve it.
 */
export function googleFamily(family: string): { family: string; weights: number[] } | undefined {
	const entry = BY_KEY.get(familyKey(family));
	return entry ? { family: entry.family, weights: served(entry.weights) } : undefined;
}

/** The weight Google serves that is nearest to the one asked for (450 becomes 400 or 500). */
export function nearestWeight(weight: number, available: number[]): number {
	return [...available].sort((a, b) => Math.abs(a - weight) - Math.abs(b - weight) || b - a)[0] ?? 400;
}

/** Every family on the list, for tests and for checking the list against Google. */
export const googleFamilies = () => [...BY_KEY.values()].map(({ family, weights }) => ({ family, weights: served(weights) }));
