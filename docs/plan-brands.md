# Plan: many brands, with accounts

This is the design for the last part of `docs/plan-platform.md`: many brands under
`/b/<brand>/...`, membership and invites, secret MCP addresses, a public kit after sign-off, and
`/` as the front door. It was worked out by an architecture review of the merged code and is
binding for the packages that build it. Decided on top of it: the voice page's `/api/*` endpoints
go behind sign-in (they spend model and speech credit, and sign-up is by invite).

## The decision

All four leanings hold, with three corrections: the store must fail without a brand (never fall back to the root folder), the MCP key alone identifies the brand, and the keys are stored readable, not hashed. Nothing was run; every claim is from reading code at `4700f3a` (the tree moved while I read, so line numbers may be off by a few) and the worktrees of `wp/accounts` and `wp/export-kit`. All paths are under `/home/user/bbh`.

## 1. Verdicts

**1. `AsyncLocalStorage` under the store: yes, fail closed.** `store.ts:11`, `files.ts:10` and `capture/runs.ts:10` are the only readers of `DATA_DIR` (grep). They must throw without a brand context. What breaks if you only swap the folder:

- **Accounts land in brand folders.** `accounts/json-file.ts` (wp/accounts) reads `accounts.json`, `sessions.json` and `invites.json` through `store.ts` and caches them. It needs a separate root store, and `readSession` must run before the brand context is entered.
- **`capture/runs.ts:10`** computes `DATA_DIR` once at import. It must become a function; `emit()` (line 36) re-resolves `runDir(id)` on every event, so keep the folder in the `Live` entry instead.
- **Callbacks do not carry the context.** `EventEmitter` listeners run in the emitter's context, Playwright callbacks in the browser connection's. `exports/formats/applications.ts:55` calls `brandPrefix()` inside `page.route`. Rule: resolve folder and prefix before the callback, or wrap it with `keepBrand(fn)`.
- **Module-load side effects have no context.** `applications.ts:23-25` registers `onDraftChange` at import, and `exports/index.ts` imports it eagerly through `import.meta.glob`. If `onDraftChange` threw there, every export would be gone. So without a context it must mean "any brand".
- **Signed links are not bound to a brand.** `intake/upload-links.ts:27` and `capture/files.ts:12` sign without the brand id; an upload link for brand A is valid under `/b/B/upload/...`. Add the id to the signed text.

The `let last` queues (`draft.ts:51`, `board.ts:46`, `sources.ts:23`, `upload-links.ts:65`) are safe, because `.then` captures the caller's context. The `import.meta.glob` registries hold no brand state.

**2. `reroute`: yes, the right tool.** What breaks:

- **`at.ts:14`** reads `page.params.brand`, which never exists under reroute; it would silently return unprefixed addresses. Parse `page.url.pathname` instead.
- **The unprefixed routes still exist.** The hook must answer 404 for any non-global route without a prefix, sub-requests included. Then `export.ts:1212` (`fetch('/brand/standalone')`), `routes/brand/standalone/+server.ts` and `build/tools/design-system.ts:75` fail loudly until swept.
- **Loads do not rerun between brands.** `/b/a/kit` to `/b/b/kit` is the same route with the same params, so the data of brand A stays on screen. Every link from one brand to another needs `data-sveltekit-reload`.
- **`redirect(303, '/studio')`** in `routes/capture/[id]/+page.server.ts:68` and `goto('/studio')` in `start/IdeaForm.svelte:36` and `capture/StartForm.svelte:17` leave the prefix.

**3. Key everything process-wide by brand: yes.** The list:

| Where | What goes wrong today |
|---|---|
| `draft.ts:30` | One emitter: every open page refetches on any brand's change |
| `studio/brain.ts:30` | One `running` flag: brand B gets 409 "still answering" while A's turn runs |
| `intake/extract.ts:37`, `capture/tools.ts:14` | Maps of running work, keyed by id only |
| `capture/runs.ts:18` | `readEvents(id)` serves live events without checking the folder; ids are host plus timestamp, so guessable |
| `applications.ts:23` | `made` is keyed by file name: brand B is served brand A's PNG |
| `exports/kit/cache.ts:19-26` (wp/export-kit) | Registers its listener on first use, so only the first brand's changes ever clear it |

Safe as they are, because they are keyed by content: `logo-variants.ts:876`, `audit/rules/logo.ts`, `adopt/words/read.ts`, `method.ts`, `build/mcp.ts:29`.

**4. Membership and MCP keys: yes, changed in three ways.**

