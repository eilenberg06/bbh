import { EXPORT_GROUPS, EXPORT_GROUP_NAMES, type ExportEntry, type ExportGroup } from '#lib/exports.ts';

/**
 * What the Downloads page works out before it draws anything: which files lead the page, how the
 * rest falls into groups, which files belong together as one family (the React registry's items,
 * the font files), what a filter matches, and the install command with this server's address.
 * Kept apart from the components so it can be tested.
 */

/**
 * The files most people come for, in this order: everything at once, the logos, the theme, the
 * brand as data. Files further down stand in when one of these is not made by this server.
 */
const FEATURED = ['brand-kit.zip', 'logos.zip', 'theme.json', 'brand.json'];
const STAND_INS = ['brand-guidelines.pdf', 'theme.css', 'tokens.css', 'logo.svg'];

/** What each featured file is for, in the words of the person who wants it. */
export const FEATURED_FOR: Record<string, string> = {
	'brand-kit.zip': 'Everything in one file',
	'logos.zip': 'Every logo, ready to use',
	'theme.json': 'For a shadcn/ui project',
	'brand.json': 'The whole brand as data',
	'brand-guidelines.pdf': 'The guidelines on paper',
	'theme.css': 'For any Tailwind 4 project',
	'tokens.css': 'Plain CSS variables',
	'logo.svg': 'The logo as a vector'
};

/** Up to four files to put first. A file that exists but cannot be had yet still leads, with its reason. */
export function featured(exports: ExportEntry[], max = 4): ExportEntry[] {
	const find = (file: string) => exports.find((entry) => entry.file === file);
	const first = FEATURED.map(find).filter((entry) => entry !== undefined);
	const more = STAND_INS.map(find).filter((entry): entry is ExportEntry => entry !== undefined && !entry.unavailable);
	return [...first, ...more].slice(0, max);
}

/** Names for families of files by their folder; a folder not named here is called by its path. */
const FAMILY_NAMES: Record<string, string> = {
	r: 'React registry',
	svelte: 'Svelte registry',
	vue: 'Vue registry',
	fonts: 'Font files',
	applications: 'Applications as pictures'
};

/** A row of the list: one file, or a family of files in one folder that opens to show them. */
export type Row =
	| { kind: 'file'; entry: ExportEntry }
	| {
			kind: 'family';
			/** The folder, which is also the row's key: `r`, `fonts`. */
			folder: string;
			title: string;
			/** The family's index (`registry.json`), when it has one: its address and what it is lead the row. */
			head?: ExportEntry;
			/** Every file of the family, the index first. */
			members: ExportEntry[];
	  };

export type Group = { group: ExportGroup; title: string; rows: Row[]; ready: number; total: number };

const folderOf = (file: string) => (file.includes('/') ? file.slice(0, file.indexOf('/')) : undefined);
const isIndex = (file: string) => /\/(registry|index)\.json$/.test(file);

/**
 * The exports by group, in the order of `EXPORT_GROUPS`, each group's files in the order the
 * server lists them. Two or more files in the same folder become one family row, where the first
 * of them stood; a folder with one file stays a plain row. Groups without files are left out.
 */
export function grouped(exports: ExportEntry[]): Group[] {
	return EXPORT_GROUPS.map((group) => {
		const all = exports.filter((entry) => entry.group === group);
		const folders = new Map<string, ExportEntry[]>();
		for (const entry of all) {
			const folder = folderOf(entry.file);
			if (folder) folders.set(folder, [...(folders.get(folder) ?? []), entry]);
		}
		const rows: Row[] = [];
		const placed = new Set<string>();
		for (const entry of all) {
			const folder = folderOf(entry.file);
			const members = folder ? folders.get(folder)! : [];
			if (!folder || members.length < 2) {
				rows.push({ kind: 'file', entry });
				continue;
			}
			if (placed.has(folder)) continue;
			placed.add(folder);
			const head = members.find((member) => isIndex(member.file));
			rows.push({
				kind: 'family',
				folder,
				title: FAMILY_NAMES[folder] ?? head?.title ?? `${folder}/`,
				head,
				members: head ? [head, ...members.filter((member) => member !== head)] : members
			});
		}
		return { group, title: EXPORT_GROUP_NAMES[group], rows, ready: all.filter((entry) => !entry.unavailable).length, total: all.length };
	}).filter((group) => group.total > 0);
}

/** The words a filter is matched against: the file, its title, what it is, its group. */
const haystack = (entry: ExportEntry) => `${entry.file} ${entry.title} ${entry.what} ${EXPORT_GROUP_NAMES[entry.group]}`.toLowerCase();

/** True if every word of the query is somewhere in the entry. An empty query matches everything. */
export function matches(entry: ExportEntry, query: string): boolean {
	const words = query.toLowerCase().split(/\s+/).filter(Boolean);
	if (!words.length) return true;
	const text = haystack(entry);
	return words.every((word) => text.includes(word));
}

/**
 * The groups narrowed to a query and, optionally, one group. A family stays when any member
 * matches, with only the matching members (or all, when its own name matches).
 */
export function narrowed(groups: Group[], query: string, only?: ExportGroup): Group[] {
	const q = query.trim();
	return groups
		.filter((group) => !only || group.group === only)
		.map((group) => {
			if (!q) return group;
			const rows = group.rows.flatMap((row): Row[] => {
				if (row.kind === 'file') return matches(row.entry, q) ? [row] : [];
				const named = q
					.toLowerCase()
					.split(/\s+/)
					.every((word) => `${row.title} ${row.folder}/`.toLowerCase().includes(word));
				if (named) return [row];
				const members = row.members.filter((member) => matches(member, q));
				return members.length ? [{ ...row, members }] : [];
			});
			return { ...group, rows };
		})
		.filter((group) => group.rows.length > 0);
}

/** How many files the rows hold. */
export const fileCount = (rows: Row[]) => rows.reduce((sum, row) => sum + (row.kind === 'file' ? 1 : row.members.length), 0);

/** The absolute address of an export: the origin the page is open on, and the path as `at()` made it. */
export const absolute = (origin: string, href: string) => `${origin.replace(/\/$/, '')}${href}`;

/** The install command of an export with its real address, or `undefined` if it has none. */
export const installCommand = (entry: ExportEntry, address: string) => entry.install?.replaceAll('{url}', address);

/** The name a file is saved under: the last part of its path. */
export const savedName = (file: string) => file.split('/').pop() || file;

/** True for an export that is a picture a page may show as a preview (only ever through `<img>`). */
export const isPicture = (file: string) => /\.(svg|png|ico)$/i.test(file);

/** "React registry" -> "9 files"; one file is "1 file". */
export const files = (count: number) => (count === 1 ? '1 file' : `${count} files`);

/** A reason as a sentence: capital first, one full stop. */
export const sentence = (text: string) => (text ? `${text[0].toUpperCase()}${text.slice(1).replace(/\.$/, '')}.` : text);
