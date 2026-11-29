/**
 * The files a brand can be taken away as, as the pages and the tools list them. The files
 * themselves are made on the server (`src/lib/server/exports/`).
 */

export const EXPORT_GROUPS = ['data', 'theme', 'tokens', 'components', 'logo', 'kit', 'ai'] as const;
export type ExportGroup = (typeof EXPORT_GROUPS)[number];

export const EXPORT_GROUP_NAMES: Record<ExportGroup, string> = {
	data: 'Brand data',
	theme: 'shadcn/ui theme',
	tokens: 'Design tokens',
	components: 'Components',
	logo: 'Logo',
	kit: 'Brand kit',
	ai: 'For AI agents'
};

/** One export, as it is listed. */
export type ExportEntry = {
	/** The file name, which is also its address under `/brand/export/`. May contain slashes (`r/button.json`). */
	file: string;
	title: string;
	/** What it is and what it is for, in a sentence. */
	what: string;
	group: ExportGroup;
	/** Address on this server, without the origin: `/brand/export/<file>`. */
	href: string;
	/** Why it cannot be had right now. Left out when it can. */
	unavailable?: string;
	/** A command that installs it, with `{url}` standing for the absolute address. */
	install?: string;
};

/**
 * A reason an option was chosen with, as a public text may carry it. Reasons are written while the
 * person decides, so some sentences compare with options that are gone ("more self-assured than
 * option A") or speak to the person ("your customers"); a kit, a guideline or `brand.json` read later
 * by anyone needs neither. Those sentences are dropped, the rest kept as written. Empty when nothing
 * is left. For every public text that shows a chosen option's reason (exports and kit pages).
 */
export function publicReason(text: string | undefined): string {
	if (!text) return '';
	const sentences = text.match(/[^.!?]+(?:[.!?]+["”’)]*|$)\s*/g) ?? [text];
	const COMPARES = /\b(?:option|options|variant|choice)\s+[A-Z]\b|\b(?:than|over|unlike|like|beside|versus|vs\.?)\s+[A-C]\b|\b[A-C]\s+(?:and|or)\s+[A-C]\b|\b[A-C]'s\b/;
	const ADDRESSES = /\b(?:you|your|yours|you're|you’re)\b/i;
	return sentences
		.filter((sentence) => !COMPARES.test(sentence) && !ADDRESSES.test(sentence))
		.join('')
		.trim();
}
