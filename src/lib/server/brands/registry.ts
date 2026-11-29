import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, readdir, rename } from 'node:fs/promises';
import path from 'node:path';
import { SLUG, numberedSlug, slugify, type BrandMeta } from '#lib/brands.ts';
import { rootDir, storeIn } from '#lib/server/root-store.ts';

/**
 * Which brands exist, who belongs to each, and their MCP keys. The truth is one `meta.json` in
 * each brand's folder (`<DATA_DIR>/brands/<id>/meta.json`); the lookups by slug, by account and by
 * key are built in memory by a scan at start (`openRegistry`), so there is no second file that
 * could drift from the folders. A folder under `brands/` without `meta.json` (a seed, a restored
 * backup) is adopted with its folder name as slug. There is one server process, so changes are
 * made here and written through; each runs after the one before it.
 *
 * The keys are stored readable: the team page shows them again to copy, and the file sits beside
 * material that is just as private.
 */

export type Member = { accountId: string; addedAt: string; addedBy?: string };
export type McpKind = 'edit' | 'build';
export type McpKeys = Record<McpKind, string>;

/** What `meta.json` holds. */
type Stored = BrandMeta & { members: Member[]; mcp: McpKeys };

type Index = {
	/** By id. */
	brands: Map<string, Stored>;
	/** Current and former slugs, to the id. */
	slugs: Map<string, string>;
	keys: Map<string, { id: string; kind: McpKind }>;
};

const META = 'meta.json';
const ID = /^[a-z0-9][a-z0-9_-]*$/;

export const brandsRoot = () => path.join(rootDir(), 'brands');

/** The folder of a brand, by its id. */
export function brandDir(id: string): string {
	if (!ID.test(id)) throw new Error(`Bad brand id "${id}"`);
	return path.join(brandsRoot(), id);
}

const metaStore = (id: string) => storeIn(() => brandDir(id));
const newKey = () => randomBytes(24).toString('base64url');
const copy = (stored: Stored): BrandMeta => ({
	id: stored.id,
	slug: stored.slug,
	name: stored.name,
	...(stored.damaged ? { damaged: stored.damaged } : {}),
	formerSlugs: [...stored.formerSlugs],
	createdBy: stored.createdBy,
	createdAt: stored.createdAt
});

// On `globalThis`, so a module reloaded in dev keeps the one index and the one queue.
const shared = globalThis as { __bbhRegistry?: { ready?: Promise<Index>; queue: Promise<unknown> } };
const state = (shared.__bbhRegistry ??= { queue: Promise.resolve() });

/** Reads every brand folder and builds the lookups; done once, at start (`init`), and on first use. */
export function openRegistry(): Promise<Index> {
	return (state.ready ??= scan().catch((e) => {
		state.ready = undefined;
		throw e;
	}));
}

/** Forgets the index, so the next call scans the folders again (tests; a restored backup). */
export function resetRegistry(): void {
	state.ready = undefined;
}

/** Runs a change of the registry after the one before it, then writes the brand's `meta.json`. */
function change<T>(id: string, edit: (stored: Stored, index: Index) => T): Promise<T> {
	const run = state.queue.then(async () => {
		const index = await openRegistry();
		const stored = index.brands.get(id);
		if (!stored) throw new Error(`There is no brand "${id}".`);
		const result = edit(stored, index);
		await metaStore(id).writeJson(META, stored);
		return result;
	});
	state.queue = run.catch(() => undefined);
	return run;
}

/** The name in a brand folder's draft, for a folder that came without one in its meta (a seed, a migration). */
async function draftName(id: string): Promise<string | undefined> {
	try {
		const draft = JSON.parse(await readFile(path.join(brandDir(id), 'draft.json'), 'utf8')) as { name?: unknown };
		return typeof draft.name === 'string' && draft.name.trim() ? draft.name.trim().slice(0, 80) : undefined;
	} catch {
		return undefined;
	}
}

/**
 * A brand's `meta.json`. One that cannot be read is not written over where it lies: it is kept
 * aside as `meta.json.damaged-<time>` (its members and keys may still be read from it by hand),
 * and the brand is marked `damaged` so our team sees on /admin that its people must be invited
 * again. Without the mark the brand would quietly belong to nobody, its keys renewed.
 */
