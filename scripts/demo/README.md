# The demo video

A pipeline that records a two-minute video of the product (1920x1080, 30 fps, H.264 with AAC
narration and burned-in captions) from a real browser, with no hand work. Playwright records each
scene as WebM, ffmpeg cuts, joins and narrates.

Nothing it makes is kept in the repository. Every output and all captured data live under
`$DEMO_DIR` (default: the session's scratchpad, `…/scratchpad/demo`), called `$DEMO` below.

## Run it

```bash
npm run build                                   # once; the recording uses the production build
scripts/slot node scripts/demo/run.mjs          # records every scene, then writes $DEMO/out/demo.mp4
```

With the stand-in brands (the repository's fixtures under the real slugs), for working on the
pipeline without real data:

```bash
DEMO_STANDIN=1 node scripts/demo/make-standin.mjs      # once: $DEMO/standin/stage{1,2,3}-…; adoption needs a model
cp -r $DEMO/standin/stage3-final /tmp/copy && DEMO_STANDIN=1 node scripts/with-server.mjs --build --data /tmp/copy -- node scripts/demo/make-mcp.mjs
DEMO_STANDIN=1 scripts/slot node scripts/demo/run.mjs  # writes $DEMO/out/demo-standin.mp4 (clips in $DEMO/clips-standin)
```

## What must exist in `$DEMO`

| Path | What |
|---|---|
| `vo/01.wav … 10.wav`, `vo/01.txt … 10.txt` | the narration and its words (the captions) |
| `stage1-read/` | a data folder (`brands/<slug>/…`): the three sites read, not adopted |
| `stage2-deciding/` | the same brands adopted, the guide arranged as the click list in `config.mjs` says |
| `stage3-final/` | the same brands signed off |
| `mcp/<slug>/NN-….json` | real MCP calls, each `{ endpoint, request, status, ms, response }`; scene 9 reads the three files named in `config.mcp` |

A snapshot is never opened: every scene that needs a server gets its own (through
`scripts/with-server.mjs --build`) on a fresh copy in `$DEMO/work-rec/`, deleted afterwards.

`make-mcp.mjs` makes the MCP files from a running server (it reads the build key from the brand's
`meta.json` and stores the endpoint with the key masked):

```bash
cp -r $DEMO/stage3-final /tmp/copy && node scripts/with-server.mjs --build --data /tmp/copy -- node scripts/demo/make-mcp.mjs code
```

## The files

- `config.mjs`: everything about the brands and the timing: the snapshots' paths, the three brands
  (slug, name, the address typed, a forced mode, the end card's tile), the brand of the full-screen
  scenes, scene lengths, when each narration line starts, the click lists of the guide, the kit
  pages, the exports, the MCP files and how many lines of each answer are printed.
- `record.mjs`: records scenes into `$DEMO/clips/NN.mp4`. `build.mjs`: composes them. `run.mjs`: both.
- `scenes/NN-name.mjs`: one function per scene. It opens panes, does its work in real time and
  returns its cuts: for each piece of the scene, which recordings and from which second.
- `lib/stage.mjs`: panes that record themselves, the visible pointer, hidden scrollbars, steady
  scrolling, clicks done in step in three panes. `lib/media.mjs`: the ffmpeg calls.
  `lib/chromium.mjs`: which Chromium and which ffmpeg Playwright uses.
- `walk.mjs`, `look.mjs`: development aids to see the guide's screens and any page of a stage, to
  write a click list from. `make-standin.mjs`, `make-mcp.mjs`: stand-in data.

## Record one scene again

```bash
scripts/slot node scripts/demo/record.mjs --scene 4      # or --scene 4,5
node scripts/demo/build.mjs
```

Every scene stands alone (scene 5 first walks the guide to the sign-off screen, unrecorded).
`build.mjs` composes whatever clips exist; a scene without a clip is black for its length.

## Change the timing

- `lengths` in `config.mjs`: seconds per scene (they must add up to 120; `build.mjs` warns). A
  scene is recorded to its length, so record it again after changing it.
- `voiceAfter`: how far into its scene a narration line starts. Only `build.mjs` reads it: no
  re-recording.
- Inside a scene: `pace` and each step's `pause` for the guide, `seconds` and `scroll` per kit page,
  `sink`, `exportsShown[].seconds`, `mcp.typing` and `mcp.rest`.
- A three-pane scene is recorded at `pane` (800x1350 CSS px per pane) and scaled to 640x1080: at a
  real 640 px the guide shows its phone layout with one option in view. The full-screen scenes of
  the kit are drawn at `full.zoom` (1.5), or the kit's column fills less than half of 1920 px.

## Writing the guide's click list

```bash
cp -r $DEMO/stage2-deciding /tmp/copy
SHOTS=/tmp/shots node scripts/with-server.mjs --build --data /tmp/copy -- node scripts/demo/walk.mjs atreum 800x1350 tile:B button:Choose "Accept it as it is"
```

prints each screen's heading and controls and saves a picture of it. A step is `{ tile: 'B' }`,
`{ button: 'Choose' }`, `{ text: '…' }` or `{ css: '…' }`, with `heading` (wait for that screen),
`hover: true` (point, do not click), `pause` and `perBrand`.

## What is shown and what is not

- The terminal scene prints only what the server answered, cut with "…"; the key in the MCP
  address is replaced by dots and the local server's address by `config.shownHost`.
- Between "Signing off…" and "… is signed off" the guide shows another screen for about a second
  ("… is nearly there"); scene 5 cuts from the click's answer straight to the signed-off screen.
- Playwright's video shows no cursor, so a pointer is drawn into each page; scrollbars are hidden.
- Playwright needs an ffmpeg of the revision it names for recording. Where the machine lacks it,
  `lib/chromium.mjs` offers the system's `/usr/bin/ffmpeg` under that name in `$DEMO/pw-browsers`.
