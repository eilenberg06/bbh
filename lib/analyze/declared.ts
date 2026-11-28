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
export interface Declared {
  colors: DeclaredColor[];
  typefaces: DeclaredTypeface[];
  scale: DeclaredStyle[];
  rules: { text: string; page: string }[];
  logos: { url: string; name: string; page: string }[];
  by: "parser" | "claude";
}

const STOP = /^(copy|hex|rgb|cmyk|hsl|hsb|pantone|ral|download|copy as css|copied!?|click to copy)$/i;

export function parseDeclared(pages: RawPage[]): Declared {
  const colors: DeclaredColor[] = [];
  const seen = new Set<string>();
  const scale: DeclaredStyle[] = [];
  for (const p of pages) {
    const lines = p.text.split("\n").map((l) => l.trim()).filter(Boolean);
    const headingSet = new Set(p.headings);
    let group: string | undefined;
    lines.forEach((line, i) => {
      if (headingSet.has(line)) group = line;
      for (const m of line.matchAll(/#([0-9a-f]{6}|[0-9a-f]{3})\b/gi)) {
        let hex = m[1].toUpperCase();
        if (hex.length === 3) hex = hex.split("").map((c) => c + c).join("");
        hex = "#" + hex;
        if (seen.has(hex)) continue;
        // name: closest previous short, wordy line
        let name = "";
        if (line.replace(m[0], "").trim().length > 1 && line.length < 40) name = line.replace(m[0], "").replace(/[:·\-–]/g, " ").trim();
        for (let j = i - 1; j >= Math.max(0, i - 4) && !name; j--) {
          const l = lines[j];
          if (STOP.test(l) || /#[0-9a-f]{3,6}/i.test(l) || /^\d/.test(l) || l.length > 32) continue;
          if (/^[A-Za-z][\w\s'&-]{1,30}$/.test(l)) name = l;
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
  for (const [fam, a] of fams) {
    const base = normFamily(fam);
    const re = new RegExp(`\\b${base.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i");
    const mentions = (allText.match(new RegExp(re.source, "gi")) || []).length;
    const inScale = scale.some((s) => normFamily(s.family) === base);
    if (mentions >= 2 || inScale) {
      const declaredWeights = [...new Set(scale.filter((s) => normFamily(s.family) === base).map((s) => s.weight))];
      typefaces.push({ family: fam, weights: declaredWeights.length ? declaredWeights.sort() : [...a.weights].sort(), page: a.page });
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
  return { colors, typefaces, scale, rules: [], logos, by: "parser" };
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
