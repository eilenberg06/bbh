// Turns raw per-page captures from the live site into brand tokens.
import type { RawPage, CapturedFont, RawButton, RawCard } from "../crawl/crawl";
import type {
  Entry,
  ColorValue,
  FontFamilyValue,
  TextStyleValue,
  ScaleValue,
  ButtonValue,
  CardValue,
  MotionValue,
  Evidence,
} from "../types";
import { MOTION_LIBRARIES } from "#lib/brand-json.ts";
import fs from "fs";
import path from "path";
import { fontInfo, familyStem, type FontInfo } from "../fontinfo.ts";
import { fromKey, toHex, flatten, deltaE, hueFamily, isChromatic, toOklch, parseColor, type RGBA } from "../color";

let idc = 0;
export const nid = (p: string) => `${p}-${(++idc).toString(36)}`;

const shortUrl = (u: string) => {
  try {
    const x = new URL(u);
    return x.host.replace(/^www\./, "") + (x.pathname === "/" ? "" : x.pathname);
  } catch {
    return u;
  }
};
export { shortUrl };

const pageWeight = (i: number) => (i === 0 ? 2 : 1);

// ---------------- colours ----------------
export interface ColorCluster {
  rep: RGBA;
  hex: string;
  share: number;
  members: string[];
  usage: { background: number; text: number; border: number; graphic: number };
  interactive: number;
  pages: Map<string, { share: number; count: number; where: Record<string, number> }>;
}

export function aggregateColors(pages: RawPage[]): { clusters: ColorCluster[]; rawCount: number } {
  type Acc = { c: RGBA; share: number; usage: ColorCluster["usage"]; interactive: number; pages: ColorCluster["pages"] };
  const acc = new Map<string, Acc>();
  const totalW = pages.reduce((s, _p, i) => s + pageWeight(i), 0);
  pages.forEach((p, i) => {
    const canvas = fromKey(p.canvas);
    const entries = Object.entries(p.colors);
    let total = 0;
    for (const [, v] of entries) total += v.area;
    if (!total) return;
    for (const [k, v] of entries) {
      let c = fromKey(k);
      if (c.a < 0.98) {
        const bgShare = v.kinds.background / (v.area || 1);
        if (c.a < 0.35 && bgShare > 0.5) continue; // scrims and overlays
        c = flatten(c, canvas);
      }
      const hex = toHex(c);
      const share = (v.area / total) * (pageWeight(i) / totalW);
      const a = acc.get(hex) || { c, share: 0, usage: { background: 0, text: 0, border: 0, graphic: 0 }, interactive: 0, pages: new Map() };
      a.share += share;
      for (const kk of Object.keys(a.usage) as (keyof Acc["usage"])[]) a.usage[kk] += (v.kinds[kk] / total) * (pageWeight(i) / totalW);
      a.interactive += (v.interactive / total) * (pageWeight(i) / totalW);
      const pg = a.pages.get(p.url) || { share: 0, count: 0, where: {} };
      pg.share += v.area / total;
      pg.count += v.count;
      for (const [w, n] of Object.entries(v.where)) pg.where[w] = (pg.where[w] || 0) + n;
      a.pages.set(p.url, pg);
      acc.set(hex, a);
    }
  });

  const sorted = [...acc.entries()].sort((a, b) => b[1].share - a[1].share);
  const clusters: ColorCluster[] = [];
  for (const [hex, a] of sorted) {
    const near = clusters.find((cl) => {
      const d = deltaE(cl.rep, a.c);
      // tints matter (white vs warm off-white); pure lightness steps that small don't
      return d < 0.008 || (d < 0.016 && Math.abs(toOklch(cl.rep).C - toOklch(a.c).C) < 0.004);
    });
    if (near) {
      near.share += a.share;
      near.interactive += a.interactive;
      near.members.push(hex);
      for (const k of Object.keys(near.usage) as (keyof ColorCluster["usage"])[]) near.usage[k] += a.usage[k];
      for (const [u, pg] of a.pages) {
        const t = near.pages.get(u) || { share: 0, count: 0, where: {} };
        t.share += pg.share;
        t.count += pg.count;
        for (const [w, n] of Object.entries(pg.where)) t.where[w] = (t.where[w] || 0) + n;
        near.pages.set(u, t);
      }
    } else {
      clusters.push({ rep: a.c, hex, share: a.share, members: [hex], usage: { ...a.usage }, interactive: a.interactive, pages: new Map(a.pages) });
    }
  }
  return { clusters: clusters.sort((a, b) => b.share - a.share), rawCount: acc.size };
}

export function colorEntries(clusters: ColorCluster[]): Entry<ColorValue>[] {
  const keep = clusters.filter((c, i) => c.share >= 0.0025 || (c.interactive > 0.0004 && isChromatic(c.rep)) || (i < 6 && c.share > 0.001)).slice(0, 16);
  const entries: Entry<ColorValue>[] = keep.map((c) => {
    const evidence: Evidence[] = [...c.pages.entries()]
      .sort((a, b) => b[1].share - a[1].share)
      .slice(0, 5)
      .map(([u, pg]) => ({
        page: u,
        where: Object.entries(pg.where)
          .sort((a, b) => b[1] - a[1])
          .slice(0, 3)
          .map(([w]) => w)
          .join(", "),
        count: pg.count,
        share: pg.share,
      }));
    return {
      id: nid("color"),
      value: { hex: c.hex, share: c.share, family: hueFamily(c.rep), usage: c.usage },
      role: "neutral",
      source: "observed",
      confidence: Math.min(0.95, 0.5 + c.share * 4 + c.pages.size * 0.05),
      evidence,
      label: c.members.length > 1 ? `merged ${c.members.length} near-identical values` : undefined,
    };
  });
  assignColorRoles(entries, clusters);
  return entries;
}

