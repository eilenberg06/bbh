import type { Draft } from '#lib/brand.ts';

/**
 * What the Build with AI page works out before it draws anything: whether the page is open on
 * this machine, the addresses and commands to connect an MCP client, what each build tool does
 * (taken from the tools' own descriptions), and prompts to start with in the brand's own terms.
 * Kept apart from the components so it can be tested.
 *
 * The server's key is never known here. Where an address needs it, it holds `KEY_PLACEHOLDER`,
 * which the reader replaces with the key they were given.
 */

/** Stands for the server's key in an address. Safe in a shell (no `<` or `>`) and easy to spot. */
export const KEY_PLACEHOLDER = 'YOUR-KEY';

/** True for an address on this machine, where `/mcp/build` answers without a key. */
export function isLocal(origin: string): boolean {
	try {
		const host = new URL(origin).hostname;
		return host === 'localhost' || host.endsWith('.localhost') || host === '127.0.0.1' || host === '[::1]' || host === '::1';
	} catch {
		return false;
	}
}

/** The name the server is added under in a client: the brand's name in lower case with dashes. */
export function serverName(draft: Pick<Draft, 'name'> | null): string {
	const base = (draft?.name ?? 'brand')
		.normalize('NFKD')
		.replace(/[^\w\s-]/g, '')
		.trim()
		.toLowerCase()
		.replace(/[\s_]+/g, '-')
		.replace(/-+/g, '-')
		.replace(/^-|-$/g, '');
	return base || 'brand';
}

/** `claude mcp add` for Claude Code; `project` writes it into the project's `.mcp.json` for the whole team. */
export const claudeCodeCommand = (name: string, url: string, project = false) =>
	`claude mcp add --transport http${project ? ' --scope project' : ''} ${name} ${url}`;

/** The configuration most MCP clients read (Cursor, Windsurf, Claude Code's `.mcp.json`, and others). */
export const mcpJson = (name: string, url: string) => JSON.stringify({ mcpServers: { [name]: { type: 'http', url } } }, null, 2);

/** For a client that only starts local servers: `mcp-remote` bridges it to the address. */
export const bridgeJson = (name: string, url: string) =>
	JSON.stringify({ mcpServers: { [name]: { command: 'npx', args: ['-y', 'mcp-remote', url] } } }, null, 2);

/** The slash command Claude Code makes of an MCP server's prompt. */
export const promptCommand = (server: string, prompt: string) => `/mcp__${server}__${prompt}`;

// ---------- the tools, from their own descriptions ----------

export type ToolInfo = { name: string; description: string };

export type ToolSummary = {
	name: string;
	/** The description's first sentence: what the tool gives. */
	what: string;
	/** The sentence that says when to call it, where the description has one. */
	when?: string;
	/** The whole description, as the model reads it. */
	full: string;
};

