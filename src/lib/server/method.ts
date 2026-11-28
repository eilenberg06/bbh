import { fromJsonSchema, type JsonSchemaType, type McpServer } from '@modelcontextprotocol/server';
import { SkillsExtension, memorySkillFiles, type SkillCatalog } from '@modelcontextprotocol/server/ext/skills';
import { object } from './tool.ts';

/**
 * The method that guides the calling model: the master prompt and the skills. Attached to every
 * MCP server object `mcp.ts` builds.
 *
 * The texts are the `SKILL.md` files under `skills/` at the repo root. Each reaches the model up
 * to three ways, because it is not known which of them a given client supports: as a skill (the
 * SDK's skills extension, experimental), through the tool `get_guide`, and, for the entry point,
 * as the prompt `fresh-brand`.
 */

/**
 * Every file under `skills/`, as text. Vite puts them into the server bundle, so the build does
 * not look for the folder when it runs, and in dev an edited skill is served on the next request.
 */
const files = import.meta.glob<string>('/skills/**/*.md', { query: '?raw', import: 'default', eager: true });

/** The entry point: a skill like the others, and also the text of the prompt. */
const START = 'fresh-brand';

type Guide = { description: string; text: string };

/** The skills by name, without their frontmatter. */
const guides = new Map<string, Guide>();
for (const [file, source] of Object.entries(files)) {
	const name = file.match(/^\/skills\/([^/]+)\/SKILL\.md$/)?.[1];
	const parts = source.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/);
	if (!name || !parts) continue;
	guides.set(name, {
		description: parts[1].match(/^description:\s*(.+)$/m)?.[1].trim() ?? '',
		text: parts[2].trim()
	});
}

/** The order the guides are needed in. A skill that is not listed here comes last. */
const ORDER = [
	START,
	'brand-strategy',
	'brand-fonts',
	'brand-colors',
	'brand-form',
	'brand-voice-imagery',
	'brand-logo',
	'brand-presenting'
];
const rank = (name: string) => (ORDER.indexOf(name) + 1 || ORDER.length + 1);
const names = [...guides.keys()].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));

/** Which guide covers which step, so a caller can ask with the word a "Next:" line used. */
const BY_STEP: Record<string, string> = {
	start: 'brand-strategy',
	strategy: 'brand-strategy',
	values: 'brand-strategy',
	fonts: 'brand-fonts',
	colors: 'brand-colors',
	colours: 'brand-colors',
	roundness: 'brand-form',
	surface: 'brand-form',
	motion: 'brand-form',
	voice: 'brand-voice-imagery',
	imagery: 'brand-voice-imagery',
	logo: 'brand-logo',
	preview: 'brand-presenting',
	export: 'brand-presenting'
};

function find(name: string): Guide | undefined {
	const key = name.trim().toLowerCase();
	if (!key) return undefined;
	return guides.get(key) ?? guides.get(`brand-${key}`) ?? guides.get(BY_STEP[key] ?? '');
}

const listing = () => names.map((name) => `- ${name}: ${guides.get(name)!.description}`).join('\n');

/** Short instructions sent to every MCP client when it connects. */
export const INSTRUCTIONS = [
	'This server builds a brand and design system for a completely fresh idea, together with the person: strategy, values, fonts, colours, roundness, surface style, motion, tone of voice, imagery and logo, then a brand page with exports (shadcn/ui theme, fonts, brand.json, logo files).',
	'You do the thinking and propose three options at every step; the person decides; the server checks, stores, computes and renders. Talk to the person in their language.',
	`Start with the prompt "${START}". The method for each step is in this server's skills: ${names.join(', ')}.`,
	`If your client does not offer the prompt or the skills, call get_guide with the same name instead, first get_guide("${START}").`,
	'Every tool reply ends with a "Next:" line that names the following step.',
	'For an EXISTING company that already has clear branding, do not build from scratch: capture it instead with capture_brand (its website and, ideally, its brand-guideline site), review it with get_captured_brand, record decisions with curate_capture, and turn it into a Claude Design design system with export_claude_design. Those replies carry their own next steps.'
].join(' ');

let catalog: Promise<SkillCatalog> | undefined;

/** The skills as the SDK serves them, built once from the bundled files. */
function loadCatalog(): Promise<SkillCatalog> {
	const record = Object.fromEntries(
		Object.entries(files).map(([file, source]) => [file.replace(/^\/skills\//, ''), source])
	);
	return SkillsExtension.load(memorySkillFiles(record), {
		onWarning: ({ path, message }) => console.warn(`[skills] ${path}: ${message}`)
	});
}

const text = (value: string) => ({ type: 'text' as const, text: value });

export async function attachMethod(server: McpServer): Promise<void> {
	// The extension is experimental. If it fails, the prompt and get_guide still carry the method.
	try {
		(await (catalog ??= loadCatalog())).attach(server);
	} catch (e) {
		console.error('[skills] not served:', e);
	}

	server.registerPrompt(
		START,
		{
			title: 'Brand for a fresh idea',
			description:
				'Start here: build a brand and design system for a new idea, step by step, from strategy and values to fonts, colours, form, voice, imagery and logo.'
		},
		() => ({ messages: [{ role: 'user', content: text(guides.get(START)?.text ?? '') }] })
	);

	server.registerTool(
		'get_guide',
		{
			description: `Read the method for a step of the brand work: what to do, in what order, what good looks like. The guides are the same texts as this server's skills; use this tool if your client has not loaded them. Read the guide before you start its step. Guides: ${names.join(', ')}. A step name (strategy, values, fonts, colors, roundness, surface, motion, voice, imagery, logo, export) is accepted too. Without a name, or with an unknown one, it returns the list.`,
			inputSchema: fromJsonSchema(
				object(
					{ name: { type: 'string', description: `Name of the guide, for example "${START}" or "brand-colors".` } },
					['name']
				) as JsonSchemaType
			)
		},
		(input) => {
			const name = (input as { name?: string }).name ?? '';
			const guide = find(name);
			// An unknown name is answered with the list, not an error: the caller is finding its way.
			const unknown = name.trim() ? `There is no guide "${name}". ` : '';
			return { content: [text(guide ? guide.text : `${unknown}The guides are:\n${listing()}`)] };
		}
	);
}