function assignColorRoles(entries: Entry<ColorValue>[], clusters: ColorCluster[]) {
  const byHex = new Map(clusters.map((c) => [c.hex, c]));
  const rgb = (e: Entry<ColorValue>) => fromKeyHex(e.value.hex);
  const taken = new Set<string>();
  const pick = (cands: Entry<ColorValue>[], score: (e: Entry<ColorValue>) => number, role: string) => {
    const best = cands.filter((e) => !taken.has(e.id)).sort((a, b) => score(b) - score(a))[0];
    if (best && score(best) > 0) {
      best.role = role;
      taken.add(best.id);
    }
    return best;
  };
  const bg = pick(entries, (e) => e.value.usage.background, "background");
  // The text colour is what most running text is set in on the page colour: white text on dark
  // bands of a light site is not it, so a colour that cannot be read on the page counts for little.
  // It is picked before the surface, so a dark ink that also fills a band stays the text colour.
  pick(entries, (e) => e.value.usage.text * (bg && contrast(rgb(e), rgb(bg)) < 3 ? 0.02 : 1), "text");
  pick(entries.filter((e) => !isChromatic(rgb(e))), (e) => e.value.usage.background * (e.value.share > 0.02 ? 1 : 0), "surface");
  const chroma = entries.filter((e) => isChromatic(rgb(e)));
  const primary = pick(chroma, (e) => (byHex.get(e.value.hex)?.interactive || 0) * 3 + e.value.share, "primary");
  const pH = primary ? toOklch(rgb(primary)).H : null;
  let accents = 0;
  for (const e of chroma.filter((x) => !taken.has(x.id)).sort((a, b) => b.value.share - a.value.share)) {
    const h = toOklch(rgb(e)).H;
    const dist = pH === null ? 180 : Math.min(Math.abs(h - pH), 360 - Math.abs(h - pH));
    if (dist > 25 && accents < 3) {
      e.role = "accent";
      accents++;
    } else e.role = dist <= 25 ? "primary tint" : "accent";
    taken.add(e.id);
  }
  for (const e of entries) {
    if (taken.has(e.id)) continue;
    e.role = e.value.usage.text > e.value.usage.background ? "muted text" : e.value.usage.border > e.value.usage.background ? "border" : "neutral";
  }
}

const fromKeyHex = (hex: string): RGBA => parseColor(hex)!;

const lum = (c: RGBA) => {
  const f = (v: number) => ((v /= 255) <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
  return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
};
/** WCAG contrast ratio of two colours. */
export const contrast = (a: RGBA, b: RGBA) => {
  const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
};

export function familySummary(entries: Entry<ColorValue>[]): string {
  const fam: Record<string, Entry<ColorValue>[]> = {};
  for (const e of entries) if (isChromatic(fromKeyHex(e.value.hex))) (fam[e.value.family] ||= []).push(e);
  const parts = Object.entries(fam)
    .sort((a, b) => b[1].length - a[1].length || sum(b[1]) - sum(a[1]))
    .slice(0, 2)
    .map(([f, list]) => {
      const total = sum(list);
      // fewest colours that together cover 80% of the family's area
      let acc = 0, dom = 0;
      for (const x of [...list].sort((a, b) => b.value.share - a.value.share)) {
        if (acc >= total * 0.8) break;
        acc += x.value.share;
        dom++;
      }
      return `${list.length} ${f}${list.length > 1 ? "s" : ""}${list.length > 1 ? (dom < list.length ? `, ${dom} dominate${dom === 1 ? "s" : ""}` : ", used evenly") : ""}`;
    });
  return parts.join(" · ");
}
const sum = (l: Entry<ColorValue>[]) => l.reduce((s, e) => s + e.value.share, 0);

// ---------------- fonts ----------------
export interface FontFile {
  family: string;
  weight: string;
  style: string;
  file: string;
}

/**
 * The font files the pages registered, per family, weight and style. With `runDir` each file is
 * read: where the @font-face rule leaves the weight at 400 (as sites do that register every weight
 * as a family of its own), a static file's own weight and style are taken instead.
 */
export function mapFontFiles(pages: RawPage[], cssTexts: Map<string, string>, fonts: Map<string, CapturedFont>, runDir?: string): FontFile[] {
  const faces: { family: string; src: string; weight: string; style: string; base: string }[] = [];
  for (const p of pages) faces.push(...p.fontFaces);
  for (const [base, css] of cssTexts) {
    for (const block of css.match(/@font-face\s*{[^}]*}/g) || []) {
      const fam = block.match(/font-family\s*:\s*([^;}]+);?/)?.[1]?.replace(/["']/g, "").trim();
      const src = block.match(/src\s*:\s*([^;}]+);?/)?.[1];
      if (!fam || !src) continue;
      faces.push({ family: fam, src, weight: block.match(/font-weight\s*:\s*([^;}]+)/)?.[1]?.trim() || "400", style: block.match(/font-style\s*:\s*([^;}]+)/)?.[1]?.trim() || "normal", base });
    }
  }
  const out: FontFile[] = [];
  const seen = new Set<string>();
  for (const f of faces) {
    for (const m of f.src.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/g)) {
      let abs: string;
      try {
        abs = new URL(m[1], f.base).href;
      } catch {
        continue;
      }
      const cap = fonts.get(abs);
      if (cap) {
        let { weight, style } = f;
        const info = runDir ? readFontInfo(path.join(runDir, cap.file)) : null;
        // Only where the rule left the weight at its default: a site that declares 100 or 700 means it.
        if (info && !info.variable && /^(400|normal)$/.test(weight.trim())) {
          weight = String(info.weight);
          if (info.italic) style = "italic";
        }
        const k = `${f.family}|${weight}|${style}`;
        if (!seen.has(k)) {
          seen.add(k);
          out.push({ family: f.family, weight, style, file: cap.file });
        }
        break;
      }
    }
  }
  return out;
}

const infoCache = new Map<string, FontInfo | null>();
function readFontInfo(file: string): FontInfo | null {
  if (!infoCache.has(file)) {
    let info: FontInfo | null = null;
    try {
      info = fontInfo(fs.readFileSync(file));
    } catch {
      // gone or unreadable
    }
    infoCache.set(file, info);
  }
  return infoCache.get(file)!;
}

/**
 * One typeface registered under several names (a family per weight, the same name in two cases:
 * "FuturaRS20_EL_Light", "FuturaRS20_EL_Bold", "FuturaRS20_el_light") becomes one family, and each
 * name's text is counted at the weight its file really has. Rewrites the pages' rendered families,
 * text styles, buttons and font faces, and the files' family names, in place, before the families
 * are summed up. Names that differ in more than weight and style words stay apart.
 */