- **No separate index file.** One `meta.json` per brand folder (identity, former slugs, members, the two keys) is the truth. The slug, account and key lookups are built in memory by a scan at start. A second file can drift; the scan cannot.
- **The key alone identifies the brand.** Show `/b/<slug>/mcp/<key>` and `/b/<slug>/mcp/<key>/build`, but do not check the slug, so a slug change never breaks a connected client. The edit key opens both; the build key opens only `/build`. Delete the keyless `/mcp` and `/mcp/build` routes.
- **Store the keys readable.** "Copy" needs the key again later, and the file sits beside data that is just as private. Hashed keys could only be shown once.

Invites: `createInvite({ createdBy, brand: id })`, plus a `/join?invite=` page for people who already have an account, since `/signup` redirects anyone signed in. On a guard miss, look at `invitesUsedBy(user.id)` and add the membership then.

**Not in your list, and the most serious finding:** `routes/kit/+layout.server.ts` returns the whole `draft` (with `material` and `idea`), every source with its extracted text, and all findings as page data. On a published kit that is public. It needs a trimmed view for non-members.

## 2. SvelteKit 3 specifics

Checked in `node_modules/@sveltejs/kit` 3.4.1:

- **`reroute` runs before route matching and before `handle`, on a copy of the URL.** `event.url` keeps the prefix; `event.route.id` and `params` come from the rerouted path (`respond.js:253-265`, `376-383`). Write the guard on `route.id` and take the slug from `event.url`.
- **It also runs for `__data.json` requests and for `event.fetch` sub-requests** (`fetch.js:207`), but not for remote functions; the repo has none.
- **The client reroutes with the same function** and keeps the original URL as the page key (`client.js:1746-1830`). `reroute` goes in `src/hooks.ts` and must be pure.
- **A server load reruns only if it read `url`, a param or a dependency** (`client.js:1288-1312`). That is the cross-brand trap above.
- **SvelteKit nulls its own request store inside `resolve`** (`respond.js:499-511`). Use your own `AsyncLocalStorage`, on `globalThis` so a dev reload does not duplicate it, not `getRequestEvent`.
- **`redirect()` thrown in `handle` becomes a proper response**, including the JSON form for data requests (`respond.js:456-465`). Use it for the sign-in redirect.
- **An `init` hook exists** (`instance.js`): run the startup scan and the migration there.
- **`event.fetch` to the same origin is in-process, forwards the cookie and sets `isSubRequest`**; `/_app/*` is not served that way (`respond.js:366`).

From memory, not checked:

- Context survives awaits and timers, but a stream's `pull()` runs in the reader's context (no `pull` body exists in the repo).
- An `error()` thrown in `handle` renders the plain error page, not `+error.svelte`.
- `action="?/x"` posts to the prefixed address.
- Relative asset links are computed from `event.url`.
- The MCP handler builds one server per request (read in its typings). That tool calls stay in the request's context is an assumption; the foundation's test must make one call per brand.

Server-sent events: `studio/api/events` subscribes synchronously in `start()`, so it is inside the context and only needs the per-brand emitter. Loads need no change; invalidation is not used (grep).

## 3. The server's own renders

No token and no network. The brand context carries the request's `event.fetch`, and `selfFetch(path)` calls it with the prefix. The hook lets a sub-request inherit access when `event.isSubRequest` is true and the context already holds the same brand. Neither can be produced from outside, so there is no hole.

Chromium gets its pages through one helper that answers every request under the brand prefix with `selfFetch`, wrapped in `keepBrand`. `applications.ts` already works this way. `exports/kit/pdf.ts:115-118` opens `http://127.0.0.1:$PORT/...` with no session; for an unpublished brand it would print the sign-in page. Move it to the helper, which also removes its `localAddress` and forwarded-header workaround.

## 4. Migration, fixtures, `with-server.mjs`

- **Layout:** `<DATA_DIR>/brands/<id>/` holds exactly today's files plus `meta.json`. Accounts stay at the root.
- **Migration, in `init`:** if `draft.json`, `board.json`, `sources.json`, `sources/`, `captures/`, `studio-chat.json`, `upload-links.json` or `logo-*.svg` sit at the root, move them into `brands/<slug of draft.name, else "brand">/`. The brand has no members, so only admins see it until one invites its owner. Stored addresses need no rewrite: font addresses are stored without a prefix (`theme.ts:178`) and no file system path is stored (checked in the fixtures).
- **Unlisted folders are adopted:** a folder under `brands/` without `meta.json` gets one, with slug equal to the folder name. That covers seeding and a restored backup.
- **`with-server.mjs`:** `--seed fresh` copies into `brands/demo/`; `--second existing` adds `brands/other/`. It sets `TEST_SESSION=<random>` and exports `BRAND_URL`, `BRAND2_URL` and `AUTH_COOKIE`. The hook treats cookie `bbh_test=<that value>` as an admin, only when the variable is set. Scripts change `$BASE_URL/studio/...` to `$BRAND_URL/studio/...` and send the cookie; a small `scripts/lib/as.mjs` does both. The fixtures stay as they are.

