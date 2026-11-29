import fs from 'node:fs';
import path from 'node:path';
import type { Brand } from '#lib/brand-json.ts';
import {
	AREAS,
	CONFIDENT,
	STEPS,
	missingStrategy,
	type DecisionArea,
	type Draft,
	type Label,
	type Option,
	type OptionStep,
	type Origin,
	type StepValue,
	type Strategy,
	type Value
} from '#lib/brand.ts';
import type { Extract, Source } from '#lib/intake.ts';
import { file, importLogo } from '../board.ts';
import { runDir } from '../capture/runs.ts';
import { describeError } from '../claude.ts';
import { loadDraft, newDraft, saveDraft, updateDraft } from '../draft.ts';
import { listSources } from '../intake/sources.ts';
import { maybeBrand } from '../brands/context.ts';
import { Skipped } from './skipped.ts';
import { buildCorpus } from './words/corpus.ts';
import { languageOf } from './words/language.ts';

export { Skipped };

/**
 * Adopting a brand from its own material. Reading the sources gives measurements (`Extract`, and
 * for a website the captured `brand.json`); adopting turns them into the decisions a brand is made
 * of here: strategy, values, the seven option steps and the logo, in the same shape a brand built
 * from a fresh idea has. What the material answers clearly becomes a decision. What it answers
 * unclearly becomes options on the table (the reading as A, alternatives as B and C). What it does
 * not answer stays open, and the audit lists it.
 *
 * Each area has an adopter in `adopters/`; a file there that exports `adopter` (or `adopters`) is
 * found by itself.
 */

/** Everything that has been read, for an adopter to draw on. */
export type Evidence = {
	draft: Draft;
	/** The sources that were read, in the order they were added. */
	sources: Source[];
	extracts: { source: Source; extract: Extract }[];
	/** The capture of the brand's website, if one finished: its `brand.json` and the folder its files are in. */
	captured?: { brand: Brand; source: Source; captureId: string; dir: string };
};

/** What the material says about one option step. */
export type Reading<S extends OptionStep = OptionStep> = {
	area: S;
	/** The reading, as the value the step stores. */
	value: StepValue[S];
	/** A short name for it: "As on telli.com". */
	title: string;
	/** What was seen that led to it, for the person. */
	reason: string;
	origin: Origin;
	/**
	 * Other ways to read the material, or repairs of what is wrong with the reading (a font that is
	 * not licensed for the web, a colour that fails contrast). Nothing is decided only when one of
	 * them is a real choice (`decides` below): another reading of the brand's own material, which
	 * carries its own `origin` (the captured colours with only the contrast repaired; the option
	 * keeps it, so picking it records `from: 'captured'`), or one marked `real` (a repair the
	 * reading needs, a second rhythm the site has). Then the reading and the alternatives go on the
	 * table as A, B, C and the person picks. Presets beside a reading are no such choice: the
	 * reading is decided at its confidence, and below `CONFIDENT` the review asks to confirm it.
	 */
	alternatives?: { title: string; reason: string; value: StepValue[S]; origin?: Origin; real?: boolean }[];
	/**
	 * Decided although the confidence is low, because leaving it open hides something the brand
	 * has: its own pictures, measured without a model, show only once imagery is decided. The audit
	 * still asks the person to confirm it (its confidence says so).
	 */
	settle?: boolean;
};

export type StrategyReading = { area: 'strategy'; strategy: Partial<Strategy>; origin: Origin };

/** Values the material states (`approved`, for example on a guideline page), or candidates read between the lines. */
export type ValuesReading = { area: 'values'; values: Value[]; approved: boolean; origin: Origin };

/**
 * The brand's logo as checked SVG (`checkedSvg`). A raster logo is adopted too, as a PNG inside an
 * SVG (`checkedSvg` with `rasters`, marked `data-raster="true"`); the audit then asks for a vector
 * original without blocking.
 */
export type LogoReading = { area: 'logo'; svg: string; description: string; origin: Origin };

export type AnyReading = Reading | StrategyReading | ValuesReading | LogoReading;

export type Adopter = {
	area: DecisionArea;
	/**
	 * Reads the area from the evidence. `undefined` if the material says nothing about it. May call
	 * a model; may take a while. Throws `Skipped` (`skipped.ts`) when it cannot run because no model is there.
	 */
	read(evidence: Evidence): Promise<AnyReading | undefined>;
};

const modules = import.meta.glob<{ adopter?: Adopter; adopters?: Adopter[] }>(['./adopters/*.ts', '!./adopters/*.test.ts'], { eager: true });

const adopters: Adopter[] = Object.entries(modules)
	.sort(([a], [b]) => a.localeCompare(b))
	.flatMap(([, module]) => [...(module.adopter ? [module.adopter] : []), ...(module.adopters ?? [])]);

