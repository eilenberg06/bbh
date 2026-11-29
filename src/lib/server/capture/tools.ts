// The MCP tools for an EXISTING brand: capture its website and guidelines, review and curate
// the result, and export it as a Claude Design design system. They sit in the shared tool list
// next to the fresh-idea brand builder and the logo tools, on the same /mcp endpoint.
import fs from "fs";
import path from "path";
import { object, type Tool } from "../tool.ts";
import { createRun, readEvents, listRuns, runDir } from "./runs.ts";
import { runBrand } from "./run.ts";
import type { Brand, RunEvent } from "./types.ts";
import { CURATION_PROPERTIES, checkCuration, readCuration, updateCuration } from "../claude-design/curation.ts";
import { exportDesignSystem, readUploads, saveUploads, DESIGN_SYSTEM_TYPE_URL, type ExportResult } from "../claude-design/design-system.ts";
import { signedFileUrl } from "./files.ts";
import { currentBrand, perBrand } from "../brands/context.ts";
import { roomFor } from "./queue.ts";
import { brandUrl } from "../links.ts";

/** The captures running now, per brand: a run's id is only looked up in the brand it belongs to. */
const capturing = perBrand(() => new Map<string, Promise<void>>());
const running = {
  has: (id: string) => capturing().has(id),
  get: (id: string) => capturing().get(id),
};
const json = (o: unknown) => JSON.stringify(o, null, 2);

function loadBrand(id: string): { brand: Brand; dir: string } {
  const dir = runDir(id);
  const f = path.join(dir, "brand.json");
  if (!fs.existsSync(f)) {
    if (running.has(id)) throw new Error(`Capture ${id} is still running: call get_capture_status.`);
    throw new Error(`No finished capture ${id}. list_captures shows the finished ones.`);
  }
  return { brand: JSON.parse(fs.readFileSync(f, "utf8")) as Brand, dir };
}

function normalizeUrl(u: string): string {
  const s = /^https?:\/\//i.test(u.trim()) ? u.trim() : `https://${u.trim()}`;
  let url: URL;
  try {
    url = new URL(s);
  } catch {
    throw new Error(`“${u.trim().slice(0, 80)}” is not a web address.`);
  }
  if (!/^https?:$/.test(url.protocol)) throw new Error("Only web addresses (http or https) can be captured.");
  return url.href;
}

/** Start a capture in the background (shared with the /capture page). */
export function startCapture(url: string, guidelineUrl?: string): string {
  const input = { url: normalizeUrl(url), guidelineUrl: guidelineUrl?.trim() ? normalizeUrl(guidelineUrl) : undefined };
  const room = roomFor(currentBrand().brand.id);
  if (!room.ok) throw new Error(room.reason);
  const id = createRun(input);
  const mine = capturing();
  const p = runBrand(id, input).finally(() => mine.delete(id));
  mine.set(id, p);
  return id;
}

export const isRunning = (id: string) => running.has(id);

/** Resolves when the capture has ended, done or failed (at once if it is not running here). Never rejects. */
export const captureEnded = (id: string): Promise<void> => (running.get(id) ?? Promise.resolve()).catch(() => {});

/**
 * Where a capture stands, for readers outside the capture tools (the website source):
 * running; done (its brand.json is there); failed, with the reason it gave; or gone (no such
 * capture, or it stopped without a word because the server restarted mid-capture).
 */
export function captureState(id: string): { state: "running" | "done" | "failed" | "gone"; message?: string } {
  let dir: string;
  try {
    dir = runDir(id);
  } catch {
    return { state: "gone" };
  }
  if (running.has(id)) return { state: "running" };
  if (fs.existsSync(path.join(dir, "brand.json"))) return { state: "done" };
  if (!fs.existsSync(path.join(dir, "input.json"))) return { state: "gone" };
  const end = readEvents(id).events.findLast((e) => e.type === "error");
  return end?.type === "error" ? { state: "failed", message: end.message } : { state: "gone" };
}

