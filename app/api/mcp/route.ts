// The MCP server over Streamable HTTP (stateless): POST /api/mcp
// Connect with the URL https://<deployment>/api/mcp?key=<MCP_AUTH_TOKEN>, or the
// URL without ?key and an "Authorization: Bearer <MCP_AUTH_TOKEN>" header.
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { createServer } from "@/mcp/server";
import { authorized, baseUrlOf } from "@/mcp/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300; // a capture runs inside the tool call

async function handle(req: Request): Promise<Response> {
  const auth = authorized(req);
  if (!auth.ok) return auth.res;
  const server = createServer({ remote: { baseUrl: baseUrlOf(req), key: auth.key } });
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await server.connect(transport);
  try {
    return await transport.handleRequest(req);
  } finally {
    // Stateless: one server per request.
    void server.close();
  }
}

export { handle as GET, handle as POST, handle as DELETE };