/** The description's sentences. A full stop only ends a sentence when a capital letter follows. */
const sentences = (text: string) =>
	text
		.split(/(?<=[.!?])\s+(?=[A-Z"“])/)
		.map((part) => part.trim())
		.filter(Boolean);

/**
 * A tool's description cut into what it gives and when to call it, for people. The lines meant
 * only for the model ("Next: ...", "It changes nothing.") are left out of both; `full` keeps them.
 */
export function summarise(tool: ToolInfo): ToolSummary {
	const parts = sentences(tool.description.trim()).filter((part) => !/^Next:/.test(part) && !/^It changes nothing\.?$/.test(part));
	const what = parts[0] ?? tool.description;
	const when = parts.slice(1).find((part) => /^(Call|Use) it\b/.test(part));
	return { name: tool.name, what, ...(when ? { when } : {}), full: tool.description };
}

/** The order a person meets the tools in: the design system first, the checks last. Others follow. */
const ORDER = ['get_design_system', 'get_tokens', 'list_components', 'get_component', 'list_assets', 'get_asset', 'get_voice', 'check_on_brand', 'check_copy'];

export function ordered<T extends { name: string }>(tools: T[]): T[] {
	const rank = (name: string) => (ORDER.includes(name) ? ORDER.indexOf(name) : ORDER.length);
	return [...tools].sort((a, b) => rank(a.name) - rank(b.name));
}

// ---------- prompts to start with ----------

export type Starter = { id: string; title: string; text: string };

/** A strategy text cut to its first clause, short enough for a prompt, without a closing full stop. */
function clause(text: string | undefined, max = 140): string | undefined {
	const first = text?.trim().split(/(?<=[.;:])\s/)[0]?.replace(/[.;:]$/, '').trim();
	if (!first) return undefined;
	if (first.length <= max) return first;
	const cut = first.slice(0, max);
	return `${cut.slice(0, cut.lastIndexOf(' ') > 40 ? cut.lastIndexOf(' ') : max).trim()}…`;
}

/** "a, b and c". */
const list = (items: string[]) => (items.length < 2 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`);

const lower = (word: string) => word.toLowerCase();

/**
 * Three prompts in the brand's own terms: a landing page, bringing an existing project on brand,
 * and a first screen of a product. Each names what the brand has decided (its audience, voice and
 * values) and leaves out what it has not, so none of them asks Claude to make anything up.
 * `components` says whether the brand's own ready-made components can be had.
 */
export function starters(draft: Draft, can: { checkCode: boolean; checkCopy: boolean; components: boolean }): Starter[] {
	const name = draft.name;
	const audience = clause(draft.strategy.audience);
	const purpose = clause(draft.strategy.purpose);
	const traits = (draft.chosen.voice?.traits ?? []).map((trait) => lower(trait.trait));
	const values = (draft.chosen.values ?? []).map((value) => lower(value.value));
	const voice = traits.length ? `${name}'s voice (${list(traits)})` : `${name}'s voice`;
	const forWhom = audience ? ` for ${audience[0].toLowerCase()}${audience.slice(1)}` : '';

	const landing = [
		`Build a landing page for ${name}${forWhom}.`,
		purpose ? `It should make one idea clear: ${purpose}.` : '',
		can.components
			? `Start from ${name}'s design system and its ready-made hero, feature grid and footer, use the real logo, and write every line in ${voice}.`
			: `Build it on ${name}'s design system with the standard shadcn/ui components, use the real logo, and write every line in ${voice}.`,
		can.checkCopy ? 'Check the copy with check_copy before you finish.' : ''
	];
	const restyle = [
		`Bring this project on brand for ${name}.`,
		`Install ${name}'s theme, replace every hard-coded colour, font, radius, shadow and duration with the theme's roles, and swap in ${name}'s logo and favicon.`,
		`Rewrite button labels, empty states and error messages in ${voice}.`,
		can.checkCode ? 'Then run check_on_brand on the files you changed and fix what it reports.' : 'Then list what you changed.'
	];
	const product = [
		`Build the first screens of ${name}'s app${forWhom}: sign-in, and the empty state a new user sees right after.`,
		`Use ${can.components ? `${name}'s sign-in component and ` : ''}${name}'s logo, the theme's roles for every colour, and words in ${voice}.`,
		values.length ? `Let ${name}'s values (${list(values)}) show in what the screens say and do, not as a list.` : ''
	];
	const join = (parts: string[]) => parts.filter(Boolean).join(' ');
	return [
		{ id: 'landing', title: 'A landing page', text: join(landing) },
		{ id: 'restyle', title: 'Bring a project on brand', text: join(restyle) },
		{ id: 'product', title: 'A first product screen', text: join(product) }
	];
}

// ---------- files for agents ----------

/** How a file for agents is used, for the ones whose use is not plain from what they are. */
export const AGENT_FILE_USE: Record<string, string> = {
	'llms.txt': 'Point an agent at its address, or save it at the root of a site about the brand.',
	'llms-full.txt': 'Paste it into a chat or a project’s knowledge when the agent cannot reach this server.',
	'brand-rules.md': 'Paste it into the project’s CLAUDE.md or AGENTS.md, so every session follows the brand.',
	'cursor-rules.mdc': 'Save it as .cursor/rules/brand.mdc in the project.',
	'brand-skill.zip': 'Unzip it into .claude/skills/ in the project (or ~/.claude/skills/ for every project), or upload it as a skill in claude.ai.'
};
