import { nextStep } from '#lib/brand.ts';
import { completeness, gateStates } from '#lib/gates.ts';
import type { BoardView, StudioState } from '#lib/studio.ts';
import { audit } from '../audit/index.ts';
import { board, file } from '../board.ts';
import { guide, loadDraft } from '../draft.ts';
import { listSources } from '../intake/sources.ts';
import { llmAvailable } from '../llm/index.ts';

/** The state the studio shows, put together from the brand, the sources, the audit and the logo board. */

const fileName = (logo: number, label?: string) =>
	label === undefined ? `logo-${logo}.svg` : `logo-${logo}-${encodeURIComponent(label)}.svg`;

async function boardView(): Promise<BoardView> {
	const { ideas, logos } = await board();
	return {
		ideas,
		logos: logos.map((logo) => ({
			n: logo.n,
			name: logo.name,
			subject: logo.subject,
			stylised: logo.stylised,
			drawn: logo.drawn,
			...(logo.failed && !logo.drawn ? { failed: logo.failed } : {}),
			url: logo.drawn ? `/mcp/files/${fileName(logo.n)}` : null,
			attempts: logo.attempts ?? [],
			animationIdeas: logo.animationIdeas,
			animations: logo.animations.map((animation) => ({
				...animation,
				url: animation.built ? `/mcp/files/${fileName(logo.n, animation.label)}` : null
			}))
		}))
	};
}

async function logoData(n: number | undefined): Promise<string | null> {
	if (n === undefined) return null;
	try {
		const svg = await file(`logo-${n}.svg`);
		return svg ? `data:image/svg+xml,${encodeURIComponent(svg)}` : null;
	} catch {
		return null;
	}
}

export async function studioState(): Promise<StudioState> {
	const draft = (await loadDraft()) ?? null;
	const sources = await listSources();
	const findings = draft ? await audit(draft) : [];
	return {
		draft,
		sources,
		findings,
		gates: draft ? gateStates(draft, findings, sources) : [],
		completeness: draft ? completeness(draft, findings, sources) : 0,
		next: draft ? nextStep(draft) : 'start',
		guide: guide(draft ?? undefined, { sources, findings }),
		board: await boardView().catch(() => ({ ideas: [], logos: [] })),
		logo: await logoData(draft?.chosen.logo),
		agent: llmAvailable()
	};
}