function statusText(id: string): string {
  const { events } = readEvents(id);
  const steps = new Map<string, Extract<RunEvent, { type: "step" }>>();
  const findings: string[] = [];
  let end: RunEvent | undefined;
  for (const e of events) {
    if (e.type === "step") steps.set(e.id, e);
    else if (e.type === "finding") findings.push(e.text);
    else if (e.type === "done" || e.type === "error") end = e;
  }
  const lines = [...steps.values()].map((s) => `${s.status === "done" ? "✓" : s.status === "skipped" ? "–" : "→"} ${s.label}`);
  const state =
    end?.type === "done"
      ? `done in ${(end.durationMs / 1000).toFixed(1)}s`
      : end?.type === "error"
        ? `failed: ${end.message}`
        : running.has(id)
          ? "capturing"
          : fs.existsSync(path.join(runDir(id), "brand.json"))
            ? "done"
            : "not running (the server restarted mid-capture; start a new one)";
  return `Capture ${id}: ${state}\n\n${lines.join("\n")}${findings.length ? `\n\nLatest findings:\n${findings.slice(-8).map((f) => `  ${f}`).join("\n")}` : ""}`;
}

async function waitFor(id: string, seconds: number) {
  const p = running.get(id);
  if (!p || seconds <= 0) return;
  await Promise.race([p, new Promise((r) => setTimeout(r, seconds * 1000))]);
}

// ---------------------------------------------------------------- a captured brand, for the agent

function summarize(b: Brand, section: string): string {
  const pct = (n: number) => (n ? `${(n * 100).toFixed(n >= 0.1 ? 0 : 1)}%` : "—");
  const parts: string[] = [];
  const want = (s: string) => section === "all" || section === s;
  if (want("summary"))
    parts.push(
      `# ${b.meta.name}\nSite: ${b.meta.url}${b.meta.guidelineUrl ? `\nGuidelines: ${b.meta.guidelineUrl}` : "\nGuidelines: none read"}\nPages: ${b.meta.pages.length} (${b.meta.pages.filter((p) => p.kind === "guideline").length} guideline)\nAnalysis: ${b.meta.analysis.by}${b.meta.analysis.note ? ` (${b.meta.analysis.note})` : ""}\nCounts: ${b.colors.length} colours (${b.colors.filter((c) => c.source !== "observed").length} declared), ${b.typography.families.length} typefaces, ${b.typography.styles.length} text styles, ${b.shape.radii.length} radii, ${b.logos.length} logos, ${b.conflicts.length} open questions`,
    );
  if (want("colors"))
    parts.push(`## Colours (id · role · source · hex · name/group · share)\n${b.colors.map((c) => `${c.id} · ${c.role} · ${c.source} · ${c.value.hex} · ${c.value.name ? `${c.value.name}${c.value.group ? ` / ${c.value.group}` : ""}` : "—"} · ${pct(c.value.share)}`).join("\n")}`);
  if (want("typography"))
    parts.push(
      `## Typefaces\n${b.typography.families.map((f) => `${f.id} · ${f.value.family} · ${f.role} · ${f.source} · ${f.value.usage} · ${pct(f.value.share)} of text · ${f.value.files.length} font files`).join("\n")}\n\n## Text styles\n${b.typography.styles.map((s) => `${s.id} · ${s.role} · ${s.source} · ${s.value.family} ${s.value.size}px/${s.value.lineHeight ?? "–"} ${s.value.weight}${s.value.letterSpacing ? ` ${s.value.letterSpacing}em` : ""}`).join("\n")}`,
    );
  if (want("shape"))
    parts.push(
      `## Shape\nRadii: ${b.shape.radii.map((r) => `${r.id} ${r.value.px >= 9999 ? "pill" : r.value.px + "px"}`).join(", ")}\nSpacing (${b.shape.baseUnit ? `${b.shape.baseUnit}px grid` : "no grid"}): ${b.shape.spacing.map((s) => `${s.id} ${s.value.px}px`).join(", ")}\nShadows: ${b.shape.shadows.map((s) => `${s.id} ${s.value}`).join(" | ")}\nButtons: ${b.components.buttons.map((x) => `${x.id} “${x.value.text}” ${x.value.background ?? "outline"} / ${x.value.color}, radius ${x.value.radius >= 9999 ? "pill" : x.value.radius + "px"}`).join("; ")}${b.components.card ? `\nCard: ${b.components.card.id} ${b.components.card.value.background ?? "transparent"}, radius ${b.components.card.value.radius}px` : ""}`,
    );
  if (want("logos"))
    parts.push(
      `## Logos & assets\n${b.logos.map((l) => `${l.id} · ${l.role} · ${l.label || l.value.kind} · ${l.source}${l.value.svg ? " · SVG" : l.value.file ? " · raster" : ""}`).join("\n")}\nFavicon: ${b.assets.favicon ?? "—"}\nImages: ${b.assets.images.map((i) => `${i.id} ${i.value.width}×${i.value.height}${i.value.alt ? ` “${i.value.alt.slice(0, 40)}”` : ""}`).join(", ")}`,
    );
  if (want("voice"))
    parts.push(
      `## Voice\n${b.voice.length ? b.voice.map((v) => `- ${v.value.trait}: ${v.value.description}`).join("\n") : "(not described: no model read them)"}\n${b.imagery ? `Imagery: ${b.imagery.value.summary}` : ""}\nSignature moves: ${b.signatureMoves.map((m) => m.value.title).join(" · ")}\nHeadlines: ${b.copy.headlines.slice(0, 5).map((h) => `“${h.value}”`).join(", ")}${b.guidelineRules?.length ? `\nGuideline rules:\n${b.guidelineRules.map((r) => `- ${r.text}`).join("\n")}` : ""}`,
    );
  if (want("questions"))
    parts.push(`## Open questions (answer with curate_capture answers: {id: answer})\n${b.conflicts.map((c) => `${c.id} · [${c.topic}] ${c.question}`).join("\n") || "none"}`);
  return parts.join("\n\n");
}

