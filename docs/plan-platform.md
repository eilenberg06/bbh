# Plan: the whole way, from "customer starts" to "design system in use"

> **Status: built.** Every package below was built, checked by its agent and merged, followed by
> two integration passes. Beyond this plan, the decisions further down added the model layer
> (Gemini first, Claude second), accounts with invites and the admins' Vonage code step, the real
> gates with the sign-off, generated pictures for a fresh brand, and many brands under
> `/b/<slug>/...` with secret MCP addresses per brand (designed in `docs/plan-brands.md`). The
> addresses written below (`/studio`, `/kit`, `/mcp/build`) now live under a brand's prefix, and
> the open questions at the end are decided. This file is kept as the record of how the work was
> cut; `CLAUDE.md` has the state, what was tried and what is open.

Built on `fresh-design-onboarding`. That branch already has the brand builder for a fresh idea
(MCP), the capture of an existing brand's website, the brand page with exports, and the voice logo
page. This plan joins them into one product and adds what is missing.

## What the product does

1. **The customer starts**, with us (`/start`, then the studio at `/studio`) or in Claude through
   our MCP server. Both use the same tools and the same stored brand.
2. **Collect the brand** as *sources*: website, PDFs, social profiles, text, assets (images,
   videos, logos, fonts). Or nothing yet, or just an idea.
3. **Capture it into the platform**: every source is read into one shape (`Extract`), and
   `adopt_brand` turns what was read into the brand's decisions, marked with where they came from.
4. **Go through what is missing, unclear or wrong**: the audit lists findings, each with a fix and
   alternatives. The way is cut into gates (gated onboarding; the gate definitions are a
   placeholder, see `src/lib/gates.ts`).
5. **The design system is complete** when every gate is passed; then it can be published.
6. **Show it**: the brand kit as a website (`/kit`, like brand.telli.com), with a kitchen sink,
   and exports: `brand.json`, tokens, themes, React and other components, logo pack, and an MCP
   server for Claude to build with (`/mcp/build`).
7. **Our platform adapts**: the studio wears the look the brand has so far, and changes with every
   decision.

Kept from earlier decisions: one brand per server, files instead of a database, shadcn/ui as the
visual vocabulary, three options at every step, the calling model does the thinking and the server
checks, computes, stores and renders. No login yet.

## What the foundation commit provides (read these files first)

| File | What it is |
|---|---|
| `src/lib/brand.ts` | `Draft` now also has `path`, `origins` (where each decision came from), `accepted`, `published`; `FontFace` may be loaded from files; `Option.origin`; `AREAS`, `CONFIDENT` |
| `src/lib/intake.ts` | `Source`, `Extract` and the things seen in a source; `sourceFileUrl`, `kindOfFile` |
| `src/lib/server/intake/sources.ts` | The stored list of sources and their folders (`addSource`, `patchSource`, `sourcePath`, `sourceBytes`, ...) |
| `src/lib/server/intake/extract.ts` | Readers: `Extractor`, found in `intake/extractors/*.ts`; `readSource` runs one in the background |
| `src/lib/server/adopt/index.ts` | `Evidence`, `Reading`, `Adopter`, found in `adopt/adopters/*.ts`; `adoptBrand`; the tool `adopt_brand` is in `adopt/tools.ts` |
| `src/lib/audit.ts`, `src/lib/server/audit/index.ts` | `Finding`, `Alternative`, `FixAction`; `Rule`, found in `audit/rules/*.ts`; `audit()` |
| `src/lib/gates.ts` | `GATES` (placeholder), `gateStates`, `isComplete`, `completeness` |
| `src/lib/exports.ts`, `src/lib/server/exports/index.ts` | `Exporter`, found in `exports/formats/*.ts`; served under `/brand/export/<file>` (the name may contain slashes); `listExports` in `export.ts` |
| `src/lib/server/call.ts` | `callTool(name, input, origin)`: any tool of the shared list, from inside the server |
| `src/lib/server/draft.ts` | `updateDraft` (serialised changes), `onDraftChange`, `announceChange`; order is not enforced for `path: 'existing'` |
| `src/lib/server/board.ts` | `board()`, `importLogo()`; `checkedSvg` is exported from `logo.ts` |
| `src/lib/server/build/index.ts`, `src/lib/server/extra/index.ts` | Tool registries: a file in `build/tools/` or `extra/tools/` that exports `tools: Tool[]` is offered by itself |
| `src/lib/studio.ts`, `src/lib/studio/client.svelte.ts`, `src/lib/server/studio/state.ts` | The studio's contract: `StudioState`, views, chat events; the `Studio` object every panel gets |
| `src/routes/studio/api/{state,act,events,sources,chat}` | State, tool calls from pages, change events, uploads; `chat` is a stub |
| `src/routes/sources/[id]/[...path]` | Serves a file of a source (never as something that can run) |
| `src/lib/kit.ts`, `src/routes/kit/` | The kit's table of contents, its layout data, and placeholder pages |
| `src/lib/components/kit/{CopyButton,PageHeader,Section}.svelte`, `kit/sink/` | Shared kit pieces; kitchen-sink sections are found in `kit/sink/*.svelte` |
| `fixtures/fresh`, `fixtures/existing`, `fixtures/site` | A finished fresh brand (Halde); the read sources of a made-up bakery (Lumen & Rye), not yet adopted; that bakery's site |
| `scripts/slot`, `scripts/with-server.mjs` | Run heavy commands one slot at a time; start a dev server with seeded data, run a script against it, stop it |

## Rules for every work package

You are one of about fifty agents working at the same time, each in a checkout of its own. The
work only fits together if everyone keeps to these rules.

**Start.** Your checkout may be on an old commit. First run, in your working directory:

```bash
git checkout -q -B wp/<your package id> <the foundation commit you were given> && ln -sfn /home/user/bbh/node_modules node_modules
```

