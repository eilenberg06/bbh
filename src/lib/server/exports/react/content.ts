import type { Draft } from '#lib/brand.ts';
import { copyOf } from '#lib/components/brand/kit.ts';

/**
 * The brand's own words that the React components are set in, gathered once: the voice's sample
 * lines (or, before the voice is decided, the purpose and mission, as `copyOf` does for the
 * pages), the values, the strategy's sentences. Nothing is made up; a part the brand does not
 * have yet is empty, and the components leave it out.
 */

export type Content = {
	name: string;
	headline: string;
	body: string;
	action: string;
	purpose: string;
	mission: string;
	/** Up to three values, as a short line above the headline ("Serviced · Sturdy · Unfussy"). */
	eyebrow: string;
	values: { value: string; meaning: string; keywords: string[] }[];
	personality: string[];
	/** The brand kit, for "made with" links and the docs. */
	kit: string;
};

const clip = (text: string, max: number) => {
	if (text.length <= max) return text;
	const cut = text.slice(0, max);
	return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), max / 2))}…`;
};

export function contentOf(draft: Draft, kit: string): Content {
	const copy = copyOf(draft);
	const values = (draft.chosen.values ?? []).map(({ value, meaning, keywords }) => ({ value, meaning, keywords }));
	return {
		name: draft.name,
		headline: copy.headline,
		body: copy.body,
		action: copy.button,
		purpose: clip(draft.strategy.purpose ?? '', 160),
		mission: clip(draft.strategy.mission ?? '', 220),
		eyebrow: values
			.slice(0, 3)
			.map((v) => v.value)
			.join(' · '),
		values,
		personality: draft.strategy.personality ?? [],
		kit
	};
}
