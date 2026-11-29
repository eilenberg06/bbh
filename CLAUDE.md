# Brand studio (Big Berlin Hack)

One SvelteKit app that takes a brand from "we have a website" or "we have an idea" to a signed-off design system, a public brand kit, exports, and an MCP server to build with. Many brands live on one server, each under `/b/<slug>/...`, each in a folder of its own. Sign-up is by invite. The voice logo generator that started the project is still there, unchanged in behaviour, at `/voice`.

`README.md` describes the product for a reader and how to run and deploy it. `docs/plan-platform.md` and `docs/plan-brands.md` are the plans the work packages were built from; they are history now, and this file is the state. `docs/plan-fresh-design-onboarding.md` (German) holds the reasoning behind the brand builder's steps.

## How it fits together

```
browser ─ /  /signin /signup /join /new /account /admin   (global routes, src/lib/brands.ts GLOBAL_ROOTS)
        ─ /voice  ── /api/{chat,logo,animate,gradium-token}   (signed in; the voice logo page)
        ─ /b/<slug>/...  ── src/hooks.ts reroute strips the prefix
                         ── src/hooks.server.ts: session, brand by slug (or MCP key), access, runInBrand
                         ── routes written without the prefix:
                              /start /studio /studio/api/{state,act,events,sources,chat,suggest}
                              /kit/... /brand /brand/options/<step> /brand/export/<file> /llms.txt
                              /capture/... /sources/<id>/<file> /upload/<token> /team
                              /mcp/<key> (every tool) /mcp/<key>/build (read-only) /mcp/<key>/files/<name>

studio page ─ studio.act(tool, input) ─ POST /studio/api/act ─┐
studio chat ─ POST /studio/api/chat ─ studio/brain.ts ─ llm ──┤
MCP client  ─ /mcp/<key> ─ mcp.ts ────────────────────────────┼─ the shared tool list (tools.ts)
                                                              │    logo tools, brand-tools/, intake/tools.ts,
                                                              │    adopt/tools.ts, audit/tools.ts, extra/tools/,
                                                              │    capture/tools.ts, build/tools/
                                                              └─ store.ts: <DATA_DIR>/brands/<id>/...
sources ─ intake/extractors/* (readers) ─ Extract ─ adopt/adopters/* ─ decisions with origins
draft ─ audit/rules/* ─ findings with alternatives ─ gates.ts ─ publish_brand (the sign-off)
draft + look (theme.ts) ─ kit pages, exports/formats/*, build/tools/* ─ the brand in use
```

The calling model does the thinking (an MCP host, or the studio's own agent); the server checks, computes, stores and renders. The server calls a model itself only to read words and pictures out of material (`adopt/words/`, the capture's analysis), in the logo pipeline, for generated pictures, and as the agent of the studio and of the voice page.

### The data folder

```
<DATA_DIR>/accounts.json sessions.json invites.json rate-limits.json   (root store: root-store.ts)
<DATA_DIR>/brands/<id>/meta.json            identity, former slugs, members, the two MCP keys
                       draft.json board.json logo-<n>.svg sources.json sources/<id>/
                       captures/<id>/ studio-chat.json upload-links.json
```

`meta.json` is the only truth about a brand; `brands/registry.ts` scans every folder at start (`init` in `hooks.server.ts`) and builds the slug, member and key lookups in memory. A folder without `meta.json` is adopted with its name as slug (seeding, restored backups). A data folder from before there were brands (a `draft.json` at the root) is moved into `brands/<slug of its name>/` at start (`migrateRootBrand`).

## Brands and access

