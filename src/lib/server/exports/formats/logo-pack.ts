import { existsSync } from 'node:fs';
import type { FontFace } from '#lib/brand.ts';
import { copyOf } from '#lib/components/brand/kit.ts';
import { SVG_HEADERS } from '../../board.ts';
import { listSources, sourcePath } from '../../intake/sources.ts';
import { VARIANT_FILES, VARIANT_INFO, isVariantFile, logoVariants, variantGaps, type FontFile } from '../../logo-variants.ts';
import { download, slug, type ExportContext, type Exporter } from '../index.ts';

/**
 * The logo pack: every version of the chosen logo a brand needs (single colour, on dark, favicons,
 * app icons, avatar, link preview) under `/brand/export/<file>`, and all of them as `logos.zip`.
 * The kit's Logos page links to these names. Made by `logo-variants.ts` from the logo's SVG and
 * the brand's colours, without a model.
 */

/**
 * The brand's line for the link preview: a tagline its own material states, else the headline of
 * its voice (or what `copyOf` falls back to).
 */
async function taglineOf(context: ExportContext): Promise<string | undefined> {
	const stated = (await listSources()).map((source) => source.extract?.facts?.tagline?.trim()).find(Boolean);
	const line = stated ?? copyOf(context.draft).headline;
	return line && line.trim() !== context.draft.name.trim() ? line : undefined;
}

/**
 * Font files of the brand's faces that resvg can read: faces captured with files served from a
 * source folder, in TTF or OTF. Google faces have no file here; the preview then sets the name in a
 * system face of the same kind and the README says so.
 */
function fontFilesOf(faces: FontFace[]): FontFile[] {
	const pathOf = (url: string) => {
		try {
			return new URL(url, 'http://local').pathname;
		} catch {
			return '';
		}
	};
	const found: FontFile[] = [];
	for (const face of faces) {
		if (face.source !== 'files') continue;
		for (const file of face.files ?? []) {
			const match = pathOf(file.url).match(/^\/sources\/([^/]+)\/(.+)$/);
			if (!match || !/\.(ttf|otf)$/i.test(match[2])) continue;
			try {
				const at = sourcePath(decodeURIComponent(match[1]), ...match[2].split('/').map(decodeURIComponent));
				if (existsSync(at)) found.push({ family: face.family, path: at });
			} catch {
				// a path that would leave the folder: not a font of ours
			}
		}
	}
	return found;
}

function whyNot(context: ExportContext): string | undefined {
	const n = context.draft.chosen.logo;
	if (n === undefined) return 'no logo is chosen yet: draw one with draw_logo and record it with choose_logo, or adopt the brand\'s own logo with adopt_brand';
	if (!context.logo) return `logo ${n} is chosen but cannot be exported (it is no longer drawn, or its SVG does not pass the safety check): draw a logo and record it with choose_logo`;
	return undefined;
}

export const exporters: Exporter[] = [
	{
		file: 'logos.zip',
		title: VARIANT_INFO['logos.zip'].title,
		what: VARIANT_INFO['logos.zip'].what,
		group: 'logo',
		unavailable: whyNot,
		match: isVariantFile,
		// A version this logo cannot have (one colour from a picture, a ground it cannot be made to
		// read on) is listed with why, so the kit and the agents pick another.
		entries: (context) => {
			let gaps: ReturnType<typeof variantGaps> = {};
			try {
				if (context.logo) gaps = variantGaps(context.logo.svg, context.look.colors);
			} catch {
				// a logo that cannot be read: build says so
			}
			return VARIANT_FILES.map((file) => ({ file, ...VARIANT_INFO[file], ...(gaps[file] ? { unavailable: gaps[file] } : {}) }));
		},
		async build(context, name) {
			if (!isVariantFile(name) || !context.logo) return new Response(`There is no export called ${name}.`, { status: 404 });
			const { look, draft } = context;
			let all;
			try {
				all = logoVariants({
					svg: context.logo.svg,
					name: draft.name,
					tagline: await taglineOf(context),
					colors: look.colors,
					heading: look.fonts.heading,
					body: look.fonts.body,
					fontFiles: fontFilesOf([look.fonts.heading, look.fonts.body])
				});
			} catch (e) {
				const why = e instanceof Error ? e.message : String(e);
				return new Response(`The logo versions could not be made from logo ${draft.chosen.logo}: ${why}`, {
					status: 422,
					headers: { 'content-type': 'text/plain; charset=utf-8' }
				});
			}
			const { body, type, unavailable } = all[name];
			if (unavailable)
				return new Response(`${name} cannot be made for this logo: ${unavailable}.`, { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8' } });
			if (name === 'logos.zip') return download(body, type, `${slug(draft.name)}-logos.zip`);
			if (type === 'image/svg+xml') return new Response(body as BodyInit, { headers: SVG_HEADERS });
			return new Response(body as BodyInit, { headers: { 'content-type': type, 'cache-control': 'no-store' } });
		}
	}
];
