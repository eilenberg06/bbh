import { createCanvas, loadImage } from '@napi-rs/canvas';
import { picturesOf, svgShape } from '#lib/components/kit/applications/applications.ts';
import { SAMPLE, detailOf, isPicture } from '#lib/components/kit/applications/detail.ts';
import { file } from '#lib/server/board.ts';
import { brandPath } from '#lib/server/links.ts';
import { visibleSources } from '#lib/server/public-view.ts';
import type { PageServerLoad } from './$types';

/**
 * What the Applications page needs beyond the kit's layout data: the shape of the chosen logo
 * (how wide it is, and whether it carries lettering, so the name is not set twice beside it).
 * The logo itself and its versions come from the layout. And the sources whole, with their words,
 * which the layout leaves out: the pieces take sentences from them while the values are not set.
 * The public gets them as the kit shows them (`public-view.ts`).
 *
 * And which of the brand's images are pictures a piece can be built around (`detail.ts`): a
 * website's background glows, colour washes and line diagrams on an empty ground are images too,
 * and as the hero of a landing page they look broken. The pieces use their layouts without a
 * picture rather than one of those.
 */

/** The verdict per image, by its address (a source's files do not change under one): each is judged once. */
const judged = new Map<string, boolean>();

async function judge(address: string, fetch: typeof globalThis.fetch): Promise<boolean> {
	const known = judged.get(address);
	if (known !== undefined) return known;
	const response = await fetch(address).catch(() => undefined);
	if (!response?.ok) return false;
	const bytes = Buffer.from(await response.arrayBuffer());
	let verdict = false;
	try {
		const image = await loadImage(bytes);
		const width = SAMPLE;
		const height = Math.max(1, Math.round((SAMPLE * image.height) / image.width));
		const canvas = createCanvas(width, height);
		const context = canvas.getContext('2d');
		// Transparent parts count as a white ground, as a page would show them.
		context.fillStyle = '#ffffff';
		context.fillRect(0, 0, width, height);
		context.drawImage(image, 0, 0, width, height);
		const { data } = context.getImageData(0, 0, width, height);
		const grey = new Uint8Array(width * height);
		for (let i = 0; i < grey.length; i++) grey[i] = Math.round(0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2]);
		verdict = isPicture({ width: image.width, height: image.height }, detailOf(grey, width, height));
	} catch {
		verdict = false;
	}
	if (judged.size > 500) judged.clear();
	judged.set(address, verdict);
	return verdict;
}

export const load: PageServerLoad = async ({ parent, fetch }) => {
	const { draft } = await parent();
	const n = draft?.chosen.logo;
	const svg = n === undefined ? undefined : await file(`logo-${n}.svg`).catch(() => undefined);
	const sources = await visibleSources();
	// The candidates as the page lists them (unprefixed addresses), judged from their files.
	const candidates = picturesOf(sources, (path) => path).slice(0, 12);
	const verdicts = await Promise.all(candidates.map((picture) => judge(brandPath(picture.src), fetch)));
	return {
		shape: svg ? svgShape(svg) : null,
		sources,
		/** The images (their unprefixed addresses) that are real pictures; the pieces use only these. */
		pictures: candidates.filter((_, i) => verdicts[i]).map((picture) => picture.src)
	};
};
