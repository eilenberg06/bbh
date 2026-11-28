import { STEPS, STRATEGY_FIELDS, missingStrategy, type Draft } from '#lib/brand.ts';
import type { ExportEntry } from '#lib/exports.ts';
import { gateStates, isComplete } from '#lib/gates.ts';
import type { Look } from '#lib/theme.ts';
import { audit } from '../../audit/index.ts';
import { guidelineRules } from '../../build/tools/design-system.ts';
import { listExports } from '../../export.ts';
import { listSources } from '../../intake/sources.ts';
import { brandUrl } from '../../links.ts';
import type { ExportContext } from '../index.ts';
import { brandTokens, type BrandTokens } from '../tokens/model.ts';

/**
 * Everything the files for agents say about a brand, gathered once per request: the tokens as the
 * token exports have them, whether the brand is still a draft and what is open, the exports with
 * their absolute addresses, and the rules the brand's own guidelines state. The files themselves
 * are written from this by pure functions (`write.ts`, `skill.ts`), so they can be tested without
 * a server.
 */

export type AiBrand = {
	draft: Draft;
	look: Look;
	tokens: BrandTokens;
	name: string;
	/** Lower case with dashes, for a skill's name and file names. */
	slug: string;
	/** True until the brand is complete and published. */
	isDraft: boolean;
	/** What is still open, as short phrases ("not decided: voice, imagery"). */
	open: string[];
	/** The date it was published, when it was. */
	published?: string;
	/** Every export, available or not, with absolute addresses in `url`. */
	exports: (ExportEntry & { url: string })[];
	/** Rules the brand's own guidelines state, word for word. */
	stated: string[];
	/** What the chosen logo shows, when one is chosen. */
	logoSubject?: string;
	/** Whether the MCP server for building can check work against the brand (`check_on_brand`, `check_copy`). */
	checks: { code: boolean; copy: boolean };
	/** Absolute addresses a file needs to point at. */
	/** `team`: the team page, where the brand's people copy the secret MCP address for building (these files are public on a published kit, so they never carry it). */
	urls: { origin: string; kit: string; team: string; exportBase: string };
};

/** The absolute address of an export. */
export const exportAddress = (origin: string, file: string) => brandUrl(origin, `/brand/export/${file}`);

/**
 * The gates' list of what is missing, said once: a finding about a step that is not decided at all
 * (or about the strategy while it is still empty) repeats what the gate already says.
 */
export function tidy(missing: string[], draft: Draft): string[] {
	const undecided = new Set<string>(STEPS.filter((step) => draft.chosen[step] === undefined));
	if (missingStrategy(draft).length) undecided.add('strategy');
	const all = missingStrategy(draft).length === STRATEGY_FIELDS.length;
	const out: string[] = [];
	for (const item of missing) {
		const area = item.match(/^([a-z]+): /)?.[1];
		if (area && undecided.has(area)) continue;
		const said = all && item.startsWith('strategy sections missing') ? 'no strategy is written down yet' : item;
		if (!out.includes(said)) out.push(said);
	}
	return out;
}

/** What is still missing before the design system is complete, gate by gate. */
async function openItems(draft: Draft): Promise<{ complete: boolean; open: string[] }> {
	try {
		const sources = await listSources();
		const states = gateStates(draft, await audit(draft), sources);
		return { complete: isComplete(states), open: tidy(states.filter((state) => !state.passed).flatMap((state) => state.missing), draft) };
	} catch {
		// Without the audit the files can still be written; they then only know what is undecided.
		return { complete: false, open: [] };
	}
}

/** Whether a build tool is offered on this server. Looked up late: the build tools import the exports. */
async function offered(name: string): Promise<boolean> {
	try {
		const { buildTools } = await import('../../build/index.ts');
		return buildTools.some((tool) => tool.name === name);
	} catch {
		return false;
	}
}

export async function gatherBrand(context: ExportContext): Promise<AiBrand> {
	const { draft, look, origin } = context;
	const tokens = brandTokens(context);
	const { complete, open } = await openItems(draft);
	const entries = await listExports(draft, origin, context.fetch);
	return {
		draft,
		look,
		tokens,
		name: tokens.name,
		slug: tokens.slug,
		isDraft: !draft.published || !complete,
		open,
		published: draft.published?.at.slice(0, 10),
		exports: entries.map((entry) => ({ ...entry, url: brandUrl(origin, entry.href) })),
		stated: await guidelineRules().catch(() => []),
		logoSubject: context.logo?.logo.subject,
		checks: { code: await offered('check_on_brand'), copy: await offered('check_copy') },
		urls: {
			origin,
			kit: brandUrl(origin, '/kit'),
			team: brandUrl(origin, '/team'),
			exportBase: brandUrl(origin, '/brand/export/')
		}
	};
}