- **The context.** `hooks.server.ts` runs every brand request inside `runInBrand` (`src/lib/server/brands/context.ts`, an `AsyncLocalStorage` kept on `globalThis`). Everything below reads the brand from there: `currentBrand()` (throws outside a brand), `maybeBrand()`, `isMember()`. `store.ts`, `files.ts` and `capture/runs.ts` take their folder from `currentBrand().dir`, so they throw outside a brand. That is on purpose: nothing may fall back to "some brand". Accounts use `root-store.ts` instead.
- **Callbacks lose the context.** An `EventEmitter` listener runs in the emitter's context, a Playwright route handler in the browser connection's. Resolve what you need before, or wrap the callback with `keepBrand(fn)`. Module-load code has no brand: `onDraftChange` without a context means "any brand"; `onAnyChange(id => ...)` names it.
- **What must be keyed by brand.** Anything the process keeps across requests: flags, maps of running work, caches, queues. Use `perBrand(() => ...)`, kept on `globalThis` so a dev reload keeps it. Already done for the studio's one-turn-at-a-time flag, running reads and captures, capture events, application PNGs, the kit PDF and zip cache, and the change queues. Things keyed by content (logo variants, audit memo) need nothing. Signed links (`intake/upload-links.ts`, `capture/files.ts`) sign the brand id.
- **Addresses.** No address is written by hand. In pages, every link and request goes through `at(path)` (`src/lib/at.ts`; also `brandSlug()`, `here()`). On the server, an address in a reply or an export goes through `brandUrl(origin, path)` or `brandPath(path)` (`src/lib/server/links.ts`); the server's requests to itself go through `selfFetch(path)` (in-process, as the same visitor). Stored addresses stay unprefixed and get the prefix where they are shown: `ExportEntry.href`, the logo `url` in the studio state, `sourceFileUrl()`, `FontFile.url`, capture font and image addresses. Prefixing one of these on the server shows it doubled.
- **Renders.** Chromium gets brand pages through `withBrandPage` / `serveBrand` in `src/lib/server/render.ts`: requests under the prefix are answered with `selfFetch`, built assets come from the local server (`http://127.0.0.1:$PORT`), Google Fonts are fetched by the server, everything else is blocked. The kit PDF, the application PNGs and `brand.html` use it.
- **Routes.** Every route not named in `GLOBAL_ROOTS` (`src/lib/brands.ts`) belongs to a brand: without a prefix it answers 404, and a global route under a prefix is 404 too. A new route is therefore closed by default; to make a global one, add its first segment there (`'open'` or `'user'`).
- **Who gets in** (`brands/access.ts`, `decideAccess`, in this order): a sub-request of the same brand inherits; `/mcp/[key]...` goes by key alone (the hook does that before); `/upload/[token]` and `/capture/files/...` are `link` and check their own signature; a member or an admin; a published brand, GET only, on `/kit`, `/brand/export`, `/llms.txt` and the pictures, films and fonts among `/sources`; otherwise the anonymous go to sign-in (401 for non-GET) and the signed-in get 404. An unknown slug is treated the same, so a brand's existence does not leak.
- **The public view.** A published kit is public, so `src/lib/server/public-view.ts` trims what non-members get: `viewer()`, `visibleDraft()`, `visibleSources()`, `publicFiles()`. Findings, options, candidates, source texts, PDF pages and generated-picture prompts are left out. The kit layout passes `viewer` to the pages, which hide studio links for the public.
- **Slugs.** Made from the name typed at `/new` (`slugify`, `[a-z0-9-]`, 2 to 40), `-2` on a clash. The folder id is the first slug and never changes. Members can change the slug on the team page; old slugs stay in `formerSlugs`, are never given away, and answer GET with 308. `rename_brand` changes `draft.name`, never the slug.
- **MCP keys.** Each brand has an edit key and a build key, stored readable in `meta.json` so the team page can show them again. The key alone names the brand; the slug in `/b/<slug>/mcp/<key>` is not checked, so a slug change never breaks a client. The edit key opens both endpoints, the build key only `/build`. Renewing a key stops the old one at once. `MCP_KEY` opens nothing any more; it only signs upload and capture-file links so they survive a restart.
- **Moving between brands.** `/b/a/kit` to `/b/b/kit` is the same route with the same params, so loads do not rerun: every link from one brand to another needs `data-sveltekit-reload`.

## Registries: parts that are found by themselves

Each of these is an `import.meta.glob` over a folder: add a file that exports the named thing and it is used everywhere (tools, pages, exports). Test files beside them are excluded.

| Part | Folder | Export | Type and notes |
|---|---|---|---|
| Reader of a source kind | `src/lib/server/intake/extractors/` | `extractor` | `Extractor` in `intake/extract.ts`: `kinds`, `read(source, context)` returning an `Extract` (`src/lib/intake.ts`). Writes files into the source's folder |
| Adopter of a decision area | `src/lib/server/adopt/adopters/` | `adopter` or `adopters` | `Adopter` in `adopt/index.ts`: `read(evidence)` returns a reading or `undefined`; throw `Skipped` (`adopt/skipped.ts`) when no model is there. Confident and alone: decided; else A, B, C on the table |
| Audit rule | `src/lib/server/audit/rules/` | `rules` | `Rule` in `audit/index.ts`. Never calls a model. Each finding has a `fix` naming a tool and, where possible, `alternatives` whose `action` works through `callTool` |
| Export format | `src/lib/server/exports/formats/` | `exporters` | `Exporter` in `exports/index.ts`; served under `/brand/export/<file>` (names may contain slashes; families use `match` and `entries`). The first seven exports are in `src/lib/server/export.ts` |
| Tool for building (read-only) | `src/lib/server/build/tools/` | `tools` | Offered on `/mcp/<key>/build` and on the edit endpoint |
| Any other tool | `src/lib/server/extra/tools/` | `tools` | Offered on the edit endpoint and to the studio's agent |
| Kitchen-sink section | `src/lib/components/kit/sink/*.svelte` | `section` (module script) and the default component | `{ id, title, order }`; gets `SinkProps` (see `sink/README.md`) |
| Skill | `skills/<name>/SKILL.md` | | Bundled at build time into the MCP skills catalog, the prompts (`method.ts`) and `get_guide`. The description is one line of YAML with no colon followed by a space; `method.test.ts` checks that and that every tool a skill names exists |

Tools in other files are listed by hand in `src/lib/server/tools.ts`: the five logo tools, `brand-tools/`, `intake/tools.ts`, `adopt/tools.ts`, `audit/tools.ts`, `capture/tools.ts`. A tool has `apply` (checks only and returns at once: the voice agent and MCP) or `run` (does its own work: MCP and the studio). Every brand tool uses `run`. `standalone: true` stops `mcp.ts` adding the "Next:" line (capture and Claude Design tools). `callTool(name, input, origin)` in `src/lib/server/call.ts` runs any tool from inside the server; the studio's act endpoint and audit fixes use it. `src/lib/components/studio/chat/tool-lines.ts` needs a phrase for every new tool (a test checks).