## 5. The slug

Made from the name typed at creation (`/new` asks for it), `[a-z0-9-]`, 2 to 40 characters, with `-2`, `-3` on a clash. The folder id never changes. `rename_brand` (`extra/tools/rename.ts`) changes `draft.name` and must not touch the slug.

A member may change the slug on the team page. Old slugs stay in `formerSlugs`, are never given to another brand, and answer GET with 308 to the new address; other methods and MCP are served directly. Kit links, `npx shadcn add` addresses, the `@font-face` addresses in an installed `theme.css` and MCP configurations all keep working.

## 6. Foundation step (yours)

- **`src/lib/brands.ts`** (pure): `GLOBAL_ROOTS` (`'' voice api health signin signup signout account admin new join b`; any other route is brand-scoped, so a new route is closed by default), `splitBrandPath(pathname): { slug, rest } | null`, `isGlobalRoute(routeId)`, `slugify(name)`, and the types `BrandMeta { id, slug, formerSlugs, createdBy, createdAt }` and `Access = 'admin' | 'member' | 'mcp-edit' | 'mcp-build' | 'link' | 'public'`.
- **`src/hooks.ts`**: `reroute` returns `rest` for `/b/<slug>/<rest>`. `/b/<slug>` alone stays a real route.
- **`src/lib/at.ts`**: `at(path)` from `page.url.pathname`; `brandSlug()`; `here()` (the path without the prefix).
- **`src/lib/server/brands/context.ts`**: `runInBrand(context, fn)`, `currentBrand()` (throws), `maybeBrand()`, `keepBrand(fn)`, `perBrand<T>(make): () => T`, `isMember()`. `BrandContext = { brand, dir, access, user, origin, fetch }`.
- **`src/lib/server/brands/registry.ts`**: `openRegistry()`, `brandBySlug(slug): { brand, current }`, `brandById`, `brandDir`, `listBrands`, `brandsOf(accountId)`, `createBrand({ name, createdBy })`, `changeSlug`, `membersOf`, `isMemberOf`, `addMember`, `removeMember`, `mcpKeys(id)`, `renewMcpKey(id, kind)`, `brandOfMcpKey(key)`.
- **`src/lib/server/root-store.ts`**: the `store.ts` functions on the root folder; `accounts/json-file.ts` imports from it.
- **`store.ts`, `files.ts`, `capture/runs.ts`**: the folder from `currentBrand().dir`; `DATA_DIR` in `runs.ts` becomes `capturesDir()`.
- **`links.ts`**: `brandPrefix()`, `brandPath(path)`, `brandUrl(origin, path)`, `selfFetch(path, init?)`.
- **`draft.ts`**: `onDraftChange` (this brand; without a context, any), `onAnyChange((brandId) => void)`, a per-brand emitter and queue.
- **`hooks.server.ts`**: `init`, then `handle`: session, then slug, then access, then `runInBrand(..., () => resolve(event))`.
- **`scripts/with-server.mjs`**, `scripts/lib/as.mjs`, `TEST_SESSION` in `src/env.ts`.

Access, in this order:

1. A sub-request of the same brand inherits.
2. `/mcp/[key]...` goes by key.
3. `/upload/[token]` and `/capture/files/...` are `link`; the route checks its signature.
4. A member or an admin.
5. A published brand, GET only, on `/kit`, `/brand/export`, `/llms.txt`, and `/sources` for images, video and fonts only.
6. Otherwise: anonymous goes to sign-in (401 for non-GET), signed-in gets 404.

Done when `$BRAND_URL/studio/api/state` answers for `demo` and for `other` with different brands, and `$BASE_URL/studio/api/state` answers 404.

## 7. Work packages

All five start after the foundation. Their files are disjoint; the merge order is server, mcp, pages, front-door, proof.

