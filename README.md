# Brand studio

Big Berlin Hack. A place where a company takes its brand from "we have a website and a PDF" or "we have an idea" to a complete, signed-off design system: a public brand kit, files for every tool a team uses, and an MCP server Claude builds with. Many brands share one server; each lives under its own address, `/b/<slug>/...`.

## What it does

In the order a customer meets it:

1. **Sign in by invitation.** Accounts are by invite only. Our team (the admins) makes invite links at `/admin`; the people of a brand invite colleagues from their team page. Everyone signs in with email and password; admins also type a one-time code sent to their phone.
2. **Start a brand, or bring one.** At `/` a signed-in person sees their brands and starts a new one at `/new` (a name and an address). The brand's start page offers two ways in: "We have a brand" or "We have an idea". Both go on in the guided route (`/b/<slug>/guide`), which asks one thing per screen and draws each option in its own look; the studio, with everything on one page, is a link away.
3. **Collect sources.** Whatever the brand already has: its website (and a brand-guideline site), PDFs, logos, pictures, videos, font files, social profiles, texts. Each is read in the background. A website is opened in a real browser and measured; a PDF gives its text, fonts, named colours and pages; a social profile gives the name, bio, pictures and their colours, and where a login wall stops it, a note says what to upload instead.
4. **Adopt.** What was read becomes the brand's decisions, each marked with where it came from: the brand's own colours, typefaces, corner radius, surface, motion, logo, and, with a model, the strategy, values, voice and imagery from its words. What the material answers clearly is decided; where it gives two rival answers, they are put up as options; a single uncertain reading is decided and marked for the team to confirm; what it does not answer stays open.
5. **Review with alternatives.** The review lists what is missing, unclear or wrong (text that is hard to read, a font that cannot be loaded, a logo that vanishes on dark, a value every company claims), each with the evidence and ready-made ways out to pick from. A brand from an idea goes through the same decisions with three options at every step: strategy, values, fonts, colours, roundness, surface, motion, voice, imagery, logo. Where the server has a model, a person stuck on a strategy section can have three drafts written to pick from or edit ("Write three for me"), and candidate values written from the strategy.
6. **The gates, through to sign-off.** The way is cut into gates: Collect, one per decision, Assets, and Sign-off. When everything before it is passed, the person signs the design system off. Signing off, accepting a finding as it is, removing a source and discarding a brand are the person's own acts: the studio's assistant cannot do them, and over MCP the model must say the person agreed. What the assistant would change in the studio waits on a card for the person's "Do it"; material read from outside is never taken as instructions.
7. **The brand kit.** `/b/<slug>/kit` is the brand as a website: story, logos, colours, typography, voice, imagery, motion, every interface component in the brand's look, the brand at work (landing page, social post, slide, business card), downloads, and how to build with it. It is public once the brand is signed off.
8. **The exports.** `brand.json`, a shadcn/ui theme, design tokens (W3C, Tokens Studio, CSS, SCSS, Tailwind, Swift, Kotlin, Android), a logo pack with favicons and app icons, component registries for React, Svelte and Vue, plain CSS and HTML, a PDF and Markdown guideline, files for coding agents (`llms.txt`, rules, a Claude skill), and a Claude Design design system.
9. **Building with it over MCP.** Each brand has a read-only MCP server for coding agents: the design system in one answer, tokens, components, assets, the voice, and checks that say what in a piece of code or copy is off brand.

All of this works from the guided route (`/b/<slug>/guide`, one question at a time), from the studio (`/b/<slug>/studio`, by clicking or by talking to its own agent) and from Claude over MCP; all three use the same tools and the same stored brand. Once a website or a logo has been read, the guide and the studio already wear the brand's colours, typefaces and corners, before anything is adopted.

Also here: the voice logo generator that started the project, at `/voice`. You talk to an agent, it puts three logo ideas on screen, draws the one you pick with F13, reviews its own drawing, and animates it.

## Run it locally

```bash
npm install
```

```bash
cp .env.example .env
```

```bash
npx playwright install chromium
```

The browser is needed for reading websites, videos and social profiles, and for the PDF and picture exports. Websites and profiles are read through a guard that opens public addresses only, never this machine or its network.

### Keys

All are optional; each one only turns on what needs it. `.env.example` describes every variable.

