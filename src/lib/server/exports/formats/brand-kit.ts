import { gateStates, isComplete } from '#lib/gates.ts';
import { lookOf } from '#lib/theme.ts';
import { measure } from '../../../../routes/kit/logos/measure.ts';
import { audit } from '../../audit/index.ts';
import { board } from '../../board.ts';
import { listExports } from '../../export.ts';
import { listSources } from '../../intake/sources.ts';
import { brandPrefix } from '../../links.ts';
import { viewer, visibleSources } from '../../public-view.ts';
import { keep } from '../kit/cache.ts';
import { guidelinesMarkdown, type GuidelineLogo } from '../kit/guidelines.ts';
import { browserAvailable, renderGuidelines } from '../kit/pdf.ts';
import { KIT_ZIP, brandKitZip } from '../kit/zip.ts';
import { download, slug, textFile, type ExportContext, type Exporter } from '../index.ts';

/**
 * The brand kit to take away: the guideline as text (`brand-guidelines.md`), the same on paper
 * (`brand-guidelines.pdf`, the printed kit at `/kit/print` rendered by Chromium), and every
 * available export in one zip (`brand-kit.zip`). The PDF and the zip take seconds; each is made
 * once per change of the brand and kept (`kit/cache.ts`).
 */

/** The chosen logo as the guideline talks about it, with its measurements; nothing without one. */
async function logoOf(context: ExportContext): Promise<GuidelineLogo | undefined> {
	if (!context.logo) return undefined;
	const { draft } = context;
	const look = lookOf(draft);
	const { ideas, logos } = await board();
	const drawn = logos.find((entry) => entry.n === draft.chosen.logo);
	const idea = drawn && ideas.find((entry) => entry.subject === drawn.subject);
	const approved = drawn?.animations.find((animation) => animation.approved && animation.built);
	return {
		subject: drawn?.subject,
		pitch: idea?.pitch,
		stylised: drawn?.stylised,
		motion: approved?.motion,
		measure:
			measure(context.logo.svg, {
				light: look.colors.light.background,
				dark: look.colors.dark.background,
				brand: look.colors.light.primary
			}) ?? null
	};
}

/** Whether every gate is passed, as the kit's draft banner works it out. */
async function complete(context: ExportContext, sources: Awaited<ReturnType<typeof listSources>>): Promise<boolean> {
	const findings = await audit(context.draft);
	return isComplete(gateStates(context.draft, findings, sources));
}

/**
 * Kept per brand (`cache.ts`), per address the files are made for (the links inside them name
 * it), and apart for the public, who get the public kit printed.
 */
const keyOf = (context: ExportContext, file: string) => `${viewer() === 'public' ? 'public' : 'team'}|${brandPrefix()}|${context.origin}|${file}`;

const markdown: Exporter = {
	file: 'brand-guidelines.md',
	title: 'Brand guidelines (text)',
	what: 'The whole brand as a written guideline in Markdown: story, logo, colours with every value, type, voice, imagery, motion and the files.',
	group: 'kit',
	async build(context) {
		// The whole sources decide whether the gates are passed; the text lists what the viewer may see.
		const sources = await listSources();
		const text = guidelinesMarkdown({
			draft: context.draft,
			sources: await visibleSources(),
			exports: await listExports(context.draft, context.origin, context.fetch),
			origin: context.origin,
			logo: await logoOf(context),
			asOf: new Date().toISOString(),
			complete: await complete(context, sources)
		});
		const response = textFile(text, 'text/markdown');
		response.headers.set('content-disposition', `inline; filename="${slug(context.draft.name)}-brand-guidelines.md"`);
		return response;
	}
};

const pdf: Exporter = {
	file: 'brand-guidelines.pdf',
	title: 'Brand guidelines (PDF)',
	what: 'The brand kit on paper: A4 with a cover, contents and page numbers, every colour with its values and the fonts embedded, for a printer or an agency.',
	group: 'kit',
	unavailable: () =>
		browserAvailable() ? undefined : 'Chromium is not installed on this server, so the guidelines cannot be printed; brand-guidelines.md has the same text',
	async build(context) {
		const bytes = await keep(keyOf(context, 'brand-guidelines.pdf'), () => renderGuidelines());
		// A copy each time: a body that is sent may not be the kept one.
		return new Response(bytes.slice() as BodyInit, {
			headers: {
				'content-type': 'application/pdf',
				'content-disposition': `inline; filename="${slug(context.draft.name)}-brand-guidelines.pdf"`,
				'cache-control': 'no-store'
			}
		});
	}
};

const zip: Exporter = {
	file: KIT_ZIP,
	title: 'Brand kit (zip)',
	what: 'Every file of the brand that is ready, in one zip with a folder per kind and a README: guidelines, logo pack, theme, tokens, components and data.',
	group: 'kit',
	async build(context) {
		const { bytes, filename } = await keep(keyOf(context, KIT_ZIP), () => brandKitZip(context));
		return download(bytes.slice(), 'application/zip', filename);
	}
};

export const exporters: Exporter[] = [markdown, pdf, zip];
