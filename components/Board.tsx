"use client";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import Link from "next/link";
import type { Brand, Entry, ColorValue, TextStyleValue, FontFamilyValue, ButtonValue, CardValue, Conflict, Source, Evidence } from "@/lib/types";
import Mark from "./Mark";

// ---------- selection / evidence ----------
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyEntry = Entry<any>;
type Sel = { kind: string; title: string; entry?: AnyEntry; conflict?: Conflict; preview?: ReactNode; extra?: ReactNode };

export default function Board({ brand, onShowLog }: { brand: Brand; onShowLog?: () => void }) {
  const [sel, setSel] = useState<Sel | null>(null);
  const id = brand.meta.id;
  const file = (f: string) => `/api/runs/${id}/files/${f}`;
  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && setSel(null);
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);

  const fontCss = useMemo(() => {
    const rules: string[] = [];
    const seen = new Set<string>();
    for (const f of brand.typography.families) {
      if (!f.value.cssFamily) continue;
      for (const ff of f.value.files) {
        const k = `${f.value.cssFamily}|${ff.weight}|${ff.style}`;
        if (seen.has(k)) continue;
        seen.add(k);
        rules.push(`@font-face{font-family:"${f.value.cssFamily}";src:url(${file(ff.file)});font-weight:${ff.weight};font-style:${ff.style};font-display:block}`);
      }
    }
    return rules.join("\n");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [brand]);

  const c = useMemo(() => palette(brand), [brand]);
  const ctx: Ctx = { brand, file, select: setSel, c };

  const sitePages = brand.meta.pages.filter((p) => p.kind === "site").length;
  const guidePages = brand.meta.pages.length - sitePages;

  return (
    <div className="min-h-screen flex flex-col">
      <style>{fontCss}</style>
      <style>{BOARD_CSS}</style>
      <header className="h-12 shrink-0 px-4 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <Mark />
          <span className="text-faint">/</span>
          <span className="text-[13px] font-medium text-ink truncate">{brand.meta.name}</span>
          <a href={brand.meta.url} target="_blank" rel="noreferrer" className="text-[13px] text-muted hover:text-ink-2 truncate">
            {host(brand.meta.url)}
          </a>
          {brand.meta.guidelineUrl && (
            <a href={brand.meta.guidelineUrl} target="_blank" rel="noreferrer" className="text-[13px] text-muted hover:text-ink-2 truncate hidden md:inline">
              + {host(brand.meta.guidelineUrl)}
            </a>
          )}
        </div>
        <div className="flex items-center gap-5 shrink-0">
          <span className="label hidden xl:inline">
            {sitePages} site pages{guidePages ? ` · ${guidePages} guideline pages` : ""} · {(brand.meta.durationMs / 1000).toFixed(0)}s · {brand.meta.analysis.by === "claude" ? "analysed with Claude" : "measured only"}
          </span>
          <Legend />
          {onShowLog && (
            <button onClick={onShowLog} className="text-[12px] text-ink-2 hover:text-ink">
              Process
            </button>
          )}
          <a href={`/api/runs/${id}`} download={`${slugify(brand.meta.name)}-brand.json`} className="text-[12px] text-ink-2 hover:text-ink">
            brand.json
          </a>
          <Link href="/" className="h-7 px-3 rounded-[7px] bg-ink text-white text-[12px] font-medium flex items-center hover:bg-[#2a2a2a]">
            New capture
          </Link>
        </div>
      </header>
      <main className="board px-2 pb-2">
        <LogoTile {...ctx} />
        <SpecimenTile {...ctx} />
        <ColorsTile {...ctx} />
        <ScaleTile {...ctx} />
        <ComponentsTile {...ctx} />
        <ImageryTile {...ctx} />
        <QuestionsTile {...ctx} />
        <VoiceTile {...ctx} />
        <MovesTile {...ctx} />
        <MotionTile {...ctx} />
      </main>
      <Drawer sel={sel} brand={brand} file={file} onClose={() => setSel(null)} />
    </div>
  );
}

const BOARD_CSS = `
.board{display:grid;gap:8px;grid-template-columns:repeat(12,minmax(0,1fr));grid-template-rows:repeat(7,minmax(0,1fr));
grid-template-areas:
"logo logo logo spec spec spec spec spec spec col col col"
"logo logo logo spec spec spec spec spec spec col col col"
"scale scale scale spec spec spec spec spec spec col col col"
"scale scale scale comp comp comp img img img col col col"
"scale scale scale comp comp comp img img img q q q"
"voice voice voice voice voice voice moves moves moves q q q"
"voice voice voice voice voice voice moves moves moves motion motion motion";
height:calc(100vh - 48px);min-height:720px}
@media (max-width:1100px){.board{height:auto;grid-template-columns:1fr 1fr;grid-template-rows:none;grid-auto-rows:minmax(220px,auto);
grid-template-areas:"logo col" "spec spec" "scale comp" "img q" "voice voice" "moves motion"}}
@media (max-width:640px){.board{grid-template-columns:1fr;grid-template-areas:"logo" "spec" "col" "scale" "comp" "img" "q" "voice" "moves" "motion"}}
.clamp2{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.clamp3{display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
.hit{cursor:pointer;transition:box-shadow 140ms ease, background-color 140ms ease, opacity 140ms ease}
.hit:hover{box-shadow:0 0 0 1px rgba(22,22,22,.18)}
.hit:focus{outline:none}.hit:focus-visible{outline:1.5px solid rgba(22,22,22,.3);outline-offset:2px}
@media (prefers-reduced-motion:reduce){.motion-dot{animation:none!important}}
`;

// ---------- shared bits ----------
type Ctx = { brand: Brand; file: (f: string) => string; select: (s: Sel) => void; c: Palette };

type Palette = { canvas: string; ink: string; primary: string | null; onPrimary: string };
function palette(b: Brand): Palette {
  const bg = b.colors.find((x) => x.role === "background")?.value.hex || "#FFFFFF";
  const tx = b.colors.find((x) => x.role === "text")?.value.hex || "#111111";
  const pr = b.colors.find((x) => x.role === "primary")?.value.hex || null;
  return { canvas: bg, ink: tx, primary: pr, onPrimary: pr ? onColor(pr) : "#fff" };
}

