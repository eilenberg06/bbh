import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["playwright", "playwright-core", "@anthropic-ai/sdk", "@sparticuz/chromium"],
  devIndicators: false,
  // Files read at runtime that the bundler can't see: the in-page extractor and the serverless Chromium.
  outputFileTracingIncludes: {
    "/api/mcp": ["./lib/crawl/inpage/extract.js", "./node_modules/@sparticuz/chromium/bin/**"],
    "/api/runs": ["./lib/crawl/inpage/extract.js", "./node_modules/@sparticuz/chromium/bin/**"],
  },
};

export default nextConfig;
