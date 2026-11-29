/** What the front door's pages show of a brand; made on the server by `summary.server.ts`. */

export type BrandSummary = {
	id: string;
	slug: string;
	/** The brand's name, or its slug while nothing has been started yet. */
	name: string;
	/** Whether the brand was started at all (a name and a way in), or is still empty. */
	started: boolean;
	/**
	 * The chosen logo's export address (`/b/<slug>/brand/export/logo.svg?v=<hash>`), for an `<img>`;
	 * null while none is chosen. By address, not inline: a list of brands would otherwise carry every logo.
	 */
	logo: string | null;
	/**
	 * The file of the logo that reads on the card's tile in the front door's light and dark page
	 * (`frameLogo` in `server/studio/frame-logo.ts`), with the brand's prefix; `null` in a mode where
	 * no version reads (the card sets the initial). Absent while no logo is chosen.
	 */
	logos?: Record<'light' | 'dark', { address: string; tile?: string } | null>;
	passed: number;
	total: number;
	/** The first gate that is not passed, by its title, or null when all are. */
	current: string | null;
	signedOff: boolean;
	/** When anything in the brand's folder last changed, as an ISO date. */
	changedAt: string;
};
