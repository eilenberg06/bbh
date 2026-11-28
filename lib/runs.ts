// Run registry: progress events in memory + on disk (data/runs/<id>/events.jsonl).
import fs from "fs";
import path from "path";
import { EventEmitter } from "events";
import type { RunEvent, RunInput } from "./types";

// Serverless (Vercel) only has a writable /tmp; runs are mirrored to Blob by mcp/store.ts.
export const DATA_DIR = process.env.BRAND_DATA_DIR || (process.env.VERCEL ? "/tmp/brand-runs" : path.join(process.cwd(), "data", "runs"));

interface Live {
  events: RunEvent[];
  emitter: EventEmitter;
  finished: boolean;
}
const g = globalThis as unknown as { __boRuns?: Map<string, Live> };
const live = (g.__boRuns ||= new Map());

export function runDir(id: string) {
  if (!/^[a-z0-9-]+$/.test(id)) throw new Error("bad id");
  return path.join(DATA_DIR, id);
}

export function createRun(input: RunInput): string {
  const host = new URL(input.url).host.replace(/^www\./, "").replace(/[^a-z0-9]+/gi, "-").toLowerCase();
  const id = `${host}-${Date.now().toString(36)}`;
  fs.mkdirSync(runDir(id), { recursive: true });
  fs.writeFileSync(path.join(runDir(id), "input.json"), JSON.stringify({ ...input, createdAt: new Date().toISOString() }, null, 2));
  const em = new EventEmitter();
  em.setMaxListeners(50);
  live.set(id, { events: [], emitter: em, finished: false });
  return id;
}

export function emit(id: string, ev: RunEvent) {
  const l = live.get(id);
  fs.appendFileSync(path.join(runDir(id), "events.jsonl"), JSON.stringify(ev) + "\n");
  if (!l) return;
  l.events.push(ev);
  if (ev.type === "done" || ev.type === "error") l.finished = true;
  l.emitter.emit("event", ev);
}

export function readEvents(id: string): { events: RunEvent[]; live: Live | undefined } {
  const l = live.get(id);
  if (l) return { events: [...l.events], live: l };
  const f = path.join(runDir(id), "events.jsonl");
  if (!fs.existsSync(f)) return { events: [], live: undefined };
  const events = fs
    .readFileSync(f, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l) as RunEvent);
  return { events, live: undefined };
}

export function listRuns(): { id: string; url: string; guidelineUrl?: string; createdAt: string; done: boolean; name?: string }[] {
  if (!fs.existsSync(DATA_DIR)) return [];
  return fs
    .readdirSync(DATA_DIR)
    .filter((d) => fs.existsSync(path.join(DATA_DIR, d, "input.json")))
    .map((d) => {
      const input = JSON.parse(fs.readFileSync(path.join(DATA_DIR, d, "input.json"), "utf8"));
      const brandFile = path.join(DATA_DIR, d, "brand.json");
      let name: string | undefined;
      if (fs.existsSync(brandFile)) {
        try {
          name = JSON.parse(fs.readFileSync(brandFile, "utf8")).meta.name;
        } catch {}
      }
      return { id: d, url: input.url, guidelineUrl: input.guidelineUrl, createdAt: input.createdAt, done: fs.existsSync(brandFile), name };
    })
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
}
