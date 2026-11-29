import type { Tool } from '../tool.ts';

/**
 * Further tools of the brand work that belong to no other list. Each is a file in `tools/` that
 * exports `tools: Tool[]`; a file there is found by itself and offered over MCP and in the studio.
 * Set `standalone: true` on a tool whose reply names its own next step.
 */
const modules = import.meta.glob<{ tools?: Tool[] }>(['./tools/*.ts', '!./tools/*.test.ts'], { eager: true });

export const extraTools: Tool[] = Object.entries(modules)
	.sort(([a], [b]) => a.localeCompare(b))
	.flatMap(([, module]) => module.tools ?? []);
