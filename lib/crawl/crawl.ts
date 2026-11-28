import fs from "fs";
import path from "path";
import crypto from "crypto";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";

export type RawPage = Awaited<ReturnType<typeof extractPage>> & {
  kind: "site" | "guideline";
  screenshot: string;
  thumb: string;
  viewport: string;
};

export interface CapturedFont {
  url: string;
  file: string; // relative to run dir
  family?: string;
  weight?: string;
  style?: string;
}

const EXTRACT_SRC = () => fs.readFileSync(path.join(process.cwd(), "lib/crawl/inpage/extract.js"), "utf8");

export async function launchBrowser(): Promise<Browser> {
  // Serverless (Vercel / Lambda): a Chromium build made for it, unpacked into /tmp.
  if (process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME || process.env.SERVERLESS_CHROMIUM) {
    const { default: sparticuz } = await import("@sparticuz/chromium");
    return chromium.launch({ executablePath: await sparticuz.executablePath(), args: sparticuz.args, headless: true });
  }
  try {
    return await chromium.launch();
  } catch {
    // Pre-installed Chromium in some environments
    const fallback = process.env.CHROMIUM_PATH || "/opt/pw-browsers/chromium";
    if (fs.existsSync(fallback)) return chromium.launch({ executablePath: fallback });
    throw new Error("Chromium is not installed. Run: npx playwright install chromium");
  }
}

const hash = (s: string) => crypto.createHash("sha1").update(s).digest("hex").slice(0, 12);

/** A browsing context that records fonts and stylesheets as they load. */
export class Session {
  ctx!: BrowserContext;
  fonts = new Map<string, CapturedFont>();
  cssTexts = new Map<string, string>();
  pending: Promise<unknown>[] = [];

  constructor(private browser: Browser, private runDir: string) {}

  async init() {
    this.ctx = await this.browser.newContext({
      viewport: { width: 1440, height: 900 },
      deviceScaleFactor: 1,
      userAgent:
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36",
      locale: "en-US",
      ignoreHTTPSErrors: true,
    });
    fs.mkdirSync(path.join(this.runDir, "fonts"), { recursive: true });
    this.ctx.on("response", (res) => {
      const type = res.request().resourceType();
      const url = res.url();
      if (type === "font" && !this.fonts.has(url) && res.ok()) {
        const p = res
          .body()
          .then((buf) => {
            const ext = (url.match(/\.(woff2?|ttf|otf)(\?|$)/i)?.[1] || sniffFont(buf)).toLowerCase();
            const file = `fonts/${hash(url)}.${ext}`;
            fs.writeFileSync(path.join(this.runDir, file), buf);
            this.fonts.set(url, { url, file });
          })
          .catch(() => {});
        this.pending.push(p);
      } else if (type === "stylesheet" && res.ok() && !this.cssTexts.has(url)) {
        const p = res
          .text()
          .then((t) => this.cssTexts.set(url, t))
          .catch(() => {});
        this.pending.push(p);
      }
    });
  }

  async settle() {
    await Promise.allSettled(this.pending);
  }

  async close() {
    await this.ctx.close().catch(() => {});
  }
}

function sniffFont(buf: Buffer): string {
  const sig = buf.subarray(0, 4).toString("latin1");
  if (sig === "wOF2") return "woff2";
  if (sig === "wOFF") return "woff";
  if (sig === "OTTO") return "otf";
  return "ttf";
}

async function dismissOverlays(page: Page) {
  // Cookie banners and consent dialogs cover the page and pollute colours.
  const patterns = [/^accept all$/i, /^accept( all)? cookies$/i, /^accept$/i, /^alle akzeptieren$/i, /^akzeptieren$/i, /^allow all$/i, /^i agree$/i, /^agree$/i, /^got it$/i, /^ok$/i, /^reject all$/i, /^alle ablehnen$/i];
  for (const re of patterns) {
    const btn = page.getByRole("button", { name: re }).first();
    if (await btn.isVisible({ timeout: 150 }).catch(() => false)) {
      await btn.click({ timeout: 1500 }).catch(() => {});
      await page.waitForTimeout(250);
      break;
    }
  }
  // Known consent managers that use shadow DOM / iframes: hide them.
  await page
    .addStyleTag({
      content:
        "#usercentrics-root,#CybotCookiebotDialog,#onetrust-banner-sdk,#onetrust-consent-sdk,.cky-consent-container,#cookiescript_injected,[id*='cookie-banner'],[class*='cookie-banner'],#hs-eu-cookie-confirmation{display:none!important}",
    })
    .catch(() => {});
}