// ---------------------------------------------------------------- export + publish plan

function runExport(id: string, existingIndexJson?: string): ExportResult {
  const { brand, dir } = loadBrand(id);
  const outDir = path.join(dir, "design-system");
  let existingIndex: Record<string, unknown> | null = null;
  const saved = path.join(outDir, "existing-index.json");
  if (existingIndexJson) {
    existingIndex = JSON.parse(existingIndexJson);
    if (!existingIndex || typeof existingIndex !== "object" || !("createdOnFiles" in existingIndex || "convertedFrom" in existingIndex))
      throw new Error("existingIndexJson has no createdOnFiles/convertedFrom marker, so it is not a design-system index; nothing written.");
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(saved, JSON.stringify(existingIndex, null, 2));
  } else if (fs.existsSync(saved)) existingIndex = JSON.parse(fs.readFileSync(saved, "utf8"));
  return exportDesignSystem({ brand, runDir: dir, outDir, curation: readCuration(dir), uploads: readUploads(outDir), existingIndex });
}

function publishPlan(r: ExportResult, id: string, origin: string, systemUrl?: string): string[] {
  const files: Record<string, string> = {};
  for (const f of r.files) if (f !== "project/design-system.json") files[f] = f;
  const pending = r.uploads.filter((u) => !u.blob);
  const all = [...r.files, ...r.uploads.map((u) => u.path)];
  const local = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(origin);
  const steps: string[] = [];
  let n = 1;
  // The files live on this server; the agent needs them in a folder of its own to publish them.
  steps.push(
    `${n++}. Put the ${all.length} exported files into one folder of yours, <dir> (inside your working directory or scratchpad), keeping their paths.${local ? ` This server runs on your machine: copy ${r.root} to <dir>, or download them:` : " Download them (the links expire in 24 hours):"}\n\n\`\`\`bash\nDIR=<dir>\n${all.map((f) => `mkdir -p "$DIR/${path.posix.dirname(f)}" && curl -sSf -o "$DIR/${f}" "${signedFileUrl(origin, id, `design-system/${f}`)}"`).join("\n")}\n\`\`\``,
  );
  if (!systemUrl)
    steps.push(`${n++}. Create the design system (once): Artifact publish ${json({ type_url: DESIGN_SYSTEM_TYPE_URL, title: r.title, auto_open: "after_first_write" })}. Keep the url it returns; never pass type_url again.`);
  if (pending.length)
    steps.push(
      `${n++}. Upload each asset to the system's asset store, one call per file: Artifact publish {url: <system url>, file_path: <dir>/<path>, asset: true}. Files:\n${pending.map((u) => `   - <dir>/${u.path}`).join("\n")}\n   Then call record_asset_uploads with each path and the /_blob/<id> it returned; that rewrites the index with the asset records (download the new project/design-system.json it links to).`,
    );
  steps.push(`${n++}. Publish the files in ONE call, the index last (as file_path): Artifact publish ${json({ url: systemUrl || "<system url>", root: "<dir>", file_path: "<dir>/project/design-system.json", files })}`);
  steps.push(`${n++}. Show the person the link, what came from the site and what from the guidelines, the warnings, and the open questions (the README lists them for later agents too).`);
  return steps;
}