async function readStored(id: string): Promise<{ stored?: Partial<Stored>; damaged?: string }> {
	const file = path.join(brandDir(id), META);
	try {
		return { stored: JSON.parse(await readFile(file, 'utf8')) as Partial<Stored> };
	} catch (e) {
		if ((e as NodeJS.ErrnoException).code === 'ENOENT') return {};
		const aside = `${META}.damaged-${new Date().toISOString().replace(/[:.]/g, '-')}`;
		await rename(file, path.join(brandDir(id), aside)).catch(() => undefined);
		console.error(`[brands] ${id}/${META} cannot be read. It is kept as ${id}/${aside}; the brand has no people and new MCP keys until our team invites them again.`, e);
		return { damaged: aside };
	}
}

/** A slug that no brand has or had, from `wanted`. */
function freeSlug(wanted: string, taken: (slug: string) => boolean): string {
	const base = SLUG.test(wanted) ? wanted : slugify(wanted);
	if (!taken(base)) return base;
	for (let n = 2; ; n++) if (!taken(numberedSlug(base, n))) return numberedSlug(base, n);
}

async function scan(): Promise<Index> {
	const root = brandsRoot();
	await mkdir(root, { recursive: true });
	const folders = (await readdir(root, { withFileTypes: true }))
		.filter((entry) => entry.isDirectory() && ID.test(entry.name))
		.map((entry) => entry.name)
		.sort();
	const found: { id: string; stored?: Partial<Stored>; damaged?: string }[] = [];
	for (const id of folders) found.push({ id, ...(await readStored(id)) });
	// The oldest brand keeps a slug two folders claim; folders without a meta come last.
	found.sort((a, b) => (a.stored?.createdAt ?? '~').localeCompare(b.stored?.createdAt ?? '~') || a.id.localeCompare(b.id));

	const index: Index = { brands: new Map(), slugs: new Map(), keys: new Map() };
	for (const { id, stored, damaged } of found) {
		let dirty = !stored;
		const now = new Date().toISOString();
		const strings = (value: unknown) => (Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []);
		const named = typeof stored?.name === 'string' && stored.name.trim() ? stored.name : undefined;
		const brand: Stored = {
			id,
			slug: typeof stored?.slug === 'string' ? stored.slug : id,
			name: named ?? (await draftName(id)) ?? (typeof stored?.slug === 'string' ? stored.slug : id),
			formerSlugs: strings(stored?.formerSlugs).filter((slug) => SLUG.test(slug) && !index.slugs.has(slug)),
			createdBy: typeof stored?.createdBy === 'string' ? stored.createdBy : 'folder',
			...(damaged ? { damaged } : typeof stored?.damaged === 'string' ? { damaged: stored.damaged } : {}),
			createdAt: typeof stored?.createdAt === 'string' ? stored.createdAt : now,
			members: Array.isArray(stored?.members)
				? stored.members.filter((member): member is Member => typeof member?.accountId === 'string')
				: [],
			mcp: { edit: stored?.mcp?.edit ?? '', build: stored?.mcp?.build ?? '' }
		};
		if ((stored && stored.id !== id) || !named) dirty = true;
		const slug = freeSlug(brand.slug, (candidate) => index.slugs.has(candidate) || brand.formerSlugs.includes(candidate));
		if (slug !== brand.slug) {
			console.error(`[brands] the slug "${brand.slug}" of ${id} is taken or not a slug; it is now "${slug}".`);
			brand.slug = slug;
			dirty = true;
		}
		for (const kind of ['edit', 'build'] as const)
			if (!brand.mcp[kind] || brand.mcp[kind].length < 24 || index.keys.has(brand.mcp[kind])) {
				brand.mcp[kind] = newKey();
				dirty = true;
			}
		index.brands.set(id, brand);
		index.slugs.set(brand.slug, id);
		for (const former of brand.formerSlugs) index.slugs.set(former, id);
		index.keys.set(brand.mcp.edit, { id, kind: 'edit' });
		index.keys.set(brand.mcp.build, { id, kind: 'build' });
		if (dirty) await metaStore(id).writeJson(META, brand);
	}
	return index;
}

