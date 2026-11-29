// Per-capture decisions a person (or the agent on their behalf) makes before the Claude Design
// export: names, exclusions, answers to the board's open questions. Saved beside brand.json.
import fs from "fs";
import path from "path";

export interface Curation {
  /** The design system's name as it should read (defaults to the captured brand name). */
  title?: string;
  /** One line in the brand's voice, under the name on the cover. */
  tagline?: string;
  /** Who it is made for or by, recorded as lastChange.by. */
  by?: string;
  /** declared (default with guidelines): the guideline palette plus the site's structural colours. all: every captured colour. */
  palette?: "declared" | "all";
  /** Entry ids to force in. */
  include?: string[];
  /** Entry ids to leave out. */
  exclude?: string[];
  /** Entry id → token or style name. */
  rename?: Record<string, string>;
  /** Entry id → usage note that replaces the generated one. */
  usage?: Record<string, string>;
  /** Conflict id → the brand team's answer. */
  answers?: Record<string, string>;
  /** Extra usage rules, written into the README as they are. */
  rules?: string[];
}

const str = (max: number) => ({ type: "string", maxLength: max });
const ids = { type: "array", items: { type: "string", maxLength: 40 }, maxItems: 200 };
const map = (max: number) => ({ type: "object", additionalProperties: str(max) });

/** JSON Schema of the curation fields, for the tool's input. All optional. */
export const CURATION_PROPERTIES = {
  title: { ...str(80), description: "The design system's name as it should read (defaults to the captured brand name)." },
  tagline: { ...str(140), description: "One line in the brand's voice, shown under the name on the cover." },
  by: { ...str(200), description: "Who this is made for or by; recorded as lastChange.by." },
  palette: {
    type: "string",
    enum: ["declared", "all"],
    description: "declared (default when guidelines were read): the guideline palette plus the site's structural colours. all: every captured colour.",
  },
  include: { ...ids, description: "Entry ids (from get_captured_brand) to force into the system, e.g. an observed colour the guidelines omit." },
  exclude: { ...ids, description: "Entry ids to leave out: drifting blacks, embed fonts, stray radii." },
  rename: { ...map(64), description: "Entry id → token or style name." },
  usage: { ...map(1000), description: "Entry id → usage note that replaces the generated one." },
  answers: {
    ...map(500),
    description: "Conflict id → the brand team's answer. Answered questions become Decisions in the README; unanswered ones stay open questions.",
  },
  rules: { type: "array", items: str(300), maxItems: 40, description: "Extra usage rules from the brand team, written into the README as they are." },
} as const;

const KEYS = Object.keys(CURATION_PROPERTIES) as (keyof Curation)[];

/** Keeps only the curation fields; throws on a wrong type so the caller hears about it. */
export function checkCuration(input: Record<string, unknown>): Curation {
  const out: Record<string, unknown> = {};
  const isStrings = (v: unknown) => Array.isArray(v) && v.every((x) => typeof x === "string");
  const isMap = (v: unknown) => !!v && typeof v === "object" && !Array.isArray(v) && Object.values(v).every((x) => typeof x === "string");
  for (const k of KEYS) {
    const v = input[k];
    if (v === undefined) continue;
    const ok =
      k === "include" || k === "exclude" || k === "rules"
        ? isStrings(v)
        : k === "rename" || k === "usage" || k === "answers"
          ? isMap(v)
          : k === "palette"
            ? v === "declared" || v === "all"
            : typeof v === "string";
    if (!ok) throw new Error(`"${k}" has the wrong type`);
    out[k] = v;
  }
  return out as Curation;
}

const file = (runDir: string) => path.join(runDir, "curation.json");

export function readCuration(runDir: string): Curation {
  try {
    return checkCuration(JSON.parse(fs.readFileSync(file(runDir), "utf8")));
  } catch {
    return {};
  }
}

/** Merge a patch into the saved curation: maps merge by key, include/exclude union, rules replace. */
export function updateCuration(runDir: string, patch: Curation): Curation {
  const cur = readCuration(runDir);
  const uniq = (a?: string[], b?: string[]) => (a || b ? [...new Set([...(a || []), ...(b || [])])] : undefined);
  const next: Curation = {
    ...cur,
    ...patch,
    include: uniq(cur.include, patch.include)?.filter((id) => !(patch.exclude || []).includes(id)),
    exclude: uniq(cur.exclude, patch.exclude)?.filter((id) => !(patch.include || []).includes(id)),
    rename: patch.rename || cur.rename ? { ...cur.rename, ...patch.rename } : undefined,
    usage: patch.usage || cur.usage ? { ...cur.usage, ...patch.usage } : undefined,
    answers: patch.answers || cur.answers ? { ...cur.answers, ...patch.answers } : undefined,
    rules: patch.rules ?? cur.rules,
  };
  fs.writeFileSync(file(runDir), JSON.stringify(next, null, 2));
  return next;
}