function Tile({ area, label, meta, children, canvas, className = "", pad = true }: { area: string; label: string; meta?: ReactNode; children: ReactNode; canvas?: string; className?: string; pad?: boolean }) {
  const dark = canvas ? isDarkHex(canvas) : false;
  return (
    <section style={{ gridArea: area, background: canvas || "var(--tile)" }} className={`relative min-h-0 rounded-[10px] hairline overflow-hidden flex flex-col ${className}`}>
      <div className={`flex items-center justify-between gap-2 shrink-0 ${pad ? "px-3.5 pt-3" : "absolute z-10 inset-x-0 top-0 px-3.5 pt-3"}`}>
        <span className="label" style={dark ? { color: "rgba(255,255,255,.6)" } : undefined}>
          {label}
        </span>
        {meta && (
          <span className="label" style={dark ? { color: "rgba(255,255,255,.5)" } : undefined}>
            {meta}
          </span>
        )}
      </div>
      <div className={`flex-1 min-h-0 ${pad ? "px-3.5 pb-3 pt-2" : ""}`}>{children}</div>
    </section>
  );
}

function Dot({ s, dark = false }: { s: Source; dark?: boolean }) {
  const col = dark ? "rgba(255,255,255,.75)" : "#161616";
  const soft = dark ? "rgba(255,255,255,.45)" : "#a3a3a3";
  const title = s === "both" ? "In the guidelines and on the live site" : s === "declared" ? "In the guidelines only" : "Seen on the live site";
  return (
    <span title={title} aria-label={title} className="inline-block shrink-0 h-[7px] w-[7px] rounded-full" style={s === "both" ? { background: col } : s === "declared" ? { boxShadow: `inset 0 0 0 1.25px ${soft}` } : { background: soft }} />
  );
}

