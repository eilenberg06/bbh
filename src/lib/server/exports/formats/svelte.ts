import { exportersOf } from '../frameworks/exporters.ts';
import { SVELTE } from '../frameworks/svelte.ts';

/**
 * Svelte components of the brand: a shadcn-svelte registry under `svelte/` (`registry.json` and
 * one item per file, each installable with `npx shadcn-svelte@latest add <address>`), and
 * `svelte.zip`, the same components as plain files with the theme as CSS. The items are the
 * React registry's under the same names (see `frameworks/registry.ts`).
 */

export const exporters = exportersOf(SVELTE);
