// brand.json (the onboarding capture) → a Claude Design "Design System" artifact,
// kept in files under project/: design-system.json (index), tokens.json, tokens.css,
// README.md (brand book), components/*, assets/*, fonts/*.
//
// Format reference: the Design System type's SKILL.md and artifact-type/reference/*.md
// (format.md for every file and field, cover.md for the cover, craft.md for the rules).
import fs from "fs";
import path from "path";
import type { Brand, Entry, ColorValue, TextStyleValue, ButtonValue, CardValue } from "#lib/brand-json.ts";
import { parseColor, luminance, isChromatic, toOklch, flatten, type RGBA } from "../capture/color.ts";
import { tokenName, namespaceOf, fileName, unique } from "./slug.ts";
import type { Curation } from "./curation.ts";
import { buildCover } from "./cover.ts";

export const DESIGN_SYSTEM_TYPE_URL = "https://claude.ai/artifact/5M7UeXXcx16TP3vzVFNDzd";
export const VIA = "Brand Onboarding MCP";

// ---------- tokens.json shapes (format.md) ----------
export interface ColorToken { name: string; value: string | Record<string, string>; usage: string }
export interface Token { name: string; value: string; usage: string }
export interface TypeStyle { name: string; fontSize: string; lineHeight?: string; fontWeight: number; letterSpacing?: string; family?: string; sample?: string; usage?: string }
export interface TokensJson {
  name: string;
  version: 1;
  color: { themes: { id: string; name: string }[]; tokens: ColorToken[] };
  type: {
    fonts: { family: string; file: string; weight: string; style?: string }[];
    families: Record<string, string>;
    groups: { name: string; family: string; styles: TypeStyle[] }[];
  };
  spacing: { tokens: Token[] };
  radius: { tokens: Token[] };
  shadow?: { tokens: Token[] };
  meta: Record<string, unknown>;
}

export interface UploadRecord { blob: string; size: number; type: string }
export type Uploads = Record<string, UploadRecord>; // "assets/Logos/x.svg" → record

export interface ExportResult {
  root: string; // folder holding project/
  title: string;
  namespace: string;
  files: string[]; // project/… paths written as files (everything but uploads)
  uploads: { path: string; abs: string; type: string; size: number; blob?: string }[]; // assets that go to the asset store
  warnings: string[];
  contrast: { fg: string; bg: string; ratio: number; ok: boolean; need: number }[];
  openQuestions: { id: string; question: string }[];
  summary: { colors: number; fonts: number; textStyles: number; spacing: number; radii: number; shadows: number; components: string[]; assets: number };
}

const MIME: Record<string, string> = { svg: "image/svg+xml", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif", avif: "image/avif", ico: "image/x-icon", woff2: "font/woff2", woff: "font/woff", ttf: "font/ttf", otf: "font/otf" };
const UPLOADABLE = new Set(["svg", "png", "jpg", "jpeg", "gif", "webp", "mp4", "webm", "pdf"]);

const SERIF = /tiempos|garamond|caslon|times|georgia|playfair|merriweather|lora|baskerville|didot|bodoni|freight|canela|domaine|sectra|recoleta|fraunces|newsreader|source serif|noto serif|pt serif|ibm plex serif|libre|crimson|spectral|cormorant|editorial|\bserif\b/i;
const MONO = /mono|code|courier|consolas|menlo|jetbrains|fira code|ibm plex mono|space mono|sf mono/i;
const genericOf = (family: string) => (MONO.test(family) ? "ui-monospace, monospace" : SERIF.test(family) && !/sans/i.test(family) ? "Georgia, serif" : "system-ui, sans-serif");

const pct = (n: number) => (n >= 0.1 ? `${Math.round(n * 100)}%` : n >= 0.01 ? `${(n * 100).toFixed(1)}%` : `${(n * 100).toFixed(2)}%`);
const px = (n: number) => `${Math.round(n * 100) / 100}px`;
const hex = (h: string) => h.toLowerCase();
const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s);
const pagesOf = (e: { evidence: { page: string }[] }) => new Set(e.evidence.map((v) => v.page)).size;

