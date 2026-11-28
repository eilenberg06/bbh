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

## Layout

- `app/`: start screen, run page, API routes (start a run, stream progress over server-sent events, serve files)
- `components/RunView.tsx`: the live progress view
- `components/Board.tsx`: the brand board and evidence drawer
- `lib/`: crawler, analysis and data model (`lib/types.ts`)