| Variable | What it is for |
|---|---|
| `GEMINI_API_KEY` | The model: the studio's agent, reading strategy, values, voice and imagery out of material, the website analysis, reviewing and animating logos, the voice page's agent. With it, a brand from an idea can also get its first pictures (`GEMINI_IMAGE_MODEL`) |
| `ANTHROPIC_API_KEY` | Claude as the model instead, used only when no Gemini key is set |
| `ESPRESSO_API_KEY` | F13 Espresso, which draws logo marks. Expires 48 hours after it is issued |
| `GRADIUM_API_KEY` | Speech, for the voice page and for talking to the studio's agent |
| `ADMIN_EMAILS` | Our team, as `email:+phone` pairs, comma-separated. These people are admins across all brands |
| `VONAGE_API_KEY`, `VONAGE_API_SECRET` | Vonage Verify, which sends the admins' sign-in code. Without them no admin can sign in; other accounts are not affected |
| `MCP_KEY` | A secret that signs upload and capture-file links so they survive a restart. Without it, a new secret each start |
| `DATA_DIR` | Where everything is stored; default `./data` |

Without any model key the product still works by clicking; the parts that need a model say so.

### The first admin, and invites

1. Put your email and phone in `ADMIN_EMAILS`, and the Vonage key and secret in `.env`.
2. Start the server:

```bash
npm run dev
```

3. Open `http://localhost:5173/signup`, open "On our team? Make your account here.", and make your account with the email from the list. You get a code by SMS; type it in. Your account exists from then on, and every later sign-in asks for a code again.
4. At `http://localhost:5173/admin`, make an invite link for each customer. They sign up with it.
5. At `http://localhost:5173/new`, start a brand. Its team page (`/b/<slug>/team`) invites colleagues into it.

To try the sign-in without Vonage, run the stand-in in a second terminal. It accepts the key `test-key` and the secret `test-secret`, and its code is always `123456`:

```bash
node src/lib/server/accounts/verify-standin.ts 4010
```

```bash
VONAGE_BASE_URL=http://127.0.0.1:4010/v2/verify VONAGE_API_KEY=test-key VONAGE_API_SECRET=test-secret ADMIN_EMAILS=you@example.com:+4915100000000 npm run dev
```

Followed on an empty data folder with this stand-in, these steps end with a signed-in admin and one brand at `/b/<slug>/start`.

### Working locally without signing in

Put this in `.env`:

```bash
DEV_AUTH_BYPASS=1
```

`npm run dev` then lets every visitor in as the admin `dev@localhost`, with no password, invite or code (an email instead of `1` names another account). The header of the front-door and account pages shows a "Dev bypass" marker, and the server says so when it starts. A real session still wins, so sign-in can be tried; `?signedout=1` on any address shows the product signed out in that browser, `?signedout=0` comes back. A build ignores the setting, so it does nothing on a host.

### Production build

```bash
npm run build
```

```bash
ORIGIN=http://localhost:3000 BODY_SIZE_LIMIT=200M node --env-file=.env build
```

`ORIGIN` is the server's public address. Without it (and without the forwarded-header settings below) the server takes its address from each request's `Host` header as `https://<host>`, and the addresses in tool replies, upload links and exports follow whatever a caller sends; in production always set it. Without `BODY_SIZE_LIMIT` every upload over 512 KB is refused (`.env.example` sets 200M).

## Deploy on Railway

The `Dockerfile` builds the whole app into one container in two stages, on Playwright's image so the browser matches `playwright@1.65.1`, with ffmpeg added (Playwright's Chromium cannot decode H.264, so without it most MP4 uploads get no poster frame). `railway.json` uses it, checks `/health` and runs one instance.

