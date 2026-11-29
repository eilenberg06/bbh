// Joins what the guidelines declare with what the live site does, and phrases disagreements as questions.
import type { Entry, ColorValue, FontFamilyValue, TextStyleValue, MotionValue, Conflict, Evidence } from "../types";
import type { Declared } from "./declared";
import { sameFamily } from "./declared";
import { hexDelta, hueFamily, parseColor, isChromatic } from "../color";
import { nid, shortUrl } from "./observed";

const pct = (n: number) => (n >= 0.1 ? `${Math.round(n * 100)}%` : n >= 0.01 ? `${(n * 100).toFixed(1)}%` : "<1%");

const ROLE_FROM_GROUP = (group = "", role = ""): string => {
  const g = `${group} ${role}`.toLowerCase();
  if (/primary/.test(g)) return "primary";
  if (/accent|secondary|highlight/.test(g)) return "accent";
  if (/gradient/.test(g)) return "gradient";
  if (/background/.test(g)) return "background";
  if (/text/.test(g)) return "text";
  if (/neutral|grey|gray|base/.test(g)) return "neutral";
  return role || "brand";
};

export function mergeColors(observed: Entry<ColorValue>[], declared: Declared | null): { colors: Entry<ColorValue>[]; conflicts: Conflict[] } {
  const conflicts: Conflict[] = [];
  if (!declared || !declared.colors.length) return { colors: observed, conflicts };
  const colors = observed.map((e) => ({ ...e, evidence: [...e.evidence] }));
  const unused: { d: Declared["colors"][number]; entry: Entry<ColorValue> }[] = [];
  // Pair declared and observed colours closest-first, so "Offwhite" wins #FCFAF5 over "White".
  const pairs: { d: Declared["colors"][number]; c: Entry<ColorValue>; dE: number }[] = [];
  for (const d of declared.colors) for (const c of colors) pairs.push({ d, c, dE: hexDelta(c.value.hex, d.hex) });
  pairs.sort((a, b) => a.dE - b.dE);
  const matchedD = new Set<Declared["colors"][number]>();
  const matchedC = new Set<string>();
  for (const { d, c, dE } of pairs) {
    if (dE >= 0.025) break;
    if (matchedD.has(d) || matchedC.has(c.id)) continue;
    matchedD.add(d);
    matchedC.add(c.id);
    c.source = "both";
    c.value.name = d.name;
    c.value.group = d.group;
    c.evidence.unshift({ page: d.page, where: `guidelines${d.group ? ` · ${d.group}` : ""} · “${d.name}”` });
    c.confidence = Math.min(0.99, c.confidence + 0.2);
    if (dE > 0.004) c.label = `declared ${d.hex}, renders as ${c.value.hex}`;
    const declaredRole = ROLE_FROM_GROUP(d.group, d.role);
    if (c.role === "neutral" || c.role === "primary tint" || c.role === "muted text") c.role = declaredRole === "brand" ? c.role : declaredRole;
  }
  for (const d of declared.colors) {
    if (matchedD.has(d)) continue;
    const rgb = parseColor(d.hex)!;
    const ranked = colors.filter((c) => c.source === "observed").map((c) => ({ c, dE: hexDelta(c.value.hex, d.hex) })).sort((a, b) => a.dE - b.dE);
    const best = ranked[0];
    const declEvidence: Evidence = { page: d.page, where: `guidelines${d.group ? ` · ${d.group}` : ""} · “${d.name}”` };
    const entry: Entry<ColorValue> = {
      id: nid("color"),
      value: { hex: d.hex, share: 0, name: d.name, group: d.group, family: hueFamily(rgb), usage: { background: 0, text: 0, border: 0, graphic: 0 } },
      role: ROLE_FROM_GROUP(d.group, d.role),
      source: "declared",
      confidence: 0.9,
      evidence: [declEvidence],
    };
    colors.push(entry);
    if (d.role === "gradient") continue;
    if (best && best.dE < 0.07 && best.c.value.family === hueFamily(rgb) && best.c.value.share > 0.001) {
      conflicts.push({
        id: nid("q"),
        topic: "colour",
        question: `The site uses ${best.c.value.hex} where the guidelines specify ${d.name} ${d.hex}. Same colour drifting, or a different one?`,
        declared: d.hex,
        observed: best.c.value.hex,
        related: [entry.id, best.c.id],
        evidence: [declEvidence, ...best.c.evidence.slice(0, 2)],
      });
    } else unused.push({ d, entry });
  }
  if (unused.length) {
    const names = unused.map((u) => u.d.name);
    const list = names.length > 3 ? `${names.slice(0, 3).join(", ")} and ${names.length - 3} more` : names.join(names.length === 2 ? " and " : ", ");
    conflicts.push({
      id: nid("q"),
      topic: "colour",
      question: `The guidelines declare ${list}, but ${unused.length === 1 ? "it never appears" : "none of them appear"} on the pages we read. Reserved for campaigns, or no longer in use?`,
      declared: unused.map((u) => u.d.hex).join(" "),
      related: unused.map((u) => u.entry.id),
      evidence: unused.slice(0, 5).map((u) => u.entry.evidence[0]),
    });
  }
  // Prominent colours the guidelines don't mention
  const undeclared = colors
    .filter((c) => c.source === "observed" && isChromatic(parseColor(c.value.hex)!) && ((c.value.share >= 0.005 && c.value.usage.graphic < c.value.share * 0.6) || c.role === "primary"))
    .slice(0, 2);
  for (const c of undeclared) {
    conflicts.push({
      id: nid("q"),
      topic: "colour",
      question: `${c.value.hex} covers ${pct(c.value.share)} of the live site (${c.evidence[0]?.where || "various elements"}) but isn't in the guidelines. Should it be added to the palette?`,
      observed: c.value.hex,
      related: [c.id],
      evidence: c.evidence.slice(0, 3),
    });
  }
  return { colors, conflicts };
}