## The model layer

`src/lib/server/llm/` is the only way server code calls a model. `provider()` is `gemini` when `GEMINI_API_KEY` is set, else `claude` when `ANTHROPIC_API_KEY` is, else none (`llmAvailable()`, `NO_MODEL`). Calls: `ask` (text and pictures in, text out, with an effort hint), `askJson` (with a JSON Schema), `converse` (a streamed tool conversation that returns a `History` the caller stores and hands back unchanged). Errors come back as one sentence (`describeError`, `LlmError` with `kind`). Every call logs its token use as `[gemini] <label>: ...` or `[claude] <label>: ...`.

- Gemini goes through Google's OpenAI-compatible endpoint with plain `fetch`, model `GEMINI_MODEL` (default `gemini-4-neon`), `GEMINI_BASE_URL` only for a stand-in. Claude goes through the shared client in `src/lib/server/claude.ts` (`claude-opus-5-5`), with the settings listed under the provider facts.
- Every part works without a model and says so: the studio works by clicking, adoption leaves strategy and values open (`skipped`), the reviewer marks drawings "not reviewed", the capture leaves out voice and imagery.
- Pictures for a fresh brand use the image model `GEMINI_IMAGE_MODEL` (default `gemini-3-pro-image-preview`) with the same key, in `src/lib/server/pictures/`. Never for a brand that already exists.

## Commands

```bash
npm run dev
```

```bash
npm test
```

```bash
npm run check
```

```bash
npm run build
```

```bash
ORIGIN=http://localhost:3000 BODY_SIZE_LIMIT=200M node --env-file=.env build
```