function ratio(a: RGBA, b: RGBA) {
  const fa = flatten(a, b), fb = b;
  const L1 = luminance(fa), L2 = luminance(fb);
  return (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
}

// =====================================================================

export function exportDesignSystem(opts: { brand: Brand; runDir: string; outDir: string; curation: Curation; uploads?: Uploads; existingIndex?: Record<string, unknown> | null; now?: Date }): ExportResult {
  const { brand, runDir, outDir, curation } = opts;
  const uploads = opts.uploads || {};
  const now = (opts.now || new Date()).toISOString();
  const warnings: string[] = [];
  const excluded = new Set(curation.exclude || []);
  const included = new Set(curation.include || []);
  const rename = curation.rename || {};
  const usageOverride = curation.usage || {};
  const hasGuide = brand.colors.some((c) => c.source !== "observed") || brand.typography.families.some((f) => f.source !== "observed");
  const palette = curation.palette || (hasGuide ? "declared" : "all");
  const keep = <T,>(e: Entry<T>, def: boolean) => !excluded.has(e.id) && (included.has(e.id) || def);

  const title = (curation.title || brand.meta.name || "Brand").trim();
  const namespace = namespaceOf(title);
  const proj = path.join(outDir, "project");
  fs.rmSync(proj, { recursive: true, force: true });
  fs.mkdirSync(proj, { recursive: true });
  const written: string[] = [];
  const write = (rel: string, content: string | Buffer) => {
    const abs = path.join(proj, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content);
    written.push(`project/${rel}`);
  };

  // ------------------------------------------------------------ colours
  const STRUCTURAL = new Set(["background", "surface", "text", "primary", "muted text", "border"]);
  const colorEntries = brand.colors.filter((c) =>
    keep(c, palette === "all" || c.source !== "observed" || STRUCTURAL.has(c.role) || c.value.share >= 0.02),
  );
  // Group declared colours by their guideline group (first-seen order), structural observed ones first.
  const groupOrder: string[] = [];
  for (const c of colorEntries) {
    const g = c.value.group || (c.source === "observed" ? "_site" : "_other");
    if (!groupOrder.includes(g)) groupOrder.push(g);
  }
  const ordered = [...colorEntries].sort((a, b) => groupOrder.indexOf(a.value.group || (a.source === "observed" ? "_site" : "_other")) - groupOrder.indexOf(b.value.group || (b.source === "observed" ? "_site" : "_other")));

  const taken = new Set<string>();
  const nameOf = new Map<string, string>(); // entry id → token name
  const ROLE_NAME: Record<string, string> = { background: "background", surface: "surface", text: "text", primary: "primary", "muted text": "text-muted", border: "border", accent: "accent", "primary tint": "primary-tint", neutral: "neutral", gradient: "gradient-stop", brand: "brand" };
  // Reserve semantic names for aliases first, so a declared palette name never steals "primary".
  const semantic = ["background", "surface", "text", "text-muted", "border", "primary", "on-primary"];
  const tokens: ColorToken[] = [];
  const reserved = new Set(semantic);
  for (const c of ordered) {
    const want = rename[c.id] || (c.value.name ? tokenName(c.value.name) : ROLE_NAME[c.role] || tokenName(c.role));
    // A palette name (declared) may not take a semantic slot; an unnamed observed colour may (it IS that role).
    const base = c.value.name && reserved.has(want) && !rename[c.id] ? `${want}-${tokenName(c.value.group || "brand")}` : want;
    const n = unique(base, taken);
    nameOf.set(c.id, n);
  }
  const roleEntry = (role: string) => ordered.find((c) => c.role === role && c.value.share > 0) || ordered.find((c) => c.role === role);
  const sem: Record<string, Entry<ColorValue> | undefined> = {
    background: roleEntry("background"),
    surface: roleEntry("surface"),
    text: roleEntry("text"),
    "text-muted": roleEntry("muted text"),
    border: roleEntry("border"),
    primary: roleEntry("primary"),
  };
  const rgbOf = (name: string): RGBA | null => {
    const t = tokens.find((x) => x.name === name);
    if (!t) return null;
    const v = typeof t.value === "string" ? t.value : t.value.light;
    const m = /^\{(.+)\}$/.exec(v);
    return m ? rgbOf(m[1]) : parseColor(v);
  };

  const evidenceLine = (c: Entry<ColorValue>) => {
    const bits: string[] = [];
    if (c.value.name) bits.push(`“${c.value.name}”${c.value.group ? ` in the guidelines' ${c.value.group}` : " in the guidelines"}`);
    if (c.value.share > 0) bits.push(`${pct(c.value.share)} of the live site${c.evidence.find((e) => e.where && !e.where.startsWith("guidelines"))?.where ? ` (${c.evidence.find((e) => !e.where.startsWith("guidelines"))!.where})` : ""}`);
    else if (c.source === "declared") bits.push("not seen on the pages read");
    return bits.join("; ");
  };
  const ROLE_USE: Record<string, string> = {
    background: "Page background.",
    surface: "Raised surfaces: cards, inputs, menus.",
    text: "Primary text and icons.",
    "muted text": "Secondary text: captions, meta, placeholders.",
    border: "Hairlines, dividers and input borders.",
    primary: "The action colour: primary buttons, links, focus.",
    "primary tint": "Tints of the primary for fills and illustrations.",
    accent: "Accent for emphasis and illustration — never for actions.",
    neutral: "Neutral ramp.",
    gradient: "Gradient stop only — never a flat fill.",
  };
  const semIds = new Set(Object.values(sem).filter(Boolean).map((e) => e!.id));
  for (const c of ordered) {
    const n = nameOf.get(c.id)!;
    const roleUse = semIds.has(c.id) || c.source === "observed" || c.role === "gradient" || c.role === "accent" ? ROLE_USE[c.role] : c.value.group ? `${c.value.group} palette colour.` : undefined;
    const usage = usageOverride[c.id] || [roleUse || `${c.role[0].toUpperCase()}${c.role.slice(1)}.`, evidenceLine(c)].filter(Boolean).join(" ");
    tokens.push({ name: n, value: hex(c.value.hex), usage: clip(usage, 1000) });
  }
  // Semantic aliases onto palette names (so consumers write `text` on `background`).
  const aliasTokens: ColorToken[] = [];
  for (const s of semantic) {
    if (s === "on-primary") continue;
    const e = sem[s];
    if (!e) continue;
    const target = nameOf.get(e.id)!;
    if (target === s) continue;
    aliasTokens.push({ name: unique(s, taken), value: `{${target}}`, usage: "" });
  }
  // on-primary: the text colour the main button actually sets on the primary fill.
  const btn = brand.components.buttons.find((b) => !excluded.has(b.id) && b.value.background);
  if (btn && sem.primary && btn.value.background && hex(btn.value.background) === hex(sem.primary.value.hex)) {
    const match = tokens.find((t) => typeof t.value === "string" && t.value === hex(btn.value.color));
    aliasTokens.push({ name: unique("on-primary", taken), value: match ? `{${match.name}}` : hex(btn.value.color), usage: "" });
  }
  tokens.unshift(...aliasTokens); // semantic first: it's what consumers reach for
  // Usage + contrast for the semantic set.
  const contrast: ExportResult["contrast"] = [];
  const check = (fg: string, bg: string, need: number) => {
    const a = rgbOf(fg), b = rgbOf(bg);
    if (!a || !b) return null;
    const r = Math.round(ratio(a, b) * 100) / 100;
    contrast.push({ fg, bg, ratio: r, ok: r >= need, need });
    return r;
  };
  const grounds = ["background", "surface"].filter((g) => tokens.some((t) => t.name === g));
  for (const t of aliasTokens) {
    const target = typeof t.value === "string" && /^\{(.+)\}$/.exec(t.value)?.[1];
    const base = (target ? `Alias of \`${target}\`. ` : "") as string;
    if (t.name === "text" || t.name === "text-muted") {
      const rs = grounds.map((g) => `${check(t.name, g, 4.5)?.toFixed(2)}:1 on \`${g}\``);
      t.usage = `${base}${t.name === "text" ? "Body copy and headings" : "Secondary copy"} on ${grounds.map((g) => `\`${g}\``).join(" and ")} (${rs.join(", ")}).`;
    } else if (t.name === "on-primary") {
      const r = check("on-primary", "primary", 4.5);
      t.usage = `Text and icons on a \`primary\` fill (${r?.toFixed(2)}:1${r !== null && r !== undefined && r < 4.5 ? " — below 4.5:1; keep to 14px+ medium labels or 24px+ text, as the source does" : ""}).`;
    } else if (t.name === "primary") {
      const r = grounds.map((g) => `${check("primary", g, 3)?.toFixed(2)}:1 on \`${g}\``);
      t.usage = `${base}The action colour: primary buttons, links and focus rings (${r.join(", ")}).`;
    } else t.usage = base + (ROLE_USE[t.name === "text-muted" ? "muted text" : t.name] || "");
  }
  // Unaliased semantic tokens (observed colours named by role) also get checked.
  for (const t of tokens) {
    if (aliasTokens.includes(t)) continue;
    if (t.name === "text" || t.name === "text-muted") for (const g of grounds) check(t.name, g, 4.5);
  }
  for (const c of contrast) if (!c.ok) warnings.push(`Contrast: \`${c.fg}\` on \`${c.bg}\` is ${c.ratio}:1 (needs ${c.need}:1). Kept exact as the source has it; flagged in its usage note.`);
  for (const t of tokens) {
    const fail = contrast.filter((c) => c.fg === t.name && !c.ok);
    if (fail.length && !/below/.test(t.usage)) t.usage = clip(`${t.usage} Below ${fail[0].need}:1 on ${fail.map((f) => `\`${f.bg}\``).join(", ")} — the source's own pair, kept exact.`, 1000);
  }

  // ------------------------------------------------------------ typography
  const families = brand.typography.families.filter((f) => keep(f, palette === "all" || f.source !== "observed" || f.value.share >= 0.2));
  for (const f of brand.typography.families) if (!families.includes(f) && !excluded.has(f.id)) warnings.push(`Left out ${f.value.family} (${pct(f.value.share)} of site text, not in the guidelines). Include it with curate_brand include:["${f.id}"].`);
  const famKey = new Map<string, string>(); // family name → key
  const famTaken = new Set<string>();
  const display = families.find((f) => f.role === "display");
  const body = families.find((f) => f !== display && f.role !== "display") || families.find((f) => f !== display);
  if (display) famKey.set(display.value.family, unique("display", famTaken));
  if (body) famKey.set(body.value.family, unique(MONO.test(body.value.family) ? "mono" : SERIF.test(body.value.family) && !/sans/i.test(body.value.family) ? "serif" : "sans", famTaken));
  for (const f of families) if (!famKey.has(f.value.family)) famKey.set(f.value.family, unique(MONO.test(f.value.family) ? "mono" : tokenName(f.value.family), famTaken));
  const famStack: Record<string, string> = {};
  for (const f of families) famStack[famKey.get(f.value.family)!] = `"${f.value.family.replace(/["\\;{}<>()]/g, "")}", ${genericOf(f.value.family)}`;

  const fonts: TokensJson["type"]["fonts"] = [];
  const fontNames = new Set<string>();
  for (const f of families) {
    for (const ff of f.value.files) {
      const src = path.join(runDir, ff.file);
      if (!fs.existsSync(src)) { warnings.push(`Font file missing for ${f.value.family} ${ff.weight}: ${ff.file}`); continue; }
      const ext = path.extname(src).slice(1).toLowerCase() || "woff2";
      const weight = /^\d{3}( \d{3})?$/.test(ff.weight.trim()) ? ff.weight.trim() : ff.weight.trim() === "bold" ? "700" : "400";
      const style = /italic|oblique/.test(ff.style) ? "italic" : "normal";
      const out = unique(`${fileName(f.value.family)}-${weight.replace(" ", "-")}${style === "italic" ? "-italic" : ""}`, fontNames) + "." + ext;
      write(`fonts/${out}`, fs.readFileSync(src));
      fonts.push({ family: f.value.family, file: `fonts/${out}`, weight, style });
    }
    if (!f.value.files.length) warnings.push(`No font files were captured for ${f.value.family}; it is named in type.families only. Drop the .woff2 files on the page to add them.`);
  }
  const familyKeyFor = (fam: string) => famKey.get(fam) || [...famKey.entries()].find(([k]) => k.toLowerCase() === fam.toLowerCase())?.[1];

  const allStyles = brand.typography.styles.filter((s) => !excluded.has(s.id));
  const guideStyles = allStyles.filter((s) => s.role.startsWith("guide: "));
  const UI_ROLES = /^(Button|Link|Eyebrow)$/;
  // With a declared scale, the guideline styles ARE the scale; the site adds only UI styles the guide lacks.
  const chosen: Entry<TextStyleValue>[] = guideStyles.length && palette === "declared"
    ? [...guideStyles, ...allStyles.filter((s) => !s.role.startsWith("guide: ") && UI_ROLES.test(s.role) && !guideStyles.some((g) => g.role.replace("guide: ", "") === s.role)), ...allStyles.filter((s) => included.has(s.id) && !guideStyles.includes(s))]
    : allStyles.filter((s) => !s.role.startsWith("guide: ") || included.has(s.id));
  const styleNames = new Set<string>();
  const groups: TokensJson["type"]["groups"] = [];
  const groupFor = (s: Entry<TextStyleValue>) => (/button|link|label|eyebrow|caption|overline/i.test(s.role) ? "UI" : /head|display|title|hero/i.test(s.role) ? "Headings" : "Text");
  const styleOf = new Map<string, string>();
  for (const s of chosen) {
    const key = familyKeyFor(s.value.family);
    if (!key) { warnings.push(`Text style “${s.role}” uses ${s.value.family}, which is not in the system; left out.`); continue; }
    const g = groupFor(s);
    let grp = groups.find((x) => x.name === g);
    if (!grp) { grp = { name: g, family: key, styles: [] }; groups.push(grp); }
    const name = unique(rename[s.id] || tokenName(s.role.replace(/^guide: /, "")), styleNames);
    styleOf.set(s.role.replace(/^guide: /, ""), name);
    const notes: string[] = [];
    if (s.value.transform && s.value.transform !== "none") notes.push(`set ${s.value.transform}`);
    if (s.source === "declared") notes.push("from the guidelines' type scale");
    else if (s.source === "both") notes.push("in the guidelines and on the site");
    else notes.push(`seen on ${pagesOf(s)} page${pagesOf(s) > 1 ? "s" : ""} of the site`);
    const st: TypeStyle = {
      name,
      fontSize: px(s.value.size),
      fontWeight: s.value.weight,
      ...(s.value.lineHeight ? { lineHeight: px(s.value.lineHeight) } : {}),
      ...(s.value.letterSpacing ? { letterSpacing: `${s.value.letterSpacing}em` } : {}),
      ...(key !== grp.family ? { family: key } : {}),
      ...(s.value.sample && s.value.sample !== s.role.replace(/^guide: /, "") ? { sample: clip(s.value.sample, 200) } : {}),
      usage: clip(usageOverride[s.id] || `${s.role.replace(/^guide: /, "")}: ${s.value.family} ${s.value.weight} at ${s.value.size}px — ${notes.join(", ")}.`, 1000),
    };
    grp.styles.push(st);
  }
  for (const g of groups) g.styles.sort((a, b) => parseFloat(b.fontSize) - parseFloat(a.fontSize));
  groups.sort((a, b) => ["Headings", "Text", "UI"].indexOf(a.name) - ["Headings", "Text", "UI"].indexOf(b.name));

  // ------------------------------------------------------------ spacing, radius, shadow
  const base = brand.shape.baseUnit;
  const spaceNames = new Set<string>();
  const spacing: Token[] = brand.shape.spacing
    .filter((s) => keep(s, true))
    .map((s) => ({
      name: unique(rename[s.id] || (base && s.value.px % (base / 2) === 0 ? `space-${s.value.px / base}` : `space-${s.value.px}px`), spaceNames),
      value: px(s.value.px),
      usage: usageOverride[s.id] || `${s.value.px}px — ${s.evidence[0]?.count ?? "several"} uses in padding, gaps and margins${base ? ` (${s.value.px / base}× the ${base}px grid)` : ""}.`,
    }));
  const corners = brand.shape.radii.filter((r) => keep(r, true)).sort((a, b) => a.value.px - b.value.px);
  const sizes = ["xs", "sm", "md", "lg", "xl", "2xl"];
  const nonPill = corners.filter((r) => r.value.px < 9999);
  const offset = nonPill.length <= 3 ? 1 : 0;
  const radius: Token[] = corners.map((r) => {
    const pill = r.value.px >= 9999;
    const name = rename[r.id] || (pill ? "radius-pill" : `radius-${sizes[Math.min(sizes.length - 1, nonPill.indexOf(r) + offset)]}`);
    const where = r.evidence[0]?.where;
    return { name, value: pill ? "9999px" : px(r.value.px), usage: usageOverride[r.id] || `${pill ? "Fully rounded: pills" : `${r.value.px}px corners`}${where ? ` on ${where}` : ""} — ${r.evidence[0]?.count ?? "several"} uses on ${pagesOf(r)} page${pagesOf(r) > 1 ? "s" : ""}.` };
  });
  const shadows: Token[] = brand.shape.shadows
    .filter((s) => keep(s, true) && !/var\(|url\(/.test(s.value) && s.value.length <= 400)
    .map((s, i) => ({ name: rename[s.id] || `shadow-${i + 1}`, value: s.value, usage: usageOverride[s.id] || `Elevation — ${s.evidence[0]?.count ?? "several"} elements on ${pagesOf(s)} page${pagesOf(s) > 1 ? "s" : ""}${i === 0 ? "; the most used" : ""}.` }));

  // Names must be unique across every family but type.
  const all = new Set<string>();
  for (const t of [...tokens, ...spacing, ...radius, ...shadows]) {
    if (all.has(t.name)) { const n = unique(t.name, all); warnings.push(`Renamed duplicate token ${t.name} → ${n}`); t.name = n; }
    all.add(t.name);
  }

  const tokensJson: TokensJson = {
    name: title,
    version: 1,
    color: { themes: [{ id: "light", name: "Light" }], tokens },
    type: { fonts, families: famStack, groups },
    spacing: { tokens: spacing },
    radius: { tokens: radius },
    ...(shadows.length ? { shadow: { tokens: shadows } } : {}),
    meta: {
      source: "brand-onboarding",
      site: brand.meta.url,
      ...(brand.meta.guidelineUrl ? { guidelines: brand.meta.guidelineUrl } : {}),
      run: brand.meta.id,
      captured: brand.meta.createdAt,
      palette,
      analysis: brand.meta.analysis.by,
    },
  };
  write("tokens.json", JSON.stringify(tokensJson, null, 2) + "\n");
  write("tokens.css", tokensCss(title, tokensJson));

  // ------------------------------------------------------------ assets
  const assetFiles: { group: string; name: string; abs: string; type: string; size: number; note: string }[] = [];
  const assetNames = new Set<string>();
  const addAsset = (group: string, base: string, ext: string, content: Buffer, note: string) => {
    const name = unique(fileName(base), assetNames) + "." + ext;
    const rel = `assets/${group}/${name}`;
    const abs = path.join(proj, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content);
    assetFiles.push({ group, name, abs, type: MIME[ext] || "application/octet-stream", size: content.length, note });
  };
  const logoNotes: string[] = [];
  for (const l of brand.logos.filter((x) => !excluded.has(x.id))) {
    const label = (l.label || `${title} ${l.value.kind}`).replace(/\.svg$/i, "");
    if (l.value.svg) {
      const svg = l.value.svg.includes("xmlns=") ? l.value.svg : l.value.svg.replace("<svg", '<svg xmlns="http://www.w3.org/2000/svg"');
      const inks = [...new Set((svg.match(/(?:fill|stroke)\s*[:=]\s*["']?(#[0-9a-f]{3,8}|rgb[a]?\([^)]*\))/gi) || []).map((m) => m.split(/[:=]/)[1].replace(/["'\s]/g, "").toLowerCase()))];
      const ink = svg.includes("currentColor") ? "currentColor — an <img> shows it black; set the ink by recolouring the file" : inks.length === 1 ? `single ink ${inks[0]}` : inks.length ? `inks ${inks.slice(0, 4).join(", ")}` : "ink not stated in the file";
      const tok = inks.length === 1 ? tokens.find((t) => t.value === inks[0])?.name : undefined;
      const note = `${l.role === "logomark" ? "The logomark" : "The primary logo"} (${l.value.kind}${l.value.onDark ? ", for dark grounds" : ""}); ${ink}${tok ? ` (\`${tok}\`)` : ""}. ${l.source !== "observed" ? "From the guidelines' download." : "From the site header."}`;
      addAsset("Logos", label, "svg", Buffer.from(svg), note);
      logoNotes.push(note);
    } else if (l.value.file && fs.existsSync(path.join(runDir, l.value.file))) {
      const ext = path.extname(l.value.file).slice(1).toLowerCase();
      if (UPLOADABLE.has(ext)) addAsset("Logos", label, ext, fs.readFileSync(path.join(runDir, l.value.file)), `${l.role} (${l.value.kind}), raster from the site.`);
    }
  }
  if (brand.assets.favicon && fs.existsSync(path.join(runDir, brand.assets.favicon))) {
    const ext = path.extname(brand.assets.favicon).slice(1).toLowerCase();
    if (UPLOADABLE.has(ext)) addAsset("Logos", `${title} favicon`, ext, fs.readFileSync(path.join(runDir, brand.assets.favicon)), "Favicon / app icon as served by the site.");
  }
  for (const im of brand.assets.images.filter((x) => !excluded.has(x.id))) {
    const src = path.join(runDir, im.value.file);
    const ext = path.extname(im.value.file).slice(1).toLowerCase();
    if (!fs.existsSync(src) || !UPLOADABLE.has(ext)) continue;
    const label = im.value.alt ? clip(im.value.alt, 50) : `image ${im.value.width}x${im.value.height}`;
    addAsset("Imagery", label, ext, fs.readFileSync(src), `${im.value.alt ? `“${clip(im.value.alt, 120)}” — ` : ""}shown at ${im.value.width}×${im.value.height}px on ${im.evidence[0]?.page || "the site"}.`);
  }
  const groupsUsed = [...new Set(assetFiles.map((a) => a.group))];
  for (const g of groupsUsed) {
    const list = assetFiles.filter((a) => a.group === g);
    const intro = g === "Logos" ? "Use these files as they are: never redraw, recolour outside its ink, stretch or add effects." : g === "Imagery" ? `Key images from the live site — reference for the photographic and illustrative style, not stock to reuse without the brand team's OK.${brand.imagery ? ` ${brand.imagery.value.summary}` : ""}` : "";
    write(`assets/${g}/README.md`, `# ${g}\n\n${intro}\n\n${list.map((a) => `- \`${a.name}\` — ${a.note}`).join("\n")}\n`);
  }

  // ------------------------------------------------------------ components (static renditions of what was measured)
  const components: string[] = [];
  const tokRef = (hexv: string | null | undefined, fallback: string) => {
    if (!hexv) return fallback;
    const t = tokens.find((x) => typeof x.value === "string" && x.value === hex(hexv));
    return t ? `var(--${t.name})` : hex(hexv);
  };
  const radRef = (r: number) => {
    const t = radius.find((x) => (r >= 9999 ? x.value === "9999px" : x.value === px(r)));
    return t ? `var(--${t.name})` : r >= 9999 ? "9999px" : px(r);
  };
  const buttons = brand.components.buttons.filter((b) => !excluded.has(b.id));
  if (buttons.length) {
    components.push("Button");
    write("components/Button/preview.html", buttonPreview(buttons, tokRef, radRef, familyKeyFor));
    write("components/Button/README.md", buttonReadme(buttons, tokRef, radRef, styleOf));
  }
  const card = brand.components.card && !excluded.has(brand.components.card.id) ? brand.components.card : null;
  if (card) {
    components.push("Card");
    write("components/Card/preview.html", cardPreview(card, tokRef, radRef, shadows, familyKeyFor(body?.value.family || "") || "sans"));
    write("components/Card/README.md", cardReadme(card, tokRef, radRef, shadows));
  }

  // ------------------------------------------------------------ README (brand book) + further sections
  const answers = curation.answers || {};
  const conflicts = brand.conflicts.filter((c) => !excluded.has(c.id));
  const open = conflicts.filter((c) => !answers[c.id]);
  write("README.md", readme({ brand, title, tokens, groups, spacing, radius, shadows, fonts, famStack, assetFiles, components, contrast, curation, conflicts, open, base, styleOf, logoNotes }));

  // ------------------------------------------------------------ cover (last, from what was built)
  write("components/Cover/preview.html", buildCover({ title, tagline: curation.tagline || defaultTagline(brand), tokens, radius, spacing, families: famStack, displayKey: display ? famKey.get(display.value.family)! : body ? famKey.get(body.value.family)! : "sans", displayIsSerif: !!display && SERIF.test(display.value.family), displayIsMono: !!display && MONO.test(display.value.family), pillHeavy: radius.some((r) => r.value === "9999px") && (brand.components.buttons[0]?.value.radius ?? 0) >= 9999 }));

  // ------------------------------------------------------------ index (written last)
  const assetGroups: Record<string, { name: string; tile: string; order: string[]; files: Record<string, { name: string; blob: string; size: number; type: string }> }> = {};
  const pending: ExportResult["uploads"] = [];
  for (const g of groupsUsed) {
    const list = assetFiles.filter((a) => a.group === g);
    const files: Record<string, { name: string; blob: string; size: number; type: string }> = {};
    for (const a of list) {
      const rel = `assets/${g}/${a.name}`;
      const up = uploads[rel];
      // Only re-use a blob when it was uploaded from identical bytes (same size).
      if (up && up.size === a.size) files[a.name.replace(/[^A-Za-z0-9_./-]/g, (ch) => "~" + ch.charCodeAt(0).toString(16).padStart(2, "0"))] = { name: a.name, blob: up.blob, size: a.size, type: a.type };
      pending.push({ path: `project/${rel}`, abs: a.abs, type: a.type, size: a.size, blob: up && up.size === a.size ? up.blob : undefined });
    }
    assetGroups[g] = { name: g, tile: g === "Logos" ? "l" : "m", order: list.filter((a) => uploads[`assets/${g}/${a.name}`]).map((a) => a.name), files };
  }
  const prev = (opts.existingIndex || null) as { groups?: string[]; assetGroups?: Record<string, unknown>; createdOnFiles?: unknown; convertedFrom?: unknown } | null;
  const index = prev && (prev.createdOnFiles || prev.convertedFrom)
    ? { ...prev, title, namespace, groups: [...new Set([...(prev.groups || []), ...groupsUsed])], assetGroups: { ...(prev.assetGroups || {}), ...assetGroups }, lastChange: lastChange(curation, now, "re-exported from the brand capture") }
    : {
        v: 3,
        layout: "files",
        createdOnFiles: { v: 1, at: now },
        title,
        namespace,
        libraries: [],
        sections: {},
        groups: groupsUsed,
        assetGroups,
        blobs: {},
        docs: { readme: "project/README.md", sections: [] },
        lastChange: lastChange(curation, now, `onboarded from ${brand.meta.url.replace(/^https?:\/\//, "").replace(/\/$/, "")}${brand.meta.guidelineUrl ? ` and ${brand.meta.guidelineUrl.replace(/^https?:\/\//, "")}` : ""}`),
      };
  write("design-system.json", JSON.stringify(index, null, 2) + "\n");

  return {
    root: outDir,
    title,
    namespace,
    files: written.filter((f) => !f.startsWith("project/assets/") || f.endsWith(".md")),
    uploads: pending,
    warnings,
    contrast,
    openQuestions: open.map((c) => ({ id: c.id, question: c.question })),
    summary: { colors: tokens.length, fonts: fonts.length, textStyles: groups.reduce((n, g) => n + g.styles.length, 0), spacing: spacing.length, radii: radius.length, shadows: shadows.length, components, assets: assetFiles.length },
  };
}

function lastChange(c: Curation, at: string, note: string) {
  return { by: c.by || "Claude", at, via: VIA, note: clip(note, 280) };
}

function defaultTagline(brand: Brand): string {
  const h = brand.copy.headlines.map((x) => x.value).find((t) => t.length >= 12 && t.length <= 70);
  return h || brand.voice[0]?.value.description.split(/(?<=\.)\s/)[0] || "";
}

// =====================================================================
// tokens.css, laid out as format.md's "tokens.css as compiled"

export function tokensCss(title: string, t: TokensJson): string {
  const esc = (n: string) => n.replace(/\./g, "\\.");
  const first = t.color.themes[0].id;
  const val = (v: string) => (/^\{(.+)\}$/.test(v) ? `var(--${esc(v.slice(1, -1))})` : v);
  const out: string[] = [`/* ${title} — generated from tokens.json */`];
  const colorLines = t.color.tokens.map((c) => `  --${esc(c.name)}: ${val(typeof c.value === "string" ? c.value : c.value[first] ?? Object.values(c.value)[0])};`);
  const shadowLines = (t.shadow?.tokens || []).map((s) => `  --${esc(s.name)}: ${s.value};`);
  out.push(`:root, [data-theme="${first}"] {\n${[...colorLines, ...shadowLines].join("\n")}\n}`);
  for (const th of t.color.themes.slice(1)) {
    const lines = t.color.tokens.filter((c) => typeof c.value !== "string" && c.value[th.id]).map((c) => `  --${esc(c.name)}: ${val((c.value as Record<string, string>)[th.id])};`);
    if (lines.length) out.push(`[data-theme="${th.id}"] {\n${lines.join("\n")}\n}`);
  }
  const root = [
    ...t.spacing.tokens.map((s) => `  --${esc(s.name)}: ${s.value};`),
    ...t.radius.tokens.map((s) => `  --${esc(s.name)}: ${s.value};`),
    ...Object.entries(t.type.families).map(([k, v]) => `  --font-${k}: ${v};`),
  ];
  out.push(`:root {\n${root.join("\n")}\n}`);
  for (const g of t.type.groups)
    for (const s of g.styles) {
      const fam = s.family || g.family;
      out.push(`.${esc(s.name)} {\n  font-family: var(--font-${fam});\n  font-size: ${s.fontSize};\n${s.lineHeight ? `  line-height: ${s.lineHeight};\n` : ""}  font-weight: ${s.fontWeight};\n${s.letterSpacing ? `  letter-spacing: ${s.letterSpacing};\n` : ""}}`);
    }
  const fmt: Record<string, string> = { woff2: "woff2", woff: "woff", ttf: "truetype", otf: "opentype" };
  for (const f of t.type.fonts) {
    const ext = path.extname(f.file).slice(1);
    out.push(`@font-face {\n  font-family: "${f.family}";\n  src: url("${f.file}") format("${fmt[ext] || ext}");\n  font-weight: ${f.weight};\n  font-style: ${f.style || "normal"};\n  font-display: swap;\n}`);
  }
  return out.join("\n\n") + "\n";
}

// =====================================================================
// Components: static renditions of the measured button and card.

type Ref = (h: string | null | undefined, fb: string) => string;
type RRef = (r: number) => string;

function buttonCss(b: ButtonValue, cls: string, tokRef: Ref, radRef: RRef, fam: string | undefined) {
  return `.${cls} { font-family: ${fam ? `var(--font-${fam})` : "inherit"}; font-size: ${b.size}px; font-weight: ${b.weight}; letter-spacing: ${b.letterSpacing}em; ${b.transform !== "none" ? `text-transform: ${b.transform}; ` : ""}height: ${Math.round(b.height)}px; padding: 0 ${Math.round(b.paddingX)}px; border-radius: ${radRef(b.radius)}; background: ${tokRef(b.background, "transparent")}; color: ${tokRef(b.color, "inherit")}; border: ${b.borderWidth ? `${b.borderWidth}px solid ${tokRef(b.borderColor, "currentColor")}` : "0"}; ${b.shadow ? `box-shadow: ${b.shadow}; ` : ""}display: inline-flex; align-items: center; cursor: pointer; }`;
}

function buttonPreview(buttons: Entry<ButtonValue>[], tokRef: Ref, radRef: RRef, famKey: (f: string) => string | undefined): string {
  const css = buttons.map((b, i) => buttonCss(b.value, `btn-${i}`, tokRef, radRef, famKey(b.value.family))).join("\n");
  const els = buttons.map((b, i) => `<button class="btn-${i}" type="button">${escHtml(b.value.text)}</button>`).join("\n  ");
  return `<!-- @dsCard group="Actions" height=96 subtitle="Static rendition of the measured buttons" -->
<!doctype html>
<html>
<head><meta charset="utf-8"><title>Button — preview</title>
<style>
body { margin: 0; background: var(--background, #fff); color: var(--text, #111); }
.row { display: flex; gap: 12px; align-items: center; padding: 24px; }
${css}
button:focus-visible { outline: 2px solid ${tokRef(buttons[0].value.background, "currentColor")}; outline-offset: 2px; }
</style></head>
<body>
<div class="row">
  ${els}
</div>
</body>
</html>
`;
}

function buttonReadme(buttons: Entry<ButtonValue>[], tokRef: Ref, radRef: RRef, styleOf: Map<string, string>): string {
  const lines = buttons.map((b) => {
    const v = b.value;
    return `- **${b.role[0].toUpperCase() + b.role.slice(1)}** — “${escMd(v.text)}”: fill ${code(tokRef(v.background, "none"))}, label ${code(tokRef(v.color, "inherit"))}${v.borderWidth ? `, ${v.borderWidth}px ${code(tokRef(v.borderColor, ""))} border` : ""}, corners ${code(radRef(v.radius))}, ${Math.round(v.height)}px tall, ${Math.round(v.paddingX)}px side padding, ${v.family} ${v.weight} at ${v.size}px${v.letterSpacing ? ` tracked ${v.letterSpacing}em` : ""}.${b.label ? ` Seen as: ${escMd(b.label)}.` : ""}`;
  });
  return `# Button

The site's call-to-action, measured from the live pages; this card is a static rendition (plain markup and the system's tokens), not a packaged component.

${lines.join("\n")}

The consumer provides the label (verb first, the site's own casing${styleOf.get("Button") ? `, style \`${styleOf.get("Button")}\`` : ""}) and the action. Use the primary button once per view, for the thing the page is for.
`;
}

function cardPreview(card: Entry<CardValue>, tokRef: Ref, radRef: RRef, shadows: Token[], fam: string): string {
  const v = card.value;
  const sh = v.shadow ? shadows.find((s) => s.value === v.shadow) : undefined;
  return `<!-- @dsCard group="Surfaces" height=220 subtitle="Static rendition of the measured card" -->
<!doctype html>
<html>
<head><meta charset="utf-8"><title>Card — preview</title>
<style>
body { margin: 0; background: ${tokRef(v.canvas, "var(--background)")}; color: var(--text, #111); font-family: var(--font-${fam}, system-ui); }
.wrap { padding: 24px; }
.card { max-width: 320px; background: ${tokRef(v.background, "transparent")}; border-radius: ${radRef(v.radius)}; padding: ${Math.round(v.padding)}px; ${v.borderWidth && v.borderColor ? `border: ${v.borderWidth}px solid ${tokRef(v.borderColor, "currentColor")}; ` : ""}${v.shadow ? `box-shadow: ${sh ? `var(--${sh.name})` : v.shadow}; ` : ""}}
.card h3 { margin: 0 0 8px; font-size: 18px; font-weight: 500; }
.card p { margin: 0; font-size: 14px; line-height: 20px; color: var(--text-muted, inherit); }
</style></head>
<body>
<div class="wrap"><div class="card"><h3>Card title</h3><p>Supporting copy sits here, set in the body face.</p></div></div>
</body>
</html>
`;
}

function cardReadme(card: Entry<CardValue>, tokRef: Ref, radRef: RRef, shadows: Token[]): string {
  const v = card.value;
  const sh = v.shadow ? shadows.find((s) => s.value === v.shadow) : undefined;
  return `# Card

The site's recurring content container, measured from ${pagesOf(card)} page${pagesOf(card) > 1 ? "s" : ""}; a static rendition, not a packaged component.

- Fill ${code(tokRef(v.background, "none (transparent)"))} on ${code(tokRef(v.canvas, ""))}, corners ${code(radRef(v.radius))}, ${Math.round(v.padding)}px padding${v.borderWidth && v.borderColor ? `, ${v.borderWidth}px ${code(tokRef(v.borderColor, ""))} border` : ""}${v.shadow ? `, elevation ${sh ? `\`${sh.name}\`` : `\`${v.shadow}\``}` : ", no shadow"}.

The consumer provides the content (a heading, a line of supporting copy, optionally an action) and the grid it sits in.
`;
}

const escHtml = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const escMd = (s: string) => s.replace(/[|*_`]/g, "\\$&");
const code = (s: string) => (s.startsWith("var(--") ? `\`${s.slice(6, -1)}\`` : `\`${s}\``);

// =====================================================================
// README.md — the brand book: usage rules that name tokens, styles and assets.

function readme(x: {
  brand: Brand; title: string; tokens: ColorToken[]; groups: TokensJson["type"]["groups"]; spacing: Token[]; radius: Token[]; shadows: Token[];
  fonts: TokensJson["type"]["fonts"]; famStack: Record<string, string>; assetFiles: { group: string; name: string; note: string }[]; components: string[];
  contrast: ExportResult["contrast"]; curation: Curation; conflicts: Brand["conflicts"]; open: Brand["conflicts"]; base: number | null; styleOf: Map<string, string>; logoNotes: string[];
}): string {
  const { brand, tokens, groups, spacing, radius, shadows } = x;
  const t = (n: string) => (tokens.some((k) => k.name === n) ? `\`${n}\`` : null);
  const out: string[] = [];

  // Opening: what the brand is, in its own words where we have them.
  const intro = brand.voice.length
    ? `${x.title} speaks ${brand.voice.slice(0, 3).map((v) => v.value.trait.toLowerCase()).join(", ")}. ${brand.voice[0].value.description}`
    : `${x.title}'s system as published at ${brand.meta.url.replace(/^https?:\/\//, "").replace(/\/$/, "")}${brand.meta.guidelineUrl ? ` and specified in its guidelines` : ""}.`;
  out.push(intro);
  out.push(`Start from the semantic tokens — ${["text", "background", "surface", "primary", "on-primary", "border"].map(t).filter(Boolean).join(", ")} — and reach for the named palette only for brand moments. ${groups.length ? `Set type with the styles below, never ad-hoc sizes.` : ""}`);

  // ---------------- content fundamentals
  out.push("## Content fundamentals");
  const cf: string[] = [];
  const heads = brand.copy.headlines.map((h) => h.value).filter((h) => h.length > 6);
  const NOT_ACTION = /cookie|consent|accept|reject|decline|english|deutsch|français|español|language|menu|close|skip to|log ?in|sign ?in/i;
  const btns = [...new Set([...brand.components.buttons.map((b) => b.value.text), ...brand.copy.buttons.map((b) => b.value)])].filter((b) => !NOT_ACTION.test(b) && b.length <= 32);
  if (brand.voice.length) {
    for (const v of brand.voice) cf.push(`- **${v.value.trait}.** ${v.value.description}${v.value.quotes[0] ? ` — “${escMd(clip(v.value.quotes[0].text, 140))}”` : ""}`);
  }
  if (heads.length >= 3) {
    const words = (s: string) => s.split(/\s+/).filter((w) => /^[A-Za-z]/.test(w));
    const titleCase = heads.filter((h) => { const w = words(h).slice(1).filter((x) => x.length > 3); return w.length >= 2 && w.filter((x) => /^[A-Z]/.test(x)).length / w.length > 0.6; }).length;
    const period = heads.filter((h) => /\.$/.test(h.trim())).length;
    const emoji = [...heads, ...btns].some((s) => /\p{Extended_Pictographic}/u.test(s));
    const ex = heads.slice(0, 3).map((h) => `“${escMd(clip(h, 80))}”`).join(", ");
    cf.push(`- Headlines are ${titleCase > heads.length / 2 ? "Title Case" : "sentence case"}${period >= heads.length / 2 ? " and end with a full stop" : ""}: ${ex}.`);
    if (btns.length) cf.push(`- Actions are short and verb-led: ${btns.slice(0, 4).map((b) => `“${escMd(b)}”`).join(", ")}.`);
    cf.push(`- ${emoji ? "Emoji appear in the copy; follow the site's lead, sparingly." : "No emoji in headlines or actions."}`);
  }
  if (brand.copy.body[0]) cf.push(`- Body copy, as the site writes it: “${escMd(clip(brand.copy.body[0].value, 220))}”`);
  if (!brand.voice.length) cf.push(`- Tone of voice was not described for this capture; take it from the copy quoted here and ask the brand team before writing new taglines.`);
  out.push(cf.join("\n"));


  // ---------------- visual foundations
  out.push("## Visual foundations");
  out.push("### Colour");
  const prim = tokens.find((k) => k.name === "primary");
  const primTarget = prim && typeof prim.value === "string" ? /^\{(.+)\}$/.exec(prim.value)?.[1] : undefined;
  const bg = tokens.find((k) => k.name === "background");
  const bgTarget = bg && typeof bg.value === "string" ? /^\{(.+)\}$/.exec(bg.value)?.[1] : undefined;
  const lines: string[] = [];
  if (bg) lines.push(`Pages sit on ${t("background")}${bgTarget ? ` (\`${bgTarget}\`)` : ""}${t("surface") ? `; raised surfaces use ${t("surface")}` : ""}.`);
  if (t("text")) lines.push(`Text is ${t("text")}${t("text-muted") ? `, secondary text ${t("text-muted")}` : ""}.`);
  if (prim) lines.push(`${t("primary")}${primTarget ? ` (\`${primTarget}\`)` : ""} is the action colour — buttons, links, focus${t("on-primary") ? `; text on it is ${t("on-primary")}` : ""}. Keep it to actions and emphasis.`);
  const declaredGroups = [...new Set(brand.colors.filter((c) => c.value.group && tokens.some((k) => k.value === hex(c.value.hex))).map((c) => c.value.group!))];
  for (const g of declaredGroups) {
    const names = brand.colors.filter((c) => c.value.group === g).map((c) => tokens.find((k) => k.value === hex(c.value.hex))?.name).filter(Boolean) as string[];
    if (names.length) lines.push(`${g}: ${[...new Set(names)].map((n) => `\`${n}\``).join(", ")}${/gradient|soft/i.test(g) ? " — gradient stops, never flat fills" : /accent/i.test(g) ? " — accents for illustration and emphasis, not for actions" : ""}.`);
  }
  const fails = x.contrast.filter((c) => !c.ok);
  lines.push(`Contrast: ${x.contrast.filter((c) => c.ok).map((c) => `\`${c.fg}\` on \`${c.bg}\` ${c.ratio}:1`).join(", ") || "not measured"}${fails.length ? `. Below the floor, kept exact as the brand has them: ${fails.map((c) => `\`${c.fg}\` on \`${c.bg}\` ${c.ratio}:1`).join(", ")} — use these for large or bold text only` : ""}.`);
  if (prim) lines.push(`Focus: a solid 2px ${t("primary")} ring offset 2px from the element.`);
  out.push(lines.map((l) => `- ${l}`).join("\n"));

  out.push("### Type");
  const famLines = Object.entries(x.famStack).map(([k, v]) => {
    const fam = v.split(",")[0].replace(/"/g, "");
    const f = brand.typography.families.find((ff) => ff.value.family === fam);
    const files = x.fonts.filter((ff) => ff.family === fam);
    return `- \`--font-${k}\`: ${fam}${f ? ` — ${f.value.usage}` : ""}${files.length ? ` (${files.map((ff) => `${ff.weight}${ff.style === "italic" ? " italic" : ""}`).join(", ")} in \`fonts/\`)` : " (no font files captured)"}.`;
  });
  for (const g of groups) famLines.push(`- ${g.name}: ${g.styles.map((s) => `\`${s.name}\` ${s.fontSize}/${s.lineHeight || "normal"} ${s.fontWeight}`).join(", ")}.`);
  const h1 = brand.typography.styles.find((s) => s.role === "Heading 1");
  if (h1 && h1.value.letterSpacing < 0) famLines.push(`- Large headlines are tracked in (${h1.value.letterSpacing}em at ${h1.value.size}px); body copy is not.`);
  if (brand.typography.scale) famLines.push(`- The scale runs ${brand.typography.scale.value.sizes[0]}–${brand.typography.scale.value.sizes.at(-1)}px from a ${brand.typography.scale.value.base}px base.`);
  out.push(famLines.join("\n"));

  out.push("### Spacing, corners and elevation");
  const sp: string[] = [];
  if (spacing.length) sp.push(`Space in steps of ${x.base ? `the ${x.base}px grid` : "the scale"}: ${spacing.map((s) => `\`${s.name}\` ${s.value}`).join(", ")}. Don't invent in-between values.`);
  const pill = radius.find((r) => r.value === "9999px");
  if (radius.length) sp.push(`Corners: ${radius.map((r) => `\`${r.name}\` ${r.value === "9999px" ? "pill" : r.value}`).join(", ")}${pill && (brand.components.buttons[0]?.value.radius ?? 0) >= 9999 ? `. Buttons and tags are pills (\`${pill.name}\`)` : ""}.`);
  if (shadows.length) sp.push(`Elevation: ${shadows.map((s) => `\`${s.name}\``).join(", ")} — soft, layered shadows${/0px 0px 0px 1px/.test(shadows[0].value) ? " with a 1px ring in place of a border" : ""}.`);
  else sp.push("No shadows: separate surfaces with fills and borders.");
  out.push(sp.map((s) => `- ${s}`).join("\n"));

  const dur = brand.motion.durations.map((d) => `${d.value.value}${d.value.name ? ` (${d.value.name})` : ""}`);
  const ease = brand.motion.easings.map((e) => `${e.value.value}${e.value.name ? ` — ${e.value.name}` : ""}`);
  if (dur.length || ease.length) {
    out.push("### Motion");
    out.push([dur.length ? `- Durations: ${dur.join(", ")}.` : "", ease.length ? `- Easing: ${ease.slice(0, 3).join("; ")}.` : "", "- Respect reduced motion: drop movement, keep fades."].filter(Boolean).join("\n"));
  }
  if (brand.imagery || x.assetFiles.some((a) => a.group === "Imagery")) {
    out.push("### Imagery");
    out.push(brand.imagery ? `${brand.imagery.value.summary}\n\n${brand.imagery.value.attributes.map((a) => `- ${a}`).join("\n")}` : `- Reference images from the site are in \`assets/Imagery\`; match their style rather than reusing them.`);
  }
  if (brand.signatureMoves.length) {
    out.push("### Signature moves");
    out.push(brand.signatureMoves.map((m) => `- **${m.value.title}.** ${m.value.description}`).join("\n"));
  }

  // ---------------- iconography & logos
  out.push("## Iconography and logos");
  const logos = x.assetFiles.filter((a) => a.group === "Logos");
  out.push([
    logos.length ? `- Logos are in \`assets/Logos\`: ${logos.map((l) => `\`${l.name}\``).join(", ")}. Use the files as they are — never redraw, re-type or recolour the mark.` : "- No logo file was captured: set the name in plain type and ask the brand team for the files.",
    "- No icon set was captured from these sources. Ask the brand team which icon library they use before adding icons; until then, prefer words to icons.",
  ].join("\n"));

  // ---------------- rules from the guidelines and the team
  const rules = [...(brand.guidelineRules || []).map((r) => r.text), ...(x.curation.rules || [])];
  if (rules.length) {
    out.push("## Rules");
    out.push(rules.map((r) => `- ${escMd(clip(r.replace(/\s+/g, " ").trim(), 300))}`).join("\n"));
  }
  const answers = x.curation.answers || {};
  const decided = x.conflicts.filter((c) => answers[c.id]);
  if (decided.length) {
    out.push("## Decisions");
    out.push(decided.map((c) => `- ${escMd(c.question)} **${escMd(answers[c.id])}**`).join("\n"));
  }
  if (x.open.length) {
    out.push("## Open questions for the brand team");
    out.push("Ask these before building something that depends on the answer; until then follow the guidelines' value.\n\n" + x.open.map((c) => `- ${escMd(c.question)}`).join("\n"));
  }
  return out.join("\n\n") + "\n";
}

// =====================================================================

export function readUploads(outDir: string): Uploads {
  try {
    return JSON.parse(fs.readFileSync(path.join(outDir, "uploads.json"), "utf8"));
  } catch {
    return {};
  }
}

export function saveUploads(outDir: string, add: Uploads): Uploads {
  const next = { ...readUploads(outDir), ...add };
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, "uploads.json"), JSON.stringify(next, null, 2));
  return next;
}

export { isChromatic, toOklch };