async function autoScroll(page: Page, scroller: string | null) {
  await page
    .evaluate(async (sel) => {
      const el = sel ? (document.querySelector(sel) as HTMLElement | null) : null;
      const target = el || document.scrollingElement || document.documentElement;
      const total = Math.min(target.scrollHeight, 14000);
      const step = Math.round(window.innerHeight * 0.9);
      for (let y = 0; y < total; y += step) {
        target.scrollTo(0, y);
        await new Promise((r) => setTimeout(r, 90));
      }
      target.scrollTo(0, 0);
      await new Promise((r) => setTimeout(r, 250));
    }, scroller)
    .catch(() => {});
}

/** Pages whose content scrolls inside an inner container (app-like layouts). */
async function findInnerScroller(page: Page): Promise<{ selector: string; height: number } | null> {
  return page
    .evaluate(() => {
      const de = document.documentElement;
      if (de.scrollHeight > window.innerHeight + 50) return null;
      let best: HTMLElement | null = null;
      let bestH = 0;
      for (const el of Array.from(document.querySelectorAll<HTMLElement>("body *"))) {
        const cs = getComputedStyle(el);
        if (!/(auto|scroll)/.test(cs.overflowY)) continue;
        if (el.scrollHeight > el.clientHeight + 50 && el.clientWidth > window.innerWidth * 0.4 && el.scrollHeight > bestH) {
          best = el;
          bestH = el.scrollHeight;
        }
      }
      if (!best) return null;
      best.setAttribute("data-bo-scroller", "1");
      return { selector: "[data-bo-scroller='1']", height: bestH + (window.innerHeight - best.clientHeight) };
    })
    .catch(() => null);
}

async function extractPage(page: Page) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (await page.evaluate(EXTRACT_SRC())) as any as ExtractResult;
}

export async function capturePage(
  session: Session,
  url: string,
  kind: "site" | "guideline",
  runDir: string,
  index: number
): Promise<RawPage> {
  const page = await session.ctx.newPage();
  try {
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 30000 });
    await page.waitForLoadState("load", { timeout: 12000 }).catch(() => {});
    await page.waitForLoadState("networkidle", { timeout: 4000 }).catch(() => {});
    await dismissOverlays(page);
    const inner = await findInnerScroller(page);
    await autoScroll(page, inner?.selector ?? null);
    await page.evaluate(() => document.fonts.ready).catch(() => {});

    const base = `${kind}-${index}`;
    const viewport = `shots/${base}-view.jpg`;
    fs.mkdirSync(path.join(runDir, "shots"), { recursive: true });
    await page.screenshot({ path: path.join(runDir, viewport), type: "jpeg", quality: 72 });

    const data = await extractPage(page);

    // Full-page screenshot. Inner-scroller apps get a taller viewport instead.
    const screenshot = `shots/${base}-full.jpg`;
    if (inner) {
      await page.setViewportSize({ width: 1440, height: Math.min(inner.height, 9000) });
      await page.waitForTimeout(350);
      await page.screenshot({ path: path.join(runDir, screenshot), type: "jpeg", quality: 65 });
    } else {
      const h = await page.evaluate(() => document.documentElement.scrollHeight).catch(() => 900);
      await page.screenshot({
        path: path.join(runDir, screenshot),
        type: "jpeg",
        quality: 65,
        fullPage: h <= 9000,
        clip: h > 9000 ? { x: 0, y: 0, width: 1440, height: 9000 } : undefined,
      });
    }
    return { ...data, kind, screenshot, thumb: viewport, viewport };
  } finally {
    await page.close().catch(() => {});
  }
}

