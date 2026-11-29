import { createHash } from 'node:crypto';
import type { Ground, Measure } from '#lib/components/kit/logos/geometry.ts';
import { READS_WELL } from '#lib/components/kit/logos/geometry.ts';
import { candidatesFor, place } from '#lib/components/kit/logos/versions.ts';
import { measure } from './logos/measure.ts';

/**
 * The chosen logo as the kit's frame shows it: its address, and which file of it reads on the
 * frame's own ground (the sidebar, the phone bar, the overview's cards) in light and in dark.
 *
 * The choice is the Logos page's (`candidatesFor` and `place` in `kit/logos/versions.ts`, measured
 * by `logos/measure.ts`): a file counts when enough of its outline reaches 3 to 1 on the ground,
 * 4.5 to 1 preferred. A logo stored white (a `currentColor` mark from a dark site) is invisible on
 * a light page, so there the pack's black version is shown; where no file reads, none is shown and
 * the frame sets the name.
 */

/**
 * The address of the chosen logo: the `logo.svg` export (`path` carries the brand's prefix),
 * versioned with the first 10 hex digits of the drawing's SHA-1. Pages show the logo many times;
 * by address the browser fetches it once, where a `data:` address repeated it in every place and
 * in the page data (17 copies, half a megabyte, on the Components page). The export is served
 * for good (`immutable`) when the version matches, and a new drawing gets a new address.
 */
export function logoAddress(path: string, svg: string): string {
	return `${path}?v=${createHash('sha1').update(svg).digest('hex').slice(0, 10)}`;
}

/** Measurements by content and grounds: the layout runs on every kit page, the files rarely change. */
const remembered = new Map<string, Measure | undefined>();

function measured(svg: string, grounds: Record<Ground, string>): Measure | undefined {
	const key = `${grounds.light}|${grounds.dark}|${grounds.brand}\u0000${svg}`;
	if (remembered.has(key)) return remembered.get(key);
	const result = measure(svg, grounds);
	if (remembered.size > 100) remembered.clear();
	remembered.set(key, result);
	return result;
}

/**
 * For the light and the dark ground: the address of the file to show, or null where none reads.
 * `files` holds the logo itself (`logo.svg`) and every version of the pack that can be had, each
 * with the address to show it at and its source.
 */
export function frameLogos(
	files: Record<string, { address: string; svg: string }>,
	grounds: Record<Ground, string>,
	brandTextIsLight: boolean
): Record<'light' | 'dark', string | null> {
	const reads: Record<string, Record<Ground, number> | undefined> = {};
	const strong: Record<string, Record<Ground, number> | undefined> = {};
	for (const [name, file] of Object.entries(files)) {
		const result = measured(file.svg, grounds);
		reads[name] = result?.reads;
		strong[name] = result?.strong;
	}
	const pick = (ground: 'light' | 'dark') => {
		// A version drawn for this very ground first (`logo-on-light.svg`, `logo-on-dark.svg`), then the
		// Logos page's order, then any other version the pack lists.
		const drawn = `logo-on-${ground}.svg`;
		const preferred = [...(files[drawn] ? [drawn] : []), ...candidatesFor(ground, brandTextIsLight).filter((name) => name !== drawn)];
		const candidates = [...preferred, ...Object.keys(files).filter((name) => !preferred.includes(name))];
		const placement = place(ground, candidates, reads, READS_WELL, strong);
		return placement.lost ? null : (files[placement.file]?.address ?? null);
	};
	return { light: pick('light'), dark: pick('dark') };
}
