# Brand Onboarding

Paste a company URL (and optionally its brand-guideline site). An agent opens the site in a real browser, measures its colour, type, shape, motion, imagery and copy, reads the guidelines, and lays the brand system out on one screen. Every item on the board can be clicked to see its evidence: which page, where on it, and how often.

## Start it

You need [Node.js](https://nodejs.org) 20 or newer. Then, in this folder:

```bash
npm install
```

```bash
npx playwright install chromium
```

```bash
export ANTHROPIC_API_KEY=sk-ant-...
```

```bash
npm run dev
```

Open http://localhost:3000, paste `telli.com` and `brand.telli.com`, and press **Capture brand**.

Without `ANTHROPIC_API_KEY` everything still works except tone of voice, the imagery description and Claude's signature moves. The board says so and falls back to moves derived from the measurements.

From the command line (no UI): `npx tsx scripts/capture.ts https://www.telli.com https://brand.telli.com`

## What it does

1. **Crawl:** Playwright renders the homepage, picks up to 5 internal pages (nav links first, one per section, skipping legal and login pages) and every page of the guideline site. It dismisses cookie banners, scrolls to trigger lazy content, and takes viewport and full-page screenshots.
2. **Measure (`lib/crawl/inpage/extract.js`):** runs inside each page and reads computed styles:
   - colours weighted by painted screen area (backgrounds minus what covers them, text, borders, SVG fills, gradients), plus CSS custom properties
   - text styles and font files, captured from the network so the board renders in the real fonts
   - radii, shadows, spacing, transitions and running animations
   - buttons, cards, logo SVG, favicon, large images, headlines and body copy
3. **Aggregate (`lib/analyze/observed.ts`):** merges near-identical colours (OKLab distance) and assigns roles (background, surface, text, primary, accent) by usage. Also derives the type scale and its ratio, the spacing grid, and the main button and card.
4. **Read the guidelines (`lib/analyze/declared.ts`, `lib/analyze/claude.ts`):** a built-in parser plus Claude extract declared colours, typefaces, the type scale and usage rules. Hex values Claude returns are kept only if they literally appear in the guideline text.
5. **Compare (`lib/analyze/merge.ts`):** each value gets `source: declared | observed | both`. Disagreements become questions in `conflicts`. The site's own inconsistencies (drifting blacks, too many radii) become questions too.
6. **Describe (`lib/analyze/claude.ts`):** Claude (`claude-opus-5-5`) sees screenshots, key images, copy and the measured tokens. It returns tone-of-voice traits with quotes, imagery style and signature moves. Each quote is checked against the crawled text, and unverifiable quotes are discarded.

Results are saved in `data/runs/<id>/`: `brand.json`, screenshots, fonts, images and the progress log.

## MCP server: onboard a brand into Claude Design

For companies that already have clear branding (a live site plus a brand-guidelines site), `mcp/` exposes this pipeline as an MCP server. It turns the capture into a **Claude Design design system**: the files the Design System artifact type reads under `project/`. Guideline values are the source of truth; where the site disagrees, the disagreement becomes an open question for the brand team instead of a guess.

Claude Code picks it up from `.mcp.json` in this folder. Any other MCP client can start it over stdio with `npm run mcp` (or `npx tsx mcp/index.ts`).

| Tool | What it does |
|---|---|
| `capture_brand` | Runs the capture on a URL and its guideline URL. Waits up to ~2 minutes, then returns the run id and progress. |
| `get_capture_status` | Steps and findings of a running capture. |
| `list_brands` | Every capture in `data/runs/`. |
| `get_brand` | The captured brand with entry ids: colours, type, shape, logos, voice and open questions. |
| `curate_brand` | Saves decisions to `curation.json` before export: name, tagline, include/exclude by id, renames, usage notes, answers to open questions, extra rules. |
| `export_design_system` | Writes `data/runs/<id>/design-system/project/` and returns the exact Artifact tool calls that publish it. |
| `record_asset_uploads` | Records the asset-store blob ids of uploaded logos and images, so the index names them. |

There is also a prompt, `onboard_brand`, that walks through the whole flow, and a resource, `brand://runs/{id}/brand.json`.

### Deploy on Railway

The `Dockerfile` builds one container with the web board and the MCP endpoint (`/api/mcp`). It's based on Playwright's image, so the Chromium build matches the app. `railway.json` tells Railway to use the Dockerfile and to check `/api/health`. Runs are written to `/data/runs`, so a volume at `/data` keeps them across redeploys.

1. In Railway, New Project → **Deploy from GitHub repo** → pick this repository and branch. It builds from the Dockerfile.
2. On the service, **add a volume** with mount path `/data`.
3. **Variables** (see `.env.example`; Railway sets `PORT` itself):
   - `MCP_AUTH_TOKEN` (required): a long random secret, e.g. from `openssl rand -hex 24`. Every MCP request and file download must carry it.
   - `BOARD_PASSWORD` (recommended): otherwise anyone with the URL can start captures from the board.
   - `ANTHROPIC_API_KEY` (optional): adds tone of voice, imagery description and signature moves.
4. Settings → Networking → **Generate Domain**.

Give the service at least 1 GB of memory, since a capture runs a full Chromium. Captures continue in the background: `capture_brand` returns after about a minute, and `get_capture_status` follows the rest.

From the command line instead:

```bash
railway up
```

Run the same container locally:

```bash
docker build -t brand-onboarding .
```

```bash
docker run -p 3000:3000 -v brand-data:/data -e MCP_AUTH_TOKEN=<secret> brand-onboarding
```

Connect a client:

- **claude.ai** (Settings → Connectors → Add custom connector) takes a URL only, so put the key in it: `https://<your-app>.up.railway.app/api/mcp?key=<MCP_AUTH_TOKEN>`
- **Claude Code**:
  ```bash
  claude mcp add --transport http brand-onboarding https://<your-app>.up.railway.app/api/mcp --header "Authorization: Bearer <MCP_AUTH_TOKEN>"
  ```

Exported design systems come back as download links (`/api/mcp/files/...`) that need the key. The agent fetches the files into its own folder, then publishes them with the Artifact tool. Treat the key like a password: anyone with it can make the deployment crawl sites.

<details><summary>Vercel works too</summary>

On Vercel, captures run in `@sparticuz/chromium` inside a function that stops at 300 s. Runs are copied to a private Vercel Blob store (connect one; it sets `BLOB_READ_WRITE_TOKEN`), and the board's progress log is copied there too, so any instance can serve it. `vercel.json` sets the function limits. Set the same variables as above.

</details>

What the export maps:

- **`tokens.json`**: the guideline palette under its declared names (`hero-blue`, `offwhite`), plus semantic aliases (`background`, `surface`, `text`, `text-muted`, `border`, `primary`, `on-primary`). Each token has a usage note saying where it came from and how much of the site it covers. Text pairs are contrast-checked: a failing pair is kept exact and flagged, never re-tinted. Also: the declared type scale (plus site UI styles the guide lacks) wired to the captured font files, spacing on the measured grid, corner radii, shadows.
- **`README.md`**: the brand book. Content fundamentals from real copy, colour, type, spacing, motion and imagery rules that name tokens, logos, guideline rules, Decisions (answered questions) and Open questions (unanswered; agents reading the system are told to ask them).
- **`components/`**: static renditions of the measured Button and Card, and a Cover built from the palette and the brand's most repeated shape.
- **`assets/Logos`, `assets/Imagery`, `fonts/`**: the guideline SVG logos, favicon, key images and font files, copied as captured.
- **`design-system.json`** and **`tokens.css`**: the index (written last) and the compiled tokens.

The Design System type and its format reference: https://claude.ai/artifact/5M7UeXXcx16TP3vzVFNDzd

## Layout

- `app/`: start screen, run page, API routes (start a run, stream progress over server-sent events, serve files)
- `components/RunView.tsx`: the live progress view
- `components/Board.tsx`: the brand board and evidence drawer
- `lib/`: crawler, analysis and data model (`lib/types.ts`)
- `mcp/`: the MCP server (`server.ts`), the Claude Design exporter (`design-system.ts`, `cover.ts`) and per-run curation (`curation.ts`)