Then read `CLAUDE.md`, this file's table above, your package below, and the code you build on.

**Ownership.** Create and edit only the files your package owns (listed under "Owns"; a folder
means everything in it, and you may add `*.test.ts` beside your files). Everything else is read
only, including: `package.json`, the lock file, `CLAUDE.md`, `README.md`, `docs/`, `src/app.css`,
`vite.config.ts`, every file in the table above unless you own it, and every folder of another
package. If your work needs a change somewhere you do not own, do not make it: build your part so
it works without it where possible, and describe the exact change under "Needs from the
integrator" in your report. Do not add dependencies; `pdfjs-dist`, `@napi-rs/canvas`, `fflate`,
`bits-ui`, `culori`, `playwright`, `@resvg/resvg-js` and `vitest` are installed. If something is
truly impossible without a new package, say so in the report instead of installing it.

**Code.** Match the code that is there: TypeScript strict, tabs, Svelte 5 runes, imports as
`#lib/...` with the `.ts` extension, secrets from `$app/env/private`. Every file starts with a
comment that says in plain words what it is for; comments say why, not what. Names and texts in
English, plain words, no jargon the code does not already use. Tool descriptions are written like
the existing ones: when to call it, what happens, what comes next.

**Pages.** Use the shadcn colour roles and the variables of `src/app.css` only (`bg-primary`,
`rounded-lg`, `shadow-sm`, `transition-colors`, `heading`, `eyebrow`); never a fixed colour,
radius, shadow, duration or font, because the look comes from the brand. Use the components in
`src/lib/components/ui` and `src/lib/components/brand` where they fit. Every page works in light
and dark (`mode`), at phone width, with the keyboard, and with nothing decided yet (the neutral
default look, empty states that say what to do). No placeholder text: use the brand's own words
(`copyOf` in `components/brand/kit.ts`). Anything that came from outside (an upload, a captured
SVG, model output) is shown through `<img>` or as text, never put into the page as HTML.

**Claude.** There is no Anthropic key in this environment. Code that calls Claude uses the shared
client (`src/lib/server/claude.ts`; see `capture/analyze/claude.ts` for structured output) and
must work without a key: skip that part and say so in plain words. Try it with a small stand-in
server of your own (`ANTHROPIC_BASE_URL` pointing at it, `ANTHROPIC_API_KEY=test`, both set in the
environment of `with-server.mjs`). Never call the real API with credentials of this session. F13
and Gradium work through the sandbox's proxy; each F13 drawing takes seconds, so draw at most two.

**Machine.** Four processors are shared by everyone. Run every heavy command through a slot, and
never leave a server or a browser running:

```bash
scripts/slot scripts/check
```

(`scripts/check` is the type check for a checkout that shares `node_modules` through a symlink; plain `npm run check` reports every `./$types` import as missing there.)

```bash
scripts/slot npx vitest run src/lib/your-file.test.ts
```

```bash
scripts/slot node scripts/with-server.mjs --seed fresh -- node /tmp/<your package id>/check.mjs
```

`--seed fresh` is a finished brand, `--seed existing` the read sources of an existing brand before
adoption (POST `{"tool":"adopt_brand","input":{}}` to `$BASE_URL/studio/api/act` to adopt them),
no seed is an empty server. Your script finds the server at `$BASE_URL`. Call any tool with
`POST $BASE_URL/studio/api/act` and body `{ "tool": "...", "input": { ... } }`. For screenshots use
Playwright from the project with
`chromium.launch({ executablePath: '/opt/pw-browsers/chromium' })`, save them under
`/tmp/<your package id>/`, and look at them (light, dark with `?mode=dark`, and 390 px wide)
before you call a page done. Scratch scripts and screenshots stay in `/tmp`, never in the
repository. Do not run `npm install`. You may fetch public pages for reference (shadcn registries,
documentation); never commit material captured from a real company.

**Done means.** `scripts/slot scripts/check` ends with 0 errors and 0 warnings; your unit tests
pass; you have run your part against a server and seen it work, with what you saw in the report.
Then commit only your files (look at `git status` first) on your branch `wp/<id>`, with a message
that says what was built and ends with these two lines, and do not push:

```
Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_0198AGJDoR8VG5vfSwRmqGgN
```

**Report** (your final message): what you built (files); how you checked it and what you saw;
what is not done or not checked, plainly; "Needs from the integrator" (exact changes outside your
files, or "nothing"); the commit hash.

## Decided after the first packages were started

These came out of going through the plan with the product owner. They bind every package started
from now on; packages already merged are brought in line by the second wave below.

- **The existing brand is the way in that must work best.** When there is a choice of where to
  spend care and checking, spend it there.
- **Many brands, with accounts.** Brands will live under `/b/<brand>/...` (the studio, the kit,
  the exports, the sources, the MCP endpoints). So no address is written out by hand any more:
  in pages, every link and every request goes through `at()` (`src/lib/at.ts`):
  `href={at('/kit/colors')}`, `fetch(at('/studio/api/state'))`; on the server, every address in a
  tool reply or an export goes through `brandUrl(origin, path)` (`src/lib/server/links.ts`).
  Today both return the address unchanged.
- **The model is Gemini** (`gemini-4-neon`, through `GEMINI_API_KEY`), with Claude as the second
  choice when only an Anthropic key is set. Server code that needs a model calls the provider
  layer in `src/lib/server/llm/` (package `llm-provider`), not a vendor's SDK. In this sandbox the
  proxy holds the Gemini key and `with-server.mjs` sets a placeholder, so calls to the real model
  work; keep them few and small, and still try the paths without any key
  (`GEMINI_API_KEY= ANTHROPIC_API_KEY=` in front of the command).
- **Sign-in is email and password for everyone. Admins also confirm a one-time code from Vonage
  Verify at every sign-in.** Admins are our own team, across all brands, named in the server's
  configuration; customers are never admins. Inside a brand there are no roles: its creator and
  everyone they invite may edit everything. A kit is public once the brand is signed off.
