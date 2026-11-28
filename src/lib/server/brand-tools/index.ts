import type { Tool } from '../tool.ts';
import { colorsTools } from './colors.ts';
import { exportTools } from './export.ts';
import { stepsTools } from './steps.ts';
import { strategyTools } from './strategy.ts';

/** The tools that build a brand for a fresh idea. All of them do their own work, so MCP only. */
export const brandTools: Tool[] = [...strategyTools, ...stepsTools, ...colorsTools, ...exportTools];
