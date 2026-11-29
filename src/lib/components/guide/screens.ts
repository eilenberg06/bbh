import type { OptionStep } from '#lib/brand.ts';
import { stepId, type GuideLocal, type GuideStep } from '#lib/guide.ts';
import { VIEW_NAMES } from '#lib/studio.ts';

/**
 * The small decisions of the guided route's pages that need no page to be made: which piece of the
 * brand at work shows an option whole, the trail of screens for "Back", what the page remembers in
 * the browser, and what each screen is called in the tab. Pure, so they are tested on their own.
 */

/** The names of the kit's application pieces the guide draws (`kit/applications/applications.ts`). */
export type PieceName = 'landing' | 'app-screen' | 'post';

/**
 * The piece that shows a step's option as a whole page: type and colour read best on a landing
 * page, corners, surfaces and motion on an app screen full of controls, words and pictures on a post.
 */
export function pieceFor(step: OptionStep): PieceName {
	if (step === 'fonts' || step === 'colors') return 'landing';
	if (step === 'voice' || step === 'imagery') return 'post';
	return 'app-screen';
}

/**
 * The trail "Back" walks: the ids of the screens shown, oldest first, each once at its latest
 * place. A wait is no screen to go back to, and showing the same screen again adds nothing.
 */
export function visit(trail: string[], id: string): string[] {
	if (id.startsWith('wait:') || trail.at(-1) === id) return trail;
	return [...trail.filter((entry) => entry !== id), id];
}

/** What the page keeps between reloads: `GuideLocal` without what is running. */
export type Kept = Required<Pick<GuideLocal, 'later' | 'seen'>> & Pick<GuideLocal, 'way'>;

export const NOTHING_KEPT: Kept = { later: [], seen: [] };

/** Where it is kept in `sessionStorage`, per brand. */
export const keptKey = (slug: string | undefined) => `guide:${slug ?? ''}`;

const strings = (value: unknown): string[] => (Array.isArray(value) ? [...new Set(value.filter((entry): entry is string => typeof entry === 'string'))] : []);

/** Reads what was kept. Anything that is not in the expected shape counts as nothing. */
export function parseKept(raw: string | null | undefined): Kept {
	if (!raw) return { ...NOTHING_KEPT };
	try {
		const value = JSON.parse(raw) as Record<string, unknown> | null;
		if (!value || typeof value !== 'object') return { ...NOTHING_KEPT };
		const way = value.way === 'brand' || value.way === 'idea' ? value.way : undefined;
		return { ...(way ? { way } : {}), later: strings(value.later), seen: strings(value.seen) };
	} catch {
		return { ...NOTHING_KEPT };
	}
}

/** A screen's name for the tab and for the trail. */
export function screenTitle(step: GuideStep): string {
	switch (step.kind) {
		case 'way':
			return 'A brand or an idea';
		case 'ask-text':
		case 'pick-words':
			return step.id === 'idea' ? 'The idea' : `${step.id.slice('strategy:'.length).replace(/^./, (letter) => letter.toUpperCase())}`;
		case 'pick-many':
			return VIEW_NAMES.values;
		case 'propose':
		case 'pick-one':
			return VIEW_NAMES[step.step];
		case 'add-source':
			return 'The material';
		case 'wait':
			return step.what === 'reading' ? 'Reading' : step.what === 'adopting' ? 'Adopting' : step.what === 'drawing' ? 'Drawing' : 'Writing';
		case 'adopt':
			return 'Adopt the brand';
		case 'show-read':
			return 'What was read';
		case 'confirm-reading':
			return 'A reading to confirm';
		case 'finding':
			return 'Something to settle';
		case 'logo':
			return VIEW_NAMES.logo;
		case 'sign-off':
			return 'Sign-off';
		case 'done':
			return 'Signed off';
	}
}

/** Each option step as the question the person answers. */
export const STEP_QUESTIONS: Record<OptionStep, { title: string; why: string }> = {
	fonts: { title: 'Which typefaces fit the brand?', why: 'The faces for headings, text and code.' },
	colors: { title: 'Which colours are the brand’s?', why: 'The brand colour and every colour of the interface, in light and dark.' },
	roundness: { title: 'How round are its corners?', why: 'Buttons, cards and fields all follow this.' },
	surface: { title: 'How do its surfaces stand off the page?', why: 'By lines, by shadows or by bold outlines.' },
	motion: { title: 'How does it move?', why: 'How long things take, and how they ease.' },
	voice: { title: 'How does it sound?', why: 'The way the brand writes, everywhere.' },
	imagery: { title: 'What do its pictures look like?', why: 'The style of its photographs and illustrations.' }
};

/** What keys a screen on the page: the same work in another form (asking, then picking) is another screen. */
export const screenKey = (step: GuideStep) => `${step.kind}:${stepId(step)}`;
