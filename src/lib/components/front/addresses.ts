/**
 * The addresses of a brand that its people copy out of the team page: where the brand is, and its
 * two MCP endpoints. The MCP forms are the ones the package "mcp" serves; they are built here and
 * nowhere else, so a change of form is one edit. The key alone names the brand there (the slug in
 * the address is only for people reading it), so a client keeps working after a slug change.
 */

export type McpAddresses = {
	/** Can read and change the brand: every tool. */
	edit: string;
	/** Read-only, for building with the brand. */
	build: string;
};

const trimmed = (origin: string) => origin.replace(/\/+$/, '');

/** The brand's own address: `<origin>/b/<slug>`. */
export const brandAddress = (origin: string, slug: string) => `${trimmed(origin)}/b/${slug}`;

/** The two MCP endpoints: `<origin>/b/<slug>/mcp/<edit key>` and `<origin>/b/<slug>/mcp/<build key>/build`. */
export function mcpAddresses(origin: string, slug: string, keys: { edit: string; build: string }): McpAddresses {
	const base = brandAddress(origin, slug);
	return {
		edit: `${base}/mcp/${encodeURIComponent(keys.edit)}`,
		build: `${base}/mcp/${encodeURIComponent(keys.build)}/build`
	};
}
