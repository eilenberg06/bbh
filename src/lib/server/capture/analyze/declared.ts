// Reads what a brand guideline site *declares*. Deterministic parser; Claude can refine it.
import type { RawPage } from "../crawl/crawl";

export interface DeclaredColor {
  name: string;
  hex: string;
  group?: string;
  role?: string;
  page: string;
}
export interface DeclaredTypeface {
  family: string;
  foundry?: string;
  role?: string;
  weights: number[];
  page: string;
}
export interface DeclaredStyle {
  name: string;
  family: string;
  size: number;
  lineHeight: number | null;
  weight: number;
  letterSpacing: number;
  usage?: string;
  page: string;
}
/** A duration or a timing function the guidelines state for motion. */
export interface DeclaredMotion {
  durations: { ms: number; hover: boolean; page: string }[];
  easings: { value: string; page: string }[];
}
export interface Declared {
  /** Missing where the guidelines say nothing about motion. */
  motion?: DeclaredMotion;
  colors: DeclaredColor[];
  typefaces: DeclaredTypeface[];
  scale: DeclaredStyle[];
  rules: { text: string; page: string }[];
  logos: { url: string; name: string; page: string }[];
  by: "parser" | "claude";
}

const STOP = /^(copy|hex|rgb|cmyk|hsl|hsb|pantone|ral|download|copy as css|copied!?|click to copy)$/i;

/**
 * A hex code. It ends where a hex digit does not follow, or where a capitalised word begins:
 * swatches often run the code straight into the next swatch's name ("#B4472BOven ink",
 * "#F6EFE4Field moss"), which \b would not split.
 */
const HEX = /#([0-9a-fA-F]{6}(?![0-9a-fA-F])|[0-9a-fA-F]{6}(?=[A-Z][a-z])|[0-9a-fA-F]{3}(?![0-9a-zA-Z]))/g;