export function unifyFamilies(pages: RawPage[], files: FontFile[]): void {
  const names = new Set<string>();
  for (const p of pages) {
    for (const fam of Object.keys(p.fontsUsed)) names.add(fam);
    for (const s of p.textStyles) names.add(s.family);
    for (const b of p.buttons) names.add(b.family);
  }
  for (const f of files) names.add(f.family);
  const chars = new Map<string, number>();
  for (const p of pages) for (const [fam, v] of Object.entries(p.fontsUsed)) chars.set(fam, (chars.get(fam) || 0) + v.chars);
  const groups = new Map<string, string[]>();
  for (const n of names) {
    const { key } = familyStem(n);
    if (!key) continue;
    groups.set(key, [...(groups.get(key) || []), n]);
  }
  const alias = new Map<string, { family: string; weight?: number; italic?: boolean }>();
  for (const members of groups.values()) {
    const stems = members.map((m) => ({ m, ...familyStem(m) }));
    // Only names that carry a weight or style word are merged (or renamed when alone).
    if (!stems.some((x) => x.weight !== undefined || x.italic !== undefined)) continue;
    const lead = [...stems].sort((a, b) => (chars.get(b.m) || 0) - (chars.get(a.m) || 0))[0];
    for (const x of stems) {
      // The weight of a name: its one static file, else the word in its name.
      const own = files.filter((f) => f.family === x.m);
      const fileWeight = own.length === 1 && /^\d+$/.test(own[0].weight) ? Number(own[0].weight) : undefined;
      alias.set(x.m, { family: lead.stem, weight: fileWeight ?? x.weight, italic: x.italic || (own.length === 1 && own[0].style === "italic") || undefined });
    }
  }
  if (!alias.size) return;
  const as = (fam: string, weight: number) => {
    const a = alias.get(fam);
    return a ? { family: a.family, weight: a.weight ?? weight } : { family: fam, weight };
  };
  for (const p of pages) {
    const used: RawPage["fontsUsed"] = {};
    for (const [fam, v] of Object.entries(p.fontsUsed)) {
      const a = alias.get(fam);
      const name = a?.family ?? fam;
      const into = (used[name] ||= { chars: 0, weights: {}, loaded: v.loaded, stack: v.stack });
      into.chars += v.chars;
      into.loaded ||= v.loaded;
      for (const [w, n] of Object.entries(v.weights)) {
        const real = String(a?.weight ?? w);
        into.weights[real] = (into.weights[real] || 0) + n;
      }
    }
    p.fontsUsed = used;
    for (const s of p.textStyles) Object.assign(s, as(s.family, s.weight));
    for (const b of p.buttons) Object.assign(b, as(b.family, b.weight));
    for (const f of p.fontFaces) {
      const a = alias.get(f.family);
      if (a) {
        f.family = a.family;
        if (a.weight) f.weight = String(a.weight);
      }
    }
  }
  for (const f of files) {
    const a = alias.get(f.family);
    if (!a) continue;
    f.family = a.family;
    if (a.weight && f.weight === "400") f.weight = String(a.weight);
    if (a.italic) f.style = "italic";
  }
}

export const cssFamilyName = (family: string) => `bo-${family.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}`;

const GENERIC = /^(system-ui|-apple-system|blinkmacsystemfont|sans-serif|serif|monospace|arial|helvetica|helvetica neue|times new roman|georgia|segoe ui|roboto)$/i;

export function familyEntries(pages: RawPage[], files: FontFile[]): Entry<FontFamilyValue>[] {
  const agg = new Map<string, { chars: number; weights: Record<string, number>; pages: Map<string, number>; heading: number; body: number }>();
  let total = 0;
  for (const p of pages) {
    for (const [fam, v] of Object.entries(p.fontsUsed)) {
      const a = agg.get(fam) || { chars: 0, weights: {} as Record<string, number>, pages: new Map<string, number>(), heading: 0, body: 0 };
      a.chars += v.chars;
      total += v.chars;
      for (const [w, n] of Object.entries(v.weights)) a.weights[w] = (a.weights[w] || 0) + n;
      a.pages.set(p.url, (a.pages.get(p.url) || 0) + v.chars);
      agg.set(fam, a);
    }
    for (const s of p.textStyles) {
      const a = agg.get(s.family);
      if (!a) continue;
      if (s.size >= 24) a.heading += s.chars;
      else a.body += s.chars;
    }
  }
  const out: Entry<FontFamilyValue>[] = [];
  for (const [fam, a] of [...agg.entries()].sort((x, y) => y[1].chars - x[1].chars)) {
    const share = a.chars / (total || 1);
    if (share < 0.015 && a.heading < 15) continue;
    if (/^(ui-|system-ui|-apple-system|blinkmacsystemfont|sans-serif|serif|monospace|menlo|consolas|courier)/i.test(fam) && share < 0.2) continue;
    const ff = files.filter((f) => f.family === fam);
    const usage = a.heading > a.body ? "headlines" : a.heading > a.body * 0.05 ? "headlines, body & UI" : "body & UI";
    out.push({
      id: nid("font"),
      value: {
        family: fam,
        cssFamily: ff.length ? cssFamilyName(fam) : undefined,
        weights: Object.entries(a.weights)
          .filter(([, n]) => n > 3)
          .map(([w]) => Number(w))
          .sort((x, y) => x - y),
        files: ff.map((f) => ({ file: f.file, weight: f.weight, style: f.style })),
        usage,
        share,
      },
      role: usage === "headlines" ? "display" : "text",
      source: "observed",
      confidence: GENERIC.test(fam) ? 0.4 : 0.9,
      evidence: [...a.pages.entries()].slice(0, 5).map(([u, n]) => ({ page: u, where: "rendered text", count: n })),
    });
  }
  // Make sure a display face comes first when there is one.
  return out.slice(0, 4);
}

