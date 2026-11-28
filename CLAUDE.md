# Voice logo generator and brand builder (Big Berlin Hack)

Three things live in this app:

1. **Voice logo generator** (from branch `logo-gen`). The user talks to an agent about an existing startup or a fresh idea; the agent interviews them in short spoken turns and draws a logo. Keep it minimal: challenge any new feature before adding it, and keep its UI to the one unstyled page at `/`.
2. **Brand builder for a fresh idea** (branch `fresh-design-onboarding`, MCP only). Over MCP, the calling Claude leads a person from strategy and values through fonts, colours, roundness, surface, motion, voice and imagery to a logo, with options at every step, and ends with a brand page at `/brand` where everything can be exported. The visual system is deliberately opinionated towards shadcn/ui. Plan and decisions: `docs/plan-fresh-design-onboarding.md` (German). See "Brand builder" below.
3. **Capture of an existing brand** (merged from `claude/tender-lamport-9ht73o`, which carries the brand onboarding app of `claude/funny-gauss-2ukhyn`). For a company that already has clear branding: Playwright opens its website and brand guidelines, measures and compares them, the board at `/capture` shows the result with evidence, and over MCP it is curated and exported as a Claude Design design system. See "Existing-brand capture" below.

## Current work: the whole platform (`docs/plan-platform.md`)

The three parts above are being joined into one product: a customer starts with us (`/start`, the studio at `/studio`) or in Claude over MCP, brings what the brand has as sources (website, PDFs, social, text, assets) or nothing, the sources are read and adopted into the brand, an audit says what is missing, unclear or wrong with alternatives, gates lead to a complete design system, and that is shown as a brand kit (`/kit`) with exports and an MCP server for building (`/mcp/build`). The plan, the shared contracts, the rules for work packages and the packages themselves are in `docs/plan-platform.md`. If you were given a work package, that file is binding for you, and the two "test only" checklists further down do not apply to you.

- `npm test`: unit tests (vitest, `src/**/*.test.ts`)
- `scripts/slot <command>`: run a heavy command (type check, dev server, browser) in one of a few machine-wide slots
- `node scripts/with-server.mjs [--seed fresh|existing] [--second <fixture>] [--data <dir>] [--keep] -- <command>`: dev server on a free port, stopped afterwards. The seed goes into the brand `demo` (`$BRAND_URL`, that is `$BASE_URL/b/demo`), `--second` into `other` (`$BRAND2_URL`); brand routes answer only there and only with `$AUTH_COOKIE` (an admin for this run). `scripts/lib/as.mjs` sends it: `brandFetch('/studio/api/state')`, `act(tool, input, { brand })`
- Brands live under `/b/<slug>/...` (`docs/plan-brands.md`): every route not listed in `GLOBAL_ROOTS` (`src/lib/brands.ts`) answers 404 without the prefix. The store, the files and the links work only inside a brand (`src/lib/server/brands/context.ts`) and throw outside one; a unit test that calls them puts itself in one with `enterBrand(dir)` from `brands/test-support.ts`
- From Node, requests to F13 and Gradium only go through the cloud sandbox's proxy with `NODE_USE_ENV_PROXY=1` (`with-server.mjs` sets it)

## Commands

- `npm run dev`: dev server on http://localhost:5173 (use Chrome; the microphone needs localhost or HTTPS)
- `npm run check`: type check. Run after every change.
- `npm run build`: production build
- Keys go in `.env` (git-ignored), template in `.env.example`: `ANTHROPIC_API_KEY`, `GRADIUM_API_KEY`, `ESPRESSO_API_KEY`. Optional: `DATA_DIR` (where the brand and logos are stored, default `./data`) and `MCP_KEY` (opens `/mcp/<key>` to callers that are not on this machine)
- After `npm run build`: `ORIGIN=http://localhost:3000 node --env-file=.env build`. Without `ORIGIN` the server believes it is `https://localhost`, and every preview and export address in a tool reply is wrong

## How it fits together

