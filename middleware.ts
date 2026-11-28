// Optional password for the web board on a public deployment: set BOARD_PASSWORD and the
// browser asks for it (any user name). The MCP endpoint has its own key (MCP_AUTH_TOKEN).
import { NextResponse, type NextRequest } from "next/server";

export function middleware(req: NextRequest) {
  const want = process.env.BOARD_PASSWORD;
  if (!want) return NextResponse.next();
  const h = req.headers.get("authorization") || "";
  if (h.startsWith("Basic ")) {
    try {
      const raw = atob(h.slice(6));
      const pass = raw.slice(raw.indexOf(":") + 1);
      if (pass === want) return NextResponse.next();
    } catch {}
  }
  return new NextResponse("Password required", { status: 401, headers: { "www-authenticate": 'Basic realm="Brand Onboarding"' } });
}

export const config = { matcher: ["/((?!api/mcp|api/health|_next/static|_next/image|favicon.ico).*)"] };