// ---------------- text styles ----------------
export function textStyleEntries(pages: RawPage[], families: Entry<FontFamilyValue>[]): Entry<TextStyleValue>[] {
  type Agg = { s: RawPage["textStyles"][number]; chars: number; count: number; pages: Map<string, number>; samples: string[]; kinds: Record<string, number>; homeTop: number };
  const agg = new Map<string, Agg>();
  pages.forEach((p, i) => {
    for (const s of p.textStyles) {
      const k = [s.family, Math.round(s.size), s.weight, s.transform].join("|");
      const a: Agg = agg.get(k) || { s, chars: 0, count: 0, pages: new Map(), samples: [], kinds: {}, homeTop: Infinity };
      a.chars += s.chars;
      a.count += s.count;
      a.pages.set(p.url, (a.pages.get(p.url) || 0) + s.count);
      a.kinds[s.kind] = (a.kinds[s.kind] || 0) + s.chars;
      if (i === 0) a.homeTop = Math.min(a.homeTop, s.top);
      for (const t of s.samples) if (a.samples.length < 6 && !a.samples.includes(t)) a.samples.push(t);
      agg.set(k, a);
    }
  });
  const css = (fam: string) => families.find((f) => f.value.family === fam)?.value.cssFamily;
  const mk = (a: Agg, role: string, conf = 0.8): Entry<TextStyleValue> => ({
    id: nid("type"),
    value: {
      family: a.s.family,
      cssFamily: css(a.s.family),
      size: Math.round(a.s.size),
      weight: a.s.weight,
      lineHeight: a.s.lineHeight,
      letterSpacing: a.s.letterSpacing,
      transform: a.s.transform,
      color: a.s.color ? toHex(fromKey(a.s.color)) : undefined,
      sample: pickSample(a.samples, role),
    },
    role,
    source: "observed",
    confidence: Math.min(0.95, conf + a.pages.size * 0.03),
    evidence: [...a.pages.entries()].slice(0, 5).map(([u, n]) => ({ page: u, where: Object.entries(a.kinds).sort((x, y) => y[1] - x[1])[0][0] + " elements", count: n })),
  });
  const list = [...agg.values()];
  const dominantKind = (a: Agg) => Object.entries(a.kinds).sort((x, y) => y[1] - x[1])[0][0];

  // body
  // A monospaced face sets running text rarely; on product sites it mostly sets code in mock-ups
  // (Linear's Berkeley Mono), so it counts for less when choosing the body style.
  const mono = (a: Agg) => /mono|code|courier|consolas|menlo/i.test(a.s.family);
  const bodyWeight = (a: Agg) => a.chars * (mono(a) ? 0.3 : 1);
  const body = list.filter((a) => a.s.size >= 13 && a.s.size <= 21 && ["body", "text"].includes(dominantKind(a))).sort((a, b) => bodyWeight(b) - bodyWeight(a))[0];
  const baseSize = body ? body.s.size : 16;
  // headings: distinct sizes clearly above body
  const heads = list
    .filter((a) => a.s.size >= Math.max(baseSize * 1.2, 20) && a.chars >= 8 && !["button", "link"].includes(dominantKind(a)))
    .sort((a, b) => b.s.size - a.s.size);
  const chosen: Agg[] = [];
  for (const h of heads) {
    if (chosen.some((c) => Math.abs(c.s.size - h.s.size) < 2)) {
      const twin = chosen.find((c) => Math.abs(c.s.size - h.s.size) < 2)!;
      if (h.chars > twin.chars * 2) chosen[chosen.indexOf(twin)] = h;
      continue;
    }
    chosen.push(h);
  }
  // Keep the hero size plus the most used heading sizes, max 4.
  const topHeads = [chosen[0], ...chosen.slice(1).sort((a, b) => b.chars * b.count - a.chars * a.count).slice(0, 3)].filter(Boolean).sort((a, b) => b.s.size - a.s.size);
  const out: Entry<TextStyleValue>[] = topHeads.map((h, i) => mk(h, `Heading ${i + 1}`, i === 0 ? 0.85 : 0.75));
  if (body) out.push(mk(body, "Body", 0.9));
  const small = list.filter((a) => a.s.size < baseSize - 1 && a.s.size >= 10 && a !== body && ["body", "text"].includes(dominantKind(a))).sort((a, b) => b.chars - a.chars)[0];
  const eyebrow = list.filter((a) => a.s.transform === "uppercase" && a.s.size <= 15 && a.chars > 5).sort((a, b) => b.count - a.count)[0];
  if (eyebrow) out.push(mk(eyebrow, "Eyebrow", 0.7));
  else if (small) out.push(mk(small, "Small", 0.7));
  const link = list.filter((a) => dominantKind(a) === "link").sort((a, b) => b.count - a.count)[0];
  if (link) out.push(mk(link, "Link", 0.75));
  return out;
}

function pickSample(samples: string[], role: string): string {
  const s = [...samples].sort((a, b) => b.length - a.length);
  if (role.startsWith("Heading")) return samples.find((x) => x.length >= 8 && x.length <= 70) || samples[0] || "";
  if (role === "Body") return s.find((x) => x.length > 60 && x.length < 260) || s[0] || "";
  return samples[0] || "";
}

export function scaleEntry(styles: Entry<TextStyleValue>[], pages: RawPage[]): Entry<ScaleValue> | null {
  const body = styles.find((s) => s.role === "Body");
  const base = body?.value.size || 16;
  const sizes = new Map<number, number>();
  for (const p of pages) for (const s of p.textStyles) if (s.chars >= 6) sizes.set(Math.round(s.size), (sizes.get(Math.round(s.size)) || 0) + s.chars);
  const list = [...sizes.entries()].filter(([, n]) => n >= 20).map(([s]) => s).sort((a, b) => a - b);
  if (list.length < 3) return null;
  const heads = list.filter((s) => s > base * 1.1);
  const max = heads.length ? heads[heads.length - 1] : base;
  const steps = Math.max(1, heads.length);
  const ratio = Math.pow(max / base, 1 / steps);
  const named: [number, string][] = [[1.067, "Minor second"], [1.125, "Major second"], [1.2, "Minor third"], [1.25, "Major third"], [1.333, "Perfect fourth"], [1.414, "Augmented fourth"], [1.5, "Perfect fifth"], [1.618, "Golden ratio"]];
  const near = named.reduce((b, n) => (Math.abs(n[0] - ratio) < Math.abs(b[0] - ratio) ? n : b));
  return {
    id: nid("scale"),
    value: { sizes: list, base, ratio: Math.round(ratio * 1000) / 1000, ratioName: Math.abs(near[0] - ratio) < 0.04 ? near[1] : "Custom" },
    role: "type scale",
    source: "observed",
    confidence: 0.7,
    evidence: pages.slice(0, 4).map((p) => ({ page: p.url, where: "font sizes of rendered text", count: p.textStyles.length })),
  };
}