```
mic -> Gradium speech-to-text (WebSocket, browser) -> POST /api/chat -> Claude (5 tools)
                                                          |-> reply -> Gradium text-to-speech (WebSocket, browser)
                                                          |-> show_ideas           -> logo ideas listed on the page (nothing drawn)
                                                          |-> draw_logo            -> POST /api/logo: F13 draws (or Claude, if stylised), Claude reviews a PNG render, redraw (max 3)
                                                          |-> show_animation_ideas -> animation options A-C listed under a logo (nothing built)
                                                          |-> animate_logo         -> POST /api/animate per chosen option, in parallel: Claude adds CSS animation
                                                          '-> approve_animation    -> marks one option as final
finished drawings/animations -> "[screen] ..." message back to Claude, so it can ask "like it?"

MCP client -> POST /mcp -> the same 5 tools (from tools.ts) -> board.ts draws or animates and the call waits -> text, PNG preview, link to /mcp/files/logo-N.svg
           -> the brand tools (brand-tools/) -> draft.ts in the store -> pages under /brand, exports under /brand/export/
```

The conversation flow (set in the system prompt in `brain.ts`): existing or fresh, then name, what it does, look; three ideas on screen; draw only the idea the person approves; when a logo is ready ask if they like it. Once approved, the same pattern for animation: options A-C on screen, the person picks some or adds their own (next letter), all chosen options are built at once, then they improve specific options or approve one.

| File | Role |
|---|---|
| `src/lib/voice.ts` | Mic capture, speech-to-text socket, end-of-turn detection, speech playback |
| `src/routes/+page.svelte` | The one page. Holds the conversation history and the logo rows |
| `src/lib/server/tools.ts` | The logo tools, defined once: name, description, input schema, and `apply` (checks the call, returns the reply text and the action). The agent and the MCP server both read this list; the brand tools are appended to it |
| `src/lib/server/tool.ts` | The tool type. A tool has `apply` (checks only, returns at once: voice agent and MCP) or `run` (does its own work: MCP only) |
| `src/lib/server/brain.ts` | System prompt and the conversation call |
| `src/lib/server/mcp.ts` | MCP server built from the tool list (`@modelcontextprotocol/server` v2) |
| `src/lib/server/board.ts` | For MCP, what the page is for the agent: remembers ideas, logos and animations in the store and does the slow work |
| `src/lib/server/logo.ts` | Draw-review-redraw loop, the reviewer, the animator, SVG to PNG |
| `src/lib/server/claude.ts` | Shared client, model, fallback options, error text |
| `src/lib/server/providers/f13.ts` | F13 Espresso call (returns the SVG source) |
| `src/routes/api/{chat,logo,animate,gradium-token}/+server.ts` | Endpoints |
| `src/routes/mcp/+server.ts`, `src/routes/mcp/files/[name]/+server.ts` | MCP endpoint (Streamable HTTP) and the SVG files it links to |
| `src/env.ts` | Declares the env vars |

Design decisions already made with the user:

