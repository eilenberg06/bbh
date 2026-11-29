import type { FontFace } from '#lib/brand.ts';
import { selfFetch } from '#lib/server/links.ts';
import { lookOf } from '#lib/theme.ts';
import { capturedName, declaredWeight, faceWarnings, showsFontWarnings, weightFromName } from './font-weight.ts';
import type { PageServerLoad } from './$types';

/**
 * What the Typography page needs beyond the layout: for each face loaded from the brand's own
 * files, what is wrong with those files (a bold cut registered as regular, two files under one
 * weight). The names come from what the capture recorded; the weights from the files themselves.
 */
export const load: PageServerLoad = async ({ parent }) => {
	const { draft, sources, viewer } = await parent();
	if (!showsFontWarnings(viewer)) return { fontWarnings: {} as Record<string, string[]> };
	const fonts = lookOf(draft).fonts;
	const faces: FontFace[] = [fonts.heading, fonts.body, fonts.mono].filter((face) => face.source === 'files' && face.files?.length);
	const urls = [...new Set(faces.flatMap((face) => (face.files ?? []).map((file) => file.url)))];

	const actual = new Map<string, { weight?: number; name?: string }>();
	await Promise.all(
		urls.map(async (url) => {
			const name = capturedName(url, sources);
			let weight = name ? weightFromName(name) : undefined;
			// A file on this server is read for its own weight; one elsewhere only by its name.
			if (url.startsWith('/sources/')) {
				const response = await selfFetch(url).catch(() => undefined);
				if (response?.ok) weight = declaredWeight(Buffer.from(await response.arrayBuffer())) ?? weight;
			}
			actual.set(url, { weight, ...(name ? { name } : {}) });
		})
	);

	const warnings: Record<string, string[]> = {};
	for (const face of faces) {
		const found = faceWarnings(face, (url) => actual.get(url) ?? {});
		if (found.length) warnings[face.family] = found;
	}
	return { fontWarnings: warnings };
};