/** A colour's name in a piece of text, if it has one: a few words, not codes or numbers. */
function nameIn(text: string): string | undefined {
  const parts = text.split(/\t|\s{2,}|\s[|·•–]\s|:\s/).map((x) => x.replace(/[:·•|]/g, " ").replace(/\s+/g, " ").trim()).filter(Boolean);
  for (const part of parts.reverse()) {
    if (STOP.test(part) || part.length > 32 || /^\d/.test(part) || /\d+\s*,\s*\d+/.test(part)) continue;
    if (/^[\p{L}][\p{L}\d\s'&./-]{0,30}$/u.test(part) && !/^(rgb|cmyk|hsl|pantone|hex|ral)\b/i.test(part)) return part;
  }
  return undefined;
}

/** Weight words in prose ("Fraunces Semibold", "DM Sans Regular and Bold"). */
const PROSE_WEIGHTS: [RegExp, number][] = [
  [/^(thin|hairline)$/i, 100],
  [/^(extra|ultra)-?light$/i, 200],
  [/^light$/i, 300],
  [/^(regular|book|roman|normal)$/i, 400],
  [/^medium$/i, 500],
  [/^(semi|demi)-?bold$/i, 600],
  [/^bold$/i, 700],
  [/^(extra|ultra)-?bold$/i, 800],
  [/^(black|heavy)$/i, 900],
];

/** Usage rules stated in prose: sentences that tell the reader what to do or never to do. */
function rulesIn(pages: RawPage[]): { text: string; page: string }[] {
  const out: { text: string; page: string }[] = [];
  const seen = new Set<string>();
  for (const p of pages)
    for (const sentence of p.text.split(/(?<=[.!?])\s+|\n+/)) {
      const t = sentence.replace(/\s+/g, " ").trim();
      if (t.length < 16 || t.length > 200 || seen.has(t.toLowerCase())) continue;
      if (!/^(never|always|don't|do not|avoid|keep|use|only|make sure|minimum|maximum|leave)\b|\b(never|always|must|must not|should not|shouldn't)\b/i.test(t)) continue;
      // Pointers to forms, templates and tools are instructions for staff, not rules of the brand.
      if (/(->|→)\s*$|\bthis (form|template|gpt|prompt|chatbot|link|page|tool)\b|\bclick\b|\bdownload\b/i.test(t)) continue;
      seen.add(t.toLowerCase());
      out.push({ text: t, page: p.url });
      if (out.length >= 24) return out;
    }
  return out;
}

/**
 * Motion stated in prose or a table: durations ("220 ms", "0.3s") and timing functions
 * (cubic-bezier(...), ease-out) in a sentence that is about motion. A number elsewhere on the
 * page ("72 hours", "96 pixels") is none of these.
 */
function motionIn(pages: RawPage[]): DeclaredMotion | undefined {
  const durations: DeclaredMotion["durations"] = [];
  const easings: DeclaredMotion["easings"] = [];
  for (const p of pages)
    for (const sentence of p.text.split(/(?<=[.!?])\s+|\n+/)) {
      if (sentence.length > 300 || !/\b(transitions?|motion|animat\w+|easing|eases?|hover\w*|durations?)\b/i.test(sentence)) continue;
      const hover = /\bhover/i.test(sentence);
      for (const m of sentence.matchAll(/(\d+(?:\.\d+)?)\s*(ms|milliseconds?|s|sec|seconds?)\b/gi)) {
        const ms = Math.round(parseFloat(m[1]) * (/^m/i.test(m[2]) ? 1 : 1000));
        if (ms < 50 || ms > 3000 || durations.some((d) => d.ms === ms) || durations.length >= 6) continue;
        durations.push({ ms, hover, page: p.url });
      }
      for (const m of sentence.matchAll(/cubic-bezier\(\s*-?[\d.]+\s*,\s*-?[\d.]+\s*,\s*-?[\d.]+\s*,\s*-?[\d.]+\s*\)|\bease-in-out\b|\bease-out\b|\bease-in\b/gi)) {
        // Written the way a browser reports it, so it meets the same curve measured on the site.
        const value = m[0].toLowerCase().replace(/\s+/g, "").replace(/,/g, ", ");
        if (easings.some((x) => x.value === value) || easings.length >= 4) continue;
        easings.push({ value, page: p.url });
      }
    }
  return durations.length || easings.length ? { durations, easings } : undefined;
}

/**
 * What guideline pages declare. `known` are the typefaces the website renders: a guideline page
 * that names one of them in prose declares it, even where the page itself loads it under another
 * name ("font-inter-regular") or shows it only as pictures.
 */
export function parseDeclared(pages: RawPage[], known: string[] = []): Declared {
  const colors: DeclaredColor[] = [];
  const seen = new Set<string>();
  const scale: DeclaredStyle[] = [];
  for (const p of pages) {
    const lines = p.text.split("\n").map((l) => l.trim()).filter(Boolean);
    const headingSet = new Set(p.headings);
    let group: string | undefined;
    lines.forEach((line, i) => {
      if (headingSet.has(line)) group = line;
      for (const m of line.matchAll(HEX)) {
        let hex = m[1].toUpperCase();
        if (hex.length === 3) hex = hex.split("").map((c) => c + c).join("");
        hex = "#" + hex;
        if (seen.has(hex)) continue;
        // The name comes before the code: on the same line, else on the lines just above (a
        // swatch shows "Crust rust" and then "#B4472B"; a table row has the name in the cell before).
        const before = nameIn(line.slice(0, m.index));
        let name = before ?? "";
        for (let j = i - 1; j >= Math.max(0, i - 4) && !name; j--) {
          const l = lines[j];
          const hexes = l.match(HEX);
          // The line above may hold the previous swatch's code and then this swatch's name.
          const candidate = hexes ? nameIn(l.slice(l.lastIndexOf(hexes.at(-1)!) + hexes.at(-1)!.length)) : nameIn(l);
          if (candidate) name = candidate;
          if (hexes) break;
        }
        if (!name) continue; // a hex with no name is probably a gradient stop / sample
        seen.add(hex);
        colors.push({ name, hex, group, page: p.url });
      }
      const sm = line.match(/^([A-Z][\w\s]{1,28}?)\s+(\d{3})\s*[·|,•]\s*(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)(?:\s*[·|,•]\s*(-?[\d.]+)\s*(em|%)?)?/);
      if (sm) {
        const name = lines[i - 1] && lines[i - 1].length < 30 ? lines[i - 1] : sm[1];
        const ls = sm[5] ? parseFloat(sm[5]) / (sm[6] === "%" ? 100 : 1) : 0;
        const usage = lines[i + 1] && lines[i + 1].length > 25 && lines[i + 1].length < 90 ? lines[i + 1] : undefined;
        scale.push({ name, family: sm[1].trim(), weight: +sm[2], size: +sm[3], lineHeight: +sm[4], letterSpacing: ls, usage, page: p.url });
      }
    });
  }

  // Typefaces: fonts loaded on the guideline pages AND named in their text.
  const typefaces: DeclaredTypeface[] = [];
  const allText = pages.map((p) => p.text).join("\n");
  const fams = new Map<string, { weights: Set<number>; page: string; chars: number }>();
  for (const p of pages)
    for (const [fam, v] of Object.entries(p.fontsUsed)) {
      const a = fams.get(fam) || { weights: new Set<number>(), page: p.url, chars: 0 };
      Object.keys(v.weights).forEach((w) => a.weights.add(+w));
      a.chars += v.chars;
      fams.set(fam, a);
    }
  // A page about type ("Typography", "typeface", "font") makes one mention of a loaded face enough.
  const aboutType = /typograph|typeface|\bfonts?\b|schrift/i.test(allText);
  for (const fam of known) {
    if (fams.has(fam) || [...fams.keys()].some((f) => sameFamily(f, fam))) continue;
    if (!aboutType || normFamily(fam).length < 3) continue;
    const re = new RegExp(`\\b${normFamily(fam).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i");
    const page = pages.find((p) => re.test(p.text));
    if (page) fams.set(fam, { weights: new Set<number>(), page: page.url, chars: 0 });
  }
  for (const [fam, a] of fams) {
    const base = normFamily(fam);
    if (!base) continue;
    const re = new RegExp(`\\b${base.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "gi");
    const mentions = (allText.match(re) || []).length;
    const inScale = scale.some((s) => normFamily(s.family) === base);
    if (mentions >= 2 || inScale || (mentions >= 1 && aboutType)) {
      const declaredWeights = [...new Set(scale.filter((s) => normFamily(s.family) === base).map((s) => s.weight))];
      // What the prose says around the name: its role and the weights named right after it.
      const sentence = allText.split(/(?<=[.!?])\s+|\n+/).find((x) => new RegExp(re.source, "i").test(x)) ?? "";
      const after = sentence.slice(sentence.search(new RegExp(re.source, "i")) + base.length).split(/[.;,(]/)[0];
      const proseWeights = after
        .split(/\s+(?:and|&|or|und)\s+|\s+/i)
        .map((w) => PROSE_WEIGHTS.find(([r]) => r.test(w.trim()))?.[1])
        .filter((w): w is number => !!w);
      const role = /headline|heading|display|title|überschrift/i.test(sentence) && !/body|text|interface|copy|\bui\b/i.test(sentence.split(new RegExp(re.source, "i"))[0] + "")
        ? "headlines"
        : /body|text|interface|copy|\bui\b|fließtext/i.test(sentence)
          ? "body & UI"
          : undefined;
      typefaces.push({ family: fam, role, weights: declaredWeights.length ? declaredWeights.sort() : proseWeights.length ? [...new Set(proseWeights)].sort() : [...a.weights].sort(), page: a.page });
    }
  }

  const logos: Declared["logos"] = [];
  const lseen = new Set<string>();
  for (const p of pages)
    for (const l of p.links) {
      if (/\.svg(\?|$)/i.test(l.href) && /logo|wordmark|mark/i.test(l.href) && !lseen.has(l.href)) {
        lseen.add(l.href);
        logos.push({ url: l.href, name: decodeURIComponent(l.href.split("/").pop() || ""), page: p.url });
      }
    }
  // Several hexes sharing one label (e.g. "Soft") are gradient stops, not named colours.
  const nameCount = new Map<string, number>();
  for (const c of colors) nameCount.set(c.name, (nameCount.get(c.name) || 0) + 1);
  for (const c of colors)
    if ((nameCount.get(c.name) || 0) > 1 || /gradient/i.test(c.group || "")) {
      c.role = "gradient";
      c.name = `${c.name} gradient stop`;
    }
  const motion = motionIn(pages);
  return { colors, typefaces, scale, rules: rulesIn(pages), logos, ...(motion ? { motion } : {}), by: "parser" };
}

/** "ABC Diatype Variable" -> "diatype" so declared and loaded names can be compared. */
export function normFamily(f: string): string {
  return f
    .toLowerCase()
    .replace(/["']/g, "")
    .replace(/\b(abc|gt|pp|ff|tt|nb)\b/g, "")
    .replace(/\b(variable|var|vf|text|display|pro|std|web|webfont|regular|book|headline|mono\s?)\b/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function sameFamily(a: string, b: string): boolean {
  const x = normFamily(a), y = normFamily(b);
  return !!x && !!y && (x === y || x.startsWith(y + " ") || y.startsWith(x + " ") || x.replace(/\s/g, "") === y.replace(/\s/g, ""));
}
