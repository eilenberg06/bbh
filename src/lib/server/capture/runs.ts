// Run registry: progress events in memory + on disk (<brand folder>/captures/<id>/events.jsonl).
import fs from "fs";
import path from "path";
import { EventEmitter } from "events";
import type { RunEvent, RunInput } from "./types";
import { currentBrand } from "../brands/context.ts";

/** Captures live next to the brand's other files: <DATA_DIR>/brands/<id>/captures/<run>/. Throws outside a brand. */
export const capturesDir = () => path.join(currentBrand().dir, "captures");

interface Live {
  events: RunEvent[];
  emitter: EventEmitter;
  finished: boolean;
  /** The run's folder, kept from the start: events come from browser callbacks, which do not carry the brand. */
  dir: string;
  /** The brand the run belongs to: its live events are served under that brand's address only. */
  brand: string;
}
// Keyed by the run's id, which is unique across brands (`createRun` makes sure), because `emit`
// is called from browser callbacks that do not know the brand; every read checks the brand.
const g = globalThis as unknown as { __boRuns?: Map<string, Live> };
const live = (g.__boRuns ||= new Map());

export function runDir(id: string) {
  if (!/^[a-z0-9-]+$/.test(id)) throw new Error("bad id");
  return path.join(capturesDir(), id);
}

export function createRun(input: RunInput): string {
  const host = new URL(input.url).host.replace(/^www\./, "").replace(/[^a-z0-9]+/gi, "-").toLowerCase();
  let at = Date.now();
  // Two brands capturing the same site in the same millisecond would share an id in `live`.
  while (live.has(`${host}-${at.toString(36)}`)) at++;
  const id = `${host}-${at.toString(36)}`;
  const dir = runDir(id);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "input.json"), JSON.stringify({ ...input, createdAt: new Date().toISOString() }, null, 2));
  const em = new EventEmitter();
  em.setMaxListeners(50);
  live.set(id, { events: [], emitter: em, finished: false, dir, brand: currentBrand().brand.id });
  return id;
}

export function emit(id: string, ev: RunEvent) {
  const l = live.get(id);
  fs.appendFileSync(path.join(l?.dir ?? runDir(id), "events.jsonl"), JSON.stringify(ev) + "\n");
  if (!l) return;
  l.events.push(ev);
  if (ev.type === "done" || ev.type === "error") l.finished = true;
  l.emitter.emit("event", ev);
}

/** A run of the current brand: its events so far, and the live run while it goes on. Another brand's run is not found. */
export function readEvents(id: string): { events: RunEvent[]; live: Live | undefined } {
  const f = path.join(runDir(id), "events.jsonl");
  const l = live.get(id);
  if (l && l.brand === currentBrand().brand.id) return { events: [...l.events], live: l };
  if (!fs.existsSync(f)) return { events: [], live: undefined };
  const events = fs
    .readFileSync(f, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l) as RunEvent);
  return { events, live: undefined };
}

export function listRuns(): { id: string; url: string; guidelineUrl?: string; createdAt: string; done: boolean; name?: string }[] {
  const root = capturesDir();
  if (!fs.existsSync(root)) return [];
  return fs
    .readdirSync(root)
    .filter((d) => fs.existsSync(path.join(root, d, "input.json")))
    .map((d) => {
      const input = JSON.parse(fs.readFileSync(path.join(root, d, "input.json"), "utf8"));
      const brandFile = path.join(root, d, "brand.json");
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