- Hands-free voice, half-duplex: no audio is sent while the agent thinks or speaks (it never hears itself, and those seconds are not billed). Barge-in (interrupting the agent) is planned for later, not now.
- Speech latency: the text-to-speech socket is opened while Claude thinks (`voice.prepare()`), so the reply starts about 0.15 s after its text arrives. When the model speaks alongside a tool call, `/api/chat` skips the second model call (tools return at once anyway); the prompt asks it to always do that. A soft tick plays when a spoken turn is captured.
- "Existing startup or fresh idea" is the agent's first question, not a UI mode.
- Claude is the brain and the reviewer; F13 is the only image generator. Gemini was removed on the user's request.
- Ideas first, as text on screen; drawing only after the person approves one. Options are never read aloud.
- One of the three ideas is always stylised (`stylised: true`): a flat geometric mark that Claude writes as SVG itself (`designSvg` in `logo.ts`, 64x64 grid, max 10 shapes, max 3 colours, readable at 32 px). F13 ignores style words (0 of 10 in testing), so it cannot do this. The stylised review also sees a 32 px render; a stylised redraw keeps the subject and passes the reviewer's problems to the designer.
- Every SVG Claude writes (stylised marks, animations) goes through `checkedSvg`: it must parse, with no scripts, event attributes or external references.
- Speech is one short sentence per reply (usually under twelve words). The user found two sentences unnatural.
- Tools do not do the slow work. They are answered at once so the agent can reply immediately; the page then calls `/api/logo` or `/api/animate` in the background and reports back with a `[screen] ...` message. The page sends it straight away if nobody is talking (`voice.userSpeaking()`), otherwise with the next turn.
- Every drawing is reviewed by Claude from a PNG render (Claude cannot read SVG images); if not clean, the reviewer writes a better F13 request and it is redrawn, at most 3 drawings. The caption lists each drawing and its verdict.
- Logos are numbered 1, 2, 3 in drawing order; the page tells `/api/chat` how many exist and which are ready, so `animate_logo` can refuse a logo that is not on screen.
- Refinement means a new `draw_logo` with a complete new subject. Each call adds a new logo.
- Animations are CSS `@keyframes` inside the SVG, shown through `<img>`. The server rejects scripts, event attributes and external references, and rejects SVG that does not parse. Logos over 120,000 characters are refused as too detailed (Claude writes the whole SVG back; streamed, 64,000 output tokens).
- Improving an animation option sends its current animated SVG plus the change (`previous` in `/api/animate`), so the parts the person liked survive. Building several options reports back once, when all are done.
- If the review fails or a redraw cannot be drawn, the drawing that exists is kept and the caption says why; `/api/logo` returns `shown`, the attempt whose drawing is displayed.
- One chat turn at a time (`inFlight` on the page). App events are kept if a chat request fails and go with the next turn; no automatic retry.
- For the voice agent the server keeps no state. The page sends the full history each turn.
- A logo function is added once, in `tools.ts`; it then appears in the agent and in MCP. If it does slow work, the page (`act` in `+page.svelte`) and `board.ts` (`perform`) each need to handle its action.
- MCP: the logo tools have the same names and input schemas as in the agent; only the sentence about waiting differs (`agent` / `mcp` in `tools.ts`). There is no page, so an MCP call waits until the drawing or animation is done. The board (ideas, logos, animations) is kept in the store, shared by all MCP clients and not by the voice page, and survives a restart. `/mcp` only answers on localhost (Host and Origin check) and has no login; `/mcp/<MCP_KEY>` answers anyone who knows the key. `/mcp/files/` sends headers that forbid scripts, because F13 drawings are unchecked and are opened directly there.
- The voice agent's tool list must stay byte-identical (prompt cache). Only tools with `apply` are offered to it; every brand tool uses `run`.

## Brand builder (branch `fresh-design-onboarding`)

Who does what: the calling Claude does the thinking, guided by a master prompt and skills that this MCP server hands out. The server checks, computes, stores and renders. It calls Claude itself only in the logo pipeline.

Order, enforced by the tools: strategy (seven sections) -> values (8 to 10 candidates, the person approves 5 or 6) -> fonts -> colours -> roundness -> surface -> motion -> voice -> imagery -> logo -> export. Each of the seven option steps: `propose_<step>` puts three options A, B, C on the table, the person looks at `/brand/options/<step>`, `choose` records the pick and deletes the other two. Deciding an earlier step again marks the later decisions for a second look; `keep` clears that mark. Every tool reply ends with a "Next: ..." line (`guide()` in `draft.ts`), so a client that does not load the skills still finds its way.

