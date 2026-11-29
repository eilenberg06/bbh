import { buildTools } from '#lib/server/build/index.ts';
import type { PageServerLoad } from './$types';

/**
 * What the Build with AI page needs beyond the kit's layout data: the build server's tools with
 * their own descriptions, and its skill's name and description from the skill's file. Read when the
 * page loads, so the page says what the server really offers, not a copy that drifts.
 *
 * Nothing here reads the server's key: a published kit is public.
 */

const skills = import.meta.glob<string>('/skills/building-on-brand/SKILL.md', { query: '?raw', import: 'default', eager: true });

/** `name` and `description` from the skill's frontmatter (one line each, as `skills/` requires). */
function skill(): { name: string; description: string } | null {
	const source = Object.values(skills)[0];
	const front = source?.match(/^---\r?\n([\s\S]*?)\r?\n---/)?.[1];
	if (!front) return null;
	const field = (key: string) => front.match(new RegExp(`^${key}:\\s*(.+)$`, 'm'))?.[1].trim();
	const name = field('name');
	const description = field('description');
	return name && description ? { name, description } : null;
}

export const load: PageServerLoad = () => ({
	tools: buildTools.map(({ name, description }) => ({ name, description })),
	skill: skill(),
	/** The prompt the build address (`/mcp/<build key>/build`) offers (registered in `build/mcp.ts`). */
	prompt: 'build-on-brand'
});