/** Collects what has been read so far. */
export async function gather(draft: Draft): Promise<Evidence> {
	const sources = (await listSources()).filter((source) => source.status === 'read');
	const extracts = sources.flatMap((source) => (source.extract ? [{ source, extract: source.extract }] : []));
	let captured: Evidence['captured'];
	for (const source of sources) {
		if (source.kind !== 'website' || !source.captureId) continue;
		const dir = runDir(source.captureId);
		const file = path.join(dir, 'brand.json');
		if (!fs.existsSync(file)) continue;
		captured = { brand: JSON.parse(fs.readFileSync(file, 'utf8')) as Brand, source, captureId: source.captureId, dir };
		break;
	}
	return { draft, sources, extracts, captured };
}

const isDecided = (draft: Draft, area: DecisionArea) =>
	area === 'strategy' ? missingStrategy(draft).length === 0 : draft.chosen[area] !== undefined;

export type AdoptLine = {
	area: DecisionArea;
	outcome: 'adopted' | 'options' | 'candidates' | 'kept' | 'nothing' | 'skipped' | 'failed';
	text: string;
};

const LABELS: Label[] = ['A', 'B', 'C'];

/** How long one adopter may read. Model calls end at 300 s on their own; nothing else may hang adoption. */
export const ADOPTER_LIMIT_MS = 5 * 60_000;

const AREA_WORDS: Record<DecisionArea, string> = {
	strategy: 'the strategy',
	values: 'the values',
	fonts: 'the typefaces',
	colors: 'the colours',
	roundness: 'the roundness',
	surface: 'the surface',
	motion: 'the motion',
	voice: 'the voice',
	imagery: 'the imagery',
	logo: 'the logo'
};

/** An adopter that passed its time limit; its message is the sentence for the person. */
export class TooLong extends Error {}

/**
 * Runs one adopter against the time limit. Past it, the reading is given up (whatever it still does
 * comes to nothing) and adoption goes on with the others, so `adopt_brand` never waits without end.
 */
export async function readWithin(adopter: Adopter, evidence: Evidence, limit = ADOPTER_LIMIT_MS): Promise<AnyReading | undefined> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	const late = new Promise<never>((_, reject) => {
		timer = setTimeout(
			() => reject(new TooLong(`reading ${AREA_WORDS[adopter.area]} took too long and was given up; read it again (adopt_brand with redo ["${adopter.area}"])`)),
			limit
		);
	});
	try {
		return await Promise.race([adopter.read(evidence), late]);
	} finally {
		clearTimeout(timer);
	}
}

/**
 * Whether a reading of an option step is decided at once: when there is nothing else to choose
 * from. Options go on the table only when there are at least two real ones: another reading of the
 * brand's own material (it carries an `origin`) or a repair the reading needs to work (`real`).
 * Presets and palettes computed for a new brand are no choice for a brand that has its own. A lone reading, however
 * unsure, is decided at its confidence, and the review asks the person to confirm it when that is low.
 */
export const decides = (reading: Pick<Reading, 'alternatives'>) =>
	!reading.alternatives?.some((alternative) => alternative.real || alternative.origin !== undefined);

/** Writes one reading into the brand. Returns what happened, for the report. */
async function apply(draft: Draft, reading: AnyReading): Promise<AdoptLine> {
	const origins = (draft.origins = { ...draft.origins });
	switch (reading.area) {
		case 'strategy': {
			// Only sections that are still empty: what the person already said stands.
			const filled: string[] = [];
			for (const [field, value] of Object.entries(reading.strategy)) {
				const now = draft.strategy[field as keyof Strategy];
				if ((now === undefined || now.length === 0) && value !== undefined && value.length) {
					(draft.strategy as Record<string, unknown>)[field] = value;
					filled.push(field);
				}
			}
			if (!filled.length) return { area: 'strategy', outcome: 'nothing', text: 'nothing new for the strategy' };
			origins.strategy = reading.origin;
			const open = missingStrategy(draft);
			return {
				area: 'strategy',
				outcome: 'adopted',
				text: `filled ${filled.join(', ')}${open.length ? `; still missing: ${open.join(', ')}` : ''}`
			};
		}
		case 'values': {
			const names = reading.values.map((entry) => entry.value).join(', ');
			if (reading.approved && reading.origin.confidence >= CONFIDENT) {
				draft.chosen.values = reading.values;
				draft.candidates = [];
				origins.values = reading.origin;
				return { area: 'values', outcome: 'adopted', text: `the brand states its values: ${names}` };
			}
			draft.candidates = reading.values;
			return { area: 'values', outcome: 'candidates', text: `candidates read from the material, for the person to approve: ${names}` };
		}
		case 'logo': {
			// Read again (redo, or a second adopt): the same drawing stays the logo it already is, not one more on the board.
			const same = draft.chosen.logo !== undefined && (await file(`logo-${draft.chosen.logo}.svg`)) === reading.svg;
			const n = same ? draft.chosen.logo! : await importLogo(reading.svg, draft.name, reading.description);
			draft.chosen.logo = n;
			origins.logo = reading.origin;
			return { area: 'logo', outcome: 'adopted', text: `the brand's own logo is logo ${n}: ${reading.description}` };
		}
		default: {
			const step = reading.area;
			const sure = decides(reading);
			if (sure) {
				(draft.chosen as Record<string, unknown>)[step] = reading.value;
				draft.reasons = { ...draft.reasons, [step]: { title: reading.title, reason: reading.reason } };
				origins[step] = reading.origin;
				delete draft.options[step];
				return { area: step, outcome: 'adopted', text: `${reading.title}: ${reading.reason}` };
			}
			const options = [
				{ title: reading.title, reason: reading.reason, value: reading.value, origin: reading.origin },
				...(reading.alternatives ?? []).slice(0, 2)
			].map((option, i) => ({ label: LABELS[i], ...option }));
			(draft.options as Record<string, unknown>)[step] = options as Option[];
			return {
				area: step,
				outcome: 'options',
				text: `not clear enough to decide; on the table: ${options.map((option) => `${option.label} ${option.title}`).join(', ')}`
			};
		}
	}
}

