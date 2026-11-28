# bbh

Big Berlin Hackathon

## Voice logo generator (proof of concept)

Talk to an agent about an existing startup or a fresh idea. It asks a few short questions, puts three logo ideas on screen (one of them always a stylised, geometric mark), draws the one you pick, checks its own drawing and redraws it if needed. Once you like it, it offers animation options A to C; you pick some or describe your own, all of them are built at once, and you can improve any of them or approve one.

- **Gradium** turns your speech into text and the agent's replies into speech.
- **Claude** (Anthropic, `claude-opus-5-5`) is the agent's brain, designs the stylised mark, reviews every drawing, and writes the SVG animation.
- **F13 Espresso** draws the logo mark as SVG. It draws real things, not logos, so the agent gives it one concrete subject ("a red fox, sitting") and the page sets the company name beside the drawing.

### Run

```bash
npm install
```

```bash
cp .env.example .env
```

Fill in the three keys in `.env`, then:

```bash
npm run dev
```

Open the page in Chrome, press **Start talking** and allow the microphone. Typing in the text box works too, with or without voice.

### Good to know

- The F13 key expires 48 hours after it was issued.
- Voice is hands-free but half-duplex: the microphone is muted while the agent thinks or speaks, so you cannot interrupt it yet.
- Speech-to-text can mishear names ("Brewly" came back as "Browley" in testing). Correct it by voice or type the name.
- End-of-turn sensitivity is set by three constants at the top of `src/lib/voice.ts`.
- A logo takes longer now: each drawing is reviewed, and redrawn up to two more times if the reviewer finds problems. The caption shows each drawing and the verdict.
- The brain runs at low effort to keep turns quick. For faster replies, change `MODEL` (for example to `claude-haiku-5-5`); `MODEL` now lives in `src/lib/server/claude.ts`.
- If a safety classifier declines a request, the Anthropic API retries it on a fallback model (`fallbacks: "default"` in `src/lib/server/claude.ts`).
- `/api/gradium-token` hands a speech token to anyone who can reach the server, and `/api/chat` spends your Anthropic credit. Fine locally; add auth before deploying.

### MCP server (proof of concept)

The agent's five tools are also offered over MCP, at `http://localhost:5173/mcp` while the app runs. To add it to Claude Code:

```bash
claude mcp add --transport http bbh-logo http://localhost:5173/mcp
```

- Same tools and inputs as the voice agent. They are defined once in `src/lib/server/tools.ts`.
- `draw_logo` and `animate_logo` wait until the result is ready, then return a preview image and a link to the SVG file. Both can take a minute or more (not yet measured with the real Claude API); if your MCP client gives up earlier, raise its tool timeout.
- What was drawn is kept in memory only, shared by everyone connected, and gone after a restart. It is separate from the web page.
- No login, and it spends your Anthropic and F13 credit. It only answers on `localhost`.

### Brand builder for a fresh idea (branch `fresh-design-onboarding`)

Over the same MCP endpoint, Claude can lead you from an idea to a design system: strategy, values, fonts, colours, roundness, surface, motion, tone of voice, imagery, logo. You get three options at every step and pick; the result is a page at `/brand` with exports.

1. Connect the MCP server (see above) and start with the prompt `fresh-brand`. In Claude Code it appears as a slash command of the server.
2. Bring what you have: notes, a pitch, images, PDFs. Claude reads them first and only asks for what is missing.
3. Each step puts three options on a page such as `http://localhost:5173/brand/options/colors`. Tell Claude which one you want.
4. At the end, `http://localhost:5173/brand` shows the brand. From there: `brand.json`, the logo as SVG and PNG, the page as one HTML file, and a shadcn/ui theme you install with

```bash
npx shadcn@latest add http://localhost:5173/brand/export/theme.json
```

- The visual system follows shadcn/ui: its colour roles for light and dark, radius, fonts, shadows.
- Fonts come from a fixed set of 13 systems. Colours are computed from a brand colour, a harmony and a grey temperature, and checked for contrast.
- There is one brand at a time, kept in `./data` (or `DATA_DIR`). Starting a new one discards the old one and its logos.
- Not tried yet in a real MCP client. To host it, see **Deploy on Railway** below.

