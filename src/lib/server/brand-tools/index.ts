import type { Tool } from '../tool.ts';
import { colorsTools } from './colors.ts';
import { exportTools } from './export.ts';
import { facesTools } from './faces.ts';
import { answersTools } from './answers.ts';
import { acceptsOrigin, stepsTools } from './steps.ts';
import { strategyTools } from './strategy.ts';

/** The tools that build a brand for a fresh idea. All of them do their own work, so MCP only. */
export const brandTools: Tool[] = [...strategyTools, ...stepsTools, ...facesTools, ...answersTools, ...colorsTools, ...exportTools].map((tool) =>
	tool.name.startsWith('propose_') && tool.name !== 'propose_values' ? acceptsOrigin(tool) : tool
);
