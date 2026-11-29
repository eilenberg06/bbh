// A model (Gemini, or Claude with only an Anthropic key) reads screenshots + copy (voice, imagery,
// signature moves) and guideline text (declared spec). The file keeps its name: `run.ts` imports it.
import fs from "fs";
import path from "path";
import { askJson, llmAvailable, modelName, type ImageType, type Part } from "../../llm/index.ts";
import type { Declared } from "./declared";
import { sniffImage } from "../crawl/crawl.ts";

/**
 * The model that answered the last analysis, for the capture's record. A live binding: `run.ts`
 * reads it after `analyseBrand` has resolved, so it names the model that really answered.
 */
export let MODEL: string = modelName() ?? "none";

/** Whether a model is available (a Gemini or an Anthropic key). Without one, the capture skips these readings. */
export function claudeAvailable(): boolean {
  return llmAvailable();
}

async function structured<T>(opts: {
  label: string;
  system: string;
  content: Part[];
  schema: Record<string, unknown>;
  effort: "low" | "medium" | "high";
}): Promise<T> {
  MODEL = modelName() ?? MODEL;
  const { label, system, content, schema, effort } = opts;
  return askJson<T>({ label, system, content, schema, effort, maxTokens: 16000 });
}

// ---------------- brand analysis ----------------
export interface Analysis {
  brand_name: string;
  voice: { trait: string; description: string; quotes: { text: string; page: string }[] }[];
  imagery: { summary: string; attributes: string[] };
  signature_moves: { title: string; description: string }[];
}

const str = { type: "string" };
const ANALYSIS_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["brand_name", "voice", "imagery", "signature_moves"],
  properties: {
    brand_name: str,
    voice: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["trait", "description", "quotes"],
        properties: {
          trait: str,
          description: str,
          quotes: { type: "array", items: { type: "object", additionalProperties: false, required: ["text", "page"], properties: { text: str, page: str } } },
        },
      },
    },
    imagery: { type: "object", additionalProperties: false, required: ["summary", "attributes"], properties: { summary: str, attributes: { type: "array", items: str } } },
    signature_moves: { type: "array", items: { type: "object", additionalProperties: false, required: ["title", "description"], properties: { title: str, description: str } } },
  },
};

export async function analyseBrand(input: {
  url: string;
  runDir: string;
  screenshots: { file: string; page: string }[];
  images: { file: string; alt: string }[];
  copyByPage: { page: string; headlines: string[]; buttons: string[]; body: string[] }[];
  tokenSummary: string;
}): Promise<Analysis> {
  const content: Part[] = [];
  for (const s of input.screenshots) {
    content.push({ type: "text", text: `Screenshot of ${s.page} (first screen, 1440px wide):` });
    content.push({ type: "image", mediaType: "image/jpeg", data: fs.readFileSync(path.join(input.runDir, s.file)).toString("base64") });
  }
  const pictures: Part[] = [];
  for (const im of input.images) {
    let buf: Buffer;
    try {
      buf = fs.readFileSync(path.join(input.runDir, im.file));
    } catch {
      continue;
    }
    // The bytes decide, not the name: CDNs send AVIF or WebP under a .jpg address, and a model
    // refuses the whole request over one picture it cannot read.
    const kind = sniffImage(buf);
    const mt: ImageType | null = kind === "png" ? "image/png" : kind === "webp" ? "image/webp" : kind === "gif" ? "image/gif" : kind === "jpg" ? "image/jpeg" : null;
    if (!mt || buf.length > 3_500_000) continue;
    pictures.push({ type: "text", text: `Key image from the site${im.alt ? ` (alt: "${im.alt}")` : ""}:` });
    pictures.push({ type: "image", mediaType: mt, data: buf.toString("base64") });
  }
  content.push(...pictures);
  const copy = input.copyByPage
    .map((p) => `PAGE ${p.page}\nHeadlines:\n${p.headlines.map((h) => `- ${h}`).join("\n")}\nButtons: ${p.buttons.join(" | ")}\nBody:\n${p.body.map((b) => `- ${b}`).join("\n")}`)
    .join("\n\n");
  content.push({
    type: "text",
    text: `Website: ${input.url}

Measured design tokens (from computed styles):
${input.tokenSummary}

Copy collected from the rendered pages:
${copy}

Describe this brand for a designer joining the team:
- voice: 3 to 5 tone-of-voice traits. Each needs a one-sentence description and 1 to 2 quotes copied VERBATIM (exact characters) from the copy above, with the PAGE url they came from. Never paraphrase a quote.
- imagery: a 2-sentence summary of the imagery style (illustration vs photo, palette, subject, mood, treatment) and 3 to 6 short attribute tags.
- signature_moves: 3 to 5 specific, recognisable moves that make this brand identifiable at a glance. Ground each in what you see in the screenshots and the measured tokens (name the actual colour, typeface, shape or layout habit). Avoid generic statements that would fit any modern website.
- brand_name: the brand's name as it writes it.
Write plainly, no marketing language.`,
  });
  const ask = (parts: Part[]) =>
    structured<Analysis>({
      label: "capture analysis",
      system: "You are a senior brand designer auditing a company's live website. You are precise, concrete and allergic to generic descriptions.",
      content: parts,
      schema: ANALYSIS_SCHEMA,
      effort: "low",
    });
  try {
    return await ask(content);
  } catch (e) {
    // Once more without the site's own pictures (the screenshots are ours and always readable).
    if (!pictures.length || !/image|400|invalid/i.test(e instanceof Error ? e.message : String(e))) throw e;
    return await ask(content.filter((part) => !pictures.includes(part)));
  }
}

