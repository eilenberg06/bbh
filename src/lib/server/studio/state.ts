import { createHash } from 'node:crypto';
import { converter } from 'culori';
import { nextStep, type Draft } from '#lib/brand.ts';
import { completeness, gateStates } from '#lib/gates.ts';
import { visualOpen } from '#lib/look-so-far.ts';
import type { BoardView, LogoGrounds, StudioState } from '#lib/studio.ts';
import { audit } from '../audit/index.ts';
import { board, file } from '../board.ts';
import { guide, loadDraft } from '../draft.ts';
import { listSources } from '../intake/sources.ts';
import { llmAvailable } from '../llm/index.ts';
import { markColours, onGrounds } from '../logo.ts';
import { maybeBrand } from '../brands/context.ts';
import { brandPicture, previewLook } from './preview-look.ts';

/** The state the studio shows, put together from the brand, the sources, the audit and the logo board. */

const fileName = (logo: number, label?: string) =>
	label === undefined ? `logo-${logo}.svg` : `logo-${logo}-${encodeURIComponent(label)}.svg`;

const sha = (text: string) => createHash('sha1').update(text).digest('hex');
const oklch = converter('oklch');

/**
 * How each logo goes on the brand colour: as it is, or in one colour (`onGrounds` in `logo.ts`,
 * the same measure the reviewer and the logo pack use). Kept by drawing and palette, because the
 * state is fetched after every change and a render per logo each time would add up.
 */
const shared = globalThis as { __bbhStudioGrounds?: Map<string, LogoGrounds> };
const groundsMemo = (shared.__bbhStudioGrounds ??= new Map());

function groundsOf(svg: string, draft: Draft | null): LogoGrounds {
	const palette = draft?.chosen.colors;
	if (!palette) return {};
	const colours = markColours(palette);
	const key = `${sha(svg)}:${colours.primary}:${colours.onPrimary}`;
	const known = groundsMemo.get(key);
	if (known) return known;
	let grounds: LogoGrounds = {};
	try {
		const { onPrimary } = onGrounds(svg, colours);
		grounds = { onPrimary, onPrimaryInk: (oklch(colours.onPrimary ?? '')?.l ?? 1) > 0.6 ? 'light' : 'dark' };
	} catch {
		// A drawing that cannot be measured is shown as it is.
	}
	if (groundsMemo.size > 500) groundsMemo.clear();
	groundsMemo.set(key, grounds);
	return grounds;
}

async function boardView(draft: Draft | null): Promise<BoardView> {
	const { ideas, logos } = await board();
	return {
		ideas,
		logos: await Promise.all(
			logos.map(async (logo) => {
				const svg = logo.drawn ? await file(fileName(logo.n)).catch(() => null) : null;
				return {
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
					})),
					...(svg ? groundsOf(svg, draft) : {})
				};
			})
		)
	};
}

/**
 * The chosen logo as an address (unprefixed; pages show it through `at()`), with the drawing's
 * hash so a browser may keep it for good and a new logo is a new address. It used to be the SVG
 * itself as a `data:` address, which the state carried several times over.
 */
async function logoAddress(n: number | undefined): Promise<string | null> {
	if (n === undefined) return null;
	try {
		const svg = await file(`logo-${n}.svg`);
		return svg ? `/brand/export/logo.svg?v=${sha(svg).slice(0, 10)}` : null;
	} catch {
		return null;
	}
}

/**
 * Where the work is: the next undecided step, or, once everything is decided, the first decision
 * marked for a second look (as `guide()` in `draft.ts` says it), before Finish.
 */
export function nextOf(draft: Draft): StudioState['next'] {
	const next = nextStep(draft);
	return next === 'done' && draft.stale?.length ? draft.stale[0] : next;
}

export async function studioState(): Promise<StudioState> {
	const draft = (await loadDraft()) ?? null;
	const sources = await listSources();
	const findings = draft ? await audit(draft) : [];
	// What the material shows of the look, only while it still has something to add to what is decided.
	const preview = visualOpen(draft) ? await previewLook(draft, sources) : undefined;
	return {
		draft,
		sources,
		findings,
		gates: draft ? gateStates(draft, findings, sources) : [],
		completeness: draft ? completeness(draft, findings, sources) : 0,
		next: draft ? nextOf(draft) : 'start',
		guide: guide(draft ?? undefined, { sources, findings }),
		board: await boardView(draft).catch(() => ({ ideas: [], logos: [] })),
		logo: await logoAddress(draft?.chosen.logo),
		agent: llmAvailable(),
		// The draft's own name once it has one, else the one typed at `/new`.
		name: draft?.name.trim() || maybeBrand()?.brand.name || '',
		picture: await brandPicture(sources),
		...(preview ? { preview } : {})
	};
}
