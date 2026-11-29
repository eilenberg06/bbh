import { exportersOf } from '../frameworks/exporters.ts';
import { VUE } from '../frameworks/vue.ts';

/**
 * Vue components of the brand: a shadcn-vue registry under `vue/` (`registry.json` and one item
 * per file, each installable with `npx shadcn-vue@latest add <address>`), and `vue.zip`, the same
 * components as plain files with the theme as CSS. The items are the React registry's under the
 * same names (see `frameworks/registry.ts`).
 */

export const exporters = exportersOf(VUE);
