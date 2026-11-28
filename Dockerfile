# The whole app in one container: voice logo generator (/), fresh-idea brand builder (/brand),
# existing-brand capture (/capture) and the MCP endpoint (/mcp/<MCP_KEY>).
# Playwright's image ships Node and the Chromium build that matches playwright@1.65.1 (the capture).
FROM mcr.microsoft.com/playwright:v1.65.1-noble

WORKDIR /app
ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright

COPY package.json package-lock.json ./
RUN npm ci

COPY . .
# SvelteKit's Node server; the dev dependencies are only needed to build it.
RUN npm run build && npm prune --omit=dev

ENV NODE_ENV=production \
    # Brand, logos and captures live here: mount a volume at /data so they survive deployments.
    DATA_DIR=/data \
    # Behind Railway's proxy: take the public address from the forwarded headers, so links in tool
    # replies are right without setting ORIGIN by hand (setting ORIGIN still wins).
    PROTOCOL_HEADER=x-forwarded-proto \
    HOST_HEADER=x-forwarded-host \
    # The visitor's own address, for the sign-in limits: without it everyone shares the proxy's
    # address and one person's wrong passwords lock all others out.
    ADDRESS_HEADER=x-forwarded-for \
    XFF_DEPTH=1 \
    # A capture or a logo can take minutes; do not cut long requests.
    BODY_SIZE_LIMIT=200M
RUN mkdir -p /data

EXPOSE 3000
# Runs as root because platform volumes mount root-owned; Playwright starts Chromium without its sandbox.
CMD ["node", "build"]
