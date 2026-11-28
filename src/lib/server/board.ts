import { describeError } from './claude.ts';
import { animate, drawReviewed, type Attempt } from './logo.ts';
import type { Action, Idea, Option, Screen } from './tools.ts';

/**
 * For MCP callers this module does what the page does for the voice agent: it remembers the ideas,
 * logos and animations, and does the slow work an action asks for. One board per server process,
 * kept in memory and shared by every MCP client; it is empty again after a restart.
 */

type Animation = Option & { svg?: string; approved: boolean };
type Logo = {
	n: number;
	name: string;
	subject: string;
	stylised: boolean;
	svg?: string;
	attempts?: Attempt[];
	animationIdeas: (Option & { pitch: string })[];
	animations: Animation[];
};

let ideas: Idea[] = [];
const logos: Logo[] = [];

/** A finished drawing or animation, under the name `file()` serves it by. */
export type Shown = { file: string; svg: string };

export type Done = { note: string; shown: Shown[]; failed?: boolean };

export const screen = (): Screen => ({
	count: logos.length,
	ready: logos.filter((logo) => logo.svg).map((logo) => logo.n),
	built: logos.flatMap((logo) => logo.animations.filter((a) => a.svg).map((a) => `${logo.n}${a.label}`))
});

const fileName = (logo: number, label?: string) =>
	label === undefined ? `logo-${logo}.svg` : `logo-${logo}-${encodeURIComponent(label)}.svg`;

/** The SVG stored under a name from `Shown.file`, already URL-decoded. */
export function file(name: string): string | undefined {
	const match = name.match(/^logo-(\d+)(?:-(.+))?\.svg$/);
	const logo = match && logos.find((l) => l.n === Number(match[1]));
	if (!logo) return undefined;
	return match[2] === undefined ? logo.svg : logo.animations.find((a) => a.label === match[2])?.svg;
}

/** Does what the action asks and waits for it. `tools.ts` has already checked that the logo exists. */
export async function perform(action: Action): Promise<Done> {
	if (action.type === 'ideas') {
		ideas = action.ideas;
		return { note: `Ideas 1 to ${ideas.length} noted.`, shown: [] };
	}
	if (action.type === 'draw') return draw(action);
	const logo = logos.find((l) => l.n === action.logo)!;
	if (action.type === 'animation_ideas') {
		logo.animationIdeas = action.ideas;
		const labels = action.ideas.map((idea) => idea.label).join(', ');
		return { note: `Options ${labels} for logo ${logo.n} noted.`, shown: [] };
	}
	if (action.type === 'animate') return build(logo, action.options);
	for (const a of logo.animations) a.approved = a.label === action.label;
	const final = logo.animations.find((a) => a.approved)!;
	return {
		note: `Option ${final.label} of logo ${logo.n} is marked as final.`,
		shown: [{ file: fileName(logo.n, final.label), svg: final.svg! }]
	};
}

/** F13 (or Claude, for a stylised mark) draws, Claude reviews and redraws if needed. */
async function draw({ logo: n, name, subject, stylised }: Extract<Action, { type: 'draw' }>): Promise<Done> {
	const logo: Logo = { n, name, subject, stylised, animationIdeas: [], animations: [] };
	logos.push(logo);
	try {
		const { svg, attempts, shown: index } = await drawReviewed(subject, name, stylised);
		logo.svg = svg;
		logo.attempts = attempts;
		const shown = attempts[index];
		const redraws = attempts.filter((a) => a.drawn).length - 1;
		const failed = attempts.find((a) => !a.drawn);
		return {
			note:
				`Logo ${n} is ready: ${shown.subject}.` +
				(redraws ? ` Redrawn ${redraws} time${redraws > 1 ? 's' : ''} after review.` : '') +
				(shown.clean ? '' : ` Review: ${shown.problems}.`) +
				(failed ? ` A redraw as "${failed.subject}" ${failed.problems}.` : ''),
			shown: [{ file: fileName(n), svg }]
		};
	} catch (e) {
		return { note: `Logo ${n} failed: ${describeError(e)}`, shown: [], failed: true };
	}
}

/**
 * Builds the chosen animation options at once. An option that is already built gets the motion as
 * a change on top of its current version; if that fails, the version there is stays.
 */
async function build(logo: Logo, options: Option[]): Promise<Done> {
	const jobs = options.map(async ({ label, motion }) => {
		let animation = logo.animations.find((a) => a.label === label);
		const previous = animation?.svg;
		if (animation) {
			animation.motion = previous ? `${animation.motion}; then: ${motion}` : motion;
			animation.approved = false;
		} else {
			animation = { label, motion, approved: false };
			logo.animations.push(animation);
		}
		try {
			animation.svg = await animate(logo.svg!, motion, previous);
			return { label, svg: animation.svg };
		} catch (e) {
			return { label, error: describeError(e) };
		}
	});
	const done = await Promise.all(jobs);
	const ready = done.filter((a) => a.svg);
	const failed = done.filter((a) => a.error).map((a) => `${a.label} failed (${a.error})`);
	return {
		note: [
			ready.length ? `Animation ${ready.map((a) => a.label).join(', ')} of logo ${logo.n} ready.` : '',
			...failed
		]
			.filter(Boolean)
			.join(' '),
		shown: ready.map((a) => ({ file: fileName(logo.n, a.label), svg: a.svg! })),
		failed: !ready.length
	};
}
