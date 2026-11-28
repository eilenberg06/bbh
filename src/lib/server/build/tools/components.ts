import type { ExportEntry } from '#lib/exports.ts';
import { listExports } from '../../export.ts';
import { object, type Tool } from '../../tool.ts';
import { answer, brandFor, exportUrl, fetchExport, fileAnswer, statusLine } from './design-system.ts';

/**
 * The brand's ready-made components for a coding agent: which exist for its framework, and the
 * code of one. The code is made by the component registries of other exports (React under `r/`,
 * Svelte under `svelte/`, Vue under `vue/`, plain HTML and CSS as single files), reached through
 * the export registry. A server may have none of them installed; then the answer says so and how
 * the theme still makes the standard shadcn components the brand's own.
 */

type Framework = 'react' | 'svelte' | 'vue' | 'html';

const FRAMEWORKS: Record<Framework, { title: string; prefix?: string; cli?: string; ui?: string; setup: (origin: string) => string }> = {
	react: {
		title: 'React (shadcn/ui)',
		prefix: 'r/',
		cli: 'npx shadcn@latest add',
		ui: 'shadcn/ui',
		setup: (origin) => `npx shadcn@latest add ${exportUrl(origin, 'theme.json')}`
	},
	svelte: {
		title: 'Svelte (shadcn-svelte)',
		prefix: 'svelte/',
		cli: 'npx shadcn-svelte@latest add',
		ui: 'shadcn-svelte',
		setup: (origin) => `paste ${exportUrl(origin, 'theme.css')} into src/app.css (Tailwind 4)`
	},
	vue: {
		title: 'Vue (shadcn-vue)',
		prefix: 'vue/',
		cli: 'npx shadcn-vue@latest add',
		ui: 'shadcn-vue',
		setup: (origin) => `paste ${exportUrl(origin, 'theme.css')} into the main CSS file (Tailwind 4)`
	},
	html: {
		title: 'Plain HTML and CSS',
		setup: (origin) => `link ${exportUrl(origin, 'theme.css')} or copy its custom properties`
	}
};
const NAMES = Object.keys(FRAMEWORKS) as Framework[];
const PREFIXES = NAMES.flatMap((name) => FRAMEWORKS[name].prefix ?? []);

/** One component as listed: from the registry's index where there is one, else from the export list. */
type Listed = { name: string; file: string; type?: string; description: string; needs: string[]; unavailable?: string };

/** The standard components every shadcn port has, which the theme alone makes on-brand. */
const STANDARD = 'button, card, input, label, badge, dialog, dropdown-menu, tabs, table';

/** Registry index (`registry.json`) items, by name, if the registry makes one. */
type IndexItem = { name: string; type?: string; description?: string; title?: string; registryDependencies?: string[] };

async function indexOf(prefix: string, origin: string): Promise<Map<string, IndexItem>> {
	const got = await fetchExport(`${prefix}registry.json`, origin);
	if (!('text' in got)) return new Map();
	try {
		const items = (JSON.parse(got.text) as { items?: IndexItem[] }).items ?? [];
		return new Map(items.map((item) => [item.name, item]));
	} catch {
		return new Map();
	}
}

const baseName = (file: string) => file.split('/').pop()!.replace(/\.json$/, '');

/** A dependency as a person reads it: a name for a standard component, the last part of an address. */
const dependencyName = (dependency: string) => baseName(dependency);

/** The dependencies worth naming: the brand's theme and fonts are installed with the theme anyway. */
const shown = (dependencies: string[] = []) => dependencies.map(dependencyName).filter((dep) => !/(^|-)theme$|^font-/.test(dep));

/** The components a framework has on this server. Exported for the tests. */
export function componentsOf(framework: Framework, entries: ExportEntry[]): ExportEntry[] {
	const { prefix } = FRAMEWORKS[framework];
	if (prefix) return entries.filter((entry) => entry.file.startsWith(prefix) && entry.file.endsWith('.json') && !entry.file.endsWith('/registry.json') && !entry.file.slice(prefix.length).includes('/'));
	// Plain files: the component exports that belong to no registry.
	return entries.filter((entry) => entry.group === 'components' && !PREFIXES.some((p) => entry.file.startsWith(p)) && !/\.zip$/.test(entry.file));
}

