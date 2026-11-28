import fs from "fs";
import path from "path";
import { runDir } from "@/lib/runs";
import { pullFile } from "@/mcp/store";

export const runtime = "nodejs";

const TYPES: Record<string, string> = {
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", avif: "image/avif", gif: "image/gif",
  svg: "image/svg+xml", ico: "image/x-icon", woff2: "font/woff2", woff: "font/woff", ttf: "font/ttf", otf: "font/otf", json: "application/json",
};

export async function GET(_req: Request, { params }: { params: Promise<{ id: string; path: string[] }> }) {
  const { id, path: parts } = await params;
  try {
    const base = runDir(id);
    const file = path.resolve(base, ...parts);
    if (file.startsWith(base + path.sep)) await pullFile(id, path.relative(base, file).split(path.sep).join("/"));
    if (!file.startsWith(base + path.sep) || !fs.existsSync(file)) return new Response("not found", { status: 404 });
    const ext = file.split(".").pop()!.toLowerCase();
    const headers: Record<string, string> = { "content-type": TYPES[ext] || "application/octet-stream", "cache-control": "public, max-age=31536000, immutable" };
    if (ext === "svg") headers["content-security-policy"] = "script-src 'none'";
    return new Response(fs.readFileSync(file), { headers });
  } catch {
    return new Response("not found", { status: 404 });
  }
}
