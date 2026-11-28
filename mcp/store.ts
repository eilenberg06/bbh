// Run persistence for serverless deployments. A Vercel function's /tmp is per-instance and
// short-lived, so every run folder is mirrored to Vercel Blob (private) and pulled back
// on demand. Without BLOB_READ_WRITE_TOKEN (local use) every function here is a no-op.
import fs from "fs";
import path from "path";
import { runDir, DATA_DIR } from "../lib/runs";

export const blobEnabled = () => !!process.env.BLOB_READ_WRITE_TOKEN;
const PREFIX = "brand-runs/";
// Screenshots only feed the web board, which fetches them one by one (pullFile).
const SHOTS = /^shots\//;

function walk(dir: string, base = dir): string[] {
  if (!fs.existsSync(dir)) return [];
  if (fs.statSync(dir).isFile()) return [path.relative(path.dirname(base), dir)];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const abs = path.join(dir, e.name);
    return e.isDirectory() ? walk(abs, base) : [path.relative(base, abs).split(path.sep).join("/")];
  });
}

const blobApi = () => import("@vercel/blob");

async function download(url: string): Promise<Buffer | null> {
  const { get } = await blobApi();
  const got = await get(url, { access: "private", useCache: false });
  if (!got || got.statusCode !== 200) return null;
  return Buffer.from(await new Response(got.stream).arrayBuffer());
}

async function listAll(prefix: string) {
  const { list } = await blobApi();
  const out: { url: string; pathname: string; uploadedAt: Date }[] = [];
  let cursor: string | undefined;
  do {
    const page = await list({ prefix, cursor, limit: 1000 });
    out.push(...page.blobs);
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);
  return out;
}

/** Upload a run's files — all of them, or one file / folder given by `sub` — to Blob. */
export async function pushRun(id: string, sub = ""): Promise<void> {
  if (!blobEnabled()) return;
  const { put } = await blobApi();
  const dir = runDir(id);
  const target = path.join(dir, sub);
  const files = fs.existsSync(target) && fs.statSync(target).isFile() ? [sub] : walk(target).map((f) => (sub ? `${sub}/${f}` : f));
  for (let i = 0; i < files.length; i += 8)
    await Promise.all(
      files.slice(i, i + 8).map((f) =>
        put(`${PREFIX}${id}/${f}`, fs.readFileSync(path.join(dir, f)), { access: "private", allowOverwrite: true, addRandomSuffix: false }),
      ),
    );
}

/** Make sure a run's files are on this instance's disk (screenshots excluded). */
export async function pullRun(id: string, force = false): Promise<void> {
  const dir = runDir(id);
  if (!blobEnabled() || (!force && fs.existsSync(path.join(dir, "brand.json")))) return;
  const blobs = (await listAll(`${PREFIX}${id}/`)).filter((b) => !SHOTS.test(b.pathname.slice(`${PREFIX}${id}/`.length)));
  for (let i = 0; i < blobs.length; i += 8)
    await Promise.all(
      blobs.slice(i, i + 8).map(async (b) => {
        const abs = path.resolve(dir, b.pathname.slice(`${PREFIX}${id}/`.length));
        if (!abs.startsWith(dir + path.sep)) return;
        const buf = await download(b.url);
        if (!buf) return;
        fs.mkdirSync(path.dirname(abs), { recursive: true });
        fs.writeFileSync(abs, buf);
      }),
    );
}

/** One file of a run (e.g. a screenshot, or the events log); true when it is now on disk. */
export async function pullFile(id: string, rel: string, force = false): Promise<boolean> {
  const dir = runDir(id);
  const abs = path.resolve(dir, rel);
  if (!abs.startsWith(dir + path.sep)) return false;
  if (!blobEnabled()) return fs.existsSync(abs);
  if (!force && fs.existsSync(abs)) return true;
  const want = `${PREFIX}${id}/${rel}`;
  const hit = (await listAll(want)).find((b) => b.pathname === want);
  if (!hit) return fs.existsSync(abs);
  const buf = await download(hit.url);
  if (!buf) return fs.existsSync(abs);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, buf);
  return true;
}

/** Pull every run's input.json and brand.json so run lists see captures made on other instances. */
export async function pullIndex(): Promise<void> {
  if (!blobEnabled()) return;
  const blobs = (await listAll(PREFIX)).filter((b) => /^brand-runs\/[a-z0-9-]+\/(input|brand)\.json$/.test(b.pathname));
  await Promise.all(
    blobs.map(async (b) => {
      const abs = path.join(DATA_DIR, b.pathname.slice(PREFIX.length));
      if (fs.existsSync(abs)) return;
      const buf = await download(b.url);
      if (!buf) return;
      fs.mkdirSync(path.dirname(abs), { recursive: true });
      fs.writeFileSync(abs, buf);
    }),
  );
}

/**
 * While a capture runs, copy its progress log to Blob every few seconds so a progress
 * stream served by another instance can follow it. Returns a stop function.
 */
export function mirrorEvents(id: string, everyMs = 2500): () => Promise<void> {
  if (!blobEnabled()) return async () => {};
  const f = path.join(runDir(id), "events.jsonl");
  let last = -1;
  let busy: Promise<void> = Promise.resolve();
  const tick = () => {
    busy = busy.then(async () => {
      const size = fs.existsSync(f) ? fs.statSync(f).size : 0;
      if (size === last) return;
      last = size;
      await pushRun(id, "events.jsonl").catch(() => {});
    });
  };
  const timer = setInterval(tick, everyMs);
  return async () => {
    clearInterval(timer);
    tick();
    await busy;
  };
}
