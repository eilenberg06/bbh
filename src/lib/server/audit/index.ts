import { SEVERITY_RANK, type Area, type Finding } from '#lib/audit.ts';
import { AREAS, type Draft } from '#lib/brand.ts';
import type { Brand } from '#lib/brand-json.ts';
import type { Extract, Source } from '#lib/intake.ts';
import { gather } from '../adopt/index.ts';
import { finished } from '../board.ts';
import { describeError } from '../claude.ts';
import { loadDraft } from '../draft.ts';
import { listSources } from '../intake/sources.ts';

/**
 * The audit: goes through the brand and says what is missing, unclear or wrong, each finding with
 * what to do about it and, where possible, alternatives to pick from. It is worked out fresh on
 * every call and stores nothing; only the person's "accepted" marks live on the brand.
 *
 * The rules are in `rules/`; a file there that exports `rules` is found by itself. A rule looks at
 * one thing and never calls a model: the audit has to be quick and say the same thing twice.
 */

export type AuditContext = {
	draft: Draft;
	/** Every source, whatever its status. */
	sources: Source[];
	/** The extracts of the sources that were read. */
	extracts: { source: Source; extract: Extract }[];
	/** The captured `brand.json` of the brand's website, if there is one: measurements with evidence, and its open conflicts. */
	captured?: Brand;
	/** The chosen logo's SVG, if a logo is chosen and still on the board. */
	logoSvg?: string;
	/**
	 * What the chosen logo shows, as it was drawn ("a green cordless drill, side view"), so a way out
	 * can draw it again as a flat mark. Absent for a logo adopted from the material.
	 */
	logoSubject?: string;
};

export type Rule = {
	/** Its name; findings are `<id>` or `<id>:<what>`. */
	id: string;
	area: Area;
	check(context: AuditContext): Finding[] | Promise<Finding[]>;
};

const modules = import.meta.glob<{ rules?: Rule[] }>(['./rules/*.ts', '!./rules/*.test.ts'], { eager: true });

export const RULES: Rule[] = Object.entries(modules)
	.sort(([a], [b]) => a.localeCompare(b))
	.flatMap(([, module]) => module.rules ?? []);

const AREA_ORDER: Area[] = ['sources', ...AREAS, 'assets'];

export async function auditContext(draft: Draft): Promise<AuditContext> {
	const { captured, extracts } = await gather(draft);
	const logo = draft.chosen.logo === undefined ? undefined : await finished(draft.chosen.logo).catch(() => undefined);
	const subject = logo?.logo.subject?.trim();
	// An adopted logo is put on the board with its description as the subject; that is no drawing brief.
	const drawn = subject && draft.origins?.logo?.from !== 'captured' ? subject : undefined;
	return { draft, sources: await listSources(), extracts, captured: captured?.brand, logoSvg: logo?.svg, logoSubject: drawn };
}

/** Every finding for the brand as it stands, most severe first, then in the order of the steps. */
export async function audit(given?: Draft): Promise<Finding[]> {
	const draft = given ?? (await loadDraft());
	if (!draft) return [];
	const context = await auditContext(draft);
	const accepted = new Set(draft.accepted ?? []);
	const findings: Finding[] = [];
	for (const rule of RULES) {
		try {
			for (const finding of await rule.check(context)) findings.push({ ...finding, accepted: accepted.has(finding.id) });
		} catch (e) {
			// A broken rule must not hide what the others found.
			console.error(`[audit] rule ${rule.id} failed: ${describeError(e)}`);
		}
	}
	return findings.sort(
		(a, b) =>
			Number(a.accepted) - Number(b.accepted) ||
			SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity] ||
			AREA_ORDER.indexOf(a.area) - AREA_ORDER.indexOf(b.area) ||
			a.id.localeCompare(b.id)
	);
}