// ---------------------------------------------------------------- the tools

const own = { standalone: true } as const;

export const captureTools: Tool[] = [
  {
    ...own,
    name: "capture_brand",
    description:
      "For an EXISTING company with clear branding (not a fresh idea): open its website, and ideally its brand-guideline site, in a real browser; measure colour, type, shape, motion, logos, imagery and copy; read the declared guidelines and compare the two. Starts a capture and waits up to waitSeconds for it (a capture takes about 30-90 s); returns its id and progress. Values from the guidelines win; where the site disagrees, the result holds open questions for the brand team.",
    input_schema: object(
      {
        url: { type: "string", description: "The company's website, e.g. telli.com" },
        guidelineUrl: { type: "string", description: "Its brand guidelines or brand portal, e.g. brand.telli.com. Strongly recommended." },
        waitSeconds: { type: "integer", minimum: 0, maximum: 110, description: "How long to wait before returning (default 55); poll get_capture_status after." },
      },
      ["guidelineUrl", "waitSeconds"],
    ),
    async run(input, { origin }) {
      const id = startCapture(String(input.url), input.guidelineUrl);
      await waitFor(id, input.waitSeconds ?? 55);
      const done = fs.existsSync(path.join(runDir(id), "brand.json"));
      return {
        text: `${statusText(id)}\n\nThe board: ${brandUrl(origin, `/capture/${id}`)}\n\n${done ? `Next: get_captured_brand {id: "${id}"} to review, then curate_capture and export_claude_design.` : `Next: get_capture_status {id: "${id}"} until it is done.`}`,
      };
    },
  },
  {
    ...own,
    name: "get_capture_status",
    description: "Progress of a capture: its steps, the latest findings, done or failed. Waits up to waitSeconds for it to finish.",
    input_schema: object({ id: { type: "string" }, waitSeconds: { type: "integer", minimum: 0, maximum: 110 } }, ["waitSeconds"]),
    async run(input) {
      runDir(String(input.id));
      await waitFor(input.id, input.waitSeconds ?? 30);
      return { text: statusText(input.id) };
    },
  },
  {
    ...own,
    name: "list_captures",
    description: "Every capture of an existing brand on this server, newest first.",
    input_schema: object({}),
    async run(_input, { origin }) {
      const runs = listRuns();
      return {
        text: runs.length
          ? runs.map((r) => `${r.id} · ${r.name || "(capturing)"} · ${r.url}${r.guidelineUrl ? ` + ${r.guidelineUrl}` : ""} · ${r.done ? "done" : running.has(r.id) ? "capturing" : "incomplete"} · ${brandUrl(origin, `/capture/${r.id}`)}`).join("\n")
          : "No captures yet: call capture_brand.",
      };
    },
  },
  {
    ...own,
    name: "get_captured_brand",
    description:
      "A captured brand with the ids of its entries (curate_capture needs them): colours, typography, shape, logos, voice, and the open questions where the site and the guidelines disagree.",
    input_schema: object(
      { id: { type: "string" }, section: { type: "string", enum: ["all", "summary", "colors", "typography", "shape", "logos", "voice", "questions"] } },
      ["section"],
    ),
    async run(input) {
      const { brand, dir } = loadBrand(input.id);
      const cur = readCuration(dir);
      return { text: summarize(brand, input.section || "all") + (Object.keys(cur).length ? `\n\n## Current curation\n${json(cur)}` : "") };
    },
  },
  {
    ...own,
    name: "curate_capture",
    description:
      "Record decisions before export: the design system's name and tagline, which entries to include or exclude (ids from get_captured_brand), token renames, usage notes, the brand team's answers to open questions, extra rules. Merges into what was saved before.",
    input_schema: object({ id: { type: "string" }, ...CURATION_PROPERTIES }, Object.keys(CURATION_PROPERTIES)),
    async run({ id, ...patch }) {
      const { dir } = loadBrand(id);
      const next = updateCuration(dir, checkCuration(patch));
      return { text: `Saved.\n${json(next)}\n\nNext: export_claude_design {id: "${id}"}.` };
    },
  },
  {
    ...own,
    name: "export_claude_design",
    description:
      "Write a captured brand as a Claude Design design system (project/: design-system.json index, tokens.json, tokens.css, README.md brand book, Button/Card/Cover previews, fonts, logos and imagery) and return the exact Artifact tool calls that publish it. Run it again after curate_capture or record_asset_uploads.",
    input_schema: object(
      {
        id: { type: "string" },
        systemUrl: { type: "string", description: "The design system artifact's url, once created." },
        existingIndexJson: { type: "string", description: "When updating a system that already has content: its project/design-system.json as just read, so its keys and marker are kept." },
      },
      ["systemUrl", "existingIndexJson"],
    ),
    async run(input, { origin }) {
      const r = runExport(input.id, input.existingIndexJson);
      const steps = publishPlan(r, input.id, origin, input.systemUrl);
      return {
        text: [
          `Exported “${r.title}”.`,
          `Tokens: ${r.summary.colors} colours, ${r.summary.textStyles} text styles, ${r.summary.fonts} font files, ${r.summary.spacing} spacing, ${r.summary.radii} radii, ${r.summary.shadows} shadows. Components: ${r.summary.components.join(", ") || "none"} + Cover. Assets: ${r.summary.assets}.`,
          r.warnings.length ? `\nWarnings:\n${r.warnings.map((w) => `- ${w.replace("curate_brand", "curate_capture")}`).join("\n")}` : "",
          r.openQuestions.length ? `\nOpen questions (in the README; answer with curate_capture answers):\n${r.openQuestions.map((q) => `- ${q.id}: ${q.question}`).join("\n")}` : "",
          `\nPublish steps:\n${steps.join("\n\n")}`,
        ].join("\n"),
      };
    },
  },
  {
    ...own,
    name: "record_asset_uploads",
    description: "After uploading a captured brand's assets with the Artifact tool (asset: true), record each file's blob id so the design-system index names it. Re-exports and returns the final publish call.",
    input_schema: object({
      id: { type: "string" },
      uploads: {
        type: "array",
        minItems: 1,
        items: object({
          path: { type: "string", description: "project/assets/<Group>/<file> (or <dir>/project/assets/…)" },
          blob: { type: "string", description: "The upload's /_blob/<id> url, or the bare id" },
        }),
      },
    }),
    async run(input, { origin }) {
      const { dir } = loadBrand(input.id);
      const outDir = path.join(dir, "design-system");
      const add: Record<string, { blob: string; size: number; type: string }> = {};
      const bad: string[] = [];
      for (const u of input.uploads as { path: string; blob: string }[]) {
        const rel = u.path.replace(/^(.*\/)?project\//, "");
        const abs = path.join(outDir, "project", rel);
        const blob = /([0-9a-f]{32})/i.exec(u.blob)?.[1] || u.blob.replace(/^.*\/_blob\//, "");
        if (!rel.startsWith("assets/") || rel.includes("..") || !fs.existsSync(abs) || !/^[A-Za-z0-9_-]{8,}$/.test(blob)) {
          bad.push(u.path);
          continue;
        }
        add[rel] = { blob, size: fs.statSync(abs).size, type: "" };
      }
      saveUploads(outDir, add);
      const r = runExport(input.id);
      const pending = r.uploads.filter((u) => !u.blob).map((u) => u.path);
      return {
        text: `${Object.keys(add).length} recorded${bad.length ? `; not recognised (no such exported asset, or a bad id): ${bad.join(", ")}` : ""}.${pending.length ? `\nStill to upload: ${pending.join(", ")}` : ""}\n\nThe index now names the uploads: download it again, then publish.\n\`\`\`bash\ncurl -sSf -o "$DIR/project/design-system.json" "${signedFileUrl(origin, input.id, "design-system/project/design-system.json")}"\n\`\`\`\nThen: Artifact publish {url: <system url>, root: "<dir>", file_path: "<dir>/project/design-system.json", files: {…the same project/ files as before…}}.`,
      };
    },
  },
];