// ---------------- shape & space ----------------
export function shapeEntries(pages: RawPage[]) {
  const radii = new Map<number, { count: number; where: Record<string, number>; pages: Set<string> }>();
  const shadows = new Map<string, { count: number; pages: Set<string> }>();
  const spacing = new Map<number, number>();
  for (const p of pages) {
    for (const [r, v] of Object.entries(p.radii)) {
      const k = Number(r);
      const a = radii.get(k) || { count: 0, where: {}, pages: new Set() };
      a.count += v.count;
      for (const [w, n] of Object.entries(v.where)) a.where[w] = (a.where[w] || 0) + n;
      a.pages.add(p.url);
      radii.set(k, a);
    }
    for (const [s, n] of Object.entries(p.shadows)) {
      const clean = cleanShadow(s);
      if (!clean) continue;
      const a = shadows.get(clean) || { count: 0, pages: new Set() };
      a.count += n;
      a.pages.add(p.url);
      shadows.set(clean, a);
    }
    for (const [v, n] of Object.entries(p.spacing)) spacing.set(Number(v), (spacing.get(Number(v)) || 0) + n);
  }
  const rEntries = [...radii.entries()]
    .sort((a, b) => b[1].count - a[1].count)
    .slice(0, 5)
    .sort((a, b) => a[0] - b[0])
    .map(([px, v]) => ({
      id: nid("radius"),
      value: { px, label: px >= 9999 ? "pill" : px <= 4 ? "subtle" : px <= 12 ? "soft" : "round" },
      role: px >= 9999 ? "pill" : "corner",
      source: "observed" as const,
      confidence: Math.min(0.95, 0.4 + v.count / 40),
      evidence: [...v.pages].slice(0, 4).map((u) => ({ page: u, where: Object.entries(v.where).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([w]) => w).join(", "), count: v.count })),
    }));
  const sEntries = [...shadows.entries()]
    .sort((a, b) => b[1].count - a[1].count)
    .slice(0, 3)
    .map(([s, v]) => ({ id: nid("shadow"), value: s, role: "elevation", source: "observed" as const, confidence: Math.min(0.9, 0.4 + v.count / 20), evidence: [...v.pages].slice(0, 4).map((u) => ({ page: u, where: "box-shadow", count: v.count })) }));
  const top = [...spacing.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10);
  const div8 = top.filter(([v]) => v % 8 === 0).length / (top.length || 1);
  const div4 = top.filter(([v]) => v % 4 === 0).length / (top.length || 1);
  const baseUnit = div8 >= 0.7 ? 8 : div4 >= 0.7 ? 4 : null;
  const spEntries = top
    .slice(0, 8)
    .sort((a, b) => a[0] - b[0])
    .map(([px, n]) => ({ id: nid("space"), value: { px }, role: "spacing", source: "observed" as const, confidence: 0.6, evidence: [{ page: pages[0]?.url || "", where: "padding, gap and margin values", count: n }] }));
  return { radii: rEntries, shadows: sEntries, spacing: spEntries, baseUnit };
}

function cleanShadow(s: string): string | null {
  const layers = s.split(/,(?![^(]*\))/).map((x) => x.trim());
  const keep = layers.filter((l) => {
    const c = l.match(/(rgba?|oklch|oklab|color)\([^)]*\)/)?.[0];
    const col = c ? parseColor(c) : null;
    if (col && col.a < 0.01) return false;
    const nums = (l.replace(/(rgba?|oklch|oklab|color)\([^)]*\)/, "").match(/-?[\d.]+px/g) || []).map(parseFloat);
    return nums.some((n) => n !== 0);
  });
  return keep.length ? keep.join(", ") : null;
}

// ---------------- motion ----------------
const EASE_NAMES: Record<string, string> = {
  "cubic-bezier(0.4, 0, 0.2, 1)": "standard ease-in-out",
  "cubic-bezier(0, 0, 0.2, 1)": "ease-out",
  "cubic-bezier(0.4, 0, 1, 1)": "ease-in",
  "cubic-bezier(0.22, 1, 0.36, 1)": "expressive ease-out (quint)",
  "cubic-bezier(0.16, 1, 0.3, 1)": "expressive ease-out (expo)",
  "cubic-bezier(0.25, 0.1, 0.25, 1)": "ease",
  "cubic-bezier(0.44, 0, 0.56, 1)": "Framer ease-in-out",
  ease: "ease (browser default)",
  "ease-in-out": "ease-in-out",
  "ease-out": "ease-out",
  linear: "linear",
};

/** A transition on one of these is something appearing, when a scroll sets it off. */
const APPEARS = /^(opacity|transform|translate|scale|rotate|clip-path|filter)$/;
/** How much a transition seen playing on a hover counts, against one that is only declared. */
const PLAYED_WEIGHT = 3;
const ELEMENT_WORDS: Record<string, [string, string]> = {
  button: ["button", "buttons"],
  link: ["link", "links"],
  card: ["card", "cards"],
  media: ["picture", "pictures"],
  section: ["section", "sections"],
  other: ["element", "elements"],
};

/**
 * Durations and easings. Transitions (what a hover or a click changes) come first, by how often
 * they are set; entrance animations (what runs once as the page appears) are their own entries,
 * role "entrance", so a fade-in on 132 elements does not pass for the site's interaction speed.
 * Counts in the evidence are per page.
 *
 * Since the motion watcher, a page also says what was seen playing (`played`). A transition seen
 * on a hover has the role "hover" and counts three times a declaration; what fades or slides in
 * as the page is scrolled has the role "reveal". A page captured before that has none of these
 * fields and is read exactly as it was.
 */
