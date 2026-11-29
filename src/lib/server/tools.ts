import { adoptTools } from './adopt/tools.ts';
import { auditTools } from './audit/tools.ts';
import { brandTools } from './brand-tools/index.ts';
import { buildTools } from './build/index.ts';
import { captureTools } from './capture/tools.ts';
import { extraTools } from './extra/index.ts';
import { intakeTools } from './intake/tools.ts';
import { object, type Outcome, type Tool } from './tool.ts';

export type { Outcome, Tool };

/**
 * The design functions, defined once. The voice agent (`brain.ts`) and the MCP server (`mcp.ts`)
 * both read this list. The logo tools below only check a call and say what to do, so both get
 * them; the brand tools do their own work and are offered over MCP only (see `tool.ts`).
 */

const SUBJECT =
	"The mark, for a vector drawing model that can only draw real things: ONE concrete object or animal with its colour and pose or view, in a few words. Examples: 'a red fox, sitting, side view', 'a white coffee cup on a saucer, front view'. No abstract concepts, no text, never the word 'logo'.";

const STYLISED =
	'True for a flat geometric mark drawn by a designer (Claude); false for a drawing of the real thing (F13). Keep the value of the idea being drawn.';

const LOGO = { type: 'integer', description: 'Number of the logo on screen.' };
const LABEL = { type: 'string', description: 'Option letter: A, B, C, then D and on for their own ideas.' };
const MOTION =
	"The motion in a few words, e.g. 'steam rises from the cup'. Subtle suits a logo.";

export type Idea = { subject: string; pitch: string; stylised: boolean };
export type Option = { label: string; motion: string };
export type Action =
	| { type: 'ideas'; ideas: Idea[] }
	| { type: 'draw'; logo: number; name: string; subject: string; stylised: boolean }
	| { type: 'animation_ideas'; logo: number; ideas: (Option & { pitch: string })[] }
	| { type: 'animate'; logo: number; options: Option[] }
	| { type: 'approve'; logo: number; label: string };

/** What exists so far: how many logos, which are drawn, which animation options are built ("1B"). */
export type Screen = { count: number; ready: number[]; built: string[] };

const missing = (logo: number, screen: Screen): Outcome | undefined =>
	screen.ready.includes(logo) ? undefined : { text: `Logo ${logo} is not on screen yet.`, isError: true };

const labels = (options: Option[]) => options.map((option) => option.label).join(', ');

const logoTools: Tool[] = [
	{
		name: 'show_ideas',
		description:
			'Show logo ideas on screen as a numbered list, replacing any earlier ideas. Nothing is drawn yet.',
		input_schema: object({
			ideas: {
				type: 'array',
				description: 'Three clearly different ideas, exactly one of them stylised.',
				items: object({
					subject: { type: 'string', description: SUBJECT },
					pitch: { type: 'string', description: 'Why it fits the company, under ten words.' },
					stylised: { type: 'boolean', description: STYLISED }
				})
			}
		}),
		apply: ({ ideas }) => ({
			text: `Shown on screen as ideas 1 to ${ideas.length}.`,
			action: { type: 'ideas', ideas }
		})
	},
	{
		name: 'draw_logo',
		description: 'Draw an approved idea.',
		agent:
			'Returns at once; a reviewer checks the drawing and redraws it if needed, and a [screen] message says when it is ready.',
		mcp: 'A reviewer checks the drawing and redraws it if needed. Returns the finished logo and its number.',
		input_schema: object({
			name: { type: 'string', description: 'Company name exactly as it should be written.' },
			subject: { type: 'string', description: SUBJECT },
			stylised: { type: 'boolean', description: STYLISED }
		}),
		apply({ name, subject, stylised }, screen) {
			const logo = ++screen.count;
			return {
				text: `Drawing started as logo ${logo}.`,
				action: { type: 'draw', logo, name, subject, stylised }
			};
		}
	},
	{
		name: 'show_animation_ideas',
		description:
			'Show animation options for a logo on screen, labelled by letter, replacing earlier options for that logo. Nothing is built yet.',
		input_schema: object({
			logo: LOGO,
			ideas: {
				type: 'array',
				description: 'Three clearly different motions, A to C.',
				items: object({
					label: LABEL,
					motion: { type: 'string', description: MOTION },
					pitch: { type: 'string', description: 'Why it suits the logo, under ten words.' }
				})
			}
		}),
		apply: ({ logo, ideas }, screen) =>
			missing(logo, screen) ?? {
				text: `Shown on screen as options ${labels(ideas)} for logo ${logo}.`,
				action: { type: 'animation_ideas', logo, ideas }
			}
	},
	{
		name: 'animate_logo',
		description:
			'Build the chosen animation options of a logo, all at once. For a letter that is already built, motion is a change applied on top of that version.',
		agent: 'Returns at once; a [screen] message says when they are ready.',
		mcp: 'Returns the finished animations.',
		input_schema: object({
			logo: LOGO,
			options: {
				type: 'array',
				description: 'Only the options the person chose.',
				items: object({
					label: LABEL,
					motion: { type: 'string', description: `${MOTION} For an option that is already built: the change to make.` }
				})
			}
		}),
		apply: ({ logo, options }, screen) =>
			missing(logo, screen) ?? {
				text: `Building ${labels(options)} for logo ${logo}.`,
				action: { type: 'animate', logo, options }
			}
	},
	{
		name: 'approve_animation',
		description: 'Mark the animation option the person picked as final.',
		input_schema: object({ logo: LOGO, label: LABEL }),
		apply({ logo, label }, screen) {
			const absent = missing(logo, screen);
			if (absent) return absent;
			if (!screen.built.includes(`${logo}${label}`))
				return { text: `Option ${label} of logo ${logo} is not built yet.`, isError: true };
			return {
				text: `Option ${label} of logo ${logo} is marked as final.`,
				action: { type: 'approve', logo, label }
			};
		}
	}
];

/**
 * Every tool. The logo tools come first and stay as they are (the voice agent's list must not
 * change); everything after them does its own work and is offered over MCP and in the studio.
 */
export const tools: Tool[] = [
	...logoTools,
	...brandTools,
	...intakeTools,
	...adoptTools,
	...auditTools,
	...extraTools,
	...captureTools,
	...buildTools
];

/** A tool's description for one of the two callers. */
export const describe = (tool: Tool, caller: 'agent' | 'mcp') =>
	[tool.description, tool[caller]].filter(Boolean).join(' ');