/**
 * Reads every area that is not decided yet from the sources and writes the result into the brand.
 * Decisions that exist are never overwritten unless their area is named in `redo`. Without a brand
 * one is started from what the sources say about the name (`name` wins if given).
 */
export async function adoptBrand(
	options: { name?: string; redo?: DecisionArea[] } = {}
): Promise<{ draft: Draft; lines: AdoptLine[]; pending: string[] }> {
	let draft = await loadDraft();
	if (!draft) {
		const sources = await listSources();
		const facts = sources.map((source) => source.extract?.facts).filter(Boolean);
		// The name the person typed at /new is their own; a folder adopted without one carries only its slug.
		const brand = maybeBrand()?.brand;
		const typed = brand?.name?.trim() && brand.name.trim() !== brand.slug ? brand.name.trim() : undefined;
		const name = options.name?.trim() || typed || facts.find((fact) => fact?.name)?.name || sources[0]?.name;
		if (!name) throw new Error('There is nothing to adopt yet: add a source first (add_source), or start from an idea with start_brand.');
		const idea = facts.find((fact) => fact?.description)?.description ?? facts.find((fact) => fact?.tagline)?.tagline ?? '';
		draft = newDraft(name, idea, `Adopted from: ${sources.map((source) => source.name).join(', ')}.`, 'existing');
		await saveDraft(draft);
	}
	const evidence = await gather(draft);
	if (!evidence.sources.length)
		throw new Error('No source has been read yet. Add one with add_source, or wait until the ones that are being read are done (list_sources).');
	// Sources still being read are not in the evidence: say so, so nobody takes this for the whole reading.
	const pending = (await listSources()).filter((source) => source.status === 'queued' || source.status === 'reading').map((source) => source.name);

	// The slow part, outside the lock: every adopter reads on its own.
	// Named areas only, when some are named: reading roundness again must not also send the words
	// of the material to the model for strategy and voice. Otherwise every area not decided yet.
	const redo = new Set(options.redo ?? []);
	const due = redo.size ? AREAS.filter((area) => redo.has(area)) : AREAS.filter((area) => !isDecided(draft!, area));
	const lines: AdoptLine[] = AREAS.filter((area) => !due.includes(area)).map((area) => ({
		area,
		outcome: 'kept' as const,
		text: isDecided(draft!, area) ? 'already decided, left as it is' : 'not read this time (only the areas named in redo were)'
	}));
	const readings = await Promise.all(
		due.map(async (area) => {
			const adopter = adopters.find((entry) => entry.area === area);
			if (!adopter) return { area, reading: undefined };
			try {
				return { area, reading: await readWithin(adopter, evidence) };
			} catch (e) {
				if (e instanceof Skipped) return { area, skipped: e.message };
				if (e instanceof TooLong) return { area, error: e.message, plain: true };
				return { area, error: describeError(e) };
			}
		})
	);

	// The language of the brand's own words, which pages declare and the words adoption writes in.
	const language = languageOf(buildCorpus(evidence).verifiable);
	const result = await updateDraft(async (current) => {
		current.path ??= 'existing';
		current.language ??= language;
		for (const { area, reading, error, skipped, plain } of readings) {
			if (skipped) lines.push({ area, outcome: 'skipped', text: `not read: ${skipped}` });
			else if (error) lines.push({ area, outcome: 'failed', text: plain ? error : `could not be read: ${error}` });
			else if (!reading) lines.push({ area, outcome: 'nothing', text: 'the material says nothing about it' });
			// Someone decided it while the adopters were reading: their decision stands.
			else if (!redo.has(area) && isDecided(current, area) && area !== 'strategy')
				lines.push({ area, outcome: 'kept', text: 'decided in the meantime, left as it is' });
			else lines.push(await apply(current, reading));
		}
		return current;
	});
	const order = (line: AdoptLine) => AREAS.indexOf(line.area);
	return { draft: result, lines: lines.sort((a, b) => order(a) - order(b)), pending };
}

export const OPTION_STEPS = STEPS.filter((step): step is OptionStep => step !== 'values');
