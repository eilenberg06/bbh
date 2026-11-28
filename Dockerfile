# Brand Onboarding: the web board + MCP endpoint (/api/mcp) in one container.
# Playwright's image ships Node and the Chromium build that matches playwright@1.65.1.
FROM mcr.microsoft.com/playwright:v1.65.1-noble

WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PLAYWRIGHT_BROWSERS_PATH=/ms-playwright \
    BRAND_DATA_DIR=/data/runs

COPY package.json package-lock.json ./
RUN npm ci --include=dev

COPY . .
# Dev dependencies stay: next start loads next.config.ts through TypeScript.
RUN npm run build

# Runs are written here: mount a volume at /data so they survive redeploys.
# Runs as root because platform volumes (Railway) mount root-owned; Playwright launches
# Chromium with --no-sandbox by default, so that is fine.
RUN mkdir -p /data/runs

EXPOSE 3000
CMD ["sh", "-c", "exec npx next start -H 0.0.0.0 -p ${PORT:-3000}"]
