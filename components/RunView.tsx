"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import type { Brand, RunEvent } from "@/lib/types";
import Board from "./Board";
import Mark from "./Mark";

type Step = { id: string; label: string; status: "active" | "done" | "skipped"; t: number; findings: Extract<RunEvent, { type: "finding" }>[] };

export default function RunView({ id, url, guidelineUrl, initialBrand }: { id: string; url: string; guidelineUrl?: string; initialBrand: Brand | null }) {
  const [brand, setBrand] = useState<Brand | null>(initialBrand);
  const [events, setEvents] = useState<RunEvent[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [startedAt, setStartedAt] = useState(0);
  const [now, setNow] = useState(0);
  useEffect(() => {
    setStartedAt(Date.now());
    setNow(Date.now());
  }, []);
  const [showLog, setShowLog] = useState(false);

  useEffect(() => {
    if (brand && !showLog) return;
    const es = new EventSource(`/api/runs/${id}/events`);
    const seen: RunEvent[] = [];
    es.onmessage = (m) => {
      const ev = JSON.parse(m.data) as RunEvent;
      seen.push(ev);
      setEvents([...seen]);
      if (ev.type === "done") {
        es.close();
        if (!brand)
          fetch(`/api/runs/${id}`)
            .then((r) => r.json())
            .then((b) => setTimeout(() => setBrand(b), 900));
      }
      if (ev.type === "error") {
        es.close();
        setError(ev.message);
      }
    };
    es.onerror = () => es.close();
    return () => es.close();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, showLog]);

  useEffect(() => {
    if (brand) return;
    const t = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(t);
  }, [brand]);

  if (brand && !showLog) return <Board brand={brand} onShowLog={() => setShowLog(true)} />;

  return <Progress events={events} url={url} guidelineUrl={guidelineUrl} id={id} error={error} elapsed={(events.at(-1)?.type === "done" ? (events.at(-1) as { durationMs: number }).durationMs : now - startedAt) / 1000} onBack={brand ? () => setShowLog(false) : undefined} />;
}

function Progress({ events, url, guidelineUrl, id, error, elapsed, onBack }: { events: RunEvent[]; url: string; guidelineUrl?: string; id: string; error: string | null; elapsed: number; onBack?: () => void }) {
  const steps = useMemo(() => {
    const list: Step[] = [];
    for (const e of events) {
      if (e.type === "step") {
        const s = list.find((x) => x.id === e.id);
        if (s) {
          s.label = e.label;
          s.status = e.status;
        } else list.push({ id: e.id, label: e.label, status: e.status, t: e.t, findings: [] });
      } else if (e.type === "finding") {
        const s = list.find((x) => x.id === e.step) || list.at(-1);
        s?.findings.push(e);
      }
    }
    return list;
  }, [events]);
  const pages = events.filter((e): e is Extract<RunEvent, { type: "page" }> => e.type === "page");
  const done = events.some((e) => e.type === "done");
  const host = new URL(url).host.replace(/^www\./, "");
  const fonts = events.flatMap((e) => (e.type === "finding" && e.font?.css ? [e.font] : []));
  const bottom = useRef<HTMLDivElement>(null);
  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [events.length]);

  return (
    <main className="min-h-screen">
      <style>{fonts.map((f) => `@font-face{font-family:"run-${slug(f.family)}";src:url(${f.css});font-display:swap}`).join("\n")}</style>
      <header className="sticky top-0 z-10 h-12 px-5 flex items-center justify-between bg-chrome/90 backdrop-blur">
        <div className="flex items-center gap-3">
          <Mark />
          <span className="text-[13px] text-ink">{done ? "Captured" : error ? "Stopped" : "Capturing"} {host}</span>
          {guidelineUrl && <span className="text-[13px] text-muted">+ {new URL(guidelineUrl).host}</span>}
        </div>
        <div className="flex items-center gap-4">
          {onBack && (
            <button onClick={onBack} className="text-[12px] text-ink-2 hover:text-ink">
              Back to board
            </button>
          )}
          <span className="num text-muted">{elapsed.toFixed(1)}s</span>
        </div>
      </header>
      <div className="mx-auto max-w-[1180px] px-5 pt-10 pb-24 grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_400px] gap-14">
        <section>
          <ol className="relative">
            {steps.map((s, i) => (
              <li key={s.id} className="rise relative pl-8 pb-6">
                {i < steps.length - 1 && <span className="absolute left-[7px] top-5 bottom-0 w-px bg-line" />}
                <StatusIcon status={s.status} />
                <div className={`text-[15px] leading-5 tracking-[-0.005em] ${s.status === "active" ? "text-ink" : s.status === "skipped" ? "text-muted" : "text-ink"}`}>{s.label}</div>
                {s.findings.length > 0 && (
                  <ul className="mt-2 space-y-1.5">
                    {s.findings.map((f, j) => (
                      <li key={j} className="rise flex items-center gap-2.5 text-[13px] leading-5 text-ink-2">
                        {f.swatches && f.swatches.length > 0 && (
                          <span className="flex shrink-0">
                            {f.swatches.slice(0, 10).map((c, k) => (
                              <span key={k} className="h-3.5 w-3.5 rounded-[3px] -ml-0.5 first:ml-0 ring-2 ring-chrome" style={{ background: c, boxShadow: "inset 0 0 0 1px rgba(0,0,0,.08)" }} />
                            ))}
                          </span>
                        )}
                        {f.font?.css ? (
                          <span className="shrink-0 text-[18px] leading-5 text-ink" style={{ fontFamily: `"run-${slug(f.font.family)}", system-ui` }}>
                            Aa
                          </span>
                        ) : null}
                        {f.image && <img src={f.image} alt="" className="h-8 w-12 object-cover rounded-[4px] shrink-0 hairline" />}
                        <span className="min-w-0">{f.text}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
            {!events.length && !error && (
              <li className="pl-8 text-[15px] text-muted relative">
                <StatusIcon status="active" />
                Starting a browser…
              </li>
            )}
          </ol>
          {error && (
            <div className="mt-4 rounded-[10px] bg-tile hairline p-4 text-[13px] text-ink-2">
              <div className="text-ink font-medium mb-1">The capture stopped</div>
              {error}
              <div className="mt-3">
                <Link href="/" className="underline underline-offset-2">
                  Try again
                </Link>
              </div>
            </div>
          )}
          {done && !onBack && <div className="rise pl-8 text-[13px] text-muted">Laying out the board…</div>}
          <div ref={bottom} />
        </section>
        <aside className="hidden lg:block">
          <div className="sticky top-20">
            <div className="label mb-3 flex justify-between">
              <span>Pages read</span>
              <span className="num">{pages.length}</span>
            </div>
            <div className="grid grid-cols-2 gap-3">
              {pages.map((p, i) => (
                <figure key={i} className="rise">
                  <div className="aspect-[16/10] overflow-hidden rounded-[8px] bg-tile hairline">
                    <img src={`/api/runs/${id}/files/${p.thumb}`} alt="" className="w-full h-full object-cover object-top" />
                  </div>
                  <figcaption className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-muted">
                    <span className="truncate">{pathOf(p.url)}</span>
                    {p.kind === "guideline" && <span className="shrink-0 text-faint">guidelines</span>}
                  </figcaption>
                </figure>
              ))}
            </div>
          </div>
        </aside>
      </div>
    </main>
  );
}

function StatusIcon({ status }: { status: Step["status"] }) {
  return (
    <span className="absolute left-0 top-[2px] h-4 w-4 flex items-center justify-center bg-chrome">
      {status === "active" ? (
        <svg className="spin" width="14" height="14" viewBox="0 0 14 14" aria-hidden>
          <circle cx="7" cy="7" r="5.5" fill="none" stroke="#d4d4d4" strokeWidth="1.5" />
          <path d="M7 1.5a5.5 5.5 0 0 1 5.5 5.5" fill="none" stroke="#161616" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      ) : status === "done" ? (
        <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden>
          <circle cx="7" cy="7" r="7" fill="#161616" />
          <path d="M4.2 7.2l1.9 1.9 3.8-4.1" fill="none" stroke="#fff" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      ) : (
        <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden>
          <circle cx="7" cy="7" r="6.25" fill="none" stroke="#d4d4d4" strokeWidth="1.5" />
          <path d="M4.5 7h5" stroke="#b8b8b8" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      )}
    </span>
  );
}

const slug = (s: string) => s.replace(/[^a-z0-9]+/gi, "-").toLowerCase();
const pathOf = (u: string) => {
  try {
    const x = new URL(u);
    return x.host.replace(/^www\./, "") + (x.pathname === "/" ? "" : x.pathname);
  } catch {
    return u;
  }
};
