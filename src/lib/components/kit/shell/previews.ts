import { STRATEGY_FIELDS, type Draft } from '#lib/brand.ts';
import type { ExportEntry } from '#lib/exports.ts';
import { sourceFileUrl, type Source } from '#lib/intake.ts';
import type { KitPage } from '#lib/kit.ts';

/**
 * What the overview's card of each kit page says about where that page stands: filled, partly
 * there, or not decided yet. Pure, so the cards and the tests agree.
 */

export type Standing = { ready: boolean; note?: string };

const answered = (draft: Draft) =>
	STRATEGY_FIELDS.filter((field) => {
		const value = draft.strategy[field];
		return value !== undefined && value.length > 0;
	}).length;

export function standing(page: KitPage, draft: Draft | null, exports: ExportEntry[], pictures: number): Standing {
	if (!draft) return { ready: false, note: 'Not started' };
	const step = (key: 'fonts' | 'colors' | 'voice' | 'imagery' | 'motion', open: string) =>
		draft.chosen[key] !== undefined ? { ready: true } : { ready: false, note: open };
	switch (page.id) {
		case 'story': {
			const done = answered(draft);
			if (done === STRATEGY_FIELDS.length && draft.chosen.values) return { ready: true };
			if (!done && !draft.chosen.values) return { ready: false, note: 'Not written yet' };
			return { ready: false, note: `${done} of ${STRATEGY_FIELDS.length} sections${draft.chosen.values ? ', values decided' : ''}` };
		}
		case 'logos':
			return draft.chosen.logo !== undefined ? { ready: true } : { ready: false, note: 'No logo chosen yet' };
		case 'colors':
			return step('colors', 'Neutral until decided');
		case 'typography':
			return step('fonts', 'Neutral until decided');
		case 'voice':
			return step('voice', 'Not decided yet');
		case 'motion':
			return step('motion', 'Neutral until decided');
		case 'imagery':
			if (draft.chosen.imagery) return { ready: true };
			return pictures ? { ready: false, note: `${pictures} picture${pictures === 1 ? '' : 's'}, style not decided` } : { ready: false, note: 'Not decided yet' };
		case 'downloads': {
			const ready = exports.filter((entry) => !entry.unavailable).length;
			return ready ? { ready: true, note: `${ready} file${ready === 1 ? '' : 's'}` } : { ready: false, note: 'Nothing to download yet' };
		}
		default:
			return { ready: true };
	}
}

export type Picture = { src: string; alt: string };

/** The brand's own pictures from its sources, as addresses for `<img>`, the largest first. */
export function pictures(sources: Source[], max = 3): Picture[] {
	const found: (Picture & { area: number })[] = [];
	for (const source of sources) {
		if (source.status !== 'read' || !source.extract) continue;
		for (const image of source.extract.images ?? [])
			found.push({ src: sourceFileUrl(source.id, image.file), alt: image.alt ?? '', area: image.width * image.height });
		if (source.kind === 'image' && source.file && !source.extract.images?.length)
			found.push({ src: sourceFileUrl(source.id, source.file.path), alt: source.file.name, area: 0 });
	}
	return found
		.sort((a, b) => b.area - a.area)
		.slice(0, max)
		.map(({ src, alt }) => ({ src, alt }));
}

/**
 * The words the overview opens with: the voice's own headline and paragraph once the voice is
 * decided; before that, the purpose over the mission or the idea. A long sentence is not made into
 * a headline by cutting it off: then the name is the headline and the sentence follows it whole.
 */
export function heroWords(draft: Draft): { headline: string; body: string } {
	const voice = draft.chosen.voice?.samples;
	if (voice) return { headline: voice.headline, body: voice.body };
	const { purpose, mission, positioning } = draft.strategy;
	const body = mission || positioning || draft.idea || '';
	if (purpose && purpose.length <= 90) return { headline: purpose, body };
	return { headline: draft.name, body: purpose || body };
}