| File | Role |
|---|---|
| `src/lib/brand.ts` | The draft: strategy, candidates, open options, decisions, reasons, stale steps. `STEPS`, `nextStep` |
| `src/lib/presets.ts` | The 13 font systems chosen with the user (from Fonttrio, all Google Fonts), and the roundness, surface and motion steps |
| `src/lib/theme.ts` | A look (fonts, colours, roundness, surface, motion) as shadcn CSS variables. Pages and exports both use it |
| `src/lib/server/store.ts` | File store in `DATA_DIR` |
| `src/lib/server/draft.ts` | Load and save the draft, propose, choose, keep, the order checks, the next-step line |
| `src/lib/server/brand-tools/` | `strategy.ts` (start, strategy, values, `get_brand`, `get_presets`), `steps.ts` (propose and choose, `keep`, `get_preview`), `colors.ts`, `export.ts` (`choose_logo`, `export_brand`) |
| `src/lib/server/palette.ts` | `derivePalette`: anchor colour, harmony and grey temperature -> every shadcn colour role for light and dark, in OKLCH, with all text pairs at WCAG AA |
| `src/lib/server/method.ts`, `skills/` | The master prompt `fresh-brand`, eight skills (bundled at build time), the `get_guide` tool as fallback, the connect instructions. A new folder in `skills/` appears in all three by itself. A skill description is YAML: one line, no colon followed by a space |
| `src/lib/server/export.ts`, `src/lib/brand-json.ts`, `src/routes/brand/export/[file]/` | `brand.json` (the sister app's format plus `strategy`), `theme.json` and `font-*.json` (shadcn registry items), `theme.css`, `logo.svg`, `logo.png`, `logo-animated.svg`, `brand.html` |
| `src/routes/brand/`, `src/lib/components/` | The pages (Tailwind 4, shadcn-svelte components, loaded under `/brand` only): `/brand`, `/brand/options/[step]`, and `/brand/standalone...` as one HTML document without scripts |

Decisions made with the user:

- MCP only for now; the voice agent does not get these tools.
- Same data format as the brand onboarding app on `claude/funny-gauss-2ukhyn`, extended by the strategy.
- Full strategy; existing material (texts, images, PDFs) is read by the calling Claude and passed in as text. Nothing is uploaded to this server.
- Always three options, one step at a time, in the fixed order above.
- Fonts come from the fixed set; colours are computed by the server from a short recipe, and the three colour options must differ in their distance to the category (close, between, apart).
- The logo uses the existing flow; a stylised mark is designed in the palette's colours, an F13 drawing gets colour only through the words in its subject.
- One shared brand for the whole server. `start_brand` with `replace` discards the brand and its logos.
- Hosting: Railway (a long-running Node server with a disk), access by the key in the address. Not deployed yet.
- Showing options: in Claude Code the local page; in Claude an artifact; in Claude Design the canvas. Only the first is built and tried.

What `derivePalette` does that a reader might not expect: it prefers white text on the brand colour and darkens the anchor slightly to get it (reported in `adjusted`; `NUDGE` in `palette.ts` turns that off); links in a light brand colour and white text on the error red are not contrast-checked.

Tested in the cloud session: each part by its own script, then one pass over MCP with an SDK client from `start_brand` to `export_brand` with a real F13 drawing as the logo, re-opening fonts, `keep`, and screenshots of the pages. The theme was installed with the shadcn CLI into a fresh Vite and a fresh Next.js project. The colour maths ran over about 25,000 palettes.

Not tested: anything in a real MCP host (Claude Code, Claude, Claude Design), including whether they load MCP-served skills at all (the SDK marks that extension experimental); the method with a real model; Claude's part of the logo pipeline (stand-in only); the Railway deployment.

Known gaps:

- `get_preview` returns the standalone page as text for clients that cannot open the local page. It is 90 to 180 KB, too much for a model to write out again as an artifact. Showing options in Claude needs a much smaller page first.
- Logo ideas and animation ideas are only noted over MCP; no page shows them.
- The draft is read, changed and written per tool call without a lock; two calls at the same moment can lose one change.
- The soft surface's shadows are black, so in dark mode it looks like the flat one.

### Local test of the brand builder (next session: test only)

The user asked for this hand-off to **test only**. Do not change code in that session. Write down what fails or looks wrong, with the exact error text or what you saw, and report at the end; ask before fixing anything.

Setup on the user's machine: `git fetch`, `git checkout fresh-design-onboarding`, `npm install`, keys in `.env` (`ANTHROPIC_API_KEY` and `ESPRESSO_API_KEY`; `GRADIUM_API_KEY` only for the voice page), `npm run dev`. Then connect Claude Code to the server and start a new Claude Code session so it loads the tools:

```bash
claude mcp add --transport http bbh-brand http://localhost:5173/mcp
```

Cost: each logo is 1 to 3 F13 drawings plus 1 to 3 Claude reviews, an animation option is one long Claude reply. Ask the user before repeating any of them.

Work through this with the user, who plays the person with the idea:

1. **Connection.** The server's tools are listed (24, as `mcp__bbh-brand__...`). The prompt `fresh-brand` is offered as a slash command. Check whether the server's skills show up in the session at all: this is the first real evidence of whether Claude Code loads MCP-served skills. If they do not, confirm `get_guide` returns the method.
2. **Voice page untouched.** `http://localhost:5173/` looks and works as before (type "Hello").
3. **Start.** Run the `fresh-brand` prompt. The user gives an idea and, if they have some, material: try a text file, an image and a PDF. Expect the material to be read before any question, and then one question at a time, only for what is missing.
4. **Strategy and values.** Seven strategy sections get recorded; eight to ten value candidates appear on `/brand/options/values` as a table; the user picks five or six. Are the values specific to this idea, or would they fit any company?
5. **Each option step** (fonts, colours, roundness, surface, motion, voice, imagery). Three options on `/brand/options/<step>` that differ visibly, each with a reason that refers to the values. For colours: one close to the category, one between, one apart, and the reasons mention the competitors. After the pick, reload the page: it shows the decision, the other two are gone.
6. **Order.** Ask for something out of order (for example colours before fonts are decided on a fresh brand): the tool refuses and says what comes first.
7. **Changing your mind.** Decide fonts again after later steps are decided: the later steps are marked for a second look on `/brand` and in `get_brand`; `keep` clears one.
8. **Logo, with the real Claude API.** Three ideas, one stylised. Draw the stylised one: does the mark use the palette's colours (compare with `/brand`)? Draw an F13 one: are the review verdicts real, not "not reviewed"? Time each call and note whether Claude Code waits for it or gives up. Animation only if the user wants it.
9. **The brand page.** After `choose_logo`: `/brand` in light and dark and at phone width. Does it read as this brand?
10. **Exports.** Open every address `export_brand` lists. Install the theme into a fresh shadcn/ui project with the command it gives and look at that project in a browser: colours, radius, fonts.
11. **Restart.** Stop and start `npm run dev`: the brand, its logos and `/brand` are still there.
12. **Starting over.** Ask for a new brand: Claude must ask before discarding, and afterwards the old logos are gone.

Also judge the method itself, since no real model has run it yet: are the proposals good and clearly different, are the questions short, does Claude ever decide for the user or skip a step? Note which skill in `skills/` the weak spot belongs to.

Report per step: passed, or failed with the error or what looked wrong.

## Existing-brand capture (merged in)

The capture and its board came from a Next.js app and were moved into this SvelteKit app; the data model was already shared (`src/lib/brand-json.ts` is that app's `brand.json` format, now with `guidelineRules`).

| File | Role |
|---|---|
| `src/lib/server/capture/run.ts` | One capture: homepage, up to 5 inner pages, every guideline page; measure, read guidelines, compare, Claude analysis (voice, imagery, signature moves; skipped without a key) |
| `src/lib/server/capture/crawl/` | Playwright session (fonts and stylesheets captured as they load), `inpage/extract.js` (runs inside the page; imported as text with `?raw`, never as a module) |
| `src/lib/server/capture/analyze/` | `observed.ts` (colour clusters and roles, type, shape, motion, buttons, card, copy), `declared.ts` (the guidelines), `merge.ts` (declared vs observed, open questions), `claude.ts` (uses the shared client in `claude.ts`) |
| `src/lib/server/capture/runs.ts` | Run registry: progress events in memory and in `DATA_DIR/captures/<id>/events.jsonl` |
| `src/lib/server/capture/tools.ts` | The seven MCP tools (`capture_brand`, `get_capture_status`, `list_captures`, `get_captured_brand`, `curate_capture`, `export_claude_design`, `record_asset_uploads`), appended to the shared list in `tools.ts`. They are `standalone`: `mcp.ts` does not add the brand builder's "Next:" line to their replies |
| `src/lib/server/capture/files.ts` | Signed, expiring links for the export files (HMAC with `MCP_KEY`, or a per-process secret without it) |
| `src/lib/server/claude-design/` | The Claude Design "Design System" export: `project/design-system.json` (index, written last), `tokens.json` (lists, never DTCG maps), `tokens.css`, `README.md` brand book with Decisions and Open questions, Button/Card static previews, `cover.ts` (per the type's `cover.md`), fonts, logos and imagery as assets |
| `src/routes/capture/`, `src/lib/components/capture/` | Start page, live progress (server-sent events), the board and its evidence drawer, in Svelte 5 with their own chrome (`capture.css`, loaded by the `/capture` layout only). Endpoints under `/capture/api`; the export files only under `/capture/files` with a valid signature |

Decisions made with the user:

- One app, one MCP endpoint, one Railway service: the capture was merged in rather than kept as a second app. The Vercel deployment and the stdio MCP entry of the old app were dropped.
- Guideline values win; disagreements become open questions for the brand team, which the exported README tells later agents to ask.
- Captured fonts are registered on the board with the `FontFace` API, never as CSS text built from captured values.

Tested: the board side by side with the Next.js original on the same capture (board, drawer, progress view match); a live capture from the start page; over MCP (plain JSON-RPC) capture, curate, export, signed and tampered links; the Docker image with a volume, `/mcp/<key>`, links built from forwarded headers, and a restart. Not tested: a real Railway deployment; a real publish to a Claude Design artifact.

## Hosting (Railway)

`Dockerfile` (Playwright `v1.65.1-noble` image, `npm run build`, `node build`), `railway.json` (Dockerfile builder, health check `/health`, one replica). The image sets `DATA_DIR=/data` (mount a volume there), and `PROTOCOL_HEADER`/`HOST_HEADER` so the public address comes from Railway's forwarded headers instead of `ORIGIN`. Remote MCP clients use `/mcp/<MCP_KEY>`. The pages have no login.

## SvelteKit 3 specifics (differ from older versions)

- Secrets: declare in `src/env.ts` with `defineEnvVars`, import from `$app/env/private`. `$env/dynamic/private` does not exist.
- Library imports use `#lib/...` with the `.ts` extension (`#lib/server/brain.ts`), not `$lib`.
- The adapter is configured in `vite.config.ts`. It is `@sveltejs/adapter-node`: `npm run build`, then `node --env-file=.env build` (set `ORIGIN`).

## Provider facts (verified unless marked)

**Gradium** (docs: https://docs.gradium.ai, index at `/llms.txt`). No hosted voice agent and no official JS SDK; plain `WebSocket`.

- Server mints a single-use token per socket: `GET https://api.gradium.ai/api/api-keys/token` with `x-api-key`. Browser connects with `?token=`.
- Speech-to-text: `wss://api.gradium.ai/api/speech/asr`. Input `pcm` is 24 kHz 16-bit mono, base64 in `{"type":"audio"}`. Server sends `text` (a word or two each), `step` (every 80 ms, with `vad[].inactivity_prob` per `horizon_s`), `flushed`.
- The transcript runs about 4 s behind the audio; the voice-activity signal does not (it crossed 0.5 about 0.7 s after speech ended, and stayed under 0.4 in mid-sentence pauses). So a turn ends on voice activity, then a `flush` makes the server hand over the remaining words. Do not go back to waiting for words first.
- Text-to-speech: `wss://api.gradium.ai/api/speech/tts`, one socket per reply, `output_format: "pcm_24000"`. Free plan allows 1,500 characters per session, hence two-sentence replies.
- The same endpoints accept plain `POST` (`/api/speech/tts` with `only_audio: true`, `/api/speech/asr` with a raw audio body) and return the same message shapes. Handy for tests.
- Credits: `GET https://api.gradium.ai/api/usages/credits` with `x-api-key` returns `remaining_credits` and `allocated_credits` (20,000 a month on this key). Text-to-speech costs 1 credit per character, speech-to-text 2 credits per second of audio sent, so an open microphone costs about 120 credits a minute while listening. Measured: token about 0.1 s, first audio about 0.13 s after the text is sent.

**F13 Espresso** (guide PDF from the hackathon, not in the repo). OpenAI-style `POST https://ls-espresso-openai-yezmxbhcwq-ew.a.run.app/v1/chat/completions`, model `espresso`, bearer key.

- It draws one real thing (or a diagram, chart, map) as SVG. It is not a logo model: "a logo for X" gets HTTP 422 `unsupported_request`. That is why the tool asks for one concrete `subject` and the page sets the company name beside the drawing.
- One picture per request, nothing remembered, no retries, up to 300 s (about 8 s in testing), max 2 requests a second. The key expires 48 hours after issue. No credits and no usage endpoint: the limits are the rate and the key's expiry.
- SVG is shown through `<img src="data:image/svg+xml,...">`. Never inject it as HTML.

**Claude** (`@anthropic-ai/sdk`, model `claude-opus-5-5`).

- Thinking is always on for this model; depth is set with `output_config.effort`: `low` for the conversation, `medium` for the reviewer and the animator. Forced `tool_choice` is rejected; the tools are `strict` and the prompt steers when to call them.
- The reviewer uses structured output (`output_config.format` JSON schema: `clean`, `problems`, `better_request`).
- The history returned by `/api/chat` contains thinking blocks and must go back unchanged. Never edit or trim it on the page.
- Refusal fallback is on (`fallbacks: "default"` with beta `server-side-fallback-2026-07-01`).
- Prompt caching (5-minute entries, renewed by every read): the conversation has a fixed cache point after tools + system and automatic caching for the growing history, so each turn reads all earlier turns. Do not vary tools, system prompt, model or effort between turns, and never edit the history: any of these makes every later turn miss. The agent's tool list is built once from `tools.ts` when the server starts, so it is the same on every request; editing a tool there changes the cached prefix. Parallel animation builds of one logo share a cached prefix (render, rules, source); later builds wait for the first to start streaming (`firstStarted` in `logo.ts`) so they can read it. Reviewer and designer prompts are under the 512-token minimum, so they have no cache point. Every call logs `[claude] <label>: cache read …, cache written …, uncached …` to the server console.

## Current state

The user has run the first version locally with all three keys (voice, Claude brain, F13).

The ideas / review / animation-options flow was tested in the cloud sandbox with live F13 and a scripted stand-in for the Claude API (no Anthropic key there), including streamed animation replies, a failed review, a failed redraw, a failed chat request and approving an option that is not built. Not yet run against the real Claude API: whether real reviews and animations are good, the strict array-of-objects tool schemas, structured output together with `fallbacks`, and the `[screen]` timing in voice mode.

## Local test checklist (next session)

First real end-to-end run of this version. Work through it in order with the user at the microphone; fix what breaks, and run `npm run check` after each fix. Before starting: `git pull`, `npm install` (adds `@resvg/resvg-js`), and all three keys in `.env`.

Cost: each logo is 1 to 3 F13 drawings plus 1 to 3 reviews; each animation option is one long Claude reply. Ask the user before running anything in a loop.

1. **Server calls with the real API (no microphone).** With `npm run dev` running, POST to `/api/chat` with curl: `{"text":"Hello"}`, then a second turn sending back the `history` it returned. Expect a short question and the history accepted unchanged. In the server console the first `[claude] chat` line should show `cache written` (tools + system, well over 512 tokens) and the second a `cache read` of at least that much; if the second reads 0, something in the prefix changed between the turns. A 400 here most likely means a tool schema the API rejects (strict arrays of objects in `show_ideas`, `show_animation_ideas`, `animate_logo`) or `fallbacks` with this model; the error message names the field.
2. **Review.** POST `/api/logo` with `{"subject":"a red fox, sitting, side view"}`. Expect `svg`, `attempts` with real verdicts, and `shown`. If every attempt says `not reviewed (...)`, the structured-output request is failing: read the message (suspect `output_config.format` together with `fallbacks`; try without `fallback` in `review`).
3. **Stylised mark.** POST `/api/logo` with `{"subject":"a fox head, front view","name":"Foxly","stylised":true}`. Expect a small geometric SVG (under ~2 KB) that reads at 32 px. Try 3 to 5 subjects: the stylised option is offered every time, so it must work every time. If marks come out too detailed or fail the review often, tighten the rules in `designSvg`.
4. **Animation.** Take that `svg` and POST `/api/animate` with `{"svg": ..., "motion": "the fox's tail sways"}`. When several options are built at once in the page (step 5), the console should show one `animate` line that writes the cache and the others reading it. Open the returned SVG in Chrome: it should move, look like the same drawing, and loop smoothly. Then POST again with `previous` set to the result and `motion` "slower": only the speed should change.
5. **Typed conversation in the page.** Without voice: interview, three ideas appear with exactly one marked "(stylised)", nothing is drawn before you pick, the logo appears with review lines in the caption, the agent asks "like it?" on its own, animation options A-C appear, building two plus your own gives three options, "make B slower" changes only B, approving one outlines it.
6. **Spoken conversation.** Same flow by voice. Check: replies are one short sentence; the agent never reads lists aloud; the Gradium WebSockets connect (browser console); the turn ends about a second after you stop; a logo finishing while you talk does not cut you off (the `[screen]` message waits for your next turn).
7. **Judge by eye and tune.** Reviewer too strict or too lax: the prompt in `review()` in `logo.ts`. Marks too illustrative: the `SUBJECT` description in `tools.ts`. Speech still too long: the "How to talk" lines in `SYSTEM`. End of turn too eager or too slow: `VAD_*` constants in `voice.ts`.

Report back per step: passed, fixed (what), or failed (with the error).

## Background: stylised marks research (cloud session)

Compared on 5+ subjects with 40 F13 calls: style words to F13 0/10; naming an already-stylised real object ("a round blue road sign showing a white mountain") 9/12 but always a round badge and fails on detailed animals; recolouring F13's SVG 5/8 but outlines stay illustrative; SVG written from scratch by Claude 8/8 after one fix (white-on-white snow cap). The from-scratch marks were hand-written by Claude in the session as a stand-in, so the real API model's hit rate is not measured yet: that is checklist step 3.

## MCP logo tools: what was tested (cloud session, before the brand builder)

With an MCP SDK client against `npm run dev`: the five tools list with schemas identical to the agent's; a real F13 drawing came back through `draw_logo` (3 s, PNG preview and file link); wrong arguments, a logo that does not exist and an option that is not built are refused; the file route serves the SVG with the headers. With a scripted stand-in for the Claude API: stylised drawing, review, two animation options at once, improving one option (the other stays unchanged), approving. `/api/chat` gave the same reply, tool results and actions before and after moving the tools to `tools.ts`. Not yet run: any of it against the real Claude API, and a real MCP host (Claude Code, Claude Desktop), including whether it waits long enough for a real animation.

## Later, only if asked

MCP: progress messages during long calls (if a client times out), a board per session or shared with the page. Barge-in, a password. Known rough edges: speech-to-text mishears names ("Brewly" became "Browley"); no auth on any endpoint, so do not expose a public URL as is.