export function motionEntries(pages: RawPage[]) {
  type Acc = { count: number; props: Record<string, number>; pages: Map<string, number> };
  /** What was seen playing at one duration: how many elements, of which kind, on which page, with which easing. */
  type Plays = { n: number; easings: Record<string, number>; pages: Map<string, Record<string, number>> };
  const d = new Map<number, Acc>();
  const anim = new Map<number, Acc>();
  const e = new Map<string, { count: number; pages: Map<string, number> }>();
  const hover = new Map<number, Plays>();
  const reveal = new Map<number, Plays>();
  const onLoad = new Map<number, Plays>();
  /** Elements still waiting at opacity 0, by duration: a hint of a reveal, no more (a hover overlay waits the same way). */
  const waiting = new Map<number, Plays>();
  const add = (into: Map<number, Acc>, ms: number, n: number, props: Record<string, number>, page: string) => {
    const a: Acc = into.get(ms) || { count: 0, props: {}, pages: new Map() };
    a.count += n;
    for (const [k, c] of Object.entries(props)) a.props[k] = (a.props[k] || 0) + c;
    a.pages.set(page, (a.pages.get(page) || 0) + n);
    into.set(ms, a);
  };
  const play = (into: Map<number, Plays>, ms: number, n: number, element: string, easing: string, page: string) => {
    const a: Plays = into.get(ms) || { n: 0, easings: {}, pages: new Map() };
    a.n += n;
    if (easing) a.easings[easing] = (a.easings[easing] || 0) + n;
    const els = a.pages.get(page) || {};
    els[element] = (els[element] || 0) + n;
    a.pages.set(page, els);
    into.set(ms, a);
  };
  const ease = (k: string, weight: number, page: string, n: number) => {
    const a = e.get(k) || { count: 0, pages: new Map() };
    a.count += weight;
    a.pages.set(page, (a.pages.get(page) || 0) + n);
    e.set(k, a);
  };
  const finite = (a: { duration: number; iterations: number }) => a.duration > 0 && a.duration < 5000 && a.iterations !== Infinity && (a.iterations as unknown) !== null && a.iterations !== -1;
  /** Hover transitions' properties, kept apart from the declared counts so the evidence stays what was declared. */
  const hoverProps = new Map<number, Record<string, number>>();
  for (const p of pages) {
    for (const [ms, v] of Object.entries(p.durations)) {
      // Older captures counted animations here as the property "animation".
      const { animation, ...props } = v.props;
      const n = v.count - (animation || 0);
      if (n > 0) add(d, Number(ms), n, props, p.url);
      if (animation) add(anim, Number(ms), animation, { animation }, p.url);
    }
    // What was seen playing, each element once per duration and phase.
    const once = new Set<string>();
    /** Animations that turned out to answer a scroll or a hover: not entrances. */
    const elsewhere = new Map<number, number>();
    const atLoad = new Map<number, number>();
    for (const m of p.played ?? []) {
      const ms = Math.round(m.duration);
      if (!finite(m)) continue;
      const key = `${m.phase}|${m.type}|${ms}|${m.target}`;
      if (once.has(key)) continue;
      once.add(key);
      if (m.type === "transition") {
        if (m.phase === "hover") {
          play(hover, ms, 1, m.element, m.easing, p.url);
          const props = hoverProps.get(ms) || {};
          if (m.name) props[m.name] = (props[m.name] || 0) + 1;
          hoverProps.set(ms, props);
          if (m.easing && m.easing !== "linear") ease(m.easing, PLAYED_WEIGHT, p.url, 1);
        } else if (m.phase === "scroll" && APPEARS.test(m.name)) play(reveal, ms, 1, m.element, m.easing, p.url);
      } else if (m.phase === "load") {
        play(onLoad, ms, 1, m.element, m.easing, p.url);
        atLoad.set(ms, (atLoad.get(ms) || 0) + 1);
      } else {
        if (m.phase === "scroll") play(reveal, ms, 1, m.element, m.easing, p.url);
        elsewhere.set(ms, (elsewhere.get(ms) || 0) + 1);
      }
    }
    for (const [ms, v] of Object.entries(p.reveals ?? {})) {
      const n = Number(ms);
      if (n > 0 && n < 5000 && v.count > 0) play(waiting, n, v.count, "other", Object.entries(v.easings).sort((a, b) => b[1] - a[1])[0]?.[0] || "", p.url);
    }
    // Entrance animations: those still running when the page was measured, those elements name,
    // and those seen starting as the page loaded are three views of the same ones, so the largest
    // count stands, less the ones that answered a scroll or a hover.
    const listed = new Map<number, number>();
    for (const a of p.animations || []) {
      if (!finite(a)) continue;
      listed.set(Math.round(a.duration), (listed.get(Math.round(a.duration)) || 0) + 1);
      if (a.easing && a.easing !== "linear") ease(a.easing, 0.25, p.url, 1); // an entrance easing counts for less than an interaction's
    }
    const named = new Map<number, number>();
    for (const a of p.declaredAnimations ?? []) if (finite(a)) named.set(a.duration, (named.get(a.duration) || 0) + a.count);
    for (const ms of new Set([...listed.keys(), ...named.keys(), ...atLoad.keys()])) {
      const n = Math.max(listed.get(ms) || 0, named.get(ms) || 0, atLoad.get(ms) || 0) - (elsewhere.get(ms) || 0);
      if (n > 0) add(anim, ms, n, { animation: n }, p.url);
    }
    for (const [k, n] of Object.entries(p.easings)) {
      if (k === "linear") continue;
      ease(k, n, p.url, n);
    }
  }
  // A duration declared only for fading or moving, and seen doing that on scroll, is the reveal, not an interaction.
  for (const ms of reveal.keys()) {
    const declared = d.get(ms);
    if (declared && !hover.has(ms) && Object.keys(declared.props).every((prop) => APPEARS.test(prop))) d.delete(ms);
  }
  for (const [ms, props] of hoverProps) if (!d.has(ms)) d.set(ms, { count: 0, props, pages: new Map() });

  const propName = (p: string) => (p === "animation" ? "entrance animations" : p === "all" ? "all properties" : p.replace(/-/g, " "));
  const topOf = (counts: Record<string, number>) => Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0] || "";
  /** "3 buttons", "2 buttons and 1 link". */
  const elementsSeen = (els: Record<string, number>) =>
    Object.entries(els)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 2)
      .map(([k, n]) => `${n} ${(ELEMENT_WORDS[k] || ELEMENT_WORDS.other)[n === 1 ? 0 : 1]}`)
      .join(" and ");
  const total = (els: Record<string, number>) => Object.values(els).reduce((a, b) => a + b, 0);
  /** What the watcher adds to a value; nothing at all for a page captured before it. */
  const seen = (plays: Plays | undefined, trigger: NonNullable<MotionValue["trigger"]>): Partial<MotionValue> => (plays ? { trigger, plays: plays.n, ...(topOf(plays.easings) ? { easing: topOf(plays.easings) } : {}) } : {});
  const weight = (ms: number, v: Acc) => v.count + PLAYED_WEIGHT * (hover.get(ms)?.n || 0);
  const entry = (ms: number, v: Acc, entrance: boolean): Entry<MotionValue> => {
    const hovered = entrance ? undefined : hover.get(ms);
    const topProp = topOf(hovered ? hoverProps.get(ms) || v.props : v.props);
    const declared = [...v.pages.entries()].slice(0, 4).map(([u, n]) => ({ page: u, where: entrance ? `entrance animation on ${n} element${n === 1 ? "" : "s"}` : `transition on ${Object.keys(v.props).slice(0, 3).map(propName).join(", ")}`, count: n }));
    const n = entrance ? v.count : weight(ms, v);
    return {
      id: nid("dur"),
      value: { value: `${ms}ms`, ms, name: entrance ? "entrance animations" : propName(topProp), ...(entrance ? seen(onLoad.get(ms), "load") : seen(hovered, "hover")) },
      role: entrance ? "entrance" : hovered ? "hover" : ms <= 200 ? "micro" : ms <= 450 ? "standard" : "expressive",
      source: "observed",
      confidence: hovered ? Math.min(0.95, 0.7 + n / 60) : Math.min(0.9, 0.4 + n / 60),
      evidence: [...(hovered ? [...hovered.pages.entries()].slice(0, 4).map(([u, els]) => ({ page: u, where: `seen on hovering ${elementsSeen(els)}`, count: total(els) })) : []), ...declared],
    };
  };
  // "entrance" in the wording on purpose: readers that weigh entries by their evidence take a reveal for what it is.
  const revealEntry = (ms: number, played: Plays | undefined, still: Plays | undefined): Entry<MotionValue> => {
    const n = (played?.n || 0) + (still?.n || 0);
    return {
      id: nid("dur"),
      value: { value: `${ms}ms`, ms, name: "scroll reveal", ...seen(played, "scroll"), ...(!played && still && topOf(still.easings) ? { easing: topOf(still.easings) } : {}) },
      role: "reveal",
      source: "observed",
      confidence: played ? Math.min(0.9, 0.5 + n / 20) : 0.3,
      evidence: [
        ...(played ? [...played.pages.entries()].slice(0, 4).map(([u, els]) => ({ page: u, where: `entrance on scroll, seen on ${elementsSeen(els)}`, count: total(els) })) : []),
        ...(still ? [...still.pages.entries()].slice(0, played ? 1 : 4).map(([u, els]) => ({ page: u, where: `entrance waiting off screen on ${total(els)} element${total(els) === 1 ? "" : "s"}`, count: total(els) })) : []),
      ],
    };
  };
  const top = (m: Map<number, Acc>, n: number, by: (ms: number, v: Acc) => number = (_, v) => v.count) => [...m.entries()].sort((a, b) => by(...b) - by(...a)).slice(0, n);
  const transitions = top(d, 4, weight).map(([ms, v]) => entry(ms, v, false));
  const entrances = top(anim, transitions.length >= 3 ? 1 : 2).map(([ms, v]) => entry(ms, v, true));
  // One reveal: the duration seen most on scroll; without any, the one most elements wait with (two or more, not a quick overlay).
  const revealed = [...reveal.entries()].sort((a, b) => b[1].n - a[1].n)[0];
  const stillWaiting = [...waiting.entries()].filter(([ms, v]) => ms >= 300 && v.n >= 2).sort((a, b) => b[1].n - a[1].n)[0];
  const reveals = revealed ? [revealEntry(revealed[0], revealed[1], waiting.get(revealed[0]))] : stillWaiting ? [revealEntry(stillWaiting[0], undefined, stillWaiting[1])] : [];
  const durations: Entry<MotionValue>[] = [...transitions, ...entrances, ...reveals];
  const easings: Entry<MotionValue>[] = [...e.entries()]
    .sort((a, b) => b[1].count - a[1].count)
    .slice(0, 3)
    .map(([k, v]) => ({ id: nid("ease"), value: { value: k, name: EASE_NAMES[k] || "custom curve" }, role: "easing", source: "observed", confidence: Math.min(0.9, 0.4 + v.count / 40), evidence: [...v.pages.entries()].slice(0, 4).map(([u, n]) => ({ page: u, where: "transition-timing-function / animation easing", count: n })) }));
  return { durations, easings };
}

