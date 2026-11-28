// Exported design-system files, for the agent to download before publishing:
// GET /api/mcp/files/<runId>/design-system/project/<path>?key=<MCP_AUTH_TOKEN>
import fs from "fs";
import path from "path";
import { runDir } from "@/lib/runs";
import { pullRun } from "@/mcp/store";
import { authorized } from "@/mcp/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const TYPES: Record<string, string> = {
  json: "application/json", md: "text/markdown; charset=utf-8", css: "text/css; charset=utf-8", html: "text/plain; charset=utf-8",
  svg: "image/svg+xml", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif",
  woff2: "font/woff2", woff: "font/woff", ttf: "font/ttf", otf: "font/otf",
};

export async function GET(req: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const auth = authorized(req);
  if (!auth.ok) return auth.res;
  const [id, ...rest] = (await params).path;
  if (rest[0] !== "design-system") return new Response("not found", { status: 404 });
  try {
    const base = runDir(id);
    let file = path.resolve(base, ...rest);
    if (!file.startsWith(path.join(base, "design-system") + path.sep)) return new Response("not found", { status: 404 });
    if (!fs.existsSync(file)) {
      await pullRun(id, true);
      file = path.resolve(base, ...rest);
      if (!fs.existsSync(file)) return new Response("not found", { status: 404 });
    }
    const ext = file.split(".").pop()!.toLowerCase();
    return new Response(fs.readFileSync(file), {
      headers: { "content-type": TYPES[ext] || "application/octet-stream", "cache-control": "private, no-store", "content-security-policy": "default-src 'none'", "x-content-type-options": "nosniff" },
    });
  } catch {
    return new Response("not found", { status: 404 });
  }
}
