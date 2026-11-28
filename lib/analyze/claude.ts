// Claude reads screenshots + copy (voice, imagery, signature moves) and guideline text (declared spec).
import fs from "fs";
import path from "path";
import Anthropic from "@anthropic-ai/sdk";
import type { Declared } from "./declared";

export const MODEL = "claude-opus-5-5";

export function claudeAvailable(): boolean {
  return !!(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);
}

let client: Anthropic | null = null;
const getClient = () => (client ||= new Anthropic({ timeout: 100_000, maxRetries: 1 }));

async function structured<T>(opts: {
  system: string;
  content: Anthropic.Beta.Messages.BetaContentBlockParam[];
  schema: Record<string, unknown>;
  effort: "low" | "medium" | "high";
}): Promise<T> {
  const stream = getClient().beta.messages.stream({
    model: MODEL,
    max_tokens: 16000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    system: opts.system,
    output_config: { effort: opts.effort, format: { type: "json_schema", schema: opts.schema } },
    messages: [{ role: "user", content: opts.content }],
  });
  const msg = await stream.finalMessage();
  if (msg.stop_reason === "refusal") throw new Error("Claude declined to analyse this site");
  if (msg.stop_reason === "max_tokens") throw new Error("Claude's answer was cut off");
  const text = msg.content.map((b) => (b.type === "text" ? b.text : "")).join("");
  return JSON.parse(text) as T;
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
  const content: Anthropic.Beta.Messages.BetaContentBlockParam[] = [];
  for (const s of input.screenshots) {
    content.push({ type: "text", text: `Screenshot of ${s.page} (first screen, 1440px wide):` });
    content.push({ type: "image", source: { type: "base64", media_type: "image/jpeg", data: fs.readFileSync(path.join(input.runDir, s.file)).toString("base64") } });
  }
  for (const im of input.images) {
    const ext = im.file.split(".").pop()!.toLowerCase();
    const mt = ext === "png" ? "image/png" : ext === "webp" ? "image/webp" : ext === "gif" ? "image/gif" : ext === "jpg" || ext === "jpeg" ? "image/jpeg" : null;
    if (!mt) continue;
    const buf = fs.readFileSync(path.join(input.runDir, im.file));
    if (buf.length > 3_500_000) continue;
    content.push({ type: "text", text: `Key image from the site${im.alt ? ` (alt: "${im.alt}")` : ""}:` });
    content.push({ type: "image", source: { type: "base64", media_type: mt, data: buf.toString("base64") } });
  }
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
  return structured<Analysis>({
    system: "You are a senior brand designer auditing a company's live website. You are precise, concrete and allergic to generic descriptions.",
    content,
    schema: ANALYSIS_SCHEMA,
    effort: "low",
  });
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
