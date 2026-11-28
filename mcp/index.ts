#!/usr/bin/env node
// Entry point: `npx tsx mcp/index.ts` (stdio). The capture pipeline resolves data/runs
// and its in-page script from the working directory, so switch to the app root first.
import path from "path";

process.chdir(path.resolve(__dirname, ".."));
// stdout is the MCP channel: route stray logs to stderr.
console.log = (...a: unknown[]) => console.error(...a);

(async () => {
  const { StdioServerTransport } = await import("@modelcontextprotocol/sdk/server/stdio.js");
  const { createServer } = await import("./server");
  await createServer().connect(new StdioServerTransport());
  console.error("brand-onboarding MCP server ready (stdio)");
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