// ---------------- declared spec from guideline text ----------------
interface DeclaredOut {
  colors: { name: string; hex: string; group: string; role: string }[];
  typefaces: { family: string; foundry: string; role: string; weights: number[] }[];
  type_scale: { name: string; family: string; size_px: number; line_height_px: number; weight: number; letter_spacing_em: number; usage: string }[];
  rules: string[];
}
const DECLARED_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["colors", "typefaces", "type_scale", "rules"],
  properties: {
    colors: { type: "array", items: { type: "object", additionalProperties: false, required: ["name", "hex", "group", "role"], properties: { name: str, hex: str, group: str, role: { type: "string", enum: ["background", "text", "primary", "accent", "neutral", "gradient", "other"] } } } },
    typefaces: { type: "array", items: { type: "object", additionalProperties: false, required: ["family", "foundry", "role", "weights"], properties: { family: str, foundry: str, role: str, weights: { type: "array", items: { type: "integer" } } } } },
    type_scale: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["name", "family", "size_px", "line_height_px", "weight", "letter_spacing_em", "usage"],
        properties: { name: str, family: str, size_px: { type: "number" }, line_height_px: { type: "number" }, weight: { type: "integer" }, letter_spacing_em: { type: "number" }, usage: str },
      },
    },
    rules: { type: "array", items: str },
  },
};

export async function readGuidelines(pages: { url: string; text: string }[], fallback: Declared): Promise<Declared> {
  const corpus = pages.map((p) => `=== ${p.url}\n${p.text.slice(0, 14000)}`).join("\n\n").slice(0, 70000);
  const out = await structured<DeclaredOut>({
    label: "capture guidelines",
    system: "You extract design specifications from brand guideline websites into structured data. Only report values that are literally stated in the text.",
    content: [
      {
        type: "text",
        text: `Below is the text of a brand guideline site. Extract:
- colors: every named brand colour with its hex exactly as written, the group/section it is listed under, and its role (background, text, primary, accent, neutral, gradient — use "gradient" for colours only listed as gradient stops).
- typefaces: the brand typefaces (family as written, foundry if stated, role such as "headlines" or "body & UI", declared weights).
- type_scale: each named text style with size, line-height (0 if not stated), weight, letter-spacing in em (0 if not stated) and usage.
- rules: up to 8 short, concrete usage rules stated in the guidelines (colour balance, type pairing, logo use…), each under 20 words.
Leave arrays empty when the guidelines don't cover something.

${corpus}`,
      },
    ],
    schema: DECLARED_SCHEMA,
    effort: "low",
  });
  const pageOf = (needle: string) => pages.find((p) => p.text.toLowerCase().includes(needle.toLowerCase()))?.url || pages[0]?.url || "";
  const allText = pages.map((p) => p.text).join("\n").toUpperCase();
  const colors = out.colors
    .map((c) => ({ ...c, hex: normHex(c.hex) }))
    .filter((c) => c.hex && new RegExp(`#${c.hex.slice(1)}(?![0-9A-F])`).test(allText)) // only hexes literally written in the guidelines
    .map((c) => ({ name: c.name, hex: c.hex!, group: c.group || undefined, role: c.role, page: pageOf(c.hex!.slice(1)) }));
  return {
    colors: colors.length ? colors : fallback.colors,
    typefaces: out.typefaces.length
      ? out.typefaces.map((t) => ({ family: t.family, foundry: t.foundry || undefined, role: t.role || undefined, weights: t.weights, page: pageOf(t.family) }))
      : fallback.typefaces,
    scale: out.type_scale.length
      ? out.type_scale.map((s) => ({ name: s.name, family: s.family, size: s.size_px, lineHeight: s.line_height_px || null, weight: s.weight, letterSpacing: s.letter_spacing_em, usage: s.usage || undefined, page: pageOf(s.name) }))
      : fallback.scale,
    rules: out.rules.map((r) => ({ text: r, page: pages[0]?.url || "" })),
    logos: fallback.logos,
    // Motion is not asked of the model; what the parser read stands.
    ...(fallback.motion ? { motion: fallback.motion } : {}),
    by: "claude",
  };
}

function normHex(h: string): string | null {
  const m = h.trim().match(/^#?([0-9a-f]{6}|[0-9a-f]{3})$/i);
  if (!m) return null;
  let x = m[1].toUpperCase();
  if (x.length === 3) x = x.split("").map((c) => c + c).join("");
  return "#" + x;
}