async function listed(framework: Framework, entries: ExportEntry[], origin: string): Promise<Listed[]> {
	const found = componentsOf(framework, entries);
	const { prefix } = FRAMEWORKS[framework];
	const index = prefix && found.length ? await indexOf(prefix, origin) : new Map<string, IndexItem>();
	return found.map((entry) => {
		const name = prefix ? baseName(entry.file) : entry.file;
		const item = index.get(name);
		return {
			name,
			file: entry.file,
			type: item?.type,
			description: item?.description || entry.what || item?.title || entry.title,
			needs: shown(item?.registryDependencies),
			...(entry.unavailable ? { unavailable: entry.unavailable } : {})
		};
	});
}

/** What to say when a framework has no brand components here: the theme still carries the brand. */
function noneText(framework: Framework, origin: string): string {
	const { title, ui, cli, setup } = FRAMEWORKS[framework];
	if (!ui) return `${title}: no plain component files on this server. Use ${exportUrl(origin, 'theme.css')}: every token as a CSS custom property (var(--primary), var(--radius)).`;
	return `${title}: no brand components on this server (that registry export is not installed here). The theme alone makes the standard ${ui} components the brand's own: ${setup(origin)}, then for example ${cli} button card input. Build from those (${STANDARD}).`;
}

function listText(framework: Framework, items: Listed[], origin: string): string {
	if (!items.length) return noneText(framework, origin);
	const { title, cli, setup } = FRAMEWORKS[framework];
	const lines = [`${title}. Set up the theme first: ${setup(origin)}.`];
	for (const item of items)
		lines.push(
			`- ${item.name}${item.type ? ` (${item.type.replace(/^registry:/, '')})` : ''}: ${item.description}` +
				(item.needs.length ? ` Uses: ${item.needs.join(', ')}.` : '') +
				(item.unavailable ? ` Not available yet: ${item.unavailable}.` : '')
		);
	if (cli) lines.push(`Install one: ${cli} ${exportUrl(origin, FRAMEWORKS[framework].prefix + '<name>.json')}, or read its code with get_component.`);
	else lines.push('Read one with get_component (name is the file name).');
	return lines.join('\n');
}

/** Longer than this, a component's files are named with the install command instead of shown. */
const INLINE = 30_000;

type Item = {
	name?: string;
	type?: string;
	title?: string;
	description?: string;
	docs?: string;
	dependencies?: string[];
	registryDependencies?: string[];
	files?: { path: string; content?: string; type?: string; target?: string }[];
};

/** One registry item as code to use. Exported for the tests. */
export function itemText(framework: Framework, file: string, item: Item, origin: string): string {
	const { title, cli } = FRAMEWORKS[framework];
	const url = exportUrl(origin, file);
	const needs = shown(item.registryDependencies);
	const files = item.files ?? [];
	const size = files.reduce((sum, f) => sum + (f.content?.length ?? 0), 0);
	const lines = [
		`${item.name ?? baseName(file)} for ${title}${item.type ? ` (${item.type.replace(/^registry:/, '')})` : ''}${item.description ? `: ${item.description}` : ''}`,
		`Install with its dependencies: ${cli} ${url}`
	];
	if (needs.length) lines.push(`Needs these components first if you copy by hand: ${needs.join(', ')}.`);
	if (item.dependencies?.length) lines.push(`Needs these packages: ${item.dependencies.join(', ')}.`);
	if (item.docs) lines.push(item.docs.length > 600 ? `${item.docs.slice(0, 599)}…` : item.docs);
	if (size > INLINE) {
		lines.push(`${files.length === 1 ? 'Its file is' : `Its ${files.length} files are`} ${Math.round(size / 1024)} KB, too long to show here; install it with the command above. Files: ${files.map((f) => f.target || f.path).join(', ')}.`);
		return lines.join('\n');
	}
	for (const f of files) {
		const ext = (f.path.split('.').pop() ?? '').toLowerCase();
		lines.push('', `${f.target || f.path}:`, `\`\`\`${ext}`, (f.content ?? '(no content in the registry item)').trimEnd(), '```');
	}
	return lines.join('\n');
}

