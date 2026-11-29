// Which file of the chosen logo the studio's frame shows on its light and on its dark page, measured as the kit measures.
import { READS_WELL, type Ground } from '#lib/components/kit/logos/geometry.ts';
import { candidatesFor, place } from '#lib/components/kit/logos/versions.ts';
import type { Palette } from '#lib/brand.ts';
import type { FrameLogo } from '#lib/studio.ts';
import { measure } from '../../../routes/kit/logos/measure.ts';
import { groundVersions, parseArt } from '../logo-variants.ts';

/**
 * The frame's bar has to show a logo that reads on it. An off-white logo from a dark site, on the
 * white bar of a brand whose colours are still open, was a faint smudge: the measure of its ink in
 * the browser was too rough to swap it. So the server measures here, with the Logos page's own
 * rule (`candidatesFor` and `place`): the logo itself where it reads, else the version of the pack
 * drawn for that ground, else one colour. Where none reads, the logo goes on a small tile of the
 * other mode's page colour when it reads there (the ground it was made for); else `null`, and the
 * frame sets the brand's initial and name.
 *
 * `files` holds the logo (`logo.svg`) and the versions by file name, as SVG. Measurements are kept
 * by content, because the studio's state is fetched after every change.
 */

const remembered = new Map<string, ReturnType<typeof measure>>();

function measured(svg: string, grounds: Record<Ground, string>) {
	const key = `${grounds.light}|${grounds.dark}|${grounds.brand}\u0000${svg}`;
	if (remembered.has(key)) return remembered.get(key);
	const result = measure(svg, grounds);
	if (remembered.size > 200) remembered.clear();
	remembered.set(key, result);
	return result;
}

export function pickFrameLogos(
	files: Record<string, string>,
	grounds: Record<Ground, string>,
	brandTextIsLight: boolean
): Record<'light' | 'dark', { file: string; tile?: string } | null> {
	const reads: Record<string, Record<Ground, number> | undefined> = {};
	const strong: Record<string, Record<Ground, number> | undefined> = {};
	for (const [name, svg] of Object.entries(files)) {
		const result = measured(svg, grounds);
		reads[name] = result?.reads;
		strong[name] = result?.strong;
	}
	const pick = (ground: 'light' | 'dark') => {
		const drawn = `logo-on-${ground}.svg`;
		const candidates = [...(files[drawn] ? [drawn] : []), ...candidatesFor(ground, brandTextIsLight).filter((name) => name !== drawn && files[name])];
		const placement = place(ground, candidates, reads, READS_WELL, strong);
		if (!placement.lost) return { file: placement.file };
		const other = ground === 'light' ? 'dark' : 'light';
		return (reads['logo.svg']?.[other] ?? 0) >= READS_WELL ? { file: 'logo.svg', tile: grounds[other] } : null;
	};
	return { light: pick('light'), dark: pick('dark') };
}

/**
 * The frame's logo for the chosen logo `n`: its versions made from `svg` with the palette the
 * exports use (`colors`, so the address serves what was measured), measured on the frame's own
 * grounds (`grounds`, the look it wears, which before the colours are decided is the material's).
 * `logo` is the address of the logo itself; a version is addressed as its export, through `prefix`
 * (none for the studio's state, which pages prefix with `at()`).
 */
export function frameLogo(
	n: number,
	svg: string,
	logo: string,
	colors: Palette,
	grounds: Record<Ground, string>,
	brandTextIsLight: boolean,
	prefix: (path: string) => string = (path) => path
): FrameLogo {
	const files: Record<string, string> = { 'logo.svg': svg };
	try {
		for (const [file, version] of Object.entries(groundVersions(parseArt(svg), colors))) if (version.svg) files[file] = version.svg;
	} catch {
		// A logo that cannot be taken apart: only itself is measured.
	}
	const picks = pickFrameLogos(files, grounds, brandTextIsLight);
	const address = (file: string) => (file === 'logo.svg' ? logo : prefix(`/brand/export/${file}?logo=${n}&v=${logo.split('v=')[1] ?? ''}`));
	const shown = (choice: { file: string; tile?: string } | null) => (choice ? { address: address(choice.file), ...(choice.tile ? { tile: choice.tile } : {}) } : null);
	return { light: shown(picks.light), dark: shown(picks.dark) };
}
