# The whole product in one container: the front door and accounts (/), every brand under
# /b/<slug>/... (studio, kit, exports, capture, MCP at /b/<slug>/mcp/<key>), and the voice page
# (/voice). Playwright's image ships Node and the Chromium that matches playwright@1.65.1, which
# the capture, the social and video readers and the server's own renders (the guideline PDF, the
# application PNGs, brand.html) all launch.

# Build stage: everything, dev dependencies included. Kept out of the final image, so the layer
# with the dev dependencies is not shipped (a prune in the same stage would not shrink the image).
FROM mcr.microsoft.com/playwright:v1.65.1-noble AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# The build needs about 1.1 GB of memory (measured peak of npx and vite together); Railway's
# builders have more than that, a 1 GB machine of your own does not.
RUN npm run build && npm prune --omit=dev

FROM mcr.microsoft.com/playwright:v1.65.1-noble
# ffmpeg gives videos a poster frame and their length when Chromium cannot decode them:
# Playwright's Chromium has no H.264 or H.265, so without it most MP4 uploads get no poster. The
# image already has fonts (Liberation, Noto, DejaVu-like FreeFont, WenQuanYi) for resvg's text in
# the logo lockups when a brand's own font file is not there.
RUN apt-get update \
	&& apt-get install -y --no-install-recommends ffmpeg \
	&& rm -rf /var/lib/apt/lists/*

WORKDIR /app
ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright
# What the built server needs at run time: the build, the production dependencies (the native
# modules @napi-rs/canvas and @resvg/resvg-js, playwright, pdfjs-dist and the others the build
# leaves external) and package.json ("type": "module"). Skills and other bundled files are inside
# the build already.
COPY --from=build /app/package.json ./package.json
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/build ./build

ENV NODE_ENV=production \
	# Accounts, brands, sources and captures live here: mount a Railway volume at /data, or they
	# are gone after every deployment.
	DATA_DIR=/data \
	# The public address. Set ORIGIN=https://<your domain> in the service's variables: it wins over
	# everything below and makes the address independent of any header a caller could send. Without
	# it the address is taken from the forwarded headers. Railway's edge documents that it sets
	# X-Forwarded-Proto (always https) and X-Forwarded-Host (the original host); Railway staff say
	# it overwrites what a caller sends, but that is not in the documentation. If it ever passed a
	# caller's X-Forwarded-Host through, tool replies, upload links and exports would carry the
	# caller's address. So: ORIGIN in production, these two only as the fallback.
	PROTOCOL_HEADER=x-forwarded-proto \
	HOST_HEADER=x-forwarded-host \
	# The visitor's own address, for the sign-in limits: without it everyone shares the proxy's
	# address and one person's wrong passwords lock all others out. X-Real-IP is the header
	# Railway's documentation names for the client's address.
	ADDRESS_HEADER=x-real-ip \
	# Railway closes idle HTTP/1.1 connections after 60 s. Node's default of 5 s would close them
	# first, and a request the edge sends on a connection Node is just closing fails with a 502.
	KEEP_ALIVE_TIMEOUT=65 \
	HEADERS_TIMEOUT=66 \
	# Uploads: one request carries every file the person dropped (40 MB each at most).
	BODY_SIZE_LIMIT=200M
# Never set here: TEST_SESSION, ALLOW_TEST_SESSION, CAPTURE_ALLOW_LOCAL (tests only).
# The data folder belongs to the image's ordinary user (pwuser, which Playwright's image brings).
RUN mkdir -p /data && chown -R pwuser:pwuser /data

EXPOSE 3000
# Not root. Railway mounts volumes owned by root, which this user could not write: on Railway set
# the service variable RAILWAY_RUN_UID=0 (Railway's own advice for images with a non-root user),
# or the server cannot save anything. Playwright starts Chromium without its sandbox, which
# needs no extra rights.
USER pwuser
CMD ["node", "build"]