/**
 * Motion the guidelines state, joined with what the site does. A stated duration the site also
 * uses becomes "both"; one it does not use is added as declared, role "hover" when the guideline
 * speaks of hovering, else by its length. Durations differ too freely for a question to the team.
 */
export function mergeMotion<M extends { durations: Entry<MotionValue>[]; easings: Entry<MotionValue>[] }>(observed: M, declared: Declared | null): M {
  const stated = declared?.motion;
  if (!stated || (!stated.durations.length && !stated.easings.length)) return observed;
  const durations = observed.durations.map((x) => ({ ...x, evidence: [...x.evidence] }));
  const easings = observed.easings.map((x) => ({ ...x, evidence: [...x.evidence] }));
  for (const s of stated.durations) {
    const ev: Evidence = { page: s.page, where: `guidelines · motion · ${s.ms} ms${s.hover ? " on hover" : ""}` };
    const match = durations.find((x) => x.value.ms === s.ms && x.role !== "entrance" && x.role !== "reveal") ?? durations.find((x) => x.value.ms === s.ms);
    if (match) {
      match.source = "both";
      match.evidence.unshift(ev);
      match.confidence = Math.min(0.99, match.confidence + 0.2);
    } else
      durations.push({ id: nid("dur"), value: { value: `${s.ms}ms`, ms: s.ms, name: "stated in the guidelines", ...(s.hover ? { trigger: "hover" as const } : {}) }, role: s.hover ? "hover" : s.ms <= 200 ? "micro" : s.ms <= 450 ? "standard" : "expressive", source: "declared", confidence: 0.9, evidence: [ev] });
  }
  for (const s of stated.easings) {
    const ev: Evidence = { page: s.page, where: `guidelines · motion · ${s.value}` };
    const match = easings.find((x) => x.value.value.replace(/\s+/g, "") === s.value.replace(/\s+/g, ""));
    if (match) {
      match.source = "both";
      match.evidence.unshift(ev);
      match.confidence = Math.min(0.99, match.confidence + 0.2);
    } else easings.push({ id: nid("ease"), value: { value: s.value, name: "stated in the guidelines" }, role: "easing", source: "declared", confidence: 0.9, evidence: [ev] });
  }
  return { ...observed, durations, easings };
}

