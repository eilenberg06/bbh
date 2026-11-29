/**
 * Many brands on one server, the parts both the browser and the server need: brands live under
 * `/b/<slug>/...`, and every route that is not named here as global belongs to a brand. A new
 * route is therefore closed by default: it answers only under a brand's prefix, to those the
 * brand lets in (`hooks.server.ts`). Pure: no server code, no state.
 */

/** Who may open a global route: anyone, or only someone signed in. */
export type GlobalAccess = 'open' | 'user';

/**
 * The first segment of every route that belongs to no brand, and who may open it. `''` is `/`
 * itself. The voice page's `/api/*` spends model and speech credit, so it needs someone signed in
 * (sign-up is by invite, so that closes it to strangers); the pages ask for sign-in themselves.
 */
export const GLOBAL_ROOTS: Readonly<Record<string, GlobalAccess>> = {
	'': 'open',
	voice: 'open',
	api: 'user',
	health: 'open',
	signin: 'open',
	signup: 'open',
	signout: 'open',
	account: 'open',
	admin: 'open',
	new: 'open',
	join: 'open',
	b: 'open'
};

/** A brand as the registry knows it. `id` is its folder and never changes; the slug may. */
export type BrandMeta = {
	id: string;
	slug: string;
	/**
	 * The name typed at `/new`, so the brand has one from the first moment. The draft's own name
	 * (`start_brand`, `rename_brand`, adoption) wins once there is one; this is what shows before.
	 */
	name: string;
	/**
	 * Set when the brand's `meta.json` could not be read at start: the name of the copy kept aside
	 * (`meta.json.damaged-<time>`). Its people and keys were lost with it; /admin says so.
	 */
	damaged?: string;
	/** Slugs it had before: never given to another brand, and they still lead here. */
	formerSlugs: string[];
	/** The account that made it, or `"migration"`/`"folder"` for a brand found on disk. */
	createdBy: string;
	createdAt: string;
};

/**
 * Why a request may see a brand: our team, one of its people, one of its two MCP keys, a signed
 * link (the route checks the signature), or its published kit.
 */
export type Access = 'admin' | 'member' | 'mcp-edit' | 'mcp-build' | 'link' | 'public';

/** A slug: lower-case letters, digits and dashes, 2 to 40 long, starting and ending with a letter or digit. */
export const SLUG = /^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])$/;

const PREFIX = /^\/b\/([^/]+)(\/.*)?$/;

/**
 * The brand part of an address: `/b/halde/kit/colors` is `{ slug: 'halde', rest: '/kit/colors' }`.
 * `rest` is empty for the brand's own page (`/b/halde`, `/b/halde/`). Null for an address outside
 * any brand, and for a slug that cannot be one.
 */
export function splitBrandPath(pathname: string): { slug: string; rest: string } | null {
	const match = PREFIX.exec(pathname);
	if (!match || !SLUG.test(match[1])) return null;
	const rest = match[2] ?? '';
	return { slug: match[1], rest: rest === '/' ? '' : rest };
}

/** The route id without SvelteKit's `(group)` segments, split into its parts. */
function segments(routeId: string): string[] {
	return routeId
		.split('/')
		.slice(1)
		.filter((part) => !/^\(.*\)$/.test(part));
}

/** Who may open a global route, or undefined when the route belongs to a brand. */
export function globalRoute(routeId: string): GlobalAccess | undefined {
	const first = segments(routeId)[0] ?? '';
	return Object.hasOwn(GLOBAL_ROOTS, first) ? GLOBAL_ROOTS[first] : undefined;
}

/** Whether a route (by SvelteKit's route id, `/kit/colors`) belongs to no brand. */
export const isGlobalRoute = (routeId: string): boolean => globalRoute(routeId) !== undefined;

/** What `/mcp/[key]...` a route is: the edit endpoint, the build endpoint, or neither. */
export function mcpRoute(routeId: string): 'edit' | 'build' | undefined {
	const parts = segments(routeId);
	if (parts[0] !== 'mcp' || parts[1] !== '[key]') return undefined;
	return parts[2] === 'build' ? 'build' : 'edit';
}

/** Routes whose address carries a signature of its own; the route checks it, the hook does not. */
export function isLinkRoute(routeId: string): boolean {
	const parts = segments(routeId);
	return (parts[0] === 'upload' && parts[1] === '[token]') || (parts[0] === 'capture' && parts[1] === 'files');
}

/** File types of a source that a published kit may show: pictures, film and fonts, never documents. */
const PUBLIC_SOURCE_FILES = /\.(svg|png|jpe?g|webp|gif|avif|mp4|m4v|mov|webm|woff2?|ttf|otf)$/i;

/**
 * Whether a published brand shows this to anyone, for a GET: the kit, the exports, `llms.txt`, and
 * the pictures, films and fonts among the sources (the kit shows them; their texts and PDFs stay
 * private).
 */
export function isPublicRoute(routeId: string, pathname: string): boolean {
	const parts = segments(routeId);
	if (parts[0] === 'kit' || parts[0] === 'llms.txt') return true;
	if (parts[0] === 'brand' && parts[1] === 'export') return true;
	if (parts[0] === 'sources') return PUBLIC_SOURCE_FILES.test(pathname);
	return false;
}

/**
 * A slug from a brand's name: `"Lumen & Rye"` is `lumen-rye`, at most 40 long. German umlauts are
 * written out as Germans do (`"Hörgang"` is `hoergang`, `ß` is `ss`); other accents are dropped.
 * A name with nothing usable in it gives `brand`. The registry adds `-2`, `-3` on a clash.
 */
export function slugify(name: string): string {
	const plain = name
		.normalize('NFC')
		.replace(/[äÄ]/g, 'ae')
		.replace(/[öÖ]/g, 'oe')
		.replace(/[üÜ]/g, 'ue')
		.normalize('NFKD')
		.replace(/[̀-ͯ]/g, '')
		.replace(/ß/g, 'ss')
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '');
	const cut = plain.slice(0, 40).replace(/-+$/g, '');
	return SLUG.test(cut) ? cut : cut.length === 1 ? `${cut}-brand` : 'brand';
}

/** The slug with a number on the end, kept within 40 characters: `halde-2`. */
export function numberedSlug(slug: string, n: number): string {
	const suffix = `-${n}`;
	return `${slug.slice(0, 40 - suffix.length).replace(/-+$/g, '')}${suffix}`;
}