/** The files of a brand that, before brands had folders, lay in the data folder itself. */
const ROOT_BRAND_FILES = /^(draft\.json|board\.json|sources\.json|sources|captures|studio-chat\.json|upload-links\.json|logo-.+\.svg)$/;

/**
 * A data folder from before there were many brands holds its one brand at its root. Its files are
 * moved into a brand folder of their own, named from the brand's name (`brands/halde/`). The brand
 * has no members, so only our team sees it until one of them invites its owner. Stored addresses
 * need no change: none of them holds a path on disk or the brand's prefix. Returns the new
 * folder's id, or undefined when there was nothing to move. Runs before `openRegistry`.
 */
export async function migrateRootBrand(): Promise<string | undefined> {
	const root = rootDir();
	if (!existsSync(root)) return undefined;
	const loose = (await readdir(root)).filter((name) => ROOT_BRAND_FILES.test(name));
	if (!loose.length) return undefined;
	let name = '';
	try {
		const draft = JSON.parse(await readFile(path.join(root, 'draft.json'), 'utf8')) as { name?: unknown };
		if (typeof draft.name === 'string') name = draft.name;
	} catch {
		// No draft (only sources read so far), or one that cannot be read: the folder is "brand".
	}
	await mkdir(brandsRoot(), { recursive: true });
	const id = freeSlug(name ? slugify(name) : 'brand', (slug) => existsSync(path.join(brandsRoot(), slug)));
	const dir = brandDir(id);
	await mkdir(dir, { recursive: true });
	for (const file of loose) await rename(path.join(root, file), path.join(dir, file));
	const meta: Stored = {
		id,
		slug: id,
		name: name.trim().slice(0, 80) || id,
		formerSlugs: [],
		createdBy: 'migration',
		createdAt: new Date().toISOString(),
		members: [],
		mcp: { edit: newKey(), build: newKey() }
	};
	await metaStore(id).writeJson(META, meta);
	resetRegistry();
	console.log(`[brands] moved the brand at the root of the data folder into brands/${id}/ (${loose.join(', ')}).`);
	return id;
}

/** The brand an address names: `current` is false for a former slug, which leads on to the new one. */
export async function brandBySlug(slug: string): Promise<{ brand: BrandMeta; current: boolean } | undefined> {
	const index = await openRegistry();
	const id = index.slugs.get(slug);
	const stored = id === undefined ? undefined : index.brands.get(id);
	return stored ? { brand: copy(stored), current: stored.slug === slug } : undefined;
}

export async function brandById(id: string): Promise<BrandMeta | undefined> {
	const stored = (await openRegistry()).brands.get(id);
	return stored ? copy(stored) : undefined;
}

/** Every brand, oldest first. */
export async function listBrands(): Promise<BrandMeta[]> {
	return [...(await openRegistry()).brands.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt)).map(copy);
}

/** The brands an account belongs to, oldest first. */
export async function brandsOf(accountId: string): Promise<BrandMeta[]> {
	return [...(await openRegistry()).brands.values()]
		.filter((stored) => stored.members.some((member) => member.accountId === accountId))
		.sort((a, b) => a.createdAt.localeCompare(b.createdAt))
		.map(copy);
}

/**
 * Makes a new, empty brand folder for the name typed at creation; its maker is its first member.
 * The slug is the one asked for, else made from the name (`-2`, `-3` on a clash either way), and
 * is also the folder's id, which never changes afterwards. The name is kept as typed, so the brand
 * is called by it until its draft has a name of its own. Changing the name later touches neither.
 */
export function createBrand(input: { name: string; slug?: string; createdBy: string; limit?: number }): Promise<BrandMeta> {
	const run = state.queue.then(async () => {
		const index = await openRegistry();
		// Counted in the same step that makes the brand, so requests sent at once cannot pass the limit together.
		if (input.limit !== undefined && [...index.brands.values()].filter((stored) => stored.createdBy === input.createdBy).length >= input.limit)
			throw new BrandLimitReached(input.limit);
		const wanted = input.slug && SLUG.test(input.slug) ? input.slug : slugify(input.name);
		const id = freeSlug(wanted, (slug) => index.slugs.has(slug) || index.brands.has(slug) || existsSync(brandDir(slug)));
		const now = new Date().toISOString();
		const stored: Stored = {
			id,
			slug: id,
			name: input.name.trim().slice(0, 80) || id,
			formerSlugs: [],
			createdBy: input.createdBy,
			createdAt: now,
			members: [{ accountId: input.createdBy, addedAt: now }],
			mcp: { edit: newKey(), build: newKey() }
		};
		await mkdir(brandDir(id), { recursive: true });
		await metaStore(id).writeJson(META, stored);
		index.brands.set(id, stored);
		index.slugs.set(id, id);
		index.keys.set(stored.mcp.edit, { id, kind: 'edit' });
		index.keys.set(stored.mcp.build, { id, kind: 'build' });
		return copy(stored);
	});
	state.queue = run.catch(() => undefined);
	return run;
}