| Package | Owns | Done means | Tried by |
|---|---|---|---|
| **server** | `src/lib/server/**` except `brands/`, `accounts/`, `mcp.ts`, `build/mcp.ts`, `method.ts` and the foundation files; every `*.server.ts` and `+server.ts` under the existing brand routes except `routes/mcp/` | The table in point 3 is on `perBrand`; signatures carry the brand id; every address goes through `brandUrl` or `brandPath`; renders go through `selfFetch` and a new `render.ts`; the kit layout returns `viewer` and a trimmed view for the public | Two seeded brands at once: a chat turn in one does not block the other; PNG, PDF, `brand.json` and `brand.html` of each carry its own name |
| **mcp** | `src/routes/mcp/**`, `mcp.ts`, `build/mcp.ts`, `method.ts` | Key routes only; the build key is refused on the edit endpoint; a renewed key stops the old one; the connect texts name the keyed address | An MCP client per brand and key; a tool call changes only its own brand |
| **pages** | Every `.svelte` and non-server `.ts` in `src/lib/components/**`, `src/lib/studio/**`, `src/lib/{kit,exports,intake}.ts` and the existing brand route folders | Every address goes through `at()`; member-only links are hidden when `data.viewer` is `public`; the MCP address is a link to the team page | The crawl below, on `fresh`, on `existing` after adoption, and on an empty brand |
| **front-door** | `routes/+page*` (new), `routes/voice/` (the old page, moved unchanged), `routes/new/`, `routes/join/`, `routes/b/[brand]/`, `routes/team/`, `routes/api/**` (add `requireUser`), `routes/account/**`, `routes/admin/**`, `accounts/guard.ts` (fallback `/`) | Sign in or start a brand at `/`; the team page shows members, invites, both MCP addresses with copy and renew, and the slug | In a browser: admin invite, sign-up, new brand, invite a colleague, the colleague lands in the brand |
| **proof** | `scripts/check-brands.mjs`, `scripts/lint-addresses.mjs` | The three checks in point 9 pass | Is itself the check |

Decision for you: `/voice` "stays as it is", but its `/api/*` endpoints spend model and Gradium credit for anyone. I put them behind sign-in; say if the owner wants them open.

## 8. The sweep: finding and proving

Search patterns:

1. `(href|src|action|formaction|poster|srcset)=\{?["'`]/` in `*.svelte`
2. ``["'`]/(studio|kit|brand|sources|capture|upload|mcp|start|team|llms\.txt)\b`` in `*.svelte` and `*.ts`, minus lines with `at(`, `brandUrl(` or `brandPath(`
3. `\b(fetch|goto|redirect|EventSource|invalidate|pushState|replaceState)\s*\(`
4. `\$\{[^}]*origin[^}]*\}` and `url\.origin` on the server
5. `url\(` in CSS and CSS-building code
6. Fields that carry an address and must stay unprefixed until shown: `ExportEntry.href`, the logo `url` in `studio/state.ts:26,31`, `sourceFileUrl()`, `KIT_PAGES[].path`, `FontFile.url`

The patterns leak; my own run missed `${origin}/kit`-style lines. The proof is the crawl:

- **Crawl.** Playwright signed in with `AUTH_COOKIE`, breadth-first from `$BRAND_URL/studio`, `/kit`, `/brand`, `/start`, `/capture` and `/team`. On every page it records every request and every `href`, `action`, `src`, `poster`, `srcset` and CSS `url()`. A same-origin address fails unless it starts with `/b/demo/` or is on a short global list (`/_app`, dev module paths, static files, the global routes). Any same-origin 404 fails.
- **Click-through.** Each studio view, one `act`, one upload, one chat message, one capture start. A missed `fetch` shows up as a 404, because unprefixed routes are refused.
- **Texts.** Call every reading tool and fetch every export, unzipping the zips. Every address with this origin must start with `<origin>/b/demo/` and answer.

## 9. Three likely demo failures

1. **Two people, two brands, one process.** Brand B gets A's application pictures or PDF, or "still answering". Check: both seeds; run both brands in parallel; compare the exports; listen on B's event stream while A changes; afterwards grep each brand folder for the other's name.
2. **One missed address or render.** A 404 behind "Open the studio", after a form, on a font, or a PDF of the sign-in page. Check: the crawl and click-through, plus the PDF's text must contain the brand name and not "Sign in".
3. **Access wrong on stage.** A published kit shows private material, an unpublished one is open, or an invited colleague gets 404. Check: a status table for anonymous, member, stranger, admin, edit key and build key, against studio, `act`, kit, export, a source picture, a source PDF, both MCP endpoints and the team page, unpublished and published. Also plant a marker string in `draft.material` and in a source text and search the public kit's HTML for it.

### Critical Files for Implementation
- /home/user/bbh/src/lib/server/store.ts
- /home/user/bbh/src/lib/server/draft.ts
- /home/user/bbh/src/lib/server/capture/runs.ts
- /home/user/bbh/src/lib/server/exports/formats/applications.ts
- /home/user/bbh/src/routes/kit/+layout.server.ts
- /home/user/bbh/src/lib/at.ts
- /home/user/bbh/scripts/with-server.mjs