export function mergeFamilies(observed: Entry<FontFamilyValue>[], declared: Declared | null, guidelineFiles: Entry<FontFamilyValue>[]) {
  const conflicts: Conflict[] = [];
  if (!declared || !declared.typefaces.length) return { families: observed, conflicts };
  const families = observed.map((f) => ({ ...f, evidence: [...f.evidence] }));
  for (const t of declared.typefaces) {
    const ev: Evidence = { page: t.page, where: `guidelines · ${t.family}${t.role ? ` · ${t.role}` : ""}` };
    const match = families.find((f) => sameFamily(f.value.family, t.family));
    if (match) {
      match.source = "both";
      match.label = t.family !== match.value.family ? `declared as “${t.family}”` : match.label;
      match.value.foundry = t.foundry;
      if (t.role) match.value.usage = t.role;
      match.evidence.unshift(ev);
      match.confidence = 0.98;
    } else {
      // Use the guideline site's own font files if it loads this face.
      const g = guidelineFiles.find((f) => sameFamily(f.value.family, t.family));
      const entry: Entry<FontFamilyValue> = {
        id: nid("font"),
        value: { family: t.family, cssFamily: g?.value.cssFamily, weights: t.weights, files: g?.value.files || [], usage: t.role || "declared", share: 0, foundry: t.foundry },
        role: "declared",
        source: "declared",
        confidence: 0.85,
        evidence: [ev],
      };
      families.push(entry);
      conflicts.push({ id: nid("q"), topic: "type", question: `The guidelines name ${t.family}${t.role ? ` for ${t.role}` : ""}, but the live site never renders it. Is a migration pending, or is it print-only?`, declared: t.family, related: [entry.id], evidence: [ev] });
    }
  }
  for (const f of families) {
    if (f.source === "observed" && f.value.share >= 0.04) {
      const rule = declared.rules.find((r) => r.text.toLowerCase().includes(f.value.family.toLowerCase()));
      conflicts.push({
        id: nid("q"),
        topic: "type",
        question: rule
          ? `${f.value.family} sets ${pct(f.value.share)} of the site's text. The guidelines only allow it in one place (“${rule.text}”). Is this use on the marketing site intended?`
          : `${f.value.family} sets ${pct(f.value.share)} of the site's text but isn't in the guidelines. Intentional, or left over?`,
        observed: f.value.family,
        related: [f.id],
        evidence: f.evidence.slice(0, 3),
      });
    }
  }
  return { families, conflicts };
}

export function mergeStyles(observed: Entry<TextStyleValue>[], declared: Declared | null, families: Entry<FontFamilyValue>[]) {
  const conflicts: Conflict[] = [];
  if (!declared || !declared.scale.length) return { styles: observed, conflicts, declaredStyles: [] as Entry<TextStyleValue>[] };
  const css = (fam: string) => families.find((f) => sameFamily(f.value.family, fam))?.value.cssFamily;
  const styles = observed.map((s) => ({ ...s, evidence: [...s.evidence] }));
  const declaredStyles: Entry<TextStyleValue>[] = [];
  for (const d of declared.scale) {
    const ev: Evidence = { page: d.page, where: `guidelines · ${d.name}: ${d.family} ${d.weight} · ${d.size}/${d.lineHeight ?? "–"}${d.letterSpacing ? ` · ${d.letterSpacing}em` : ""}` };
    const match = styles.find((s) => sameFamily(s.value.family, d.family) && Math.abs(s.value.size - d.size) <= 1 && s.source !== "declared");
    if (match) {
      match.source = "both";
      match.label = d.name;
      match.evidence.unshift(ev);
      match.confidence = Math.min(0.99, match.confidence + 0.15);
    }
    declaredStyles.push({
      id: nid("type"),
      value: { family: d.family, cssFamily: css(d.family), size: d.size, weight: d.weight, lineHeight: d.lineHeight, letterSpacing: d.letterSpacing, transform: /eyebrow|overline|label/i.test(d.name) ? "uppercase" : "none", sample: d.usage || d.name },
      role: d.name,
      source: match ? "both" : "declared",
      confidence: 0.9,
      evidence: match ? [ev, ...match.evidence.slice(1, 3)] : [ev],
    });
  }
  // The hero headline is the most visible type decision; check it against the largest declared heading.
  const h1o = styles.find((s) => s.role === "Heading 1");
  const top = [...declared.scale].filter((d) => sameFamily(d.family, h1o?.value.family || "")).sort((a, b) => b.size - a.size)[0];
  if (h1o && top && Math.abs(h1o.value.size - top.size) > 2) {
    conflicts.push({
      id: nid("q"),
      topic: "type",
      question: `The largest headline on the site is ${h1o.value.family} ${h1o.value.size}px, but the guidelines' largest ${top.family} size is ${top.name} at ${top.size}px. Which one is right for heroes?`,
      declared: `${top.size}px`,
      observed: `${h1o.value.size}px`,
      related: [h1o.id],
      evidence: [{ page: top.page, where: `guidelines · ${top.name}` }, ...h1o.evidence.slice(0, 2)],
    });
  }
  return { styles, conflicts, declaredStyles };
}

export function describeShare(e: Entry<ColorValue>) {
  return e.value.share ? pct(e.value.share) : "declared";
}
export { pct, shortUrl };
