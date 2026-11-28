// components/Cover/preview.html — per the Design System type's cover.md:
// 3–5 colour blocks at full value (a quarter to a half of the cover), ONE pattern
// chosen from what the system says about itself, the name as the figure bottom-left.
// Every fill, stroke and rx is a class bound to a token; one inline SVG; no motion.
import { parseColor, luminance, toOklch, isChromatic, type RGBA } from "../capture/color.ts";
import type { ColorToken, Token } from "./design-system.ts";

interface CoverInput {
  title: string;
  tagline: string;
  tokens: ColorToken[];
  radius: Token[];
  spacing: Token[];
  families: Record<string, string>;
  displayKey: string;
  displayIsSerif: boolean;
  displayIsMono: boolean;
  pillHeavy: boolean;
}

const W = 960, H = 288, ART_X = 480, ART_W = 480;

function rng(seed: string) {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => ((h = Math.imul(h ^ (h >>> 15), 2246822507) ^ Math.imul(h ^ (h >>> 13), 3266489909)) >>> 0) / 4294967296;
}

export function buildCover(x: CoverInput): string {
  const resolve = (name: string, depth = 0): RGBA | null => {
    const t = x.tokens.find((k) => k.name === name);
    if (!t || depth > 16) return null;
    const v = typeof t.value === "string" ? t.value : Object.values(t.value)[0];
    const m = /^\{(.+)\}$/.exec(v);
    return m ? resolve(m[1], depth + 1) : parseColor(v);
  };
  const has = (n: string) => x.tokens.some((t) => t.name === n);
  const L = (c: RGBA) => luminance(c);
  const contrastBetween = (a: RGBA, b: RGBA) => (Math.max(L(a), L(b)) + 0.05) / (Math.min(L(a), L(b)) + 0.05);

  const groundName = has("background") ? "background" : x.tokens[0]?.name;
  const ground = resolve(groundName) || { r: 255, g: 255, b: 255, a: 1 };
  const inkName = has("text") ? "text" : x.tokens.find((t) => { const c = resolve(t.name); return c && contrastBetween(c, ground) >= 7; })?.name || groundName;
  const mutedName = has("text-muted") && contrastBetween(resolve("text-muted")!, ground) >= 4.5 ? "text-muted" : inkName;

  // Candidate block colours: palette tokens (not aliases), visible on the ground, distinct from each other.
  const palette = x.tokens
    .filter((t) => typeof t.value === "string" && !/^\{/.test(t.value) && !/gradient|stop/i.test(t.name))
    .map((t) => ({ name: t.name, c: resolve(t.name)! }))
    .filter((p) => p.c && contrastBetween(p.c, ground) >= 1.18);
  const primaryName = has("primary") ? "primary" : palette.filter((p) => isChromatic(p.c)).sort((a, b) => toOklch(b.c).C - toOklch(a.c).C)[0]?.name;
  const prim = primaryName ? resolve(primaryName) : null;
  const hueDist = (a: RGBA, b: RGBA) => { const d = Math.abs(toOklch(a).H - toOklch(b).H); return Math.min(d, 360 - d); };
  const accent = palette
    .filter((p) => isChromatic(p.c) && (!prim || hueDist(p.c, prim) > 40) && toOklch(p.c).L < 0.85)
    .sort((a, b) => toOklch(b.c).C - toOklch(a.c).C)[0];
  const tint = palette
    .filter((p) => p.name !== accent?.name && toOklch(p.c).L >= 0.78 && (!prim || !isChromatic(p.c) || hueDist(p.c, prim) < 40) && contrastBetween(p.c, ground) >= 1.18)
    .sort((a, b) => toOklch(b.c).C - toOklch(a.c).C)[0];
  const blocks: { cls: string; token: string }[] = [];
  if (primaryName) blocks.push({ cls: "brand", token: primaryName });
  if (tint) blocks.push({ cls: "tint", token: tint.name });
  blocks.push({ cls: "deep", token: inkName });
  if (accent) blocks.push({ cls: "accent", token: accent.name });

  // Scales: gutters, pitch and corners from the tokens.
  const pxOf = (v: string) => (v.endsWith("px") ? parseFloat(v) : v.endsWith("rem") ? parseFloat(v) * 16 : parseFloat(v));
  const near = (list: Token[], want: number) => [...list].filter((t) => pxOf(t.value) < 9999).sort((a, b) => Math.abs(pxOf(a.value) - want) - Math.abs(pxOf(b.value) - want))[0];
  const gutTok = near(x.spacing, 16), pitchTok = near(x.spacing, 24), insetTok = near(x.spacing, 24);
  const gut = gutTok ? pxOf(gutTok.value) : 16;
  const pitch = pitchTok ? pxOf(pitchTok.value) : 24;
  const inset = insetTok ? pxOf(insetTok.value) : 24;
  const blkTok = near(x.radius, 12);
  const smallTok = near(x.radius, 6);
  const blkR = blkTok ? pxOf(blkTok.value) : 0;
  const smR = smallTok ? pxOf(smallTok.value) : 0;
  const pillTok = x.radius.find((r) => r.value === "9999px");

  // The pattern row (cover.md), chosen from what this system says about itself.
  const row = x.pillHeavy && pillTok ? "pills" : x.displayIsMono ? "dots" : x.displayIsSerif ? "rules" : "tiles";
  const why = {
    pills: `actions and tags are pills (\`${pillTok?.name}\`), the most repeated shape on the site`,
    dots: "a monospaced display face and a strict grid read technical",
    rules: "a serif display face reads editorial: a few hairlines across the blocks",
    tiles: "a modular, dense UI: tiles cut by the radius scale",
  }[row];

  // ---- name sizing (zone ≤ 440px wide, 64–120px)
  const factor = x.displayIsMono ? 0.62 : x.displayIsSerif ? 0.55 : 0.6;
  const words = x.title.split(" ");
  const fits = (lines: string[], size: number) => Math.max(...lines.map((l) => l.length)) * factor * size <= 440;
  const heightOk = (n: number, size: number) => n * size * 0.95 + 20 + gut * 2 + inset <= H - inset;
  let lines = [x.title];
  let size = 120;
  while (size > 64 && (!fits(lines, size) || !heightOk(lines.length, size))) size -= 2;
  if (!fits(lines, size) && words.length > 1) {
    let best: string[] = lines, bestW = Infinity;
    for (let i = 1; i < words.length; i++) {
      const l = [words.slice(0, i).join(" "), words.slice(i).join(" ")];
      const w = Math.max(...l.map((s) => s.length));
      if (w < bestW) { bestW = w; best = l; }
    }
    lines = best;
    size = 120;
    while (size > 64 && (!fits(lines, size) || !heightOk(2, size))) size -= 2;
  }
  const band = !fits(lines, size);
  if (band) {
    lines = [x.title];
    size = 64;
    while (size > 24 && Math.max(...lines.map((l) => l.length)) * factor * size > W - inset * 2) size -= 2;
  }

  // ---- geometry
  const r = rng(x.title);
  const shapes: string[] = [];
  const rect = (cls: string, X: number, Y: number, w: number, h: number, rx: number) => shapes.push(`<rect class="${cls}" x="${X}" y="${Y}" width="${w}" height="${h}" rx="${rx}"/>`);
  const boxW = band ? W : ART_W;
  const boxH = band ? 112 : H;
  const bottom = boxH - (band ? 0 : inset);
  const placed: Record<string, { x: number; y: number; w: number; h: number }> = {};
  if (!band) {
    // One tall brand slab bled off the top, satellites stepping down, the ink block bleeding off the right.
    const slab = { x: gut, y: -gut, w: 9 * gut, h: bottom + gut };
    const tintB = { x: slab.x + slab.w + gut, y: Math.round(boxH * 0.34), w: 8 * gut, h: 0 };
    tintB.h = bottom - tintB.y;
    const deep = { x: tintB.x + tintB.w + gut, y: Math.round(boxH * 0.14), w: boxW, h: 0 };
    deep.h = bottom - deep.y;
    const acc = { x: tintB.x, y: deep.y, w: 4 * gut, h: Math.max(pitch, tintB.y - deep.y - gut) };
    for (const b of blocks) {
      const g = b.cls === "brand" ? slab : b.cls === "tint" ? tintB : b.cls === "deep" ? deep : acc;
      placed[b.cls] = g;
      rect(`${b.cls} blk`, g.x, g.y, g.w, g.h, blkR);
    }
  } else {
    // Top band: a strip of unequal blocks across the full width.
    let X = -gut;
    const widths = [0.34, 0.18, 0.3, 0.18];
    blocks.forEach((b, i) => {
      const w = Math.round(widths[i % widths.length] * W);
      placed[b.cls] = { x: X, y: -gut, w: w - gut, h: boxH + gut };
      rect(`${b.cls} blk`, X, -gut, w - gut, boxH + gut, blkR);
      X += w;
    });
  }

  const pat: string[] = [];
  const host = placed.tint || placed.deep || placed.brand;
  if (row === "pills") {
    const ph = Math.max(6, Math.round(pitch / 3));
    const rx = ph / 2;
    let count = 0;
    for (let y = host.y + host.h - pitch; y > host.y + pitch && count < 22; y -= pitch) {
      let X = host.x + gut;
      while (X < host.x + host.w - gut && count < 22) {
        const w = [2, 3, 4, 5, 6][Math.floor(r() * 5)] * (gut / 2);
        if (X + w > host.x + host.w - gut) break;
        if (r() > 0.4 + ((y - host.y) / host.h) * 0.5) { X += w + gut / 2; continue; } // thins upward
        pat.push(`<rect class="pill" x="${X}" y="${y}" width="${w}" height="${ph}" rx="${rx}"/>`);
        count++;
        X += w + gut / 2;
      }
    }
    if (placed.brand) for (let i = 0; i < 3; i++) pat.push(`<rect class="pill cut" x="${placed.brand.x + gut}" y="${placed.brand.y + placed.brand.h - pitch * (i + 1) - gut}" width="${[4, 3, 2][i] * (gut / 2)}" height="${ph}" rx="${rx}"/>`);
  } else if (row === "dots") {
    const d = placed.deep || host;
    let n = 0;
    for (let y = d.y + pitch; y < d.y + d.h - gut && n < 60; y += pitch) for (let X = d.x + pitch; X < Math.min(d.x + d.w, boxW) - gut && n < 60; X += pitch, n++) pat.push(`<circle class="dot" cx="${X}" cy="${y}" r="${Math.max(1.5, gut / 8)}"/>`);
  } else if (row === "rules") {
    for (let i = 1; i <= 4; i++) {
      const y = Math.round(bottom - i * pitch * 2);
      if (y < 0) break;
      pat.push(`<line class="rule" x1="0" y1="${y}" x2="${boxW}" y2="${y}"/>`);
    }
  } else {
    const d = placed.deep || host;
    const t = pitch;
    let n = 0;
    for (let y = d.y + gut; y + t <= d.y + d.h - gut && n < 24; y += t + gut / 2)
      for (let X = d.x + gut; X + t <= Math.min(d.x + d.w, boxW) - gut / 2 && n < 24; ) {
        const wide = r() < 0.25 && X + 2 * t + gut / 2 <= Math.min(d.x + d.w, boxW) - gut / 2;
        const w = wide ? 2 * t + gut / 2 : t;
        pat.push(`<rect class="tile${r() < 0.3 && placed.tint ? " alt" : ""}" x="${X}" y="${y}" width="${w}" height="${t}" rx="${smR}"/>`);
        X += w + gut / 2;
        n++;
      }
  }

  const blockLine = blocks.map((b) => `${b.token} ${Math.round(placed[b.cls]?.w ?? 0)}×${Math.round(placed[b.cls]?.h ?? 0)}`).join(" · ");
  const derivation = [
    `blocks      ${blockLine} — on ${groundName}`,
    `arrangement ${band ? "a full-width top band of unequal blocks (the name is too wide for its zone)" : "one tall slab bled off the top, satellites stepping down, the ink block bleeding off the right"}`,
    `pattern     ${row}: ${why}`,
    `scales      gutters ${gutTok?.name ?? "16px"}, pitch ${pitchTok?.name ?? "24px"}, inset ${insetTok?.name ?? "24px"}; corners ${blkTok?.name ?? "0"}${row === "tiles" ? `, tiles ${smallTok?.name}` : ""}${row === "pills" ? `, pills rx half their height (${pillTok?.name})` : ""}`,
  ];

  const css = [
    `html, body { margin: 0; height: 100%; }`,
    `body { background: var(--${groundName}); color: var(--${inkName}); font-family: var(--font-${x.displayKey}); overflow: hidden; }`,
    `.cover { position: relative; width: ${W}px; height: ${H}px; overflow: hidden; }`,
    band ? `.art { position: absolute; top: 0; left: 0; width: ${W}px; height: ${boxH}px; overflow: hidden; }` : `.art { position: absolute; top: 0; left: ${ART_X}px; width: ${ART_W}px; height: ${H}px; overflow: hidden; }`,
    `.art svg { display: block; overflow: visible; }`,
    ...blocks.map((b) => `.${b.cls} { fill: var(--${b.token}); }`),
    `.blk { rx: ${blkTok ? `var(--${blkTok.name})` : 0}; }`,
    row === "pills" ? `.pill { fill: var(--${primaryName || inkName}); }\n.pill.cut { fill: var(--${tint?.name || groundName}); }` : "",
    row === "dots" ? `.dot { fill: var(--${groundName}); }` : "",
    row === "rules" ? `.rule { stroke: var(--${has("border") ? "border" : inkName}); stroke-width: 1; }` : "",
    row === "tiles" ? `.tile { fill: var(--${primaryName || groundName}); rx: ${smallTok ? `var(--${smallTok.name})` : 0}; }\n.tile.alt { fill: var(--${tint?.name || groundName}); }` : "",
    `.words { position: absolute; left: ${insetTok ? `var(--${insetTok.name})` : "24px"}; ${band ? `right: ${insetTok ? `var(--${insetTok.name})` : "24px"}; top: ${boxH + gut * 2}px;` : `bottom: ${insetTok ? `var(--${insetTok.name})` : "24px"}; max-width: 440px;`} }`,
    `.name { margin: 0; font-size: ${size}px; line-height: ${lines.length > 1 ? 0.95 : 0.92}; font-weight: ${x.displayIsSerif ? 400 : 600}; letter-spacing: -0.02em; color: var(--${inkName}); }`,
    `.tag { margin: ${gutTok ? `var(--${gutTok.name})` : "16px"} 0 0 2px; font-size: 14px; line-height: 20px; color: var(--${mutedName}); }`,
  ].filter(Boolean);

  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
  return `<!-- @dsCard height=${H} -->
<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${esc(x.title)}</title>
<style>
${css.join("\n")}
</style>
</head>
<body>
<div class="cover">
<div class="art" aria-hidden="true">
<svg viewBox="0 0 ${boxW} ${boxH}" width="${boxW}" height="${boxH}">
<!--
${derivation.map((d) => "  " + d.replace(/--/g, "–")).join("\n")}
-->
${shapes.join("\n")}
${pat.join("\n")}
</svg>
</div>
<div class="words">
<h1 class="name">${lines.map(esc).join("<br>")}</h1>
${x.tagline ? `<p class="tag">${esc(x.tagline.length > 90 ? x.tagline.slice(0, 89) + "…" : x.tagline)}</p>` : ""}
</div>
</div>
</body>
</html>
`;
}