- **An MCP client reaches a brand through a secret address** that the brand's members can copy
  and renew: one that can change the brand, one read-only for building.
- **The gates are the steps themselves**, with three more: Collect before everything; one gate per
  decision (strategy, values, typography, colour, roundness, surface, motion, voice, imagery,
  logo); Assets (real pictures, material in order); and Sign-off at the end, which is what
  `publish_brand` records. `GATES` in `src/lib/gates.ts` stays the one place that says so.
- **Sign-up is by invite only.** An admin makes an invite link; a brand's members can invite
  colleagues into their brand. Nobody unknown can start a brand and spend model credit.
- **A brand that starts from an idea gets its first pictures generated** in its imagery style
  with a Gemini image model (package `pictures`); the person keeps, redoes or replaces them, and
  uploads work as well. Never for a brand that already exists.
- **`/` becomes the product's way in** (sign in, or start a brand); the voice logo page moves to
  `/voice` and stays as it is. Done with the `brands` package, which moves the routes anyway.
- **The product's own pages are English only** for now.
- **Storage stays files**, one folder per brand, with the accounts in files beside them; no
  database until more than one server instance is needed.

Packages that came out of these decisions (their entries were given to their agents directly):
`llm-provider` and `llm-callsites` (every model call through one layer, Gemini first), `accounts`
(sign-up, sign-in, sessions, the admin list, the Vonage code step, `/account`, `/admin`), `gates`
(the real gate list and sign-off), `glue` (what the first packages asked of each other's files),
and, after everything else is merged, `brands` (many brands under `/b/<brand>`, membership and
invites, the guards, the secret MCP addresses, and every address through `at()` and
`brandUrl()`).

## Work packages

Each package: id, what it is for, what it owns, what done looks like.

### A. Collecting (sources)

**source-website** — A website source is read by the existing capture.
Owns: `src/lib/server/intake/extractors/website.ts`, `src/lib/server/intake/website/`, `src/lib/server/capture/tools.ts`, `src/lib/server/capture/run.ts`, `src/routes/capture/[id]/`.
The reader starts a capture (`startCapture`), records `captureId` on the source at once
(`context.patch`), waits for it, and builds the `Extract` from the captured `brand.json`: facts
(name, tagline, description), colours with shares, fonts, logos and images (copied into the
source's folder, so `SeenLogo.file` and friends resolve), copy, radii, shadows, motion, notes for
what the capture skipped. Fix the name the capture gives a brand: the fixture came out as "slow
bread, baked before sunrise" (the page title's tagline) instead of "Lumen & Rye"; prefer
`og:site_name`, the logo's alt text, the part of the title before or after the separator that
recurs across pages. On the capture's board page add a way on: "Continue with this brand in the
studio" (adds it as a source if it is not one, then links to `/studio`). Done: on an empty server,
adding `fixtures/site` served locally as a website source ends as `read` with a full extract and
the right name; `adopt_brand` finds the capture.

**source-pdf** — Reads a PDF (brand guidelines, a deck).
Owns: `src/lib/server/intake/extractors/pdf.ts`, `src/lib/server/intake/pdf/`.
With `pdfjs-dist` (legacy build in Node) and `@napi-rs/canvas`: text (per page, capped), the
fonts used with how much text each sets and whether heading or body, colours (from fills and
strokes weighted by area, or by sampling page pictures; with the hex and names a guideline prints
next to a swatch when there are any), each page as a picture in the source's folder (first 20),
embedded pictures of useful size as `images`, likely logos. Notes for scanned PDFs without text.
Done: a PDF printed from `fixtures/site/brand.html` with Playwright yields the five named colours,
Fraunces and DM Sans, and the rules text; a text-free PDF yields a note, not a crash.

**source-images** — Reads image, logo and font files.
Owns: `src/lib/server/intake/extractors/image.ts`, `extractors/logo.ts`, `extractors/font.ts`, `src/lib/server/intake/pixels/`.
Image: size, dominant colours with shares (`@napi-rs/canvas`), light or dark, a small preview
file. Logo: an SVG is checked (`checkedSvg` rules: parses, no scripts, no event attributes, no
outside references; a cleaned copy is stored as `logo.svg`), its colours, size, whether it is for
dark backgrounds, whether it holds live text (a font that may be missing), wordmark, mark or
both; a raster logo: transparency, colours, size, and a note that a vector is needed. Font: the
family, weight and style from the file's name table (TTF, OTF, WOFF, WOFF2 through
`zlib.brotliDecompress`), whether it is variable, the licence text if the file carries one.
Done: the fixture logo, a PNG and JPEG you draw yourself with canvas, and a font file from
`fixtures/existing/captures/*/fonts/` are each read correctly; a broken file fails with a clear
message.

**source-media** — Reads a video and a social profile.
Owns: `src/lib/server/intake/extractors/video.ts`, `extractors/social.ts`, `src/lib/server/intake/media/`.
Video: duration, size, a poster frame and its colours, by loading the file in Playwright's
Chromium (`<video>` and a canvas) where it can decode it, with a clear note where it cannot
(H.264 is not in the open build). Social: a public profile page (Instagram, LinkedIn, X, TikTok,
YouTube, Facebook, anything with Open Graph tags) opened with the capture's browser helper
(`launchBrowser` in `capture/crawl/crawl.ts`): name, handle, bio, avatar and banner as files, the
latest posts' texts and pictures where they are public, and the colours of those pictures. A wall
(login, consent, bot check) is a note that says what to do instead ("upload screenshots or paste
the bio"), never an error. Done: a WebM you record yourself with Playwright is read; a local page
with Open Graph tags is read as a profile; a real profile address ends as `read` or as a `read`
extract with a wall note, not as a crash.

**intake-tools** — The MCP side of collecting.
Owns: `src/lib/server/intake/tools.ts`, `src/lib/server/brand-tools/strategy.ts`, `src/routes/upload/`, `src/lib/server/intake/upload-links.ts`.
Tools: `add_source` (website with optional guideline address, social, text; a small file as
base64 with name and type, up to 2 MB; `wait_seconds` to wait for the reading), `list_sources`
(status, summary, error), `get_source` (the extract, whole or one part), `remove_source`,
`read_source_again`, and `get_upload_link` (a one-time address `/upload/<token>` with a small page
where the person drops files a model cannot send; tokens expire after an hour and are signed like
`capture/files.ts`). In `start_brand`: `replace` also clears the sources (`resetSources`), and
the description says when to use sources and `adopt_brand` instead. `get_brand` also says the
path, the origins and how many findings are open. Done: every tool tried through
`/studio/api/act`, the upload page tried in a browser.

**start-page** — The way in, and the studio's Collect panel.
Owns: `src/routes/start/`, `src/lib/components/studio/SourcesPanel.svelte`, `src/lib/components/studio/sources/`.
`/start`: one page, two ways in. "We have a brand": paste a website (and a guideline site), drop
PDFs, logos, images, videos, fonts, paste text, add social profiles; "We have an idea": name and
the idea in a few sentences (`start_brand`). An existing brand in progress is offered to continue.
`SourcesPanel` (props `{ studio }`): the same collecting inside the studio, the list of sources
with live status (queued, reading, read with its summary and what was found: swatches, fonts,
thumbnails, logo previews through `<img>`; failed with the reason and "read again"), remove, and
the button that adopts (`studio.act('adopt_brand')`) once something is read, with what it did.
Done: screenshots of both ways in and of the panel with `--seed existing`; adding the fixture
text and logo by hand works.

**reading-words** — Reads strategy, values, voice and imagery out of the material, with Claude.
Owns: `src/lib/server/adopt/adopters/words.ts`, `src/lib/server/adopt/words/`.
Exports `adopters` for `strategy`, `values`, `voice`, `imagery`. One or two structured Claude
calls over the texts, copy and facts of all extracts (and the pictures' descriptions): the seven
strategy sections where the material answers them (never invented; an unanswered section stays
empty), value candidates (approved only if the material states its values), the voice as traits
with rules and three sample lines taken from or true to the real copy, the imagery as summary and
attributes. Confidence honestly: stated outright is high, read between the lines is low. Without
a key: nothing for strategy and values, and a simple reading of voice from the copy (sentence
length, person, punctuation) with low confidence. Done: with a stand-in Claude, adopting
`--seed existing` fills the strategy with what the leaflet says (competitors with their colours),
and leaves what it does not say empty.

### B. Capturing into the brand (adopters)

**adopt-fonts** — The brand's own typefaces as the font decision.
Owns: `src/lib/server/adopt/adopters/fonts.ts`, `src/lib/server/adopt/fonts/`, `src/lib/theme.ts`, `src/lib/components/brand/Chrome.svelte`, `src/lib/components/brand/FontsSpecimen.svelte`.
From captured families (shares, roles), PDF fonts and uploaded font files: a `FontSystem` with
`id: 'captured'`. A face on Google Fonts is `source: 'google'` (check against a list you keep of
the families Google serves; the presets' families are a start); a face with files gets them
copied into a source folder and `source: 'files'` with their `/sources/...` addresses; a face
with neither is `system` and the reading gets alternatives: the two presets closest in character
(serif or sans, width, weight, mood). `fontsHref` must skip faces that are not on Google, and a
new `fontFaceCss(looks)` in `theme.ts` gives the `@font-face` rules for file faces; `Chrome`
loads both (the kit and studio shells will call the same helpers). Done: adopting `--seed
existing` decides Fraunces / DM Sans as captured; a made-up family without files yields options;
pages still render the 13 presets as before.

**adopt-colors** — The brand's own colours as the colour decision.
Owns: `src/lib/server/adopt/adopters/colors.ts`, `src/lib/server/adopt/colors/`, `src/lib/server/palette.ts`.
From captured colour entries (roles, shares, declared names), PDF and image colours: find the
brand colour (the most used chromatic colour on buttons and links, or the guideline's primary),
the grey temperature and the further brand colours. Reading A is faithful: a `Palette` whose
roles carry the brand's real colours where they can (primary exactly as measured, the brand's own
background and text colours, accents from its other colours), completed for the roles a site
never shows (dark mode, charts) and checked for contrast, with `adjusted` saying what was
changed. Add what you need to `palette.ts` without changing what `derivePalette` returns today.
Alternatives when the reading fails contrast or the material disagrees (guideline against site):
B "repaired" and C "computed from the brand colour". Done: adopting `--seed existing` gives a
palette with `#B4472B` as primary on the cream background, all text pairs passing or reported;
unit tests for the mapping.

**adopt-shape** — Roundness, surface and motion as measured.
Owns: `src/lib/server/adopt/adopters/shape.ts`, `src/lib/presets.ts`, `src/lib/components/brand/{RoundnessSpecimen,SurfaceSpecimen,MotionSpecimen}.svelte`.
Exports `adopters` for `roundness`, `surface`, `motion`. From captured radii (buttons and cards
weigh most; a pill button is its own case), borders and shadows, durations and easings: the
measured value as a `Roundness` / `Surface` / `Motion` with `id: 'captured'` (the specimens must
show a value that is not a preset), with the nearest presets as alternatives when the site is
inconsistent. Also fix the known gap: the soft surface's shadows are black, so in dark mode it
looks like the flat one. Done: adopting `--seed existing` reads the fixture's 20 px cards, pill
buttons, soft shadow and 220 ms curve; unit tests.

**logos** — The brand's own logo, and every version of a logo a brand needs.
Owns: `src/lib/server/adopt/adopters/logo.ts`, `src/lib/server/logo-variants.ts`, `src/lib/server/exports/formats/logo-pack.ts`.
Adopter: the best vector logo among the sources (an uploaded logo first, then the site's), as
checked SVG; nothing for a raster-only brand. Variants, made from the chosen logo's SVG without
a model: `logo-mono-black.svg`, `logo-mono-white.svg`, `logo-on-dark.svg` (dark fills lifted so
it reads on the dark background), `favicon.svg`, `favicon.ico`, `favicon-32.png`,
`apple-touch-icon.png` (180), `icon-192.png`, `icon-512.png` (padded, on the brand background),
`avatar.png` (800 square on the primary colour), `og-image.png` (1200 by 630: logo, name and
tagline in the brand's colours), and `logos.zip` with all of them and a short README. These exact
file names are a contract: the kit's Logos page links to them under `/brand/export/`. Done: each
file opens and looks right for the Halde logo (look at the PNGs); the adopter picks the uploaded
fixture logo.

### C. Missing, unclear, wrong (audit and gates)

Every rule file exports `rules: Rule[]`, has unit tests, never calls a model, and gives each
finding a `fix` that names a tool and, wherever a ready-made way out exists, `alternatives` with
an `action` (a real tool call that works when run through `callTool`).

**rules-colors** — Owns: `src/lib/server/audit/rules/colors.ts`.
Text pairs below 4.5 to 1 in the chosen palette (light and dark); a brand colour too light or too
grey to carry white text or to be told from the neutrals; captured colours that are nearly the
same (two blues a hair apart: which is it?); more brand colours than a system holds; guideline
against site (the capture's `conflicts` of topic `colour`); colours the material names that the
palette does not contain; a palette too close to a competitor's colours from the strategy.
Alternatives carry `swatches` and act through `propose_colors` or `choose`.

**rules-type** — Owns: `src/lib/server/audit/rules/type.ts`.
A face that cannot be loaded (not on Google, no files: licensed), with the closest presets as
alternatives; more than three families; a body face without a bold or a heading face with one
weight used for body; no monospace; heading and body too alike or clashing; the capture's type
conflicts; a captured scale with no system.

**rules-logo-assets** — Owns: `src/lib/server/audit/rules/logo.ts`, `src/lib/server/audit/rules/assets.ts`.
Logo: only a raster exists; live text in the SVG; too detailed to read at 32 px (path count,
smallest features); too many colours; cannot be read on the dark background and no dark version;
not in the palette's colours (fresh brands); no square mark for an icon. Assets: imagery decided
or adopted but no picture to show it; sources that failed or are still unread; a video without a
poster; uploads that were not used by any decision.

**rules-words** — Owns: `src/lib/server/audit/rules/words.ts`.
A strategy section too short to mean anything or the same as another; competitors without
colours; values every company claims (quality, innovation) without a specific meaning; fewer than
five or more than six values; voice samples that break their own traits (a "calm" voice with
exclamation marks), are missing or too long; the brand's name written differently across sources
or looking like a tagline; the capture's remaining conflicts; guideline rules ("never say
artisanal") that the voice does not carry.

**audit-tools** — The audit and the gates as tools.
Owns: `src/lib/server/audit/tools.ts`, `src/lib/server/audit/apply.ts`.
`review_brand` (findings by gate, with ids, alternatives and what each gate still needs; filter
by area or severity; says plainly when nothing is open), `apply_fix` (finding id and alternative
label: runs its action through `callTool`, reports the result and what the audit says now),
`accept_finding` and `reopen_finding`, `get_gates`, `publish_brand` (refused with the list of
what is missing unless every gate is passed; sets `published`) and `unpublish_brand`. Done: on
`--seed existing` after adoption, review lists real findings, a fix applies, accepting moves a
gate, publishing is refused then allowed.

**review-panel** — The audit in the studio.
Owns: `src/lib/components/studio/ReviewPanel.svelte`, `src/lib/components/studio/review/`.
Findings grouped by gate, each with its kind (missing, unclear, wrong), severity, what was seen,
the evidence, and its alternatives as cards with swatches that apply on click
(`studio.act('apply_fix', ...)`), "accept as it is", and a link to the step's panel. Filters, a
summary line per gate, and a clear state when nothing is open. Until `audit-tools` is merged,
call the alternative's own action (`studio.act(action.tool, action.input)`) and set `accepted`
through whichever tool exists; say in the report which path you used. Done: screenshots with
`--seed existing` after adoption, light, dark and phone.

### D. The brand kit (`/kit`)

Every kit page reads the layout's `data` (see `src/routes/kit/+layout.server.ts`), uses
`PageHeader`, `Section` and `CopyButton`, is entirely in the brand's look, prints well, and makes
everything a person may want to take away copyable or downloadable. Each owns its route folder
and `src/lib/components/kit/<its id>/`.

**kit-shell** — Owns: `src/routes/kit/+layout.svelte`, `src/routes/kit/+layout.server.ts` (add fields only), `src/routes/kit/+page.svelte`, `src/lib/components/kit/shell/`.
The site around the pages: the brand's logo and name, navigation from `KIT_PAGES` (sidebar on
wide screens, a sheet on phones), light and dark switch that keeps the page, a banner while the
design system is not complete ("Draft: 3 things are still open") linking to the studio, footer
with the date. The overview: a hero in the brand's own words, a card per page with a small live
preview of what is there (the swatches, the faces, the logo), and quick downloads.

**kit-words** — Owns: `src/routes/kit/story/`, `src/routes/kit/voice/`, `src/lib/components/kit/words/`.
Story: purpose, mission, vision, audience, positioning, the competitors and how the brand sits
against them, personality, the values as a table (value, meaning, keywords). Voice: the traits
as rules with a do and a don't, the sample lines set as a real headline, paragraph and button,
words to use and to avoid where the material gave any, and a copyable brief for writers and
models.

**kit-logos** — Owns: `src/routes/kit/logos/`, `src/lib/components/kit/logos/`.
The logo on light, dark and the brand colour; each version from the logo pack with its download
(see `logos` for the file names; a version whose export is unavailable is left out); clear space
and minimum size drawn around the real logo; what not to do (stretch, recolour, crowd), shown;
the animated logo if one is approved; the idea behind the logo.

**kit-colors** — Owns: `src/routes/kit/colors/`, `src/lib/components/kit/colors/`.
The brand colours large, with name, role, HEX, RGB, HSL, OKLCH and an approximate CMYK, each
copying on click; every role of the theme in light and dark; which text goes on which
background with the measured contrast; the chart colours as a small chart; proportions (how much
of each); "Copy as CSS", "Copy as Tailwind" and links to the token downloads; where the palette
came from (captured or the recipe).

**kit-typography** — Owns: `src/routes/kit/typography/`, `src/lib/components/kit/typography/`.
Each face as a specimen (alphabet, numerals, weights), where it loads from, the scale from
display to caption with size, line height and weight (hover or tap copies the CSS), headings and
body set together in the brand's words, rules (line length, pairing), the monospace for code.

**kit-media** — Owns: `src/routes/kit/imagery/`, `src/routes/kit/motion/`, `src/lib/components/kit/media/`.
Imagery: the style in words with its attributes, a copyable prompt for an image model and a
brief for a photographer, and the brand's own pictures and films from its sources (through
`sourceFileUrl`, as `<img>` and `<video>`), each downloadable. Motion: duration and easing with
the curve drawn, live examples (enter, hover, switch, a dialog) that replay, the values as CSS
and as a spring or cubic-bezier for other tools, reduced motion, and the animated logo.

**kit-components** — Owns: `src/routes/kit/components/`, `src/lib/components/kit/sink/10-basics.svelte`.
The kitchen sink's page: every section of `SINK_SECTIONS` with a sticky list of contents, a
switch to see light and dark side by side, the install command for the theme, and how to get the
components for React, Svelte and Vue (links to the exports). The basics section (order 10) shows
what exists today: buttons in every variant and size, badges, cards, inputs and labels,
separators, the dropdown menu, each state (hover, focus, disabled, invalid).

**kit-applications** — Owns: `src/routes/kit/applications/`, `src/lib/components/kit/applications/`, `src/lib/server/exports/formats/applications.ts`.
The brand at work, built in HTML and CSS from the tokens, the logo and the brand's words: a
landing page hero, a pricing or product card, a square social post, a story (9:16), a
presentation slide (16:9), a business card, an email signature, an app screen. Each can be
downloaded as PNG: the exporter renders `/kit/applications?only=<name>` with Playwright
(`applications/<name>.png`, listed through `entries`).

**kit-build-pages** — Owns: `src/routes/kit/downloads/`, `src/routes/kit/ai/`, `src/lib/components/kit/build/`.
Downloads: every entry of `data.exports` grouped (`EXPORT_GROUP_NAMES`), with what it is, the
install command to copy, and the reason when it is not available yet. Build with AI: how to
connect Claude Code, claude.ai and other MCP clients to `/mcp/build` (the commands, copyable,
with this server's address), what the tools do (see `build-mcp`), prompts to start with, and the
files for agents (`llms.txt`, the rules file, the skill; see `export-ai`).

### E. The kitchen sink's components

Each package writes shadcn-style components on `bits-ui` into `src/lib/components/ui/<name>/`
(the existing ones show the form; the shadcn-svelte registry at
`https://shadcn-svelte.com/registry/<name>.json` is a reference to read, not to install from),
and one section file in `src/lib/components/kit/sink/` (see its README) that shows every variant
and state with the brand's words.

**sink-forms** (order 20) — Owns: `ui/{checkbox,radio-group,switch,select,textarea,slider,toggle,toggle-group}/`, `sink/20-forms.svelte`.
**sink-overlays** (order 30) — Owns: `ui/{dialog,alert-dialog,sheet,popover,tooltip,hover-card,toast}/`, `sink/30-overlays.svelte`. The toast is hand-made (no `svelte-sonner`).
**sink-navigation** (order 40) — Owns: `ui/{tabs,accordion,breadcrumb,pagination,menubar,collapsible}/`, `sink/40-navigation.svelte`.
**sink-data** (order 50) — Owns: `ui/{table,avatar,progress,skeleton,alert,scroll-area,chart}/`, `sink/50-data.svelte`. The chart is hand-made SVG (bar, line, donut) in the chart colours.
**sink-blocks** (order 60) — Owns: `src/lib/components/kit/blocks/`, `sink/60-blocks.svelte`. No new ui components; whole blocks from the existing ones (button, badge, card, input, label, separator, dropdown-menu): hero, feature grid, pricing, sign-in, statistics, testimonial, empty state, footer.

### F. Exports

Each format file exports `exporters: Exporter[]` (`src/lib/server/exports/index.ts`), is built
from `context.look` and `context.draft` so it matches the pages, and is tried by fetching it from
a server with `--seed fresh` and by using it the way its user would.

**export-core** — Owns: `src/lib/server/export.ts`, `src/lib/server/brand-tools/export.ts`, `src/routes/brand/loads.server.ts`, `src/lib/components/brand/{BrandPage,ExportList,ExportMenu,kit.ts}`.
`brand.json` says where things came from: an entry of a captured decision has `source`
`observed` or `declared`, its evidence from the origin's note and sources, and the confidence;
the brand's own assets (logos, images from sources) are in it. File-based faces work in
`theme.json` and `theme.css` (`@font-face` with absolute addresses) instead of a Fontsource
package. `export_brand` and the brand page list every export through `listExports`, grouped, with
install commands and reasons. Keep the first seven exports byte-compatible for a fresh brand.

**export-tokens** — Owns: `src/lib/server/exports/formats/{tokens,tailwind,native}.ts`, `src/lib/server/exports/tokens/`.
`tokens.json` (W3C design tokens format, light and dark, with descriptions), `tokens.studio.json`
(Tokens Studio for Figma), `tokens.css` and `tokens.scss` (plain custom properties, hex
fallbacks beside OKLCH), `tailwind.config.js` (a preset for Tailwind 3) and `tailwind.css`
(Tailwind 4 `@theme`), `Brand.swift` (SwiftUI colours, fonts, radii), `Brand.kt` (Compose) and
`colors.xml`.

**export-react** — Owns: `src/lib/server/exports/formats/react.ts`, `src/lib/server/exports/react/`.
A shadcn registry for React under `/brand/export/r/`: `registry.json` and one item per file:
the theme, `brand-logo` (a component with the logo inline and its variants), and the brand's own
blocks as real TSX on the standard shadcn components (`registryDependencies`): hero, feature
grid, pricing card, sign-in, footer, and a `brand-kitchen-sink` page. Plus `react.zip`: the same
as plain files with the CSS. Done: `npx shadcn@latest add <address>/brand/export/r/brand-hero.json`
into a fresh Vite React project with shadcn initialised installs and type-checks (do this once,
in a slot, under `/tmp`).

**export-frameworks** — Owns: `src/lib/server/exports/formats/{svelte,vue,html}.ts`, `src/lib/server/exports/frameworks/`.
The same blocks and logo for shadcn-svelte (`svelte/...`) and shadcn-vue (`vue/...`) as registry
items, and without any framework: `brand.css` (tokens plus classes for button, card, input,
badge), `components.html` (a page that shows them, opening from the file system) and
`brand-logo.js` (a custom element).

**export-kit** — Owns: `src/lib/server/exports/formats/brand-kit.ts`, `src/lib/server/exports/kit/`, `src/routes/kit/print/`.
`brand-guidelines.md` (the whole brand as a written guideline), `brand-guidelines.pdf` (the kit
on paper: `/kit/print` is one long page made for A4, rendered with Playwright), and
`brand-kit.zip`: every export that is available, in folders, with a README (`fflate`).

**export-ai** — Owns: `src/lib/server/exports/formats/ai.ts`, `src/lib/server/exports/ai/`, `src/routes/llms.txt/`.
For agents that build with the brand: `llms.txt` (also served at `/llms.txt`) and
`llms-full.txt`, `brand-rules.md` (to paste into a `CLAUDE.md` or `AGENTS.md`: the tokens to use,
the rules, the voice, what never to do), `cursor-rules.mdc`, and `brand-skill.zip` (a Claude
skill folder: `SKILL.md` with the description rules of `skills/`, plus the tokens and logo).

**export-claude-design** — Owns: `src/lib/server/claude-design/from-draft.ts`, `src/lib/server/extra/tools/claude-design.ts`.
The tool `export_brand_to_claude_design`: the brand that was built here as a Claude Design design
system, by the same path the capture uses (`exportDesignSystem` with the `Brand` from `brandJson`
and a run folder you fill with the logo and fonts), with signed links and the publish calls.

### G. MCP for building, and the method

**build-mcp** — Owns: `src/lib/server/build/tools/{design-system,components,assets}.ts`, `src/lib/server/build/mcp.ts`, `src/routes/mcp/build/`, `src/routes/mcp/[key]/build/`, `skills/building-on-brand/`.
The read-only server a coding agent connects to: `get_design_system` (the brand in one compact
answer: what it is, tokens, type, shape, motion, voice, rules), `get_tokens` (in a named format,
from the exporters), `list_components` and `get_component` (name and framework; the code from
the registries of `export-react` and `export-frameworks` through `exporterFor`, and a clear
answer when a registry is not there), `list_assets` and `get_asset` (logos in every version,
pictures, with addresses), `get_voice` (rules and samples for writing copy). `/mcp/build` (and
`/mcp/<key>/build`) offers only these, with its own instructions, the prompt `build-on-brand` and
the skill. Says "draft" while the brand is not published. Done: an MCP client lists and calls
each tool against `--seed fresh`.

**on-brand-check** — Owns: `src/lib/server/build/tools/check.ts`, `src/lib/server/build/check/`.
`check_on_brand`: given CSS, HTML, JSX or Svelte, finds colours that are not tokens (with the
nearest token and how far off), fixed radii, shadows, durations and fonts that should be
variables, arbitrary Tailwind values, low-contrast pairs, and says what to write instead.
`check_copy`: given text, measures it against the voice (its rules, sentence length, words to
avoid, exclamation marks) and says what breaks which trait. No model. Unit tests with on-brand
and off-brand samples.

**method-skills** — Owns: `skills/` (except `skills/building-on-brand/`), `src/lib/server/method.ts`, the functions `guide` and `HOW` in `src/lib/server/draft.ts`.
The method now has two ways in. A new entry skill and prompt asks first: is there a brand
already, or an idea? Existing: collect sources (`add_source`), adopt (`adopt_brand`), review
(`review_brand`) and work through the findings with the person, offering the alternatives, then
the gates and publishing. Fresh: as before. New skills `existing-brand` and `brand-review`;
`brand-presenting` learns the kit and the new exports; `INSTRUCTIONS`, `ORDER`, `BY_STEP` and the
"Next:" lines follow (without a brand: ask which way in; with open findings: say so). Keep every
skill description one line of YAML without a colon followed by a space.

**compact-preview** — Owns: `src/lib/server/brand-tools/steps.ts`, `src/lib/server/preview/`, `src/lib/server/mcp.ts`, `src/lib/server/tool.ts`.
The known gap: `get_preview` returns 90 to 180 KB, too much for a model to show as an artifact.
A compact preview per step: one small HTML document (under 15 KB, inline CSS, no scripts, fonts
by a Google stylesheet link) that shows the three options side by side well enough to choose, in
light and dark. `get_preview` returns it by default (`full: true` for the old page). A `Reply`
may carry images, and `mcp.ts` passes them on; the `propose_*` replies attach a small PNG contact
sheet of the options where one can be drawn without a browser (colour, roundness, surface).

### I. Model

**llm-provider** — One way to call a model, whichever vendor answers.
Owns: `src/lib/server/llm/`.
`provider()` says which model answers (`gemini` when `GEMINI_API_KEY` is set, else `claude` when
`ANTHROPIC_API_KEY` is, else none) and `llmAvailable()` whether one does. On top of that, the
three kinds of call this app makes, each working the same for both vendors: `ask` (a system
prompt, text and optionally images in, text out, with an effort hint), `askJson` (the same with a
JSON Schema, answering the parsed object; Gemini through the OpenAI-compatible endpoint
`https://generativelanguage.googleapis.com/v1beta/openai/` with `response_format`, Claude through
`output_config.format`), and `converse` (a conversation with tools: messages and tool definitions
in the shape of `toolList()` in `call.ts`, streamed back as text deltas and tool calls, with the
tool results fed back by the caller, and a history value the caller stores and hands back
unchanged, since each vendor needs its own fields kept, such as thinking blocks or thought
signatures). Errors come back as one plain sentence (`describeError`). Usage is logged per call
as `claude.ts` does. Plain `fetch`, no new package. Done: unit tests against a stand-in for each
vendor's wire format, and one real round of each call against `gemini-4-neon` (a JSON answer, a
picture described, a two-step tool conversation).

### H. The studio (our platform)

Every panel gets the one `Studio` object (`src/lib/studio/client.svelte.ts`), reads
`studio.state`, acts through `studio.act(tool, input)` and never fetches on its own. The studio is
drawn in the look the brand has so far.

**studio-brain** — Owns: `src/routes/studio/api/chat/`, `src/lib/server/studio/{brain,prompt,history}.ts`.
The studio's own agent: Claude with the shared tool list (through `callTool`; logo tools
included), the method's texts as its system prompt, adapted to a chat beside a screen (it never
pastes option lists the panel already shows; one question at a time). `POST { text }` streams
`ChatEvent`s as server-sent events while it thinks, calls tools and writes; the conversation is
kept in the store and survives a reload; `GET` returns it with `available`; `DELETE` forgets it.
Prompt caching as in `brain.ts`. Without a key: `available: false` and a 503 that says so. Done:
with a stand-in Claude that asks for two tool calls, the stream carries text, tool, tool_result
and done, and the brand changed.

**studio-shell** — Owns: `src/lib/components/studio/StudioShell.svelte`, `src/lib/components/studio/FinishPanel.svelte`, `src/lib/components/studio/shell/`.
The frame: the gates as a stepper with what each still needs, the views inside each gate, the
brand's name, logo and completeness, light and dark, the conversation as a dock that can be
closed, errors and notices, and a drawer with the brand so far. The whole frame wears the brand's
look so far (`lookOf(studio.state.draft)`, the fonts loaded) and changes smoothly when a decision
lands: this is "the platform adapts at each step". `FinishPanel`: what is complete and what is
not, publish (`publish_brand`), and the ways out: the kit, the downloads, the MCP address.
Done: screenshots with no brand, with `--seed existing` after adoption, and with `--seed fresh`.

**studio-chat** — Owns: `src/lib/components/studio/ChatPanel.svelte`, `src/lib/components/studio/chat/`.
The conversation: messages as they stream (`studio.messages`, `studio.send`), the agent's tool
calls as small quiet lines ("picked option B for fonts"), suggested replies from
`studio.state.guide` and the open step, a text box that grows, speaking instead of typing through
Gradium (`src/lib/voice.ts`, read only), and, when `studio.state.agent` is false, a clear note
that the studio works by clicking and how to add a key.

**studio-steps** — Owns: `src/lib/components/studio/StepPanel.svelte`, `src/lib/components/studio/steps/`, `src/routes/studio/api/suggest/`, `src/lib/server/studio/suggest.ts`.
The panel for the seven option steps (props `{ studio, step }`): the options on the table as
large previews in each option's own look (reuse the specimens in `components/brand/`), the
reason, where it came from (captured or proposed), pick with a click (`choose`); a decided step
shows the decision, why, and "change"; a stale one offers "keep". Without options: "Suggest
three" works without a model for fonts (value keywords against the presets' moods), roundness,
surface and motion (presets), and colours (the person picks a brand colour; three recipes around
it); voice and imagery need the agent or a small form to write one by hand.

**studio-foundation** — Owns: `src/lib/components/studio/StrategyPanel.svelte`, `src/lib/components/studio/ValuesPanel.svelte`, `src/lib/components/studio/foundation/`.
Strategy: the seven sections as a form that saves each section with `set_strategy`, competitors
as rows (name, colours, note), personality as words, with what the material already answered and
where from. Values: the candidates as a table to pick five or six from, edit and add
(`set_values`); decided values shown with "change".

**studio-logo** — Owns: `src/lib/components/studio/LogoPanel.svelte`, `src/lib/components/studio/logo/`.
The logo work on screen (the known gap that no page shows it): the ideas with "draw this"
(`draw_logo`), each drawn logo large with the reviewer's verdicts, on light, dark and the brand
colour, "this is the one" (`choose_logo`), animation ideas, built options playing side by side,
approve; and "we have a logo": upload it (`studio.upload(files, 'logo')`) and adopt it.

## After the packages

The integrator merges every `wp/*` branch, applies what the reports ask for, runs the type check,
the tests and a walk through both ways in (fresh and existing) in a browser, fixes what does not
fit together, and updates `CLAUDE.md` and `README.md`.

## Open, to decide with the product owner

- The real gate definitions (the placeholder is in `src/lib/gates.ts`).
- More than one brand per server, and a login.
- Whether a published kit should be public while the studio is not.
