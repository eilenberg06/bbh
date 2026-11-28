// Per-run decisions a person (or the agent on their behalf) makes before export:
// names, exclusions, answers to the board's open questions. Saved beside brand.json.
import fs from "fs";
import path from "path";
import { z } from "zod";

export const CurationSchema = z.object({
  title: z.string().min(1).max(80).optional().describe("The design system's name as it should read (defaults to the captured brand name)."),
  tagline: z.string().max(140).optional().describe("One line in the brand's voice, shown under the name on the cover."),
  by: z.string().max(200).optional().describe("Who this is being made for/by — recorded as lastChange.by."),
  palette: z
    .enum(["declared", "all"])
    .optional()
    .describe("declared (default when guidelines were read): the guideline palette plus the site's structural colours. all: every captured colour."),
  include: z.array(z.string()).optional().describe("Entry ids to force into the system (e.g. an observed colour the guidelines omit)."),
  exclude: z.array(z.string()).optional().describe("Entry ids to leave out (drifting blacks, embed fonts, stray radii)."),
  rename: z.record(z.string(), z.string()).optional().describe("Entry id → token / style name."),
  usage: z.record(z.string(), z.string()).optional().describe("Entry id → usage note that replaces the generated one."),
  answers: z.record(z.string(), z.string()).optional().describe("Conflict id → the brand team's answer. Answered questions become Decisions in the README; unanswered ones stay as open questions."),
  rules: z.array(z.string()).optional().describe("Extra usage rules from the brand team, written into the README as-is."),
});
export type Curation = z.infer<typeof CurationSchema>;

const file = (runDir: string) => path.join(runDir, "curation.json");

export function readCuration(runDir: string): Curation {
  try {
    return CurationSchema.parse(JSON.parse(fs.readFileSync(file(runDir), "utf8")));
  } catch {
    return {};
  }
}

/** Merge a patch into the saved curation: maps merge by key, arrays union (exclude/include) or replace (rules). */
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