function Legend() {
  return (
    <span className="hidden lg:flex items-center gap-3 label">
      <span className="flex items-center gap-1.5">
        <Dot s="observed" /> site
      </span>
      <span className="flex items-center gap-1.5">
        <Dot s="declared" /> guidelines
      </span>
      <span className="flex items-center gap-1.5">
        <Dot s="both" /> both
      </span>
    </span>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <div className="h-full flex items-center justify-center text-center text-[12px] leading-[17px] text-muted px-6">{children}</div>;
}

const fam = (cssFamily: string | undefined, family: string, fallback = "system-ui, sans-serif") => (cssFamily ? `"${cssFamily}", "${family}", ${fallback}` : `"${family}", ${fallback}`);

function styleCss(s: TextStyleValue, maxPx?: number): CSSProperties {
  const size = maxPx ? Math.min(s.size, maxPx) : s.size;
  const lh = s.lineHeight ? s.lineHeight / s.size : s.size > 28 ? 1.08 : 1.4;
  return { fontFamily: fam(s.cssFamily, s.family), fontSize: size, fontWeight: s.weight, lineHeight: lh, letterSpacing: `${s.letterSpacing}em`, textTransform: s.transform as CSSProperties["textTransform"] };
}

// ---------- tiles ----------
function LogoTile({ brand, file, select, c }: Ctx) {
  const primary = brand.logos.find((l) => l.role === "primary logo") || brand.logos[0];
  const mark = brand.logos.find((l) => l !== primary && l.value.kind === "mark");
  const onDark = primary?.value.onDark;
  const canvas = onDark && !isDarkHex(c.canvas) ? c.ink : c.canvas;
  const img = (l: Entry<{ svg?: string; file?: string; src: string }>) => (l.value.svg ? svgData(l.value.svg) : l.value.file ? file(l.value.file) : l.value.src);
  return (
    <Tile area="logo" label="Logo" canvas={canvas} meta={primary ? <Dot s={primary.source} dark={isDarkHex(canvas)} /> : undefined}>
      <div className="h-full flex flex-col">
        <button
          className="hit flex-1 min-h-0 flex items-center justify-center rounded-[8px] -mx-1 px-1"
          onClick={() => primary && select({ kind: "Logo", title: primary.label || "Primary logo", entry: primary, preview: <img src={img(primary)} alt="" className="max-h-24 max-w-full" /> })}
        >
          {primary ? <img src={img(primary)} alt={`${brand.meta.name} logo`} className="max-h-[38%] max-w-[64%] object-contain" /> : <span className="text-[28px] font-semibold" style={{ color: c.ink }}>{brand.meta.name}</span>}
        </button>
        <div className="flex items-end justify-between gap-2">
          <div className="flex items-center gap-2">
            {mark && (
              <button className="hit h-9 w-9 rounded-[8px] flex items-center justify-center" style={{ boxShadow: `inset 0 0 0 1px ${isDarkHex(canvas) ? "rgba(255,255,255,.15)" : "rgba(0,0,0,.08)"}` }} onClick={() => select({ kind: "Logo", title: mark.label || "Logomark", entry: mark, preview: <img src={img(mark)} alt="" className="h-20" /> })} title="Logomark">
                <img src={img(mark)} alt="" className="h-5 w-5 object-contain" />
              </button>
            )}
            {brand.assets.favicon && (
              <span className="h-9 w-9 rounded-[8px] flex items-center justify-center bg-white" title="Favicon" style={{ boxShadow: "inset 0 0 0 1px rgba(0,0,0,.08)" }}>
                <img src={file(brand.assets.favicon)} alt="favicon" className="h-5 w-5 object-contain" />
              </span>
            )}
          </div>
          <span className="label truncate" style={isDarkHex(canvas) ? { color: "rgba(255,255,255,.55)" } : undefined}>
            {primary?.value.svg ? "SVG" : primary ? "image" : "not found"}
            {brand.assets.favicon ? " · favicon" : ""}
          </span>
        </div>
      </div>
    </Tile>
  );
}

function SpecimenTile({ brand, select, c }: Ctx) {
  const styles = brand.typography.styles.filter((s) => !s.role.startsWith("guide:"));
  const h1 = styles.find((s) => s.role === "Heading 1");
  const body = styles.find((s) => s.role === "Body");
  const eyebrow = styles.find((s) => s.role === "Eyebrow");
  const headline = pickHeadline(brand, h1);
  const bodyText = homeBody(brand)[0] || body?.value.sample || "";
  const fams = brand.typography.families.slice(0, 3);
  const dark = isDarkHex(c.canvas);
  return (
    <Tile area="spec" label="Typography" canvas={c.canvas} meta={`${fams.length} ${fams.length === 1 ? "family" : "families"}`}>
      <div className="h-full flex flex-col" style={{ color: c.ink }}>
        <div className="flex-1 min-h-0 flex flex-col gap-3.5 px-2 lg:px-6 pt-2 pb-4 overflow-hidden">
          {eyebrow && (
            <button className="hit shrink-0 self-start rounded-[4px] text-left mt-auto" onClick={() => selStyle(select, eyebrow)} style={{ ...styleCss(eyebrow.value), color: c.primary || c.ink, opacity: 0.9 }}>
              {eyebrow.value.sample.slice(0, 40)}
            </button>
          )}
          {h1 && (
            <div className={`min-h-0 flex items-end ${eyebrow ? "flex-1 max-h-[62%]" : "flex-1"}`}>
              <FitText max={h1.value.size} style={{ ...styleCss(h1.value), textWrap: "balance" }} onClick={() => selStyle(select, h1, headline)}>
                {headline}
              </FitText>
            </div>
          )}
          {body && (
            <button className="hit shrink-0 text-left rounded-[4px] -mx-1 px-1 max-w-[62ch] clamp2" onClick={() => selStyle(select, body, bodyText)} style={{ ...styleCss(body.value, 20), opacity: 0.82, textWrap: "pretty" }}>
              {bodyText}
            </button>
          )}
        </div>
        <div className="shrink-0 grid gap-2 pt-3 grid-cols-1 sm:grid-cols-[repeat(var(--n),minmax(0,1fr))]" style={{ ["--n" as string]: Math.max(fams.length, 1), borderTop: `1px solid ${dark ? "rgba(255,255,255,.12)" : "rgba(0,0,0,.08)"}` }}>
          {fams.map((f) => (
            <button key={f.id} className="hit text-left rounded-[6px] p-1.5 -m-1.5 flex items-end gap-3 min-w-0" onClick={() => selFamily(select, f)}>
              <span style={{ fontFamily: fam(f.value.cssFamily, f.value.family), fontSize: 40, lineHeight: 1, fontWeight: f.value.weights.includes(400) ? 400 : f.value.weights[0] }}>Aa</span>
              <span className="min-w-0 pb-0.5">
                <span className="flex items-center gap-1.5 text-[12px] font-medium truncate" style={{ color: c.ink }}>
                  {f.value.family} <Dot s={f.source} dark={dark} />
                </span>
                <span className="block text-[11px] truncate" style={{ color: c.ink, opacity: 0.55 }}>
                  {shortUsage(f.value.usage)} · {f.value.weights.join(" ")}
                </span>
              </span>
            </button>
          ))}
        </div>
      </div>
    </Tile>
  );
}

/** Renders text at the largest size (<= max) that fits its parent box. */
function FitText({ max, min = 18, style, children, onClick }: { max: number; min?: number; style: CSSProperties; children: ReactNode; onClick?: () => void }) {
  const ref = useRef<HTMLButtonElement>(null);
  const [size, setSize] = useState(max);
  useLayoutEffect(() => {
    const el = ref.current;
    const parent = el?.parentElement;
    if (!el || !parent) return;
    const fit = () => {
      let lo = min,
        hi = Math.round(max),
        best = min;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        el.style.fontSize = `${mid}px`;
        if (el.scrollHeight <= parent.clientHeight + 1 && el.scrollWidth <= parent.clientWidth + 1) {
          best = mid;
          lo = mid + 1;
        } else hi = mid - 1;
      }
      el.style.fontSize = `${best}px`;
      setSize(best);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(parent);
    document.fonts?.ready.then(fit);
    return () => ro.disconnect();
  }, [max, min, children]);
  return (
    <button ref={ref} onClick={onClick} className="hit block w-full text-left rounded-[6px]" style={{ ...style, fontSize: size }}>
      {children}
    </button>
  );
}

function ColorsTile({ brand, select }: Ctx) {
  const seen = brand.colors.filter((x) => x.value.share > 0);
  const declaredOnly = brand.colors.filter((x) => x.source === "declared" && x.role !== "gradient");
  const total = seen.reduce((s, x) => s + x.value.share, 0) || 1;
  const bar = [...seen].sort((a, b) => b.value.share - a.value.share);
  const list = seen.slice(0, 11);
  const pickColor = (x: Entry<ColorValue>) =>
    select({
      kind: "Colour",
      title: x.value.name || cap(x.role),
      entry: x,
      preview: (
        <div className="rounded-[10px] h-28 flex items-end p-3" style={{ background: x.value.hex, boxShadow: "inset 0 0 0 1px rgba(0,0,0,.08)", color: onColor(x.value.hex) }}>
          <span className="num text-[13px]">{x.value.hex}</span>
        </div>
      ),
      extra: <ColorFacts x={x} />,
    });
  return (
    <Tile area="col" label="Colour" meta={`${seen.length} measured${declaredOnly.length ? ` · ${declaredOnly.length} declared only` : ""}`}>
      <div className="h-full flex flex-col">
        <div className="shrink-0 flex h-9 rounded-[7px] overflow-hidden" style={{ outline: "1px solid rgba(0,0,0,.08)", outlineOffset: -1 }}>
          {bar.map((x) => (
            <button key={x.id} title={`${x.value.hex} · ${pctx(x.value.share)}`} onClick={() => pickColor(x)} className="h-full hover:opacity-85 transition-opacity" style={{ background: x.value.hex, width: `${(x.value.share / total) * 100}%`, minWidth: 3, boxShadow: "inset -1px 0 0 rgba(0,0,0,.07)" }} />
          ))}
        </div>
        <div className="mt-1 mb-2 flex justify-between label">
          <span>share of screen</span>
          <span className="num">{pctx(bar[0]?.value.share || 0)} {bar[0]?.value.hex}</span>
        </div>
        <ul className="flex-1 min-h-0 overflow-auto scroll-quiet -mx-1.5">
          {list.map((x) => (
            <li key={x.id}>
              <button onClick={() => pickColor(x)} className="hit w-full flex items-center gap-2.5 rounded-[7px] px-1.5 py-[3px] text-left">
                <span className="h-[26px] w-[26px] rounded-[6px] shrink-0" style={{ background: x.value.hex, boxShadow: "inset 0 0 0 1px rgba(0,0,0,.08)" }} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5 text-[12px] leading-4 text-ink truncate">
                    {x.value.name || cap(x.role)}
                    <Dot s={x.source} />
                  </span>
                  <span className="block text-[11px] leading-[14px] text-muted truncate">
                    <span className="num">{x.value.hex}</span>
                    {x.value.name ? ` · ${x.role}` : ""}
                  </span>
                </span>
                <span className="num text-muted shrink-0">{pctx(x.value.share)}</span>
              </button>
            </li>
          ))}
        </ul>
        {declaredOnly.length > 0 && (
          <div className="shrink-0 pt-2 mt-1 border-t border-line">
            <div className="label mb-1.5">In the guidelines, not seen on the site</div>
            <div className="flex flex-wrap gap-1">
              {declaredOnly.map((x) => (
                <button key={x.id} title={`${x.value.name} ${x.value.hex}`} onClick={() => pickColor(x)} className="hit h-5 w-5 rounded-[5px]" style={{ background: x.value.hex, boxShadow: "inset 0 0 0 1px rgba(0,0,0,.08)" }} />
              ))}
            </div>
          </div>
        )}
      </div>
    </Tile>
  );
}

function ColorFacts({ x }: { x: Entry<ColorValue> }) {
  const u = x.value.usage;
  const tot = u.background + u.text + u.border + u.graphic;
  if (!tot) return null;
  const rows = (["background", "text", "border", "graphic"] as const).filter((k) => u[k] > 0);
  return (
    <div className="space-y-1">
      <div className="label">Used as</div>
      {rows.map((k) => (
        <div key={k} className="flex items-center gap-2 text-[12px] text-ink-2">
          <span className="w-20">{k}</span>
          <span className="flex-1 h-1.5 rounded-full bg-[#efefef] overflow-hidden">
            <span className="block h-full bg-ink" style={{ width: `${(u[k] / tot) * 100}%` }} />
          </span>
          <span className="num text-muted w-10 text-right">{Math.round((u[k] / tot) * 100)}%</span>
        </div>
      ))}
    </div>
  );
}

function ScaleTile({ brand, select }: Ctx) {
  const styles = brand.typography.styles.filter((s) => !s.role.startsWith("guide:"));
  const sc = brand.typography.scale;
  return (
    <Tile area="scale" label="Type scale" meta={sc ? `${sc.value.ratioName.toLowerCase()} · ${sc.value.ratio}` : undefined}>
      <div className="h-full flex flex-col">
        <ul className="flex-1 min-h-0 overflow-hidden -mx-1.5 flex flex-col justify-between">
          {styles.slice(0, 8).map((s) => (
            <li key={s.id} className="min-h-0">
              <button onClick={() => selStyle(select, s)} className="hit w-full rounded-[6px] px-1.5 py-0.5 flex items-baseline gap-2 text-left">
                <span className="w-[62px] shrink-0 label truncate">{s.role}</span>
                <span className="flex-1 min-w-0 truncate text-ink" style={{ ...styleCss(s.value, 30), lineHeight: 1.15 }}>
                  {s.role === "Button" || s.role === "Link" ? s.value.sample : s.value.transform === "uppercase" ? s.value.sample.slice(0, 18) : "Ag"}
                </span>
                <span className="num text-muted shrink-0 flex items-center gap-1.5">
                  {s.value.size}
                  {s.value.lineHeight ? `/${Math.round(s.value.lineHeight)}` : ""} · {s.value.weight}
                  <Dot s={s.source} />
                </span>
              </button>
            </li>
          ))}
        </ul>
        {sc && (
          <button
            onClick={() => select({ kind: "Type scale", title: `${sc.value.sizes.length} sizes, ratio ${sc.value.ratio}`, entry: sc, preview: <ScaleBars sizes={sc.value.sizes} base={sc.value.base} tall /> })}
            className="hit shrink-0 mt-2 rounded-[6px] -mx-1 px-1 pt-2 border-t border-line text-left"
          >
            <ScaleBars sizes={sc.value.sizes} base={sc.value.base} />
          </button>
        )}
      </div>
    </Tile>
  );
}

function ScaleBars({ sizes, base, tall }: { sizes: number[]; base: number; tall?: boolean }) {
  const max = Math.max(...sizes);
  return (
    <div>
      <div className={`flex items-end gap-[3px] ${tall ? "h-24" : "h-9"}`}>
        {sizes.map((s) => (
          <span key={s} title={`${s}px`} className="flex-1 rounded-[2px]" style={{ height: `${Math.max(8, (s / max) * 100)}%`, background: s === base ? "#161616" : "#d6d6d6" }} />
        ))}
      </div>
      <div className="mt-1 flex justify-between num text-muted">
        <span>{sizes[0]}px</span>
        <span>base {base}</span>
        <span>{max}px</span>
      </div>
    </div>
  );
}

function ComponentsTile({ brand, select, c }: Ctx) {
  const [b1, b2] = brand.components.buttons;
  const card = brand.components.card;
  const h = brand.typography.styles.find((s) => s.role === "Heading 4") || brand.typography.styles.find((s) => s.role === "Heading 3");
  const body = brand.typography.styles.find((s) => s.role === "Body");
  const hero = pickHeadline(brand, brand.typography.styles.find((s) => s.role === "Heading 1"));
  const near = (x: Entry<string>) => Math.abs((parseFloat(x.evidence[0]?.where.match(/(\d+)px/)?.[1] || "0") || 0) - (h?.value.size || 20));
  const cardTitle = [...brand.copy.headlines].filter((x) => x.value !== hero && x.value.length > 12 && x.value.length < 64).sort((a, b) => near(a) - near(b))[0]?.value || brand.meta.name;
  const cardBody = homeBody(brand)[1] || brand.copy.body.map((x) => x.value).find((t) => t.length > 50 && t.length < 200) || "";
  const radii = brand.shape.radii;
  return (
    <Tile area="comp" label="Components" canvas={c.canvas} meta={brand.shape.baseUnit ? `${brand.shape.baseUnit}px grid` : undefined}>
      <div className="h-full flex flex-col gap-3" style={{ color: c.ink }}>
        <div className="flex flex-wrap items-center gap-2.5">
          {b1 && <BrandButton b={b1} onClick={() => select({ kind: "Button", title: cap(b1.role), entry: b1, preview: <div className="p-6 rounded-[10px] flex justify-center" style={{ background: c.canvas }}><BrandButton b={b1} /></div>, extra: <ButtonSpec b={b1.value} /> })} />}
          {b2 && <BrandButton b={b2} onClick={() => select({ kind: "Button", title: cap(b2.role), entry: b2, preview: <div className="p-6 rounded-[10px] flex justify-center" style={{ background: c.canvas }}><BrandButton b={b2} /></div>, extra: <ButtonSpec b={b2.value} /> })} />}
          {!b1 && <span className="text-[12px] opacity-60">No filled buttons found</span>}
        </div>
        <div className="flex-1 min-h-0 flex items-center">
          {card && (
            <CardRender card={card} h={h} body={body} title={cardTitle} text={cardBody} ink={c.ink} onClick={() => select({ kind: "Card", title: "Card", entry: card, preview: <div className="p-5 rounded-[10px]" style={{ background: card.value.canvas }}><CardRender card={card} h={h} body={body} title={cardTitle} text={cardBody} ink={c.ink} /></div>, extra: <CardSpec v={card.value} /> })} />
          )}
        </div>
        {radii.length > 0 && (
          <div className="shrink-0 flex items-center gap-2">
            {radii.map((r) => (
              <button
                key={r.id}
                title={r.value.px >= 9999 ? "pill" : `${r.value.px}px`}
                onClick={() => select({ kind: "Corner radius", title: r.value.px >= 9999 ? "Pill" : `${r.value.px}px`, entry: r })}
                className="hit flex items-center gap-1.5 rounded-[4px]"
              >
                <span className="h-4 w-6" style={{ borderTop: `1.5px solid ${c.ink}`, borderLeft: `1.5px solid ${c.ink}`, borderTopLeftRadius: Math.min(r.value.px, 14), opacity: 0.55 }} />
                <span className="num" style={{ color: c.ink, opacity: 0.6 }}>
                  {r.value.px >= 9999 ? "pill" : r.value.px}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
    </Tile>
  );
}

function CardRender({ card, h, body, title, text, ink, onClick }: { card: Entry<CardValue>; h?: Entry<TextStyleValue>; body?: Entry<TextStyleValue>; title: string; text: string; ink: string; onClick?: () => void }) {
  const fill = card.value.background && card.value.background !== "transparent" ? card.value.background : card.value.canvas;
  const color = isDarkHex(fill) === isDarkHex(ink) ? onColor(fill) : ink;
  return (
    <button className="hit text-left w-full max-h-full overflow-hidden" style={cardCss(card.value)} onClick={onClick}>
      {h && (
        <div className="clamp2" style={{ ...styleCss(h.value, 18), color }}>
          {title}
        </div>
      )}
      {body && text && (
        <div className="clamp2 mt-1.5" style={{ ...styleCss(body.value, 13), color, opacity: 0.7 }}>
          {text}
        </div>
      )}
    </button>
  );
}

function BrandButton({ b, onClick }: { b: Entry<ButtonValue>; onClick?: () => void }) {
  const v = b.value;
  return (
    <button
      onClick={onClick}
      className="hit whitespace-nowrap inline-flex items-center justify-center"
      style={{
        background: v.background || "transparent",
        color: v.color,
        border: v.borderColor ? `${v.borderWidth}px solid ${v.borderColor}` : "none",
        borderRadius: v.radius >= 9999 ? 999 : v.radius,
        padding: `${v.paddingY}px ${Math.max(v.paddingX, 12)}px`,
        height: v.height,
        fontFamily: fam(v.cssFamily, v.family),
        fontSize: v.size,
        fontWeight: v.weight,
        letterSpacing: `${v.letterSpacing}em`,
        textTransform: v.transform as CSSProperties["textTransform"],
        boxShadow: v.shadow || undefined,
      }}
    >
      {v.text}
    </button>
  );
}

function ButtonSpec({ b }: { b: ButtonValue }) {
  return (
    <Spec
      rows={[
        ["Fill", b.background || "none"],
        ["Text", `${b.color} · ${b.family} ${b.size}px / ${b.weight}`],
        ["Border", b.borderColor ? `${b.borderWidth}px ${b.borderColor}` : "none"],
        ["Radius", b.radius >= 9999 ? "pill" : `${b.radius}px`],
        ["Size", `${b.height}px tall · ${b.paddingX}px side padding`],
        ["Shadow", b.shadow || "none"],
      ]}
    />
  );
}
function CardSpec({ v }: { v: CardValue }) {
  return (
    <Spec
      rows={[
        ["Fill", v.background || "transparent"],
        ["Border", v.borderColor ? `${v.borderWidth}px ${v.borderColor}` : "none"],
        ["Radius", `${v.radius}px`],
        ["Padding", `${v.padding}px`],
        ["Shadow", v.shadow || "none"],
        ["Sits on", v.canvas],
      ]}
    />
  );
}
function Spec({ rows }: { rows: [string, string][] }) {
  return (
    <dl className="grid grid-cols-[72px_1fr] gap-x-3 gap-y-1.5 text-[12px]">
      {rows.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-muted">{k}</dt>
          <dd className="num text-[11.5px] text-ink-2 break-words">{v}</dd>
        </div>
      ))}
    </dl>
  );
}
const cardCss = (v: CardValue): CSSProperties => ({
  background: v.background || "transparent",
  border: v.borderColor ? `${v.borderWidth}px solid ${v.borderColor}` : undefined,
  borderRadius: v.radius,
  boxShadow: v.shadow || undefined,
  padding: Math.max(12, Math.min(v.padding, 18)),
});

function ImageryTile({ brand, file, select }: Ctx) {
  const imgs = brand.assets.images.slice(0, 3);
  const im = brand.imagery;
  const pick = (i: number) => {
    const x = imgs[i];
    select({ kind: "Image", title: x.value.alt || "Key image", entry: x, preview: <img src={file(x.value.file)} alt="" className="w-full rounded-[8px]" />, extra: im ? <p className="text-[12px] leading-[18px] text-ink-2">{im.value.summary}</p> : undefined });
  };
  return (
    <Tile area="img" label="Imagery" meta={imgs.length ? `${brand.assets.images.length} key images` : undefined}>
      <div className="h-full flex flex-col -mx-3.5 -mb-3">
        {imgs.length ? (
          <div className="flex-1 min-h-0 grid gap-[3px] grid-cols-[2fr_1fr] grid-rows-2">
            {imgs.map((x, i) => (
              <button key={x.id} onClick={() => pick(i)} className={`relative overflow-hidden group ${i === 0 ? "row-span-2" : ""} ${imgs.length === 1 ? "col-span-2" : ""} ${imgs.length === 2 && i === 1 ? "row-span-2" : ""}`}>
                <img src={file(x.value.file)} alt={x.value.alt} className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 ease-[cubic-bezier(.22,1,.36,1)] group-hover:scale-[1.03]" />
              </button>
            ))}
          </div>
        ) : (
          <Empty>No large images on the pages we read.</Empty>
        )}
        <button
          className="hit shrink-0 text-left px-3.5 py-2.5 border-t border-line"
          onClick={() => im && select({ kind: "Imagery", title: "Imagery style", entry: im, preview: <p className="text-[14px] leading-[21px] text-ink">{im.value.summary}</p> })}
        >
          {im ? (
            <div className="flex flex-wrap gap-1">
              {im.value.attributes.slice(0, 5).map((a) => (
                <span key={a} className="text-[11px] leading-[18px] px-1.5 rounded-[4px] bg-[#f2f2f2] text-ink-2">
                  {a}
                </span>
              ))}
            </div>
          ) : (
            <span className="label">Imagery description needs Claude</span>
          )}
        </button>
      </div>
    </Tile>
  );
}

function VoiceTile({ brand, select, c }: Ctx) {
  const v = brand.voice.slice(0, 4);
  const quoteStyle = brand.typography.styles.find((s) => s.role === "Heading 1") || brand.typography.styles.find((s) => s.role === "Body");
  const qCss = (size: number): CSSProperties => (quoteStyle ? { fontFamily: fam(quoteStyle.value.cssFamily, quoteStyle.value.family), letterSpacing: `${Math.min(0, quoteStyle.value.letterSpacing / 2)}em`, fontSize: size, lineHeight: 1.3, fontWeight: quoteStyle.value.weight } : { fontSize: size });
  if (!v.length) {
    const lines = brand.copy.headlines.slice(0, 4);
    return (
      <Tile area="voice" label="Voice" meta="trait analysis needs Claude">
        <div className="h-full grid grid-cols-2 gap-x-5 gap-y-3 content-start">
          {lines.map((l) => (
            <button key={l.id} onClick={() => select({ kind: "Copy", title: "Headline", entry: l })} className="hit text-left rounded-[6px] -m-1 p-1 clamp3 text-ink" style={qCss(16)}>
              “{l.value}”
            </button>
          ))}
        </div>
      </Tile>
    );
  }
  return (
    <Tile area="voice" label="Voice" meta={`${brand.voice.length} traits · quotes verified against the site`}>
      <div className="h-full grid gap-4" style={{ gridTemplateColumns: `repeat(${v.length}, minmax(0,1fr))` }}>
        {v.map((t) => (
          <button
            key={t.id}
            onClick={() =>
              select({
                kind: "Voice trait",
                title: t.value.trait,
                entry: t,
                preview: (
                  <div className="space-y-3">
                    <p className="text-[13px] leading-[19px] text-ink-2">{t.value.description}</p>
                    {t.value.quotes.map((q, i) => (
                      <blockquote key={i} className="pl-3 border-l-2 border-ink text-ink" style={qCss(16)}>
                        “{q.text}”
                      </blockquote>
                    ))}
                  </div>
                ),
              })
            }
            className="hit text-left rounded-[8px] -m-1.5 p-1.5 flex flex-col min-h-0"
          >
            <span className="text-[13px] font-medium text-ink">{t.value.trait}</span>
            <span className="mt-0.5 text-[11.5px] leading-[16px] text-muted clamp2">{t.value.description}</span>
            <span className="mt-2.5 text-ink overflow-hidden" style={{ ...qCss(15), color: c.ink }}>
              <span className="clamp3">“{t.value.quotes[0].text}”</span>
            </span>
          </button>
        ))}
      </div>
    </Tile>
  );
}

function MovesTile({ brand, select }: Ctx) {
  const m = brand.signatureMoves.slice(0, 5);
  return (
    <Tile area="moves" label="Signature moves" meta={brand.meta.analysis.by === "claude" ? undefined : "derived from measurements"}>
      {m.length ? (
        <ol className="h-full overflow-auto scroll-quiet space-y-2 -mx-1.5">
          {m.map((x, i) => (
            <li key={x.id}>
              <button onClick={() => select({ kind: "Signature move", title: x.value.title, entry: x, preview: <p className="text-[14px] leading-[21px] text-ink">{x.value.description}</p> })} className="hit w-full text-left rounded-[7px] px-1.5 py-0.5 flex gap-2.5">
                <span className="num text-faint pt-[2px]">{String(i + 1).padStart(2, "0")}</span>
                <span className="min-w-0">
                  <span className="block text-[13px] leading-[18px] text-ink">{x.value.title}</span>
                  <span className="block text-[11.5px] leading-[16px] text-muted clamp2">{x.value.description}</span>
                </span>
              </button>
            </li>
          ))}
        </ol>
      ) : (
        <Empty>Not enough signal to name signature moves.</Empty>
      )}
    </Tile>
  );
}

function QuestionsTile({ brand, select }: Ctx) {
  const q = brand.conflicts;
  return (
    <Tile area="q" label="Open questions" meta={q.length ? String(q.length) : undefined}>
      {q.length ? (
        <ul className="h-full overflow-auto scroll-quiet space-y-1 -mx-1.5">
          {q.map((x) => (
            <li key={x.id}>
              <button onClick={() => select({ kind: "Open question", title: cap(x.topic), conflict: x, preview: <ConflictPreview x={x} /> })} className="hit w-full text-left rounded-[7px] px-1.5 py-1 flex gap-2.5">
                <ConflictGlyph x={x} />
                <span className="text-[12px] leading-[17px] text-ink-2">{x.question}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <Empty>{brand.meta.guidelineUrl ? "Guidelines and live site agree on everything we measured." : "Add a guideline URL to compare what the brand declares with what the site does."}</Empty>
      )}
    </Tile>
  );
}

function ConflictGlyph({ x }: { x: Conflict }) {
  const hexes = [x.declared, x.observed].filter(Boolean).join(" ").match(/#[0-9A-F]{6}/gi) || [];
  if (x.topic === "colour" && hexes.length)
    return (
      <span className="shrink-0 mt-[2px] flex">
        {hexes.slice(0, 3).map((h, i) => (
          <span key={i} className="h-3.5 w-3.5 rounded-[4px] -ml-1 first:ml-0 ring-2 ring-white" style={{ background: h, boxShadow: "inset 0 0 0 1px rgba(0,0,0,.1)" }} />
        ))}
      </span>
    );
  return <span className="shrink-0 mt-[1px] h-4 w-4 rounded-[4px] bg-[#f0f0f0] text-[10px] font-medium text-ink-2 flex items-center justify-center">{x.topic === "type" ? "Aa" : "?"}</span>;
}

function ConflictPreview({ x }: { x: Conflict }) {
  const sw = (s?: string) => (s || "").match(/#[0-9A-F]{6}/gi) || [];
  return (
    <div className="space-y-3">
      <p className="text-[14px] leading-[21px] text-ink">{x.question}</p>
      {(x.declared || x.observed) && (
        <div className="grid grid-cols-2 gap-2">
          {[
            ["Guidelines", x.declared],
            ["Live site", x.observed],
          ].map(([k, v]) => (
            <div key={k} className="rounded-[8px] hairline p-2.5">
              <div className="label mb-1.5">{k}</div>
              {v ? (
                sw(v).length ? (
                  <div className="flex flex-wrap gap-1">
                    {sw(v).map((h) => (
                      <span key={h} title={h} className="h-6 w-6 rounded-[5px]" style={{ background: h, boxShadow: "inset 0 0 0 1px rgba(0,0,0,.08)" }} />
                    ))}
                  </div>
                ) : (
                  <span className="text-[13px] text-ink">{v}</span>
                )
              ) : (
                <span className="text-[12px] text-muted">not stated</span>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function MotionTile({ brand, select, c }: Ctx) {
  const d = brand.motion.durations;
  const e = brand.motion.easings[0];
  const main = d.find((x) => x.role === "standard") || d[0];
  const curve = e ? bezier(e.value.value) : null;
  return (
    <Tile area="motion" label="Motion" meta={e ? e.value.name : undefined}>
      {d.length ? (
        <div className="h-full flex items-center gap-3">
          {curve && (
            <button onClick={() => select({ kind: "Easing", title: e!.value.name || "Easing", entry: e!, preview: <Curve p={curve} big /> })} className="hit shrink-0 rounded-[6px]" title={e!.value.value}>
              <Curve p={curve} />
            </button>
          )}
          <div className="flex-1 min-w-0 flex flex-col gap-1.5">
            <div className="relative h-4 rounded-full bg-[#f2f2f2] overflow-hidden">
              <span
                className="motion-dot absolute top-1/2 h-2.5 w-2.5 -mt-[5px] rounded-full"
                style={{ background: c.primary || "#161616", left: 4, animation: `bo-travel ${Math.max(main?.value.ms || 300, 200) * 2.2}ms ${e?.value.value || "ease"} infinite alternate` }}
              />
              <style>{`@keyframes bo-travel{from{left:4px}to{left:calc(100% - 14px)}}`}</style>
            </div>
            <div className="flex flex-wrap gap-x-2 gap-y-0.5">
              {d.map((x) => (
                <button key={x.id} onClick={() => select({ kind: "Duration", title: x.value.value, entry: x })} className="hit rounded-[4px] num text-ink-2" title={x.value.name}>
                  {x.value.value}
                  <span className="text-faint"> {shortName(x.value.name)}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <Empty>No transitions or animations detected.</Empty>
      )}
    </Tile>
  );
}

function Curve({ p, big }: { p: [number, number, number, number]; big?: boolean }) {
  const s = big ? 140 : 46;
  const pad = big ? 10 : 4;
  const X = (x: number) => pad + x * (s - pad * 2);
  const Y = (y: number) => s - pad - y * (s - pad * 2);
  return (
    <svg width={s} height={s} viewBox={`0 0 ${s} ${s}`} className="block">
      <rect x={0.5} y={0.5} width={s - 1} height={s - 1} rx={big ? 10 : 6} fill="#fafafa" stroke="#ececec" />
      <path d={`M${X(0)} ${Y(0)} C${X(p[0])} ${Y(p[1])} ${X(p[2])} ${Y(p[3])} ${X(1)} ${Y(1)}`} fill="none" stroke="#161616" strokeWidth={big ? 2 : 1.5} strokeLinecap="round" />
      {big && (
        <>
          <line x1={X(0)} y1={Y(0)} x2={X(p[0])} y2={Y(p[1])} stroke="#bbb" />
          <line x1={X(1)} y1={Y(1)} x2={X(p[2])} y2={Y(p[3])} stroke="#bbb" />
          <circle cx={X(p[0])} cy={Y(p[1])} r={3} fill="#fff" stroke="#161616" />
          <circle cx={X(p[2])} cy={Y(p[3])} r={3} fill="#fff" stroke="#161616" />
        </>
      )}
    </svg>
  );
}

// ---------- evidence drawer ----------
function Drawer({ sel, brand, file, onClose }: { sel: Sel | null; brand: Brand; file: (f: string) => string; onClose: () => void }) {
  const open = !!sel;
  const e = sel?.entry;
  const evidence: Evidence[] = e?.evidence || sel?.conflict?.evidence || [];
  const thumbs = new Map(brand.meta.pages.map((p) => [norm(p.url), p]));
  return (
    <>
      <div onClick={onClose} className={`fixed inset-0 z-30 bg-black/10 transition-opacity duration-200 ${open ? "opacity-100" : "opacity-0 pointer-events-none"}`} />
      <aside
        className={`fixed z-40 top-2 bottom-2 right-2 w-[400px] max-w-[calc(100vw-16px)] rounded-[12px] bg-tile shadow-[0_24px_60px_-20px_rgba(0,0,0,.35),0_0_0_1px_rgba(0,0,0,.06)] flex flex-col transition-[transform,opacity] duration-300 ease-[cubic-bezier(.22,1,.36,1)] ${open ? "translate-x-0 opacity-100" : "translate-x-6 opacity-0 pointer-events-none"}`}
        aria-hidden={!open}
      >
        {sel && (
          <>
            <div className="flex items-start justify-between gap-3 px-5 pt-4 pb-3">
              <div className="min-w-0">
                <div className="label">{sel.kind}</div>
                <div className="mt-0.5 text-[16px] leading-[22px] font-medium text-ink">{sel.title}</div>
              </div>
              <button onClick={onClose} className="h-7 w-7 -mr-1.5 rounded-[7px] flex items-center justify-center text-muted hover:bg-[#f2f2f2] hover:text-ink" aria-label="Close">
                <svg width="12" height="12" viewBox="0 0 12 12">
                  <path d="M2 2l8 8M10 2l-8 8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                </svg>
              </button>
            </div>
            <div className="flex-1 overflow-auto scroll-quiet px-5 pb-5 space-y-5">
              {sel.preview && <div>{sel.preview}</div>}
              {e && (
                <dl className="grid grid-cols-3 gap-2">
                  <Fact k="Role" v={e.role.replace(/^guide: /, "")} />
                  <Fact k="Source" v={<span className="flex items-center gap-1.5"><Dot s={e.source} />{e.source === "both" ? "guidelines + site" : e.source === "declared" ? "guidelines" : "live site"}</span>} />
                  <Fact
                    k="Confidence"
                    v={
                      <span className="flex items-center gap-1.5">
                        <span className="h-1 w-10 rounded-full bg-[#ececec] overflow-hidden">
                          <span className="block h-full bg-ink" style={{ width: `${Math.round(e.confidence * 100)}%` }} />
                        </span>
                        <span className="num">{Math.round(e.confidence * 100)}</span>
                      </span>
                    }
                  />
                </dl>
              )}
              {e?.label && <p className="text-[12px] text-muted -mt-2">{e.label}</p>}
              {sel.extra}
              {evidence.length > 0 && (
                <div>
                  <div className="label mb-2">Evidence</div>
                  <ul className="space-y-2">
                    {evidence.map((ev, i) => {
                      const page = thumbs.get(norm(ev.page));
                      return (
                        <li key={i} className="flex gap-3 rounded-[9px] hairline p-2">
                          {page ? (
                            <a href={file(page.screenshot)} target="_blank" rel="noreferrer" className="shrink-0 h-12 w-[76px] rounded-[5px] overflow-hidden hairline bg-[#f4f4f4]" title="Open full-page screenshot">
                              <img src={file(page.thumb)} alt="" className="h-full w-full object-cover object-top" />
                            </a>
                          ) : null}
                          <div className="min-w-0 text-[12px] leading-[17px]">
                            <a href={ev.page} target="_blank" rel="noreferrer" className="block truncate text-ink hover:underline underline-offset-2">
                              {pathOf(ev.page)}
                            </a>
                            <div className="text-ink-2 break-words">{ev.where}</div>
                            {(ev.count || ev.share) && (
                              <div className="num text-muted">
                                {ev.count ? `${ev.count}× seen` : ""}
                                {ev.count && ev.share ? " · " : ""}
                                {ev.share ? `${pctx(ev.share)} of page` : ""}
                              </div>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}
            </div>
          </>
        )}
      </aside>
    </>
  );
}

function Fact({ k, v }: { k: string; v: ReactNode }) {
  return (
    <div className="rounded-[8px] bg-[#f7f7f7] px-2.5 py-2 min-w-0">
      <dt className="label">{k}</dt>
      <dd className="mt-0.5 text-[12px] text-ink truncate">{v}</dd>
    </div>
  );
}

// ---------- helpers ----------
function selStyle(select: (s: Sel) => void, s: Entry<TextStyleValue>, text?: string) {
  const v = s.value;
  select({
    kind: "Text style",
    title: s.label && s.source === "both" ? `${s.role} · “${s.label}” in guidelines` : s.role,
    entry: s,
    preview: (
      <div className="rounded-[10px] bg-[#fafafa] hairline p-4 overflow-hidden">
        <div style={styleCss(v, 40)} className="text-ink clamp3">
          {text || v.sample}
        </div>
      </div>
    ),
    extra: (
      <Spec
        rows={[
          ["Family", v.family],
          ["Size", `${v.size}px`],
          ["Weight", String(v.weight)],
          ["Line height", v.lineHeight ? `${v.lineHeight}px (${(v.lineHeight / v.size).toFixed(2)})` : "normal"],
          ["Tracking", `${v.letterSpacing}em`],
          ["Case", v.transform === "none" ? "as written" : v.transform],
          ...(v.color ? ([["Colour", v.color]] as [string, string][]) : []),
        ]}
      />
    ),
  });
}

function selFamily(select: (s: Sel) => void, f: Entry<FontFamilyValue>) {
  const ff = fam(f.value.cssFamily, f.value.family);
  select({
    kind: "Typeface",
    title: f.value.family,
    entry: f,
    preview: (
      <div className="rounded-[10px] bg-[#fafafa] hairline p-4 text-ink" style={{ fontFamily: ff }}>
        <div style={{ fontSize: 64, lineHeight: 1 }}>Aa</div>
        <div className="mt-3 text-[15px] leading-[22px] break-words">ABCDEFGHIJKLMNOPQRSTUVWXYZ abcdefghijklmnopqrstuvwxyz 0123456789 &amp;?!</div>
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1">
          {f.value.weights.map((w) => (
            <span key={w} style={{ fontWeight: w }} className="text-[15px]">
              {w}
            </span>
          ))}
        </div>
      </div>
    ),
    extra: (
      <Spec
        rows={[
          ["Used for", f.value.usage],
          ["Weights", f.value.weights.join(", ") || "—"],
          ["Share", f.value.share ? `${pctx(f.value.share)} of text` : "not rendered on site"],
          ["Files", f.value.files.length ? `${f.value.files.length} captured` : "none captured"],
          ...(f.value.foundry ? ([["Foundry", f.value.foundry]] as [string, string][]) : []),
        ]}
      />
    ),
  });
}

function pickHeadline(b: Brand, h1?: Entry<TextStyleValue>) {
  const home = b.meta.pages[0]?.url;
  const fromHome = b.copy.headlines.find((h) => norm(h.evidence[0]?.page || "") === norm(home || "") && h.value.length >= 12 && h.value.length <= 70);
  if (fromHome) return fromHome.value;
  if (h1 && h1.value.sample.length >= 8 && h1.value.sample.length <= 80) return h1.value.sample;
  return b.copy.headlines[0]?.value || b.meta.name;
}

function homeBody(b: Brand): string[] {
  const home = norm(b.meta.pages[0]?.url || "");
  return b.copy.body.filter((x) => norm(x.evidence[0]?.page || "") === home && x.value.length >= 50 && x.value.length <= 240).map((x) => x.value);
}

function bezier(v: string): [number, number, number, number] | null {
  const named: Record<string, [number, number, number, number]> = { ease: [0.25, 0.1, 0.25, 1], "ease-in": [0.42, 0, 1, 1], "ease-out": [0, 0, 0.58, 1], "ease-in-out": [0.42, 0, 0.58, 1] };
  if (named[v]) return named[v];
  const m = v.match(/cubic-bezier\(([^)]+)\)/);
  if (!m) return null;
  const p = m[1].split(",").map(Number);
  return p.length === 4 && p.every((n) => !Number.isNaN(n)) ? (p as [number, number, number, number]) : null;
}

const shortUsage = (u: string) => (/headline/i.test(u) && /body|text|ui/i.test(u) ? "everything" : u);
const shortName = (n?: string) => (n ? n.replace("entrance animations", "entrances").replace("background color", "bg").replace(/^color$/, "colour") : "");
const svgData = (svg: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
const host = (u: string) => {
  try {
    return new URL(u).host.replace(/^www\./, "");
  } catch {
    return u;
  }
};
const pathOf = (u: string) => {
  try {
    const x = new URL(u);
    return x.host.replace(/^www\./, "") + (x.pathname === "/" ? "" : x.pathname);
  } catch {
    return u;
  }
};
const norm = (u: string) => u.replace(/#.*$/, "").replace(/\/$/, "").replace(/^https?:\/\/(www\.)?/, "");
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-");
const pctx = (n: number) => (n >= 0.1 ? `${Math.round(n * 100)}%` : n >= 0.01 ? `${(n * 100).toFixed(1)}%` : n > 0 ? "<1%" : "—");

function hexRgb(h: string) {
  const m = h.replace("#", "");
  return [0, 2, 4].map((i) => parseInt(m.slice(i, i + 2), 16) / 255);
}
function lum(h: string) {
  const [r, g, b] = hexRgb(h).map((v) => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function isDarkHex(h: string) {
  return /^#[0-9a-f]{6}$/i.test(h) && lum(h) < 0.25;
}
function onColor(h: string) {
  return lum(h) < 0.4 ? "#FFFFFF" : "#111111";
}
