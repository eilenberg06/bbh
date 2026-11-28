// Run persistence for serverless deployments. A Vercel function's /tmp is per-instance and
// short-lived, so every run folder is mirrored to Vercel Blob (private) and pulled back
// on demand. Without BLOB_READ_WRITE_TOKEN (local use) this is a no-op over data/runs.
import fs from "fs";
import path from "path";
import { runDir, DATA_DIR } from "../lib/runs";

export const blobEnabled = () => !!process.env.BLOB_READ_WRITE_TOKEN;
const PREFIX = "brand-runs/";
// Screenshots only feed the web board; skip them to keep the store small.
const SKIP = /^shots\//;

function walk(dir: string, base = dir): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const abs = path.join(dir, e.name);
    return e.isDirectory() ? walk(abs, base) : [path.relative(base, abs).split(path.sep).join("/")];
  });
}

/** Upload a run's files (all, or only those under `sub`) to Blob. */
export async function pushRun(id: string, sub = ""): Promise<void> {
  if (!blobEnabled()) return;
  const { put } = await import("@vercel/blob");
  const dir = runDir(id);
  const files = walk(path.join(dir, sub)).map((f) => (sub ? `${sub}/${f}` : f)).filter((f) => !SKIP.test(f));
  for (let i = 0; i < files.length; i += 8)
    await Promise.all(
      files.slice(i, i + 8).map((f) => put(`${PREFIX}${id}/${f}`, fs.readFileSync(path.join(dir, f)), { access: "private", allowOverwrite: true, addRandomSuffix: false })),
    );
}

/** Make sure the run's files are on local disk (pull from Blob into /tmp when this instance has never seen it). */
export async function pullRun(id: string, force = false): Promise<void> {
  const dir = runDir(id);
  if (!blobEnabled() || (!force && fs.existsSync(path.join(dir, "brand.json")))) return;
  const { list, get } = await import("@vercel/blob");
  let cursor: string | undefined;
  do {
    const page = await list({ prefix: `${PREFIX}${id}/`, cursor, limit: 1000 });
    await Promise.all(
      page.blobs.map(async (b) => {
        const rel = b.pathname.slice(`${PREFIX}${id}/`.length);
        const abs = path.resolve(dir, rel);
        if (!abs.startsWith(dir + path.sep)) return;
        const got = await get(b.pathname, { access: "private", useCache: false });
        if (!got || got.statusCode !== 200) return;
        fs.mkdirSync(path.dirname(abs), { recursive: true });
        fs.writeFileSync(abs, Buffer.from(await new Response(got.stream).arrayBuffer()));
      }),
    );
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);
}

/** Pull every run's input.json + brand.json header so list_brands sees runs from other instances. */
export async function pullIndex(): Promise<void> {
  if (!blobEnabled()) return;
  const { list, get } = await import("@vercel/blob");
  let cursor: string | undefined;
  do {
    const page = await list({ prefix: PREFIX, cursor, limit: 1000 });
    await Promise.all(
      page.blobs
        .filter((b) => /^brand-runs\/[a-z0-9-]+\/(input|brand)\.json$/.test(b.pathname))
        .map(async (b) => {
          const abs = path.join(DATA_DIR, b.pathname.slice(PREFIX.length));
          if (fs.existsSync(abs)) return;
          const got = await get(b.pathname, { access: "private" });
          if (!got || got.statusCode !== 200) return;
          fs.mkdirSync(path.dirname(abs), { recursive: true });
          fs.writeFileSync(abs, Buffer.from(await new Response(got.stream).arrayBuffer()));
        }),
    );
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);
}
