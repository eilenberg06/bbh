import { createHash } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import type { Access, BrandMeta } from '#lib/brands.ts';
import { gateStates } from '#lib/gates.ts';
import { accountById } from '#lib/server/accounts/accounts.ts';
import { audit } from '#lib/server/audit/index.ts';
import { file } from '#lib/server/board.ts';
import { runInBrand } from '#lib/server/brands/context.ts';
import { brandDir, membersOf } from '#lib/server/brands/registry.ts';
import { loadDraft } from '#lib/server/draft.ts';
import { listSources } from '#lib/server/intake/sources.ts';
import { brandPath } from '#lib/server/links.ts';
import { frameLogo } from '#lib/server/studio/frame-logo.ts';
import { DEFAULT_LOOK, lookOf } from '#lib/theme.ts';
import type { Draft } from '#lib/brand.ts';
import type { BrandSummary } from './types.ts';

/**
 * A brand as a card on the front door, the account page and the team's list: its name, its logo,
 * how far along it is, whether it is signed off, and when it last changed. Read from the brand's
 * own folder inside that brand (`runInBrand`), with the same draft, sources, audit and gates the
 * studio uses, so the cards and the studio never disagree.
 */

export type { BrandSummary };


const FILES = ['meta.json', 'draft.json', 'sources.json', 'board.json', 'studio-chat.json'];

async function changedAt(meta: BrandMeta): Promise<string> {
	let latest = Date.parse(meta.createdAt) || 0;
	for (const name of FILES) {
		try {
			latest = Math.max(latest, (await stat(path.join(brandDir(meta.id), name))).mtimeMs);
		} catch {
			// Not there yet: the brand has not got that far.
		}
	}
	return new Date(latest).toISOString();
}

/**
 * The logo for the card's tile, measured on the front door's own grounds (its look is the product's
 * neutral one): an off-white logo from a dark site gets its version for a light ground, or a tile
 * of the colour it reads on. Undefined when it cannot be measured; the card then shows it as it is.
 */
function cardLogos(draft: Draft, svg: string, logo: string): BrandSummary['logos'] {
	try {
		const { light, dark } = DEFAULT_LOOK.colors;
		const grounds = { light: light.background, dark: dark.background, brand: light.primary };
		return frameLogo(draft.chosen.logo ?? 0, svg, logo, lookOf(draft).colors, grounds, true, brandPath);
	} catch {
		return undefined;
	}
}

type Visit = { origin: string; fetch: typeof fetch; access: Access };

/** One brand's card. A brand whose files cannot be read still gets one, empty, so it can be opened and looked at. */
export async function summarize(meta: BrandMeta, visit: Visit): Promise<BrandSummary> {
	const context = { brand: meta, dir: brandDir(meta.id), access: visit.access, user: null, origin: visit.origin, fetch: visit.fetch };
	const base: BrandSummary = {
		id: meta.id,
		slug: meta.slug,
		name: meta.name || meta.slug,
		started: false,
		logo: null,
		passed: 0,
		total: 0,
		current: null,
		signedOff: false,
		changedAt: await changedAt(meta)
	};
	try {
		return await runInBrand(context, async () => {
			const draft = await loadDraft();
			if (!draft) return base;
			const [sources, findings] = await Promise.all([listSources(), audit(draft)]);
			const gates = gateStates(draft, findings, sources);
			const svg = draft.chosen.logo === undefined ? undefined : await file(`logo-${draft.chosen.logo}.svg`).catch(() => undefined);
			const logo = svg ? brandPath(`/brand/export/logo.svg?v=${createHash('sha1').update(svg).digest('hex').slice(0, 10)}`) : null;
			return {
				...base,
				name: draft.name || base.name,
				started: true,
				// The version names the drawing, so the export can be kept by the browser until the logo changes.
				logo,
				...(svg && logo ? { logos: cardLogos(draft, svg, logo) } : {}),
				passed: gates.filter((gate) => gate.passed).length,
				total: gates.length,
				current: gates.find((gate) => !gate.passed)?.gate.title ?? null,
				signedOff: Boolean(draft.published)
			};
		});
	} catch (e) {
		console.error(`[front] the brand ${meta.slug} could not be read for its card:`, e);
		return base;
	}
}

/** The cards of several brands, in the order given. */
export const summarizeAll = (brands: BrandMeta[], visit: Visit) => Promise.all(brands.map((brand) => summarize(brand, visit)));

/** A brand's people, by email, oldest first. An account that was removed shows as such. */
export async function memberEmails(id: string): Promise<{ accountId: string; email: string; addedAt: string; addedBy: string | null }[]> {
	const members = await membersOf(id);
	return Promise.all(
		members.map(async (member) => ({
			accountId: member.accountId,
			email: (await accountById(member.accountId))?.email ?? 'an account that is gone',
			addedAt: member.addedAt,
			addedBy: member.addedBy ? ((await accountById(member.addedBy))?.email ?? null) : null
		}))
	);
}

/** A brand's name as its draft has it, or as typed at `/new` while it has none; read straight from the folder, outside any brand. */
export async function brandName(meta: BrandMeta): Promise<string> {
	try {
		const draft = JSON.parse(await readFile(path.join(brandDir(meta.id), 'draft.json'), 'utf8')) as { name?: unknown };
		return typeof draft.name === 'string' && draft.name.trim() ? draft.name : meta.name || meta.slug;
	} catch {
		return meta.name || meta.slug;
	}
}

/** The address of an invite into a brand: `/join`, which signs up someone new and adds someone who has an account. */
export const brandInviteLink = (origin: string, token: string) => `${origin}/join?invite=${encodeURIComponent(token)}`;