- Run `npm run check` after every change; it must end with 0 errors and 0 warnings. In a checkout whose `node_modules` is a symlink to another checkout's, use `scripts/check` instead (SvelteKit writes its generated tsconfig into `node_modules` with the other checkout's paths).
- `DEV_AUTH_BYPASS=1` in `.env`: under `npm run dev` every visitor is the admin `dev@localhost` (`accounts/dev-bypass.ts`; a real session wins; `?signedout=1` and `?signedout=0` per browser). Ignored by a build; `scripts/with-server.mjs` turns it off for its own server.
- Without `BODY_SIZE_LIMIT` the built server refuses every upload over 512 KB (the Docker image sets 200M).
- `scripts/slot <command>` runs a heavy command (type check, test run, dev server, browser) in one of a few machine-wide slots. Use it whenever several sessions share the machine.
- `node scripts/with-server.mjs [--seed fresh|existing|empty] [--second <fixture>] [--data <dir>] [--keep] -- <command>` starts a dev server on a free port with its own data folder, runs the command, stops the server. `--seed` copies `fixtures/<name>/` into the brand `demo`, `--second` into `other`. The command gets `$BASE_URL` (global routes), `$BRAND_URL` (`/b/demo`), `$BRAND2_URL` (`/b/other`), `$AUTH_COOKIE` (counts as an admin for this run only, through `TEST_SESSION`) and `$DATA_DIR`. It sets placeholders for the F13, Gradium and Gemini keys (the cloud sandbox's proxy fills in the real ones) and `NODE_USE_ENV_PROXY=1` when a proxy is set. Put `GEMINI_API_KEY=` in front to run without a model.
- `scripts/lib/as.mjs` for such scripts: `brandFetch(path)` (signed in, on `$BRAND_URL`), `asFetch`, `act(tool, input, { brand })` (POST `/studio/api/act`), `studioState()`, `json()`.
- Fixtures: `fixtures/fresh` is a finished fresh brand (Halde, a tool subscription) with a real F13 logo; `fixtures/existing` is the read sources of a made-up bakery (Lumen & Rye), not adopted (POST `{"tool":"adopt_brand","input":{}}` to `$BRAND_URL/studio/api/act`); `fixtures/site` is that bakery's website. Tests find the existing fixture's ids through `src/lib/existing-fixture.ts`. The scripts that build the fixtures (`scripts/make-fresh-fixture.mjs`, `scripts/make-existing-fixture.mjs`) still call `$BASE_URL/studio/...` without a cookie and must be moved to `$BRAND_URL` and `as.mjs` before they are run again.
- The Vonage stand-in for trying admin sign-in without credentials: `node src/lib/server/accounts/verify-standin.ts 4010`, then `VONAGE_BASE_URL=http://127.0.0.1:4010/v2/verify`, `VONAGE_API_KEY=test-key`, `VONAGE_API_SECRET=test-secret`; the code is always 123456.
- One real round of each model call: `LLM_LIVE=1 NODE_USE_ENV_PROXY=1 scripts/slot npx vitest run src/lib/server/llm/live.test.ts`.
- The capture and the renders need Chromium: `npx playwright install chromium` once locally (the Docker image has it). In the cloud sandbox use `chromium.launch({ executablePath: '/opt/pw-browsers/chromium' })`.
- From Node, requests to F13, Gradium and Gemini only go through the cloud sandbox's proxy with `NODE_USE_ENV_PROXY=1`. The proxy refuses WebSocket handshakes to Gradium, so live speech cannot be tried there.

### How tests get a brand

A unit test that touches the store, files or links needs a brand: call `enterBrand(dir)` from `src/lib/server/brands/test-support.ts` once at the top of the file (after the imports), or wrap a part in `inBrand(dir, fn)`. The test brand's slug is `test`, so expected addresses start with `/b/test`. `src/lib/server/mcp.test.ts` runs the real `handle` hook and route modules in-process on two brands, which is the pattern for testing access.

## Conventions

- TypeScript strict, tabs, Svelte 5 runes. Imports as `#lib/...` with the `.ts` extension, not `$lib`. Secrets are declared in `src/env.ts` with `defineEnvVars` and imported from `$app/env/private` (`$env/dynamic/private` does not exist in SvelteKit 3). The adapter (`@sveltejs/adapter-node`) is configured in `vite.config.ts`.
- Every file starts with a comment that says in plain words what it is for; comments say why, not what. Names and texts in plain English (the product's pages are English only), British spelling. Tool descriptions say when to call it, what happens, what comes next.
- Pages use the shadcn colour roles and the variables of `src/app.css` only (`bg-primary`, `rounded-lg`, `shadow-sm`, `transition-colors`, `heading`, `eyebrow`), never a fixed colour, radius, shadow, duration or font: the look comes from the brand (`lookOf` in `src/lib/theme.ts`). Every page works in light and dark (`?mode=dark`), at 390 px without sideways scroll, with the keyboard, and with nothing decided. No placeholder text: the brand's own words (`copyOf` in `components/brand/kit.ts`). The voice page and `/brand/standalone` are the exceptions with their own look.
- Anything from outside (uploads, captured SVG, model output, F13 drawings) is shown through `<img>` or as text, never put into a page as HTML. Every SVG a model writes, and every logo adopted, goes through `checkedSvg` in `logo.ts`: it must parse, with no scripts, event attributes or outside references. `/sources/` and the MCP file routes send headers that forbid scripts.
- Fonts from files load through `fontsHref` plus `fontFaceCss(looks, at)` in `theme.ts`; captured fonts on the capture board are registered with the `FontFace` API, never as CSS text built from captured values.
- Storage is files, one folder per brand. Change the draft through `updateDraft` (serialised per brand); `onDraftChange` and `announceChange` tell open pages.
- No new dependencies without the product owner. Commit only when asked; never commit material captured from a real company.

## The parts

**Accounts** (`src/lib/server/accounts/`, `/signup`, `/signin`, `/signout`, `/account`, `/admin`). Email and password for everyone (scrypt, a dummy check when the email is unknown so timing does not tell). Sessions are a random token in `bbh_session`, stored hashed, ended after 30 days unused. Admins are the emails in `ADMIN_EMAILS` (`email:+phone`), across all brands; customers are never admins. An admin also confirms a one-time code from Vonage Verify v2 (`vonage.ts`, `VONAGE_CHANNEL` sms, whatsapp or email) at every sign-in; their account is only created once the code is confirmed, and `user.admin` is true only when the email is on the list and a code was confirmed in that session. Sign-up is by invite only (`/signup?invite=`, 14 days, once, optionally bound to an email); an email on the admin list may sign up without one so the first account can exist. Rate limits (`limits.ts`) are kept in memory and in `rate-limits.json`. `requireUser`, `requireAdmin`, `requireSignedIn` in `guard.ts`.

**Front door** (`/`, `/new`, `/join`, `/b/<slug>`, `/b/<slug>/team`; `src/lib/components/front/`). `/` signed out says what this is and offers sign-in; signed in it lists the person's brands (admins see all). `/new` asks for a name and a slug, makes the creator the first member and goes to `/b/<slug>/start`. `/b/<slug>` sends members to the studio (or the start page), the public to a published kit. The team page: members (the last one cannot leave), invites into the brand (`/join?invite=`, `brand-invite.ts`), both MCP addresses with copy and renew (renew asks first), the slug, draft or signed off.

**Collecting** (`src/lib/server/intake/`, `/start`, the Collect panel). Sources: website (with an optional guideline address; read by the capture), PDF, image, logo, font, video, social profile, text. `add_source`, `list_sources`, `get_source`, `remove_source`, `read_source_again`, `get_upload_link` (a one-time `/upload/<token>` page for files a model cannot send). Reading runs in the background; the source's `status` says how far it is. A social profile behind a login, consent page or bot check ends as `read` with a note that says what to do instead, never as an error.

**Adopting and reviewing.** `adopt_brand` runs every adopter and records where each decision came from (`draft.origins`); `redo` re-reads chosen areas. `review_brand`, `apply_fix`, `accept_finding`, `reopen_finding`, `get_gates`, `publish_brand` (the sign-off), `unpublish_brand` (`audit/tools.ts`, `audit/apply.ts`). The gates (`src/lib/gates.ts`, the one place that says so): Collect, Strategy, Values, Typography, Colour, Roundness, Surface, Motion, Voice, Imagery, Logo, Assets, Sign-off. No text names or counts the gates; they come from `get_gates`.

**The brand builder for a fresh idea** (`src/lib/server/brand-tools/`, `draft.ts`, `presets.ts`, `palette.ts`). Strategy (seven sections), values (8 to 10 candidates, the person approves 5 or 6), then fonts, colours, roundness, surface, motion, voice, imagery, logo. Each option step: `propose_<step>` puts A, B, C on the table, `choose` records the pick and deletes the other two. Deciding an earlier step again marks later ones for a second look; `keep` clears it. Order is enforced for a fresh brand, not for an existing one. Every reply ends with a "Next:" line (`whatNext()` in `method.ts`, built on `guide()` in `draft.ts`). `get_preview` returns a compact page of the options (under 15 KB, `src/lib/server/preview/`; `full: true` for the old 90 to 180 KB page); `propose_colors`, `propose_roundness` and `propose_surface` attach a PNG contact sheet.

**The studio** (`/b/<slug>/studio`, `src/lib/components/studio/`, `src/lib/studio/client.svelte.ts`). One `Studio` object per page: panels read `studio.state` and act through `studio.act(tool, input)`, never fetch on their own. The frame is a stepper of the gates and wears the brand's look so far, changing as decisions land. Panels: Collect, Strategy, Values, the seven steps (with "Suggest three" without a model, `studio/suggest.ts`), Logo, Review, Finish. The chat (`/studio/api/chat`, `src/lib/server/studio/brain.ts`, `prompt.ts`, `history.ts`) is the method's guides plus a studio preamble, through `converse`; one turn at a time per brand, stored in `studio-chat.json`, spoken turns answered in one sentence.

**The brand kit** (`/b/<slug>/kit/...`, `src/lib/kit.ts`, `src/lib/components/kit/`). Overview, Story, Logos, Colours, Typography, Voice, Imagery, Motion, Components (the kitchen sink), Applications (eight pieces, each a PNG), Downloads, Build with AI, and `/kit/print` (the A4 layout the PDF is made from). Public once signed off. The kit layout sends the chosen logo as a `data:` address, which makes kit pages 400 KB and more.

**Exports** (`/b/<slug>/brand/export/<file>`, listed by `listExports` and `export_brand`, grouped). `brand.json` (with provenance), `theme.json`, `theme.css`, `font-*.json`, `logo.svg`, `logo.png`, `logo-animated.svg`, `brand.html`; tokens (W3C format with a resolver for dark, Tokens Studio, CSS, SCSS, Tailwind 3 and 4, Swift, Kotlin, Android XML); the logo pack (12 files whose names are a contract with the Logos page); shadcn registries for React (`r/`), Svelte (`svelte/`) and Vue (`vue/`) with the same blocks; `brand.css`, `components.html`, `brand-logo.js`; `brand-guidelines.md`, `brand-guidelines.pdf`, `brand-kit.zip`; `llms.txt` (also at `/llms.txt`), `llms-full.txt`, `brand-rules.md`, `cursor-rules.mdc`, `brand-skill.zip`. Font files the brand's faces use are served with CORS under `/brand/export/fonts/`. `export_brand_to_claude_design` (`extra/tools/claude-design.ts`) writes a Claude Design design system through the capture's exporter.

**MCP** (`src/lib/server/mcp.ts`, `src/lib/server/build/mcp.ts`, `src/routes/mcp/`). One server per request, named `bbh-brand: <Name>` (every tool) or `bbh-brand-build: <Name>` (the build tools: `get_design_system`, `get_tokens`, `list_components`, `get_component`, `list_assets`, `get_asset`, `get_voice`, `check_on_brand`, `check_copy`). The connect instructions name the brand, its keyed address and why it is secret. Prompts: `brand-onboarding` (the entry: is there a brand or an idea), `existing-brand`, `fresh-brand`; on build, `build-on-brand`. The skills catalog is served too (an experimental SDK extension); `get_guide` returns the same texts for hosts that do not load it. Logo files for a client are under `/mcp/<edit key>/files/<name>`, for members under `/mcp/files/<name>`.

**The method** (`skills/`, `src/lib/server/method.ts`). `brand-onboarding` asks which way in. Existing: collect sources, adopt, show what was read, review the findings one at a time with their ways out, fill the gaps, sign off. Fresh: the builder's order. Step skills: `brand-strategy`, `brand-fonts`, `brand-colors`, `brand-form`, `brand-voice-imagery`, `brand-logo`; then `brand-review`, `brand-presenting` (showing options per host, handing over the kit), `building-on-brand` (for coding agents on the build server).

**Capture of an existing website** (`src/lib/server/capture/`, `/b/<slug>/capture`). Playwright opens the homepage, up to five inner pages and every guideline page; it measures colour, type, shape, motion, buttons, cards and copy, reads the declared guidelines, compares them, and asks the model for voice, imagery and signature moves. The website reader starts a capture and builds its `Extract` from it. The seven capture tools (`capture_brand` and the others in `capture/tools.ts`) remain for a straight Claude Design export of a captured site; the method uses `add_source` instead. `inpage/extract.js` runs inside the page and is imported as text with `?raw`, never as a module. Signed, expiring links for the export files (`capture/files.ts`), because they include licensed font files.

**The voice logo page** (`/voice`, `src/routes/voice/+page.svelte`, `src/lib/voice.ts`, `src/lib/server/{brain,logo,board}.ts`, `/api/*`). Mic, Gradium speech-to-text, `/api/chat` (the model with five `apply` tools: `show_ideas`, `draw_logo`, `show_animation_ideas`, `animate_logo`, `approve_animation`), Gradium text-to-speech. Drawings come from `/api/logo`, animations from `/api/animate`, and the page reports back with `[screen] ...` messages. The same five tools are on MCP and in the studio, where `board.ts` does the slow work and the call waits; the board is per brand and kept in its folder.

## Decisions made with the user

The platform:

- The existing brand is the way in that must work best; spend care and checking there first.
- Many brands under `/b/<brand>/...`, files instead of a database, one folder per brand with the accounts beside them. No database until more than one server instance is needed.
- Sign-in is email and password for everyone; admins (our team, named in the configuration) also confirm a Vonage code at every sign-in. Inside a brand there are no roles: its creator and everyone they invite may edit everything. Sign-up by invite only: an admin makes an invite link; members invite colleagues into their brand.
- A kit is public once the brand is signed off. The voice page's `/api/*` needs someone signed in (it spends model and speech credit).
- An MCP client reaches a brand through a secret address the members copy and renew: one that can change the brand, one read-only for building.
- The gates are the steps themselves, with Collect before, Assets and Sign-off after. A fresh brand with imagery decided but no pictures can be signed off; for an existing brand the same finding holds the Assets gate.
- The model is Gemini (`gemini-4-neon`), with Claude second when only an Anthropic key is set. A brand from an idea gets its first pictures generated in its imagery style; the person keeps, redoes or replaces them. Never for an existing brand, whose own photography must not sit beside generated pictures.
- `/` is the way in; the voice page moved to `/voice` unchanged. The product's pages are English only.
- shadcn/ui is the visual vocabulary: its colour roles for light and dark, radius, fonts, shadows. Three options at every step. The calling model thinks; the server checks, computes, stores and renders.
- Guideline values win over what a site shows; disagreements become open questions for the brand team, which the Claude Design README tells later agents to ask.
- One app, one Railway service, one replica: the capture was merged in rather than kept as a second app.

The brand builder:

- Fonts come from a fixed set of 13 systems (Fonttrio, all on Google Fonts) or from the brand's own faces. Colours are computed by the server from a short recipe (anchor, harmony, grey temperature), and the three colour options differ in their distance to the category (close, between, apart).
- `derivePalette` prefers white text on the brand colour and darkens the anchor slightly to get it (reported in `adjusted`; `NUDGE` in `palette.ts` turns that off). Links in a light brand colour, text on the error red and chart colours are not contrast-checked. A captured palette (`seenPalette`) keeps the brand's colours exactly and lists what it completed.
- The logo uses the existing pipeline: a stylised mark is designed in the palette's colours, an F13 drawing gets colour only through the words of its subject.
- Material (texts, images, PDFs) can be read by the calling model and passed in as text, or added as sources.
- `start_brand` with `replace` discards the brand, its logos and its sources; the model must ask first.

The voice page and the logo pipeline:

- Hands-free, half-duplex: no audio is sent while the agent thinks or speaks. Barge-in is planned for later, not now. A soft tick plays when a spoken turn is captured.
- Speech is one short sentence per reply (usually under twelve words); options are put on screen, never read aloud. "Existing startup or fresh idea" is the agent's first question, not a UI mode.
- The text-to-speech socket opens while the model thinks (`voice.prepare()`), so speech starts about 0.15 s after the text arrives. When the model speaks alongside a tool call, `/api/chat` skips the second model call; when it calls a tool without speaking (Gemini sometimes does), one more round follows. A repeated identical call in one answer runs once.
- Ideas first, as text; drawing only after the person approves one. One of the three ideas is always stylised (`stylised: true`): a flat geometric mark the model writes as SVG itself (`designSvg` in `logo.ts`: 64x64 grid, at most 10 shapes, at most 3 colours, readable at 32 px), because F13 ignores style words. Its review also sees a 32 px render; a stylised redraw keeps the subject and passes the reviewer's problems on.
- Every drawing is reviewed by the model from a PNG render; if not clean, the reviewer writes a better F13 request and it is redrawn, at most 3 drawings. The caption lists each drawing and its verdict. If the review fails or a redraw cannot be drawn, the drawing that exists is kept and the caption says why (`shown` in `/api/logo`).
- Tools do not do the slow work on the voice page: they answer at once, the page calls `/api/logo` or `/api/animate` and reports back with a `[screen]` message, sent at once if nobody is talking (`voice.userSpeaking()`), else with the next turn. One chat turn at a time (`inFlight`); app events are kept if a request fails; no automatic retry. The server keeps no state for the voice page: the page sends the whole history each turn and never edits it.
- Logos are numbered in drawing order; refinement is a new `draw_logo` with a complete new subject. The page tells `/api/chat` how many logos exist and which are ready, so `animate_logo` can refuse one that is not on screen.
- Animations are CSS `@keyframes` inside the SVG, shown through `<img>`. Logos over 120,000 characters are refused as too detailed (the model writes the whole SVG back; streamed, 64,000 output tokens). Improving an option sends its current SVG as `previous`, so the parts the person liked survive. Building several options reports back once, when all are done.
- The voice agent's tool list must stay byte-identical between requests (prompt cache): only `apply` tools are offered, built once at start. A logo tool is added once, in `tools.ts`; if it does slow work, `act` in the voice page and `perform` in `board.ts` each handle its action.
- The stylised designer runs at low effort with Gemini (about 39 s a mark instead of about 2 minutes) and at medium with Claude; the reviewer and the animator at medium.

## Provider facts

**Gradium** (docs: https://docs.gradium.ai). No hosted voice agent and no JS SDK; plain `WebSocket`. The server mints a single-use token per socket (`GET https://api.gradium.ai/api/api-keys/token` with `x-api-key`); the browser connects with `?token=`. Speech-to-text at `wss://api.gradium.ai/api/speech/asr`, input `pcm` 24 kHz 16-bit mono as base64 `{"type":"audio"}`; the server sends `text`, `step` (every 80 ms, with `vad[].inactivity_prob`) and `flushed`. The transcript runs about 4 s behind the audio, the voice-activity signal does not (it crossed 0.5 about 0.7 s after speech ended and stayed under 0.4 in pauses): a turn ends on voice activity, then a `flush` hands over the remaining words. Do not go back to waiting for words. Text-to-speech at `wss://api.gradium.ai/api/speech/tts`, one socket per reply, `output_format: "pcm_24000"`. The free plan allows 1,500 characters per session. Credits: `GET https://api.gradium.ai/api/usages/credits` (20,000 a month on the key used); text-to-speech is 1 credit per character, speech-to-text 2 per second sent, so an open microphone costs about 120 a minute. After three failed opens in a row `voice.ts` stops reconnecting and reports it.

**F13 Espresso** (guide PDF from the hackathon, not in the repo). OpenAI-style `POST https://ls-espresso-openai-yezmxbhcwq-ew.a.run.app/v1/chat/completions`, model `espresso`, bearer key. It draws one real thing (or a diagram, chart, map) as SVG; "a logo for X" gets HTTP 422 `unsupported_request`, hence one concrete `subject` and the name set beside the drawing. One picture per request, no memory, up to 300 s (3 to 11 s a drawing in testing), at most 2 requests a second. The key expires 48 hours after issue; there is no usage endpoint. F13's SVG is never put into a page as HTML.

**Gemini** (checked by calling it in the cloud session). The OpenAI-compatible endpoint takes `reasoning_effort`, `max_completion_tokens` (which includes thinking) and `response_format` `json_schema`. Tool calls carry a thought signature at `tool_calls[0].extra_content.google.thought_signature` (only the first of parallel calls) that must go back exactly there, or the next call is a 400. Streamed tool calls arrive whole, one per chunk, and a turn with tool calls still ends with `finish_reason: "stop"`. Errors come as a list. Cache marks are ignored (Gemini caches by itself; a cache read of 9,839 tokens was logged once, otherwise 0), so parallel animation builds start at once. `gemini-2.5-flash` and other older ids answer 404 for new users. How Gemini signals a refusal is assumed (`content_filter`), not seen. Images: the key only opens the OpenAI-compatible service, where `/images/generations` answers only for `gemini-3-pro-image-preview` and one cheaper model; a picture takes about 12 s and costs about $0.13; a refusal is HTTP 200 without `data`. Asked for "no text", the model still wrote on tags until the prompt said "any tag or label is blank".

**Claude** (`@anthropic-ai/sdk` through `claude.ts`, `claude-opus-5-5`; these facts come from the first version, which the user ran locally with an Anthropic key). Thinking is always on; depth is `output_config.effort` (`low` for the voice conversation, `medium` for the studio's agent, the reviewer, the designer and the animator). Forced `tool_choice` is rejected; the tools are `strict`. Structured output through `output_config.format`. The refusal fallback is on (`fallbacks: "default"` with beta `server-side-fallback-2026-07-01`). A conversation's history holds thinking blocks and goes back unchanged. Prompt caching: a fixed cache point after tools and system, automatic caching for the growing history; varying tools, system, model or effort between turns, or editing the history, makes every later turn miss. Parallel animation builds of one logo wait for the first to start streaming (`firstStarted` in `logo.ts`) so they share its cache. Prompts under 512 tokens get no cache point.

**Vonage Verify v2** (from its published OpenAPI description; never called for real). Basic auth; 202 started, 400 wrong code, 410 too many wrong codes, 404 run out or unknown, 409 a request already running for the number, 429 throttled, 401 bad credentials, 402 out of credit. WhatsApp needs a sender number (`VONAGE_WHATSAPP_FROM`). The SMS brand name is "Brand studio", the code 6 digits, valid 300 s; some Vonage plans may need other timeouts.

## What was tried, and what was not

The work was built by about sixty agents in one cloud session, each package checked by its own agent and then merged. "Server" means tried against a running dev server; "Gemini" means with the real `gemini-4-neon` (or the image model) through the sandbox's proxy; "stand-in" means against a small fake of the service. Packages without a saved report (the readers for websites, images, logos and fonts, `intake/tools.ts`, the start page, the reading of words, the shape adopter, the audit rules and tools, most kit pages) were later exercised by other packages' runs, as noted.

| Part | Tried |
|---|---|
| Accounts, invites, admin code step | Server and browser (Playwright), with the Vonage stand-in; production build for the origin check. **No real SMS has ever been sent**: no Vonage credentials and no phone |
| Many brands, access, public kit | Server: two brands at once (chat, exports, PDFs, PNGs, event streams, upload and capture links), a status table for anonymous, member, stranger and admin, a marker planted in private material and searched for in the public kit, slug change with 308, the migration of an old data folder |
| Front door, team page, invites into a brand | Browser, from an empty data folder (45 checks); light, dark, 390 px |
| MCP per brand | In-process tests on two brands and an MCP SDK client against a server (42 checks, one real F13 drawing). Renewing a key on a running server only in-process. **No real MCP host** (Claude Code, claude.ai, Claude Design) has ever been connected, so whether hosts load MCP-served skills is unknown |
| Model layer | Gemini: one round of each call, a two-step tool conversation over the full tool list, the largest schema. **Claude: stand-in only; no real Anthropic key was used in this work** |
| Voice page | `/api/chat`, `/api/logo` (F13 plus Gemini review), a stylised mark and an animation with Gemini, by curl. **Not tried in a browser with a microphone since its model calls moved to the model layer**; Gradium sockets cannot be reached through the sandbox's proxy |
| Readers | Server: website (the existing fixture rebuilt through `add_source`, without a model), PDF (guideline PDF, scanned, locked, broken, 40 pages; also under `node build`), video (WebM, H.264, H.265 and ProRes with and without ffmpeg), social (a local Open Graph page; real YouTube, LinkedIn, X, TikTok and Instagram profiles once each; Facebook, Threads, Pinterest and Bluesky not opened). Profiles behind a login wall give a note, not their content. The capture's own analysis with Gemini was not run live |
| Adopting | Server, without a model: colours (`#B4472B` on cream, all pairs pass), fonts (Fraunces and DM Sans from Google; faces from files; unknown faces as options), shape, logo. Gemini: `adopt_brand` on the existing fixture filled strategy (all but vision) and values from the leaflet |
| Audit, gates, sign-off | Server on both fixtures: findings, `apply_fix`, accepting, refusal and then sign-off, taking it back |
| Studio | Browser on both fixtures and an empty brand: every panel, Suggest three, upload, remove, sign-off. Chat with Gemini through the endpoint (adopt, review, a fix, a spoken turn, restart, clear); the chat panel in a browser only against a stand-in endpoint |
| Kit | Browser crawls of every page on both fixtures and an empty brand (no console errors, no sideways scroll, every address under the brand's prefix) |
| Exports | Fetched from a server for both fixtures. Installed with the real CLIs into fresh projects: `theme.json` (Vite and Next.js), React registry (Vite, two shadcn bases), Svelte (SvelteKit) and Vue registries, `brand.css` from disk. Validated: `tokens.json` against the W3C schemas. **Not compiled**: Swift, Kotlin, SCSS; Tailwind 3 only through Tailwind 4's compatibility mode; Tokens Studio not loaded in Figma; Cursor rules and the skill zip not loaded in their tools. The PDF and PNG renders were tried under the dev server only |
| Build tools and checks | MCP client against a server; `check_on_brand` on code Gemini wrote with and without the design system |
| Pictures | Server with the real image model: three generated, one redone (about 6 billed in all) |
| Claude Design export | Signed links and files against a server. **A real publish to Claude Design was not possible** |
| Method and skills | Walked over MCP with a plain JSON-RPC client, tools called by hand. **No model has followed the skills in a real host**; the studio's agent follows them with Gemini |
| Deployment | The Docker image with a volume was tried before the brands work. **Nothing has been deployed to Railway** |

## Open points

Checked against the code at the time of writing:

- The name typed at `/new` is not kept: the registry has no name, so the brand's card shows the slug until `start_brand` sets `draft.name`, and the start page asks for the name again.
- `hooks.server.ts` does not catch up used invites on a membership miss; only `/` and `/b/<slug>` call `catchUpInvites`. A sign-up that stopped between using the invite and adding the membership gets 404 on deeper brand addresses until it opens one of those.
- `/voice` reached by client-side navigation after sign-in keeps `app.css` loaded and is restyled until a reload (reported by the front-door package).
- The fixture scripts (`scripts/make-*-fixture.mjs`) still use `$BASE_URL/studio/...` without a cookie.
- The brand builder's own tools (`brand-tools/`) still load and save the draft without `updateDraft`'s queue, so two calls at the same moment can lose one change.
- Kit pages carry the logo as a `data:` address several times (400 KB to over 1 MB of HTML); serving it by address would be the real saving.
- What a person writes for voice or imagery in the studio is proposed three times and picked as A, and stored as a generated decision, not `from: 'person'`. A strategy section rewritten in the studio shows "From the material" again after a reload.
- No tool changes a single face of a font system (rules-type). Pill buttons are lost: `Roundness` has no field for them. The shadows in `src/app.css` (the product's own chrome) are black in dark mode.
- The studio's chat history is never trimmed, so a very long conversation can hit the model's context limit ("Start over" clears it).
- Renders behind a proxy fetch built assets from `http://127.0.0.1:$PORT`; untested on a host. The Docker image may have no ffmpeg (H.265 and ProRes films then get no poster) and its Chromium's H.264 support is unchecked.
- In dev, the first load of a page can answer 504 "Outdated Optimize Dep"; a final walk-through should use the production build.
- The header comment of `Dockerfile` still names the old addresses (`/` for the voice page, `/mcp/<MCP_KEY>`).

Only the product owner can provide: Vonage credentials and the real admin list (`ADMIN_EMAILS` with phone numbers), an Anthropic key if Claude is wanted as the model, a domain for the deployment, and the Railway project with its volume.