/** The file a name stands for in a framework: as given, with or without `brand-`, with or without `.json`. */
function findFile(framework: Framework, name: string, entries: ExportEntry[]): ExportEntry | undefined {
	const found = componentsOf(framework, entries);
	const { prefix } = FRAMEWORKS[framework];
	const plain = name.trim().replace(/^.*\//, '').replace(/\.json$/, '').toLowerCase();
	const wanted = prefix ? [plain, `brand-${plain}`].map((n) => `${prefix}${n}.json`) : [name.trim(), plain];
	return wanted.map((file) => found.find((entry) => entry.file.toLowerCase() === file.toLowerCase())).find(Boolean);
}

const FRAMEWORK_SCHEMA = { type: 'string', enum: NAMES, description: 'react, svelte, vue, or html for plain HTML and CSS.' };

export const tools: Tool[] = [
	{
		name: 'list_components',
		description:
			"List the brand's ready-made components (hero, feature grid, pricing card, sign-in, footer, the logo as a component and more, where this server makes them) for React, Svelte, Vue or plain HTML, with what each is and the command that installs it. Call it before you build a section of a page yourself: a brand block is already in the brand's look and words. Without a framework it lists all four. Where a framework has no brand components here, it says so and how the theme still makes the standard shadcn components the brand's own. Next: get_component for the code of one.",
		input_schema: object({ framework: FRAMEWORK_SCHEMA }, ['framework']),
		run: ({ framework }: { framework?: Framework }, { origin }) =>
			answer(async () => {
				const draft = await brandFor(origin);
				const entries = await listExports(draft, origin);
				const which = framework ? [framework] : NAMES;
				const parts = [];
				for (const name of which) parts.push(listText(name, await listed(name, entries, origin), origin));
				return [statusLine(draft), ...parts].join('\n\n');
			})
	},
	{
		name: 'get_component',
		description:
			"The code of one of the brand's components for a framework, with the command that installs it, the shadcn components and packages it needs, and every file as it would be written into the project. Call it after list_components, with a name from that list. Use the code as it is (it is built on the brand's tokens); change the words only in the brand's voice. An unknown name is answered with the names there are.",
		input_schema: object({ name: { type: 'string', description: 'The component, as list_components names it, for example "brand-hero".' }, framework: FRAMEWORK_SCHEMA }, ['framework']),
		run: ({ name, framework = 'react' }: { name: string; framework?: Framework }, { origin }) =>
			answer(async () => {
				if (!FRAMEWORKS[framework]) throw new Error(`There is no framework "${framework}". Frameworks: ${NAMES.join(', ')}.`);
				const draft = await brandFor(origin);
				const entries = await listExports(draft, origin);
				const entry = findFile(framework, name, entries);
				if (!entry) {
					const there = componentsOf(framework, entries).map((e) => (FRAMEWORKS[framework].prefix ? baseName(e.file) : e.file));
					return [
						statusLine(draft),
						there.length ? `There is no ${FRAMEWORKS[framework].title} component "${name}". There are: ${there.join(', ')}.` : noneText(framework, origin)
					].join('\n');
				}
				if (entry.unavailable) return [statusLine(draft), `${entry.file} is not available yet: ${entry.unavailable}.`].join('\n');
				const got = await fetchExport(entry.file, origin);
				if (!('text' in got)) return [statusLine(draft), 'missing' in got ? noneText(framework, origin) : got.unavailable].join('\n');
				if (!FRAMEWORKS[framework].prefix) return [statusLine(draft), fileAnswer(entry.file, origin, got.text, got.bytes)].join('\n');
				let item: Item;
				try {
					item = JSON.parse(got.text) as Item;
				} catch {
					throw new Error(`${entry.file} is not a registry item this server can read: its JSON does not parse.`);
				}
				return [statusLine(draft), itemText(framework, entry.file, item, origin)].join('\n');
			})
	}
];
