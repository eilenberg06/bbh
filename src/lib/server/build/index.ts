import type { Tool } from '../tool.ts';

/**
 * The tools for building WITH a finished brand: reading its design system, components, assets and
 * rules, and checking work against it. They only read. They are offered on the main MCP endpoint
 * and, alone, on the build address (`/b/<slug>/mcp/<build key>/build`) for a coding agent that should see nothing else.
 *
 * Each tool is a file in `tools/` that exports `tools: Tool[]`; a file there is found by itself.
 */
const modules = import.meta.glob<{ tools?: Tool[] }>(['./tools/*.ts', '!./tools/*.test.ts'], { eager: true });

export const buildTools: Tool[] = Object.entries(modules)
	.sort(([a], [b]) => a.localeCompare(b))
	.flatMap(([, module]) => (module.tools ?? []).map((tool) => ({ ...tool, standalone: true as const })));
