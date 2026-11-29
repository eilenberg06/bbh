import { getContext, setContext } from 'svelte';

/**
 * Who is reading the kit: the public (a published brand, opened by anyone), one of the brand's
 * people, or our team. The kit's layout data says so (`viewer`); a page and the components inside
 * it ask here, so nothing meant for the team (the studio, the draft line, source files that are
 * not public, the MCP addresses) is shown to the public.
 */

export type Viewer = 'public' | 'member' | 'admin';

/**
 * The viewer named in a page's data. Data without the field counts as a member: it is what the kit
 * showed before there were public kits, and the server names the public explicitly.
 */
export function viewerOf(data: object): Viewer {
	const viewer = (data as { viewer?: unknown }).viewer;
	return viewer === 'public' || viewer === 'admin' ? viewer : 'member';
}

/** True for the brand's own people and our team: everyone but the public. */
export const isTeam = (viewer: Viewer) => viewer !== 'public';

/** The context key the layout sets; exported for tests that render a component as a given viewer. */
export const VIEWER_KEY = Symbol('kit viewer');

/** Called by the kit's layout, so every component below it can ask `team()`. */
export function provideViewer(viewer: () => Viewer): void {
	setContext(VIEWER_KEY, viewer);
}

/**
 * For a component: a function that says whether the reader is on the team. Outside the kit (the
 * studio, `/brand`) there is no one to hide anything from, so it says yes. Call it while the
 * component is set up; call what it returns wherever the answer is needed.
 */
export function useTeam(): () => boolean {
	const viewer = getContext<(() => Viewer) | undefined>(VIEWER_KEY);
	return () => isTeam(viewer?.() ?? 'member');
}