/** What a site says about its motion beyond durations: the animation libraries it loads, and whether it has rules for visitors who asked for less motion. */
export function motionFacts(pages: RawPage[], stylesheets: Iterable<string> = []): { libraries: string[]; reducedMotion: boolean } {
  const libraries = MOTION_LIBRARIES.filter((l) => pages.some((p) => (p.libraries ?? []).includes(l)));
  let reducedMotion = pages.some((p) => p.reducedMotion === true);
  // A stylesheet from another origin cannot be read inside the page; the capture kept its text.
  if (!reducedMotion) for (const css of stylesheets) if (css.includes("prefers-reduced-motion")) reducedMotion = true;
  return { libraries, reducedMotion };
}

// ---------------- components ----------------
export function buttonEntries(pages: RawPage[], families: Entry<FontFamilyValue>[]): Entry<ButtonValue>[] {
  const groups = new Map<string, { b: RawButton; count: number; pages: Set<string>; texts: string[]; topY: number }>();
  pages.forEach((p) => {
    for (const b of p.buttons) {
      if (!b.background && !b.borderColor) continue;
      if (!/[a-z]{2}/i.test(b.text) || b.text.length > 32 || b.height > 72) continue;
      const bg = b.background ? fromKey(b.background) : null;
      if (bg && bg.a < 0.3 && !b.borderColor) continue;
      const k = [b.background, b.color, b.borderColor, b.radius, Math.round(b.size), b.weight, b.family].join("|");
      const g = groups.get(k) || { b, count: 0, pages: new Set(), texts: [], topY: Infinity };
      g.count++;
      g.pages.add(p.url);
      if (!g.texts.includes(b.text)) g.texts.push(b.text);
      g.topY = Math.min(g.topY, b.y);
      groups.set(k, g);
    }
  });
  const list = [...groups.values()];
  const chroma = (g: (typeof list)[number]) => (g.b.background ? (isChromatic(fromKey(g.b.background)) ? 2 : 1) : 0);
  const primary = list.sort((a, b) => chroma(b) - chroma(a) || b.count * b.pages.size - a.count * a.pages.size)[0];
  const sScore = (g: (typeof list)[number]) => g.pages.size * 3 + Math.min(g.count, 6) + (g.topY < 150 ? 4 : 0) + (g.b.height >= 34 ? 2 : 0);
  const secondary = list.filter((g) => g !== primary && g.b.background !== primary?.b.background).sort((a, b) => sScore(b) - sScore(a))[0];
  const css = (fam: string) => families.find((f) => f.value.family === fam)?.value.cssFamily;
  const toEntry = (g: (typeof list)[number], role: string): Entry<ButtonValue> => ({
    id: nid("button"),
    value: {
      text: g.texts.sort((a, b) => a.length - b.length).find((t) => t.length >= 4) || g.texts[0],
      background: g.b.background ? toHex(fromKey(g.b.background)) : null,
      color: toHex(flatten(fromKey(g.b.color), g.b.background ? fromKey(g.b.background) : fromKey(g.b.canvas))),
      borderColor: g.b.borderColor ? toHex(flatten(fromKey(g.b.borderColor), fromKey(g.b.canvas))) : null,
      borderWidth: g.b.borderWidth,
      radius: g.b.radius,
      paddingX: g.b.paddingX,
      paddingY: g.b.paddingY,
      height: g.b.height,
      family: g.b.family,
      cssFamily: css(g.b.family),
      size: g.b.size,
      weight: g.b.weight,
      letterSpacing: g.b.letterSpacing,
      transform: g.b.transform,
      shadow: g.b.shadow ? cleanShadow(g.b.shadow) : null,
    },
    role,
    label: g.texts.slice(0, 4).join(" · "),
    source: "observed",
    confidence: Math.min(0.95, 0.5 + g.count * 0.05 + g.pages.size * 0.05),
    evidence: [...g.pages].slice(0, 5).map((u) => ({ page: u, where: `button "${g.texts[0]}"`, count: g.count })),
  });
  return [primary && toEntry(primary, "primary button"), secondary && toEntry(secondary, "secondary button")].filter(Boolean) as Entry<ButtonValue>[];
}

