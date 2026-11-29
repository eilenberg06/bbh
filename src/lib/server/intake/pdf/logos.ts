import type { SeenLogo } from '#lib/intake.ts';
import type { Box, Group, Shape } from './graphics.ts';

/**
 * Finding the logo in a PDF's drawing. A logo is a small group of shapes with curves, often with a
 * few letters, and it is drawn more than once: in the header of every page, on the cover and
 * again in the logo section. So a group that repeats is the strongest sign; a lone group of
 * shapes in the top or bottom band of the first page is the next. Pure: it works on what
 * `graphics.ts` read.
 */

export type PageGroups = { page: number; width: number; height: number; groups: Group[] };

export type LogoCandidate = { page: number; box: Box; group: Group; times: number; why: string };

/** The most logos taken from one PDF. */
const MAX_LOGOS = 4;

function looksLikeLogo(group: Group, page: PageGroups): boolean {
	const { box } = group;
	return (
		group.pictures === 0 &&
		group.curves >= 1 &&
		(group.shapeCount >= 2 || group.letters > 0) &&
		group.letters <= 40 &&
		box.width >= 12 &&
		box.height >= 8 &&
		box.width <= page.width * 0.6 &&
		box.height <= page.height * 0.3 &&
		box.width * box.height >= page.width * page.height * 0.0005
	);
}

const contains = (outer: Box, inner: Box) =>
	inner.x >= outer.x - 1 && inner.y >= outer.y - 1 && inner.x + inner.width <= outer.x + outer.width + 1 && inner.y + inner.height <= outer.y + outer.height + 1;

/** The groups that are most likely logos, the most certain first. */
export function logoCandidates(pages: PageGroups[]): LogoCandidate[] {
	type Instance = { page: PageGroups; group: Group };
	const bySignature = new Map<string, Instance[]>();
	for (const page of pages)
		for (const group of page.groups) {
			if (!looksLikeLogo(group, page)) continue;
			const list = bySignature.get(group.signature) ?? [];
			// A group nested in another with the same content is the same drawing, not a repeat.
			if (!list.some((other) => other.page === page && Math.abs(other.group.box.x - group.box.x) < 1 && Math.abs(other.group.box.y - group.box.y) < 1))
				list.push({ page, group });
			bySignature.set(group.signature, list);
		}
	const candidates: LogoCandidate[] = [];
	for (const instances of bySignature.values()) {
		const biggest = instances.reduce((a, b) => (b.group.box.width * b.group.box.height > a.group.box.width * a.group.box.height ? b : a));
		const first = instances.find((instance) => instance.page.page === pages[0]?.page);
		const inBand = (instance: Instance) =>
			instance.group.box.y < instance.page.height * 0.2 || instance.group.box.y + instance.group.box.height > instance.page.height * 0.85;
		if (instances.length >= 2 && biggest.group.shapeCount >= 2)
			candidates.push({ page: biggest.page.page, box: biggest.group.box, group: biggest.group, times: instances.length, why: `drawn ${instances.length} times` });
		else if (first && inBand(first) && first.group.shapeCount >= 2)
			candidates.push({ page: first.page.page, box: first.group.box, group: first.group, times: 1, why: 'at the edge of the first page' });
	}
	candidates.sort((a, b) => b.times - a.times || a.page - b.page || a.box.y - b.box.y);
	// Keep the outermost of nested candidates on a page: the whole logo, not one of its parts.
	const kept: LogoCandidate[] = [];
	for (const candidate of candidates) {
		const area = candidate.box.width * candidate.box.height;
		const clash = kept.find(
			(other) =>
				other.page === candidate.page &&
				(contains(other.box, candidate.box) || contains(candidate.box, other.box))
		);
		if (!clash) kept.push(candidate);
		else if (contains(candidate.box, clash.box) && area > clash.box.width * clash.box.height && candidate.times >= clash.times) kept[kept.indexOf(clash)] = candidate;
	}
	return kept.slice(0, MAX_LOGOS);
}

/** What kind of logo its proportions and letters suggest. */
export function logoKind(box: Box, letters: number): SeenLogo['kind'] {
	const ratio = box.width / Math.max(box.height, 1e-3);
	if (ratio >= 2.2) return 'wordmark';
	if (ratio >= 0.6 && ratio <= 1.6 && letters === 0) return 'mark';
	return 'unknown';
}

const escapeAttr = (value: string) => value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

/** The group's shapes as a standalone SVG, cut to its box with a small margin. */
export function logoSvg(shapes: Shape[], box: Box): string {
	const pad = Math.max(box.width, box.height) * 0.02;
	const view = [box.x - pad, box.y - pad, box.width + pad * 2, box.height + pad * 2].map((value) => Math.round(value * 100) / 100);
	const paths = shapes.map((shape) => {
		const attributes = [
			`d="${escapeAttr(shape.d)}"`,
			`fill="${shape.fill ?? 'none'}"`,
			...(shape.evenOdd && shape.fill ? ['fill-rule="evenodd"'] : []),
			...(shape.stroke ? [`stroke="${shape.stroke}"`, `stroke-width="${shape.lineWidth ?? 1}"`] : [])
		];
		return `\t<path ${attributes.join(' ')}/>`;
	});
	return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${view.join(' ')}" width="${view[2]}" height="${view[3]}">\n${paths.join('\n')}\n</svg>\n`;
}