### Existing brands: capture and Claude Design

For a company that already has clear branding, nothing is built from scratch. The app opens its website and its brand-guideline site in a real browser (Chromium via Playwright). It measures colour, type, shape, motion, logos, imagery and copy, reads the declared guidelines and compares the two. Guideline values win; where the site disagrees, the result holds open questions for the brand team.

- **First time locally:** install the browser once with `npx playwright install chromium`. The Docker image already has it.
- **On the web:** `http://localhost:5173/capture`. Paste `telli.com` and `brand.telli.com`. Progress streams live, then a board shows the brand. Every item opens its evidence: which page, where on it, how often.
- **Over MCP** (same endpoint as above):
  - `capture_brand` starts a capture; `get_capture_status` follows it.
  - `get_captured_brand` returns the result with entry ids; `curate_capture` records the name, exclusions and answers to the open questions.
  - `export_claude_design` writes a **Claude Design design system**: index, `tokens.json`, `tokens.css`, a README brand book, Button, Card and Cover previews, fonts, logos and imagery. It also returns the exact Artifact tool calls that publish it; `record_asset_uploads` follows the asset uploads.
- **Export links:** the exported files are downloaded through signed links that expire after a day, because they include the brand's (usually licensed) font files.
- **Storage:** captures are kept in `DATA_DIR/captures/<id>/`, next to the brand builder's files.
- **Without `ANTHROPIC_API_KEY`:** tone of voice, the imagery description and Claude's signature moves are left out; the board says so.

### Deploy on Railway

The `Dockerfile` builds the whole app (voice page, brand builder, capture, MCP) into one container. It's based on Playwright's image, so the capture's Chromium matches `playwright@1.65.1`. `railway.json` tells Railway to use it, checks `/health`, and runs a single instance.

1. In Railway, **New Project → Deploy from GitHub repo**, pick this repository and the branch `fresh-design-onboarding`.
2. **Add a volume** to the service with mount path `/data`. The brand, its logos and all captures live there; without it they are gone after every deployment.
3. Under **Variables**, set `MCP_KEY` (a long random secret, e.g. `openssl rand -hex 24`), `ANTHROPIC_API_KEY`, and if the voice page and logos are used, `GRADIUM_API_KEY` and `ESPRESSO_API_KEY`. Railway sets `PORT`. `DATA_DIR=/data` is set by the image.
4. **Settings → Networking → Generate Domain.** The public address comes from Railway's forwarded headers, so `ORIGIN` is not needed.
5. Give the service at least 1 GB of memory, since a capture runs a full Chromium.

Connect MCP clients to `https://<your-app>.up.railway.app/mcp/<MCP_KEY>`. Plain `/mcp` only answers on localhost.

- **Claude Code:**

  ```bash
  claude mcp add --transport http bbh https://<your-app>.up.railway.app/mcp/<MCP_KEY>
  ```

- **claude.ai:** Settings → Connectors → Add custom connector, with the same address.

On a public address the pages (`/`, `/brand`, `/capture`) have no login: anyone who has the address can start a capture or spend your Anthropic and Gradium credit through `/api/chat`. Keep the address to yourself or add auth before sharing it.

### Where things are

| File | What it does |
|---|---|
| `src/lib/server/tools.ts` | The tools, shared by the agent and MCP: `show_ideas`, `draw_logo`, `show_animation_ideas`, `animate_logo`, `approve_animation` |
| `src/lib/server/brain.ts` | Agent prompt and the conversation |
| `src/lib/server/mcp.ts`, `src/lib/server/board.ts` | MCP server, and the state and work behind it |
| `src/routes/mcp/` | MCP endpoint and the SVG files it links to |
| `src/lib/server/logo.ts` | Draw, review and redraw loop; the animator |
| `src/lib/server/providers/f13.ts` | F13 Espresso call |
| `src/routes/api/` | `chat`, `logo`, `animate`, `gradium-token` endpoints |
| `src/lib/voice.ts` | Microphone, speech-to-text, turn detection, speech playback |
| `src/routes/+page.svelte` | The one page |
| `src/env.ts` | Declares the three environment variables |
