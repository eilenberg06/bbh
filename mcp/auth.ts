// Access control for the HTTP endpoint. One shared key (MCP_AUTH_TOKEN), sent as
// "Authorization: Bearer <key>" (Claude Code, API clients) or "?key=<key>" in the URL
// (claude.ai custom connectors take a URL only).
import crypto from "crypto";

export function keyFrom(req: Request): string | null {
  const h = req.headers.get("authorization");
  if (h?.toLowerCase().startsWith("bearer ")) return h.slice(7).trim();
  return new URL(req.url).searchParams.get("key");
}

export function authorized(req: Request): { ok: true; key: string } | { ok: false; res: Response } {
  const want = process.env.MCP_AUTH_TOKEN;
  if (!want || want.length < 16) return { ok: false, res: new Response("MCP_AUTH_TOKEN is not set (16+ characters) on this deployment.", { status: 503 }) };
  const got = keyFrom(req) || "";
  const a = crypto.createHash("sha256").update(got).digest();
  const b = crypto.createHash("sha256").update(want).digest();
  if (!crypto.timingSafeEqual(a, b)) return { ok: false, res: new Response("Unauthorized", { status: 401, headers: { "www-authenticate": "Bearer" } }) };
  return { ok: true, key: got };
}

export function baseUrlOf(req: Request): string {
  if (process.env.PUBLIC_BASE_URL) return process.env.PUBLIC_BASE_URL.replace(/\/$/, "");
  const u = new URL(req.url);
  const host = req.headers.get("x-forwarded-host") || u.host;
  const proto = req.headers.get("x-forwarded-proto") || u.protocol.replace(":", "");
  return `${proto}://${host}`;
}