/** `createBrand` with a `limit` the account has reached: it has started that many brands already. */
export class BrandLimitReached extends Error {
	constructor(readonly limit: number) {
		super(`This account has started ${limit} brands already.`);
	}
}

/** What is wrong with a new slug for a brand, or undefined when it can be had. */
export async function slugProblem(id: string, slug: string): Promise<string | undefined> {
	if (!SLUG.test(slug)) return 'A slug is 2 to 40 lower-case letters, digits and dashes, and starts and ends with a letter or digit.';
	const owner = (await openRegistry()).slugs.get(slug);
	if (owner !== undefined && owner !== id) return 'Another brand has or had this slug.';
	return undefined;
}

/**
 * Gives a brand a new slug. The old one is kept in `formerSlugs`: it is never given to another
 * brand, and addresses with it lead on to the new one.
 */
export async function changeSlug(id: string, slug: string): Promise<BrandMeta> {
	const problem = await slugProblem(id, slug);
	if (problem) throw new Error(problem);
	return change(id, (stored, index) => {
		if (stored.slug === slug) return copy(stored);
		stored.formerSlugs = [...stored.formerSlugs.filter((former) => former !== slug), stored.slug];
		stored.slug = slug;
		index.slugs.set(slug, id);
		return copy(stored);
	});
}

export async function membersOf(id: string): Promise<Member[]> {
	return ((await openRegistry()).brands.get(id)?.members ?? []).map((member) => ({ ...member }));
}

export async function isMemberOf(id: string, accountId: string): Promise<boolean> {
	return Boolean((await openRegistry()).brands.get(id)?.members.some((member) => member.accountId === accountId));
}

/** Adds an account to a brand. Adding someone who is already a member changes nothing. */
export function addMember(id: string, accountId: string, addedBy?: string): Promise<void> {
	return change(id, (stored) => {
		if (stored.members.some((member) => member.accountId === accountId)) return;
		// Its people are coming back: /admin no longer needs to say the meta was lost.
		delete stored.damaged;
		stored.members.push({ accountId, addedAt: new Date().toISOString(), ...(addedBy ? { addedBy } : {}) });
	});
}

export function removeMember(id: string, accountId: string): Promise<void> {
	return change(id, (stored) => {
		stored.members = stored.members.filter((member) => member.accountId !== accountId);
	});
}

/** The brand's two MCP keys: `edit` opens both endpoints, `build` only the read-only one. */
export async function mcpKeys(id: string): Promise<McpKeys> {
	const stored = (await openRegistry()).brands.get(id);
	if (!stored) throw new Error(`There is no brand "${id}".`);
	return { ...stored.mcp };
}

/** Replaces one of a brand's MCP keys; the old one stops working at once. Returns the new key. */
export function renewMcpKey(id: string, kind: McpKind): Promise<string> {
	return change(id, (stored, index) => {
		index.keys.delete(stored.mcp[kind]);
		stored.mcp[kind] = newKey();
		index.keys.set(stored.mcp[kind], { id, kind });
		return stored.mcp[kind];
	});
}

/** The brand an MCP key opens, and which of its two keys it is. The key alone decides; the slug in the address does not. */
export async function brandOfMcpKey(key: string): Promise<{ brand: BrandMeta; kind: McpKind } | undefined> {
	if (key.length < 24 || key.length > 100) return undefined;
	const index = await openRegistry();
	const found = index.keys.get(key);
	const stored = found && index.brands.get(found.id);
	return stored && found ? { brand: copy(stored), kind: found.kind } : undefined;
}