/** Fetch a URL through the browser itself (same network path and cookies as the crawl). */
async function browserGet(session: Session, url: string): Promise<{ buf: Buffer; type: string } | null> {
  const page = await session.ctx.newPage();
  try {
    const res = await page.goto(url, { waitUntil: "commit", timeout: 15000 });
    if (!res || !res.ok()) return null;
    const buf = await res.body();
    return { buf, type: res.headers()["content-type"] || "" };
  } catch {
    return null;
  } finally {
    await page.close().catch(() => {});
  }
}

/** Download a binary into the run folder. */
export async function download(session: Session, url: string, runDir: string, dir: string): Promise<string | null> {
  const got = await browserGet(session, url);
  if (!got || got.buf.length > 12_000_000 || got.buf.length < 40) return null;
  const ct = got.type;
  if (/text\/html/.test(ct)) return null;
  let ext = (url.split("?")[0].match(/\.(png|jpe?g|webp|avif|gif|svg|ico)$/i)?.[1] || "").toLowerCase();
  if (!ext) ext = ct.includes("svg") ? "svg" : ct.includes("png") ? "png" : ct.includes("webp") ? "webp" : ct.includes("avif") ? "avif" : ct.includes("icon") ? "ico" : ct.includes("gif") ? "gif" : "jpg";
  if (ext === "jpeg") ext = "jpg";
  fs.mkdirSync(path.join(runDir, dir), { recursive: true });
  const file = `${dir}/${hash(url)}.${ext}`;
  fs.writeFileSync(path.join(runDir, file), got.buf);
  return file;
}

export async function fetchText(session: Session, url: string): Promise<string | null> {
  const got = await browserGet(session, url);
  return got ? got.buf.toString("utf8") : null;
}

// ---- types of what extract.js returns ----
export interface ColorStat {
  area: number;
  count: number;
  kinds: { background: number; text: number; border: number; graphic: number };
  interactive: number;
  where: Record<string, number>;
}
export interface RawTextStyle {
  family: string;
  size: number;
  weight: number;
  lineHeight: number | null;
  letterSpacing: number;
  transform: string;
  kind: string;
  chars: number;
  count: number;
  samples: string[];
  color: string | null;
  top: number;
}
export interface RawButton {
  text: string;
  background: string | null;
  color: string;
  borderColor: string | null;
  borderWidth: number;
  radius: number;
  paddingX: number;
  paddingY: number;
  height: number;
  width: number;
  family: string;
  size: number;
  weight: number;
  letterSpacing: number;
  transform: string;
  shadow: string | null;
  y: number;
  canvas: string;
}
export interface RawCard {
  background: string | null;
  borderColor: string | null;
  borderWidth: number;
  radius: number;
  shadow: string | null;
  padding: number;
  canvas: string;
  w: number;
  h: number;
}
export interface ExtractResult {
  url: string;
  title: string;
  docW: number;
  docH: number;
  canvas: string;
  colors: Record<string, ColorStat>;
  textStyles: RawTextStyle[];
  fontsUsed: Record<string, { chars: number; weights: Record<string, number>; loaded: boolean; stack: string }>;
  fontFaces: { family: string; src: string; weight: string; style: string; base: string }[];
  loadedFonts: string[];
  copy: { headlines: { text: string; size: number; y: number }[]; buttons: string[]; body: string[] };
  buttons: RawButton[];
  cards: RawCard[];
  radii: Record<string, { count: number; where: Record<string, number> }>;
  shadows: Record<string, number>;
  spacing: Record<string, number>;
  durations: Record<string, { count: number; props: Record<string, number> }>;
  easings: Record<string, number>;
  animations: { name: string; duration: number; easing: string; iterations: number }[];
  keyframes: string[];
  cssVars: { name: string; value: string }[];
  logos: { score: number; svg?: string; src?: string; w: number; h: number; bg: string }[];
  favicons: { href: string; sizes: string; type: string; rel: string }[];
  images: { src: string; alt: string; w: number; h: number; area: number; y: number; nw: number; nh: number; css?: boolean }[];
  links: { href: string; text: string; nav: boolean }[];
  headings: string[];
  text: string;
  meta: { description: string | null; ogImage: string | null; themeColor: string | null; siteName: string | null };
}