1. **New Project, Deploy from GitHub repo**, with this repository.
2. **Add a volume** mounted at `/data`. Accounts, brands, sources and captures all live there; without it they are gone after every deployment. The image sets `DATA_DIR=/data` and runs as the ordinary user `pwuser`. Railway's volumes are owned by root, so on Railway also set the variable `RAILWAY_RUN_UID=0`, or nothing can be saved.
3. **Variables:** `ORIGIN=https://<your domain>`, `ADMIN_EMAILS`, `VONAGE_API_KEY`, `VONAGE_API_SECRET`, `MCP_KEY` (a long random secret, for example from `openssl rand -hex 24`), `GEMINI_API_KEY` (or `ANTHROPIC_API_KEY`), and `ESPRESSO_API_KEY` and `GRADIUM_API_KEY` if logos and speech are used. Railway sets `PORT`.
4. **Settings, Networking, Generate Domain** (or your own domain), and put that address in `ORIGIN`.
5. Give the service at least 1 GB of memory: reading a website or rendering a PDF runs a full Chromium (in a trial the image peaked at about 360 MB while reading a website, a 40-page PDF and a film; the build itself needs about 1.1 GB, which Railway's builders have).

Every setting, and what breaks without it:

| Setting | Without it |
|---|---|
| `ORIGIN` | The address comes from the forwarded headers the image names (`PROTOCOL_HEADER`, `HOST_HEADER`). Railway says it sets them; if a caller's `X-Forwarded-Host` were ever passed through, replies, upload links and exports would carry the caller's address |
| `DATA_DIR` | `./data`; the image sets `/data`. Without a volume there, everything is lost at each deployment |
| `BODY_SIZE_LIMIT` | 512 KB, and every larger upload fails with 413. The image sets 200M |
| `PROTOCOL_HEADER`, `HOST_HEADER` | Set by the image to `x-forwarded-proto` and `x-forwarded-host`: the fallback when `ORIGIN` is not set. Without either, wrong scheme or host in addresses and secure cookies |
| `ADDRESS_HEADER` | Set by the image to `x-real-ip`. Without it every visitor shares the proxy's address in the sign-in limits, and one person's wrong passwords lock everyone out |
| `KEEP_ALIVE_TIMEOUT`, `HEADERS_TIMEOUT` | Set by the image to 65 and 66 seconds. Railway closes idle connections after 60 s; Node's default of 5 s gives occasional 502s |
| `PORT`, `HOST` | 3000 and 0.0.0.0. The renders fetch the built assets from `127.0.0.1:$PORT`, so the server must listen on loopback too |
| `GEMINI_API_KEY` or `ANTHROPIC_API_KEY` | No studio agent, no reading of strategy, values, voice or imagery, logos not reviewed, no website analysis, no pictures. The product still works by clicking |
| `GEMINI_MODEL`, `GEMINI_IMAGE_MODEL` | The defaults (`gemini-4-neon`, `gemini-3-pro-image-preview`) |
| `ESPRESSO_API_KEY` | No logo drawings; stylised marks still work with a model |
| `GRADIUM_API_KEY` | No speech |
| `MCP_KEY` | Upload links and capture-file links stop working at every restart |
| `ADMIN_EMAILS` | No admins: nobody can make invites, so no first account |
| `VONAGE_API_KEY`, `VONAGE_API_SECRET` | Admins cannot sign in; other accounts are not affected |
| `VONAGE_CHANNEL`, `VONAGE_WHATSAPP_FROM` | The code goes by SMS; WhatsApp needs the sender number |
| `MAX_BRANDS_PER_ACCOUNT` | A customer may start 10 brands |
| `GEMINI_BASE_URL`, `VONAGE_BASE_URL`, `CHROMIUM_PATH` | Stand-ins and other machines only; leave them unset on Railway |
| `TEST_SESSION`, `ALLOW_TEST_SESSION`, `CAPTURE_ALLOW_LOCAL`, `DEV_AUTH_BYPASS` | For tests and local work only; never set on a host (a build ignores `DEV_AUTH_BYPASS`) |

**Why one instance:** everything is stored as files on the one volume, and the server keeps some state in memory (who is a member of which brand, work that is running, the one-turn-at-a-time rule of each studio, the queues of captures, readings and renders, the sign-in limits). A second instance would not see the first one's. Moving to more instances means moving storage to a database first.

**Railway's limits that matter:** a request may last 15 minutes and is closed after 5 minutes without data; the studio's and the capture's event streams, and the MCP server's, send a keep-alive line well within that.

Nothing has been deployed to Railway yet. The image was built and run elsewhere with a volume, a 1 GB limit and a Railway-like proxy in front.

### Backup and restore

Everything is files under `DATA_DIR` (`/data` on Railway): `accounts.json`, `sessions.json`, `invites.json`, `rate-limits.json`, and one folder per brand under `brands/` (its `meta.json` holds its members and MCP keys; beside it the draft, logos, sources, captures and chat).

```bash
tar czf backup-$(date +%F).tgz -C /data .
```

On Railway, use the volume's backups, or `railway ssh` and copy the archive off the volume. A copy taken while the server runs is safe file by file (every write goes to a temporary file and is renamed), but two files can be from slightly different moments; for an exact copy, stop the service or take a volume snapshot. A backup holds hashed passwords, sessions and MCP keys: keep it as a secret.

To restore, stop the server, replace the folder, start it. The server reads every brand folder at start; a brand folder without `meta.json` is taken in with its folder name as its address but with no members, so its people must be invited again.

A damaged file does not stop the server: sessions and rate limits start again empty, a brand's board or list of sources is rebuilt, a brand whose `meta.json` cannot be read keeps its address but loses its people and keys (`/admin` says so). Each damaged file is kept beside the new one as `<name>.damaged-<time>`. A damaged `accounts.json`, `invites.json` or brand `draft.json` is never written over: what needs it fails with a sentence until the file is restored.

## Connect Claude

Each brand has two secret MCP addresses, shown on its team page (`/b/<slug>/team`) with Copy and Renew:

- **Edit:** `https://<your-domain>/b/<slug>/mcp/<edit key>`, every tool. Claude can collect sources, adopt, review and decide with the person.
- **Build:** `https://<your-domain>/b/<slug>/mcp/<build key>/build`, read only. For coding agents that build with the brand.

Anyone with an address can use it, so treat it like a password; Renew stops the old one at once. Signing a brand off and starting over are done by a person in the studio: an MCP client is given the address and cannot do either itself. The edit server never accepts a finding, takes a sign-off back or removes a source on the model's word alone: the model must tell the person what it will do and pass on their yes. For Claude Code:

```bash
claude mcp add --transport http my-brand https://<your-domain>/b/<slug>/mcp/<edit key>
```

In claude.ai, add it as a custom connector with the same address (claude.ai cannot reach a server on `localhost`).

On the edit server, start with the prompt `brand-onboarding`: it asks whether there is a brand already or an idea, and leads from there. `existing-brand` and `fresh-brand` go straight into one way; on the build server, `build-on-brand` starts a piece of work. The method's skills are served too, and the tool `get_guide` returns them for hosts that do not load MCP skills.

No real MCP host has been connected to this version yet.

## Where things are

| Path | What it is |
|---|---|
| `src/hooks.server.ts`, `src/hooks.ts`, `src/lib/brands.ts` | Who is asking, which brand an address names, who may see it |
| `src/lib/server/brands/` | The brand context, the registry of brands (`meta.json` per brand), the access rules |
| `src/lib/server/accounts/` | Accounts, sessions, invites, the admin list, the Vonage code step, sign-in limits |
| `src/routes/` | `/`, `/signin`, `/signup`, `/join`, `/new`, `/account`, `/admin`, `/voice`; the brand routes (`start`, `guide`, `studio`, `kit`, `brand`, `capture`, `sources`, `upload`, `team`, `mcp`), served under `/b/<slug>/` |
| `src/lib/server/tools.ts`, `src/lib/server/call.ts` | The shared list of tools, and running one from inside the server |
| `src/lib/server/intake/` | Sources and their readers (`extractors/`) |
| `src/lib/server/capture/` | Reading a website with Playwright, through a guard that opens public addresses only |
| `src/lib/server/browsers.ts` | How many browsers run at once, for captures and renders |
| `src/lib/server/adopt/` | Turning what was read into decisions (`adopters/`) |
| `src/lib/server/audit/`, `src/lib/gates.ts` | The review (`rules/`), its tools, the gates and the sign-off |
| `src/lib/server/brand-tools/`, `src/lib/server/draft.ts` | The step-by-step brand builder |
| `src/lib/server/exports/`, `src/lib/server/export.ts` | Every export (`formats/`) |
| `src/lib/server/build/` | The build tools and their MCP server |
| `src/lib/server/mcp.ts`, `src/lib/server/method.ts`, `skills/` | The MCP server, the method's prompts and skills |
| `src/lib/server/tool.ts`, `src/lib/server/studio/confirm.ts` | What only the person may do, and the studio's confirmation cards |
| `src/lib/server/llm/` | The model layer: Gemini first, Claude second |
| `src/lib/server/studio/`, `src/lib/components/studio/` | The studio's agent and its panels, the drafts written on request (`write-three.ts`), the look before adoption (`preview-look.ts`) |
| `src/lib/guide.ts`, `src/lib/order.ts`, `src/lib/components/guide/`, `src/routes/guide/` | The guided route: which screen comes next, and its screens |
| `src/lib/components/kit/`, `src/routes/kit/` | The brand kit |
| `src/lib/server/logo.ts`, `src/lib/server/board.ts`, `src/lib/voice.ts` | The logo pipeline (draw, review, animate) and the voice page's speech |
| `fixtures/`, `scripts/` | Test brands, and the scripts that run a server against them (`with-server.mjs`, `check-brands.mjs`, `lint-addresses.mjs`) |

`CLAUDE.md` is the detailed hand-off: how the parts fit, what was decided, and exactly what was tried and what was not.
