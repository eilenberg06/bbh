import { currentBrand } from './brands/context.ts';
import { storeIn } from './root-store.ts';

/**
 * Where a brand and its logos are kept: plain files in the brand's own folder,
 * `<DATA_DIR>/brands/<id>/`. The folder is the one of the request being answered
 * (`brands/context.ts`); without a brand this throws, and it never falls back to the data folder
 * itself, so nothing of one brand can land beside the accounts or in another brand. What belongs
 * to no brand goes through `root-store.ts`.
 */

export const { read, write, remove, readJson, writeJson } = storeIn(() => currentBrand().dir);
