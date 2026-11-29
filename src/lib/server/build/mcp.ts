import {
	McpServer,
	createMcpHandler,
	fromJsonSchema,
	type CallToolResult,
	type JsonSchemaType
} from '@modelcontextprotocol/server';
import { SkillsExtension, memorySkillFiles, type SkillCatalog } from '@modelcontextprotocol/server/ext/skills';
import { describeError } from '../claude.ts';
import { plainValidator } from '../input.ts';
import { loadDraft } from '../draft.ts';
import { currentBrand } from '../brands/context.ts';
import { brandUrl } from '../links.ts';
import { placeOf, secretNote, servingLine, type Place } from '../method.ts';
import { object, withMaterialNote, type Tool } from '../tool.ts';
import { buildTools } from './index.ts';

/**
 * The MCP server a coding agent connects to when it builds WITH one brand,
 * `/b/<slug>/mcp/<key>/build` (the build key, or the edit key): only the build tools, its own
 * instructions, the prompt `build-on-brand` and the skill `building-on-brand`. Nothing here
 * changes the brand. Like the main endpoint, it runs inside the brand the key named and says which.
 */

const SKILL = 'building-on-brand';

/** The skill's files, bundled like the method's (`method.ts`), but only this one skill. */
const files = import.meta.glob<string>('/skills/building-on-brand/**/*.md', { query: '?raw', import: 'default', eager: true });

/** The skill's text without its frontmatter: the prompt's message for clients without skills. */
const skillText = (Object.entries(files).find(([file]) => file.endsWith('/SKILL.md'))?.[1] ?? '').replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, '').trim();

let catalog: Promise<SkillCatalog> | undefined;

function loadCatalog(): Promise<SkillCatalog> {
	const record = Object.fromEntries(Object.entries(files).map(([file, source]) => [file.replace(/^\/skills\//, ''), source]));
	return SkillsExtension.load(memorySkillFiles(record), {
		onWarning: ({ path, message }) => console.warn(`[skills] ${path}: ${message}`)
	});
}

const has = (name: string) => buildTools.some((tool) => tool.name === name);

/**
 * Sent to the client when it connects. Built per request: it names the brand and whether it is
 * still a draft, and mentions the checks only when another package has put them on this server.
 */
export async function instructions(place: Place): Promise<string> {
	const { origin } = currentBrand();
	const draft = await loadDraft().catch(() => undefined);
	const check = has('check_on_brand');
	const copy = has('check_copy');
	const brand = draft
		? `This server holds the design system of ${draft.name}${draft.published ? '' : ', still a DRAFT (not published: values may change; tell the person)'}.`
		: `This server has no brand yet: say so to the person, and do not make up brand colours, fonts or a logo. A brand is made at ${brandUrl(origin, '/start')}.`;
	return [
		servingLine(place),
		brand,
		'Use it to build interfaces, pages and documents that are on brand. It only reads; it changes nothing.',
		'1. Call get_design_system first, once per task, and keep its answer: install the theme as it says.',
		'2. Use the colour roles, type, radius and motion of the theme (bg-primary, text-muted-foreground, font-heading, rounded-lg); never write colours, fonts, radii, shadows or durations of your own.',
		'3. Before building a section yourself, look for a ready one with list_components and get_component.',
		'4. Logos and pictures come from list_assets and get_asset; never draw or recolour a logo.',
		'5. Before writing any text a person reads, call get_voice and write in that voice; no lorem ipsum.',
		...(check || copy
			? [`6. Before you finish, check your work${check ? ' with check_on_brand (code)' : ''}${check && copy ? ' and' : ''}${copy ? ' with check_copy (copy)' : ''}, and fix what it reports.`]
			: []),
		`The prompt "build-on-brand" and the skill "${SKILL}" say the same at more length.`,
		secretNote(place)
	].join(' ');
}

const text = (value: string) => ({ type: 'text' as const, text: value });

async function call(tool: Tool, input: unknown, origin: string): Promise<CallToolResult> {
	try {
		const reply = await tool.run!(input, { origin });
		return { content: [text(withMaterialNote(tool.name, reply.text))], isError: reply.isError };
	} catch (e) {
		return { content: [text(describeError(e))], isError: true };
	}
}

export const buildHandler = createMcpHandler(async ({ requestInfo }) => {
	const { origin } = currentBrand();
	const place = await placeOf(requestInfo?.url ?? brandUrl(origin, '/mcp'), 'build');
	const serving = servingLine(place);
	const server = new McpServer(
		{ name: `bbh-brand-build: ${place.name}`, title: `${place.name}: building on brand`, version: '0.2.0' },
		{ instructions: await instructions(place) }
	);

	// The extension is experimental; if it fails, the prompt and the instructions still carry the method.
	try {
		(await (catalog ??= loadCatalog())).attach(server);
	} catch (e) {
		console.error('[skills] not served on the build endpoint:', e);
	}

	server.registerPrompt(
		'build-on-brand',
		{
			title: 'Build on brand',
			description: "Start here when you build with this brand: how to use its design system, components, assets and voice so what you make is on brand.",
			argsSchema: fromJsonSchema(
				object({ task: { type: 'string', description: 'What to build, in a sentence (optional).' } }, ['task']) as JsonSchemaType,
				plainValidator
			)
		},
		(args) => {
			const task = (args as { task?: string } | undefined)?.task?.trim();
			return {
				messages: [{ role: 'user', content: text(`${serving}\n\n${task ? `${skillText}\n\n## The task\n${task}` : skillText}`) }]
			};
		}
	);

	for (const tool of buildTools)
		if (tool.run)
			server.registerTool(
				tool.name,
				{
					description: tool.mcp ? `${tool.description} ${tool.mcp}` : tool.description,
					inputSchema: fromJsonSchema(tool.input_schema as JsonSchemaType, plainValidator),
					annotations: { readOnlyHint: true, openWorldHint: false }
				},
				(input) => call(tool, input, origin)
			);
	return server;
});