export function cardEntry(pages: RawPage[]): Entry<CardValue> | null {
  const groups = new Map<string, { c: RawCard; count: number; pages: Set<string> }>();
  for (const p of pages)
    for (const c of p.cards) {
      const k = [c.background, c.borderColor, c.radius, c.shadow ? cleanShadow(c.shadow) : ""].join("|");
      const g = groups.get(k) || { c, count: 0, pages: new Set() };
      g.count++;
      g.pages.add(p.url);
      groups.set(k, g);
    }
  // A card has an edge of its own: rounded corners, a border or a shadow. A block that only differs
  // from the page by its colour (a half-width section, a band) is a card only when nothing else is.
  const score = (g: { c: RawCard; count: number; pages: Set<string> }) =>
    Math.min(g.count, 8) + g.pages.size * 2 + (g.c.radius > 0 ? 6 : 0) + (g.c.borderColor || g.c.shadow ? 4 : 0) - (g.c.radius === 0 && !g.c.borderColor && !g.c.shadow ? 8 : 0) - (g.c.w >= 560 && g.c.radius === 0 ? 4 : 0);
  const best = [...groups.values()].sort((a, b) => score(b) - score(a))[0];
  if (!best) return null;
  const c = best.c;
  const canvas = fromKey(c.canvas);
  return {
    id: nid("card"),
    value: {
      background: c.background ? toHex(fromKey(c.background)) : null,
      borderColor: c.borderColor ? toHex(flatten(fromKey(c.borderColor), canvas)) : null,
      borderWidth: c.borderWidth,
      radius: c.radius,
      shadow: c.shadow ? cleanShadow(c.shadow) : null,
      padding: c.padding,
      canvas: toHex(canvas),
    },
    role: "card",
    source: "observed",
    confidence: Math.min(0.9, 0.4 + best.count * 0.05),
    evidence: [...best.pages].slice(0, 5).map((u) => ({ page: u, where: `card-like container (${c.w}×${c.h}px)`, count: best.count })),
  };
}

// ---------------- copy ----------------
export function copyEntries(pages: RawPage[]) {
  const seen = new Set<string>();
  const heads: { text: string; size: number; page: string; order: number }[] = [];
  pages.forEach((p, pi) =>
    p.copy.headlines.forEach((h, i) => {
      const t = h.text.trim();
      if (seen.has(t.toLowerCase()) || /cookie|privacy|consent/i.test(t)) return;
      seen.add(t.toLowerCase());
      heads.push({ text: t, size: h.size, page: p.url, order: pi * 1000 + i });
    })
  );
  const headlines = heads
    .sort((a, b) => b.size - a.size || a.order - b.order)
    .slice(0, 14)
    .map((h) => ({ id: nid("copy"), value: h.text, role: "headline", source: "observed" as const, confidence: 1, evidence: [{ page: h.page, where: `headline at ${Math.round(h.size)}px` }] }));
  const btnCount = new Map<string, { n: number; page: string }>();
  for (const p of pages) for (const b of p.copy.buttons) btnCount.set(b, { n: (btnCount.get(b)?.n || 0) + 1, page: btnCount.get(b)?.page || p.url });
  const buttons = [...btnCount.entries()]
    .filter(([t]) => t.length > 1 && !/^(product|solutions|resources|company|menu|close)$/i.test(t))
    .sort((a, b) => b[1].n - a[1].n)
    .slice(0, 10)
    .map(([t, v]) => ({ id: nid("copy"), value: t, role: "button label", source: "observed" as const, confidence: 1, evidence: [{ page: v.page, where: "button label", count: v.n }] }));
  const bseen = new Set<string>();
  const body: Entry<string>[] = [];
  for (const p of pages)
    for (const b of p.copy.body) {
      if (bseen.has(b) || /cookie|privacy|consent/i.test(b)) continue;
      bseen.add(b);
      if (body.length < 12) body.push({ id: nid("copy"), value: b, role: "body copy", source: "observed", confidence: 1, evidence: [{ page: p.url, where: "paragraph" }] });
    }
  return { headlines, buttons, body };
}
