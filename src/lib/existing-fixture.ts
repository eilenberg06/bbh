import { readFileSync, readdirSync } from 'node:fs';
import type { Source } from './intake.ts';

/**
 * For tests: where things are in `fixtures/existing`, the read sources of the made-up bakery. The
 * fixture is rebuilt from the real readers (`scripts/make-existing-fixture.mjs`), so the capture's
 * folder and the sources' ids change with every rebuild; tests find them here instead of naming them.
 */

export const EXISTING = 'fixtures/existing';

/** The folder of the website's capture. */
export const CAPTURE_DIR = `${EXISTING}/captures/${readdirSync(`${EXISTING}/captures`)[0]}`;

/** The capture's id (its folder's name). */
export const CAPTURE_ID = CAPTURE_DIR.split('/').pop()!;

export const existingSources = (): Source[] => JSON.parse(readFileSync(`${EXISTING}/sources.json`, 'utf8')) as Source[];

const byKind = (kind: Source['kind']) => {
	const source = existingSources().find((entry) => entry.kind === kind);
	if (!source) throw new Error(`The existing fixture has no ${kind} source.`);
	return source;
};

/** The ids of the website, the leaflet text and the uploaded logo. */
export const WEBSITE_ID = byKind('website').id;
export const TEXT_ID = byKind('text').id;
export const LOGO_ID = byKind('logo').id;

/** The uploaded logo file, as stored in its source's folder. */
export const LOGO_FILE = `${EXISTING}/sources/${LOGO_ID}/${byKind('logo').file!.path}`;
