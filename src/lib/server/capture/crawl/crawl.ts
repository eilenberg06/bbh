import fs from "fs";
import path from "path";
import crypto from "crypto";
import {
  chromium,
  type Browser,
  type BrowserContext,
  type LaunchOptions,
  type Page,
  type Response,
} from "playwright";
import { addressGuard } from "../address.ts";
import { startGuardProxy, type GuardProxy } from "../proxy.ts";
import { guardedGet } from "../fetch.ts";
import { OUTWARD_ARGS, contextIdentity, dressPage, identityOf, type Identity } from "../identity.ts";
import { MOTION_LIBRARIES } from "#lib/brand-json.ts";
// The in-page measuring script, bundled as text so the built server needs no source files.
import EXTRACT from "./inpage/extract.js?raw";
// Installed before a page loads: it notes which transitions and animations really play, and when.
import MOTION_WATCH from "./inpage/motion-watch.js?raw";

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

const EXTRACT_SRC = () => EXTRACT;

export async function launchBrowser(
  options: LaunchOptions = {},
): Promise<Browser> {
  // Chromium sends loopback addresses past any proxy unless told not to; a guard proxy must see them.
  if (options.proxy && !options.proxy.bypass?.includes("<-loopback>"))
    options = { ...options, proxy: { ...options.proxy, bypass: [options.proxy.bypass, "<-loopback>"].filter(Boolean).join(",") } };
  try {
    return await chromium.launch(options);
  } catch {
    // Pre-installed Chromium in some environments
    const fallback = process.env.CHROMIUM_PATH || "/opt/pw-browsers/chromium";
    if (fs.existsSync(fallback))
      return chromium.launch({ ...options, executablePath: fallback });
    throw new Error(
      "Chromium is not installed. Run: npx playwright install chromium",
    );
  }
}

/**
 * A browser that opens a customer's address (the capture, the profile reader). It is the full
 * Chromium where that is installed, not the headless shell `chromium.launch` takes by default:
 * the full browser says of itself what a browser with a window says (its client hints carry no
 * "HeadlessChrome" brand, it has the usual plugins), so a site sees an ordinary Chrome. Where
 * only the shell is there, it is used and `dressPage` (identity.ts) corrects its hints.
 * `OUTWARD_ARGS` are added either way. Pages of our own (renders) keep `launchBrowser`.
 */
export async function launchOutwardBrowser(
  options: LaunchOptions = {},
): Promise<Browser> {
  const outward = { ...options, args: [...(options.args ?? []), ...OUTWARD_ARGS] };
  try {
    return await chromium.launch({ ...outward, channel: "chromium" });
  } catch {
    return launchBrowser(outward);
  }
}

/**
 * A browser for opening a customer's addresses: every connection it makes goes through the
 * guard proxy (`proxy.ts`), which refuses this machine and private networks, redirects and
 * frames included. `<-loopback>` stops Chromium sending 127.0.0.1 past the proxy, and QUIC and
 * non-proxied WebRTC are off so nothing leaves around it. `close` ends both.
 */
export async function launchGuardedBrowser(
  onRefuse?: (address: string, reason: string) => void,
  local: string[] = [],
): Promise<{
  browser: Browser;
  proxy: GuardProxy;
  close: () => Promise<void>;
}> {
  const proxy = await startGuardProxy(onRefuse, local);
  let browser: Browser;
  try {
    browser = await launchOutwardBrowser({
      proxy: { server: proxy.server, bypass: "<-loopback>" },
      args: [
        "--disable-quic",
        "--force-webrtc-ip-handling-policy=disable_non_proxied_udp",
        "--webrtc-ip-handling-policy=disable_non_proxied_udp",
      ],
    });
  } catch (e) {
    await proxy.close();
    throw e;
  }
  return {
    browser,
    proxy,
    close: async () => {
      await browser.close().catch(() => {});
      await proxy.close();
    },
  };
}

const hash = (s: string) =>
  crypto.createHash("sha1").update(s).digest("hex").slice(0, 12);

/** The largest font, stylesheet and downloaded file a capture keeps; anything bigger is left out. */
const MAX_FONT = 8_000_000;
const MAX_CSS = 3_000_000;
const MAX_FILE = 12_000_000;

/** A request the capture refused: the browser never sent it, or what came back was dropped. */
export interface Refused {
  url: string;
  reason: string;
}

/**
 * A browsing context that records fonts and stylesheets as they load, and lets the browser reach
 * the public web only. The browser comes from `launchGuardedBrowser`, whose proxy checks every
 * connection (redirect hops and DNS answers included). On top, every request a page makes passes
 * `guard` here: anything but http(s) (`file:` above all) is aborted before the browser acts on
 * it, and a refusal is recorded with a sentence (`refused`) for the progress and the error.
 */
export class Session {
  ctx!: BrowserContext;
  fonts = new Map<string, CapturedFont>();
  cssTexts = new Map<string, string>();
  pending: Promise<unknown>[] = [];
  refused: Refused[] = [];
  /** Who the browser says it is (identity.ts); the server's own fetches for this capture say the same. */
  identity!: Identity;
  private guard: ReturnType<typeof addressGuard>;
  /** Pages this capture opened itself; anything else (window.open, target=_blank) is closed. */
  private own = new WeakSet<Page>();

  /** `local`: the capture's own start and guideline addresses (for the test switch in address.ts). */
  constructor(
    private browser: Browser,
    private runDir: string,
    readonly local: string[] = [],
  ) {
    this.guard = addressGuard(local);
  }

  async init() {
    this.identity = await identityOf(this.browser);
    this.ctx = await this.browser.newContext({
      viewport: { width: 1440, height: 900 },
      deviceScaleFactor: 1,
      // An ordinary Chrome of the version that was launched, on the platform it runs on.
      ...contextIdentity(this.identity),
      // A site whose certificate does not hold is not read: what it serves may not be the site.
      ignoreHTTPSErrors: false,
      acceptDownloads: false,
      // Requests from a service worker would not pass the filter below.
      serviceWorkers: "block",
    });
    fs.mkdirSync(path.join(this.runDir, "fonts"), { recursive: true });
    await this.ctx.route("**/*", async (route) => {
      const url = route.request().url();
      if (/^(data|blob):/i.test(url)) return route.continue().catch(() => {});
      const verdict = await this.guard(url);
      if (verdict.public) return route.continue().catch(() => {});
      this.refuse(url, verdict.reason);
      return route.abort("blockedbyclient").catch(() => {});
    });
    // A capture needs no live connections; a WebSocket would not pass the filter.
    await this.ctx.routeWebSocket(/.*/, (ws) => ws.close().catch(() => {}));
    // The event fires before newPage() returns, so a page is judged a moment later.
    this.ctx.on("page", (page) => {
      setTimeout(() => {
        if (!this.own.has(page)) void page.close().catch(() => {});
      }, 500);
    });
    this.ctx.on("response", (res) => {
      const type = res.request().resourceType();
      const url = res.url();
      if (type === "font" && !this.fonts.has(url) && res.ok()) {
        const p = this.bodyOf(res, MAX_FONT)
          .then((buf) => {
            if (!buf) return;
            const ext = (
              url.match(/\.(woff2?|ttf|otf)(\?|$)/i)?.[1] || sniffFont(buf)
            ).toLowerCase();
            const file = `fonts/${hash(url)}.${ext}`;
            fs.writeFileSync(path.join(this.runDir, file), buf);
            this.fonts.set(url, { url, file });
          })
          .catch(() => {});
        this.pending.push(p);
      } else if (type === "stylesheet" && res.ok() && !this.cssTexts.has(url)) {
        const p = this.bodyOf(res, MAX_CSS)
          .then((buf) => buf && this.cssTexts.set(url, buf.toString("utf8")))
          .catch(() => {});
        this.pending.push(p);
      }
    });
  }

  /** A new page of this capture: dialogs dismissed, its own popups closed. */
  async newPage(): Promise<Page> {
    const page = await this.ctx.newPage();
    this.own.add(page);
    await dressPage(page, this.identity);
    page.on("dialog", (d) => void d.dismiss().catch(() => {}));
    return page;
  }

  /** Why the browser could not open an address, if the guard or the proxy turned it (or its host) away. */
  refusalOf(url: string): string | undefined {
    let host = "";
    try {
      host = new URL(url).host;
    } catch {
      return undefined;
    }
    return this.refused.find(
      (r) => r.url === url || r.url.includes(`//${host}`),
    )?.reason;
  }

  /** Whether an address may be opened, with the sentence that says why not. */
  check(url: string) {
    return this.guard(url);
  }

  refuse(url: string, reason: string) {
    if (this.refused.length < 200 && !this.refused.some((r) => r.url === url))
      this.refused.push({ url, reason });
  }

  /** The body once it is complete, if it is no bigger than `max` (the size is known before it is copied out of the browser). */
  private async bodyOf(res: Response, max: number): Promise<Buffer | null> {
    const length = Number(res.headers()["content-length"]);
    if (Number.isFinite(length) && length > max) return null;
    const sizes = await res
      .request()
      .sizes()
      .catch(() => null);
    if (!sizes || sizes.responseBodySize > max) return null;
    const buf = await res.body();
    return buf.length > max ? null : buf;
  }

  async settle() {
    await Promise.allSettled(this.pending);
  }

  async close() {
    await this.ctx.close().catch(() => {});
  }
}

/** The picture format a file really is, from its first bytes; "" when it is none of the usual ones. */
export function sniffImage(buf: Buffer): string {
  const head = buf.subarray(0, 16);
  if (head[0] === 0x89 && head.toString("latin1", 1, 4) === "PNG") return "png";
  if (head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return "jpg";
  if (head.toString("latin1", 0, 3) === "GIF") return "gif";
  if (head.toString("latin1", 0, 4) === "RIFF" && head.toString("latin1", 8, 12) === "WEBP") return "webp";
  if (head.toString("latin1", 4, 8) === "ftyp" && /avi[fs]/.test(head.toString("latin1", 8, 12))) return "avif";
  if (head[0] === 0 && head[1] === 0 && head[2] === 1 && head[3] === 0) return "ico";
  if (/^\s*(<\?xml|<svg|<!--)/i.test(buf.subarray(0, 200).toString("utf8")) && buf.subarray(0, 4000).toString("utf8").includes("<svg")) return "svg";
  return "";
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
  const patterns = [
    /^accept all$/i,
    /^accept( all)? cookies$/i,
    /^accept$/i,
    /^alle akzeptieren$/i,
    /^akzeptieren$/i,
    /^allow all$/i,
    /^i agree$/i,
    /^agree$/i,
    /^got it$/i,
    /^ok$/i,
    /^reject all$/i,
    /^alle ablehnen$/i,
  ];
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
      const el = sel
        ? (document.querySelector(sel) as HTMLElement | null)
        : null;
      const target =
        el || document.scrollingElement || document.documentElement;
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
async function findInnerScroller(
  page: Page,
): Promise<{ selector: string; height: number } | null> {
  return page
    .evaluate(() => {
      const de = document.documentElement;
      if (de.scrollHeight > window.innerHeight + 50) return null;
      let best: HTMLElement | null = null;
      let bestH = 0;
      for (const el of Array.from(
        document.querySelectorAll<HTMLElement>("body *"),
      )) {
        const cs = getComputedStyle(el);
        if (!/(auto|scroll)/.test(cs.overflowY)) continue;
        if (
          el.scrollHeight > el.clientHeight + 50 &&
          el.clientWidth > window.innerWidth * 0.4 &&
          el.scrollHeight > bestH
        ) {
          best = el;
          bestH = el.scrollHeight;
        }
      }
      if (!best) return null;
      best.setAttribute("data-bo-scroller", "1");
      return {
        selector: "[data-bo-scroller='1']",
        height: bestH + (window.innerHeight - best.clientHeight),
      };
    })
    .catch(() => null);
}

async function extractPage(page: Page) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const data = (await page.evaluate(EXTRACT_SRC())) as any as ExtractResult;
  return { ...data, ...cleanMotion(data) };
}

// ---- motion: what plays, and when ----

/** The watcher's handle inside a page (motion-watch.js). */
type Watch = { __boMotion?: { phase: (p: string) => void; read: () => unknown } };

/** Tells the watcher what the capture is doing to the page, so it can say what set a motion off. */
async function setPhase(page: Page, phase: MotionPhase | "idle") {
  await page.evaluate((p) => (window as unknown as Watch).__boMotion?.phase(p), phase).catch(() => {});
}

const MOTION_ELEMENTS = ["button", "link", "card", "media", "section", "other"] as const;
const MOTION_PHASES = ["load", "scroll", "hover"] as const;
export type MotionElement = (typeof MOTION_ELEMENTS)[number];
export type MotionPhase = (typeof MOTION_PHASES)[number];

const plainName = (v: unknown) => (typeof v === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(v) ? v : "");
/** A timing function as the browser writes it (a keyword, cubic-bezier(), steps(), linear()), or "". */
const plainEasing = (v: unknown) => (typeof v === "string" && /^[a-z-]{1,24}(\([-\d\s.,%a-z]{0,60}\))?$/.test(v) ? v : "");
const ms = (v: unknown, max: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(0, Math.round(v))) : 0);

/** The watcher's list as it came out of the page, kept only where every field is what it should be. */
export function cleanPlayed(value: unknown): PlayedMotion[] {
  if (!Array.isArray(value)) return [];
  const out: PlayedMotion[] = [];
  for (const v of value.slice(0, 400)) {
    if (!v || typeof v !== "object") continue;
    const type = v.type === "animation" ? "animation" : v.type === "transition" ? "transition" : null;
    const element = MOTION_ELEMENTS.find((e) => e === v.element);
    const phase = MOTION_PHASES.find((p) => p === v.phase);
    const duration = ms(v.duration, 600_000);
    if (!type || !element || !phase || !duration) continue;
    out.push({ type, name: plainName(v.name), duration, delay: ms(v.delay, 600_000), easing: plainEasing(v.easing), iterations: typeof v.iterations === "number" && v.iterations > 0 ? v.iterations : -1, element, phase, target: ms(v.target, 1_000_000) });
  }
  return out;
}

/**
 * The motion fields extract.js added, checked here rather than trusted: the script runs inside a
 * stranger's page, which can put anything where the watcher's list should be.
 */
function cleanMotion(data: Partial<ExtractResult>): Pick<ExtractResult, "played" | "declaredAnimations" | "reveals" | "libraries" | "reducedMotion"> {
  const declaredAnimations: DeclaredAnimation[] = [];
  for (const a of Array.isArray(data.declaredAnimations) ? data.declaredAnimations.slice(0, 60) : []) {
    if (!a || typeof a !== "object" || !ms(a.duration, 600_000)) continue;
    declaredAnimations.push({ name: plainName(a.name), duration: ms(a.duration, 600_000), delay: ms(a.delay, 600_000), easing: plainEasing(a.easing), iterations: typeof a.iterations === "number" && a.iterations > 0 ? a.iterations : -1, count: ms(a.count, 9000) });
  }
  const reveals: NonNullable<ExtractResult["reveals"]> = {};
  for (const [k, v] of Object.entries(data.reveals && typeof data.reveals === "object" ? data.reveals : {}).slice(0, 40)) {
    if (!/^\d{1,6}$/.test(k) || !v || typeof v !== "object" || !ms(v.count, 9000)) continue;
    const easings: Record<string, number> = {};
    for (const [e, n] of Object.entries(v.easings && typeof v.easings === "object" ? v.easings : {}).slice(0, 8)) if (plainEasing(e) && ms(n, 9000)) easings[e] = ms(n, 9000);
    reveals[k] = { count: ms(v.count, 9000), easings };
  }
  return {
    played: cleanPlayed(data.played),
    declaredAnimations,
    reveals,
    libraries: MOTION_LIBRARIES.filter((l) => Array.isArray(data.libraries) && data.libraries.includes(l)),
    reducedMotion: data.reducedMotion === true,
  };
}

/** How long hovering may take, whatever the page does. */
const HOVER_LIMIT = 3000;
/** Hovering is skipped when less than this is left of the page's time. */
const HOVER_NEEDS = 8000;

/**
 * Rests the pointer on a few things a visitor would point at (up to 3 buttons, 3 navigation links
 * and 2 cards) so the watcher sees the transitions a hover sets off. The pointer only moves: no
 * click, no key. It runs after the measuring and the screenshots, so a hover state colours neither.
 */
async function probeHover(page: Page): Promise<void> {
  let stop = false;
  const probe = async () => {
    const list = await page.evaluateHandle(() => {
      const seen = (el: Element) => {
        const r = el.getBoundingClientRect();
        return r.width >= 8 && r.height >= 8 && r.width * r.height < 900_000 && (el as HTMLElement).checkVisibility({ checkOpacity: true, checkVisibilityCSS: true });
      };
      const painted = (el: Element) => {
        const cs = getComputedStyle(el);
        const bg = cs.backgroundColor;
        return (!!bg && bg !== "transparent" && !/,\s*0\)$|\/\s*0\)$/.test(bg)) || (parseFloat(cs.borderTopWidth) > 0 && cs.borderTopStyle !== "none");
      };
      const pick = (selector: string, n: number, keep: (el: Element) => boolean, taken: Element[]) => {
        const out: Element[] = [];
        for (const el of Array.from(document.querySelectorAll(selector)).slice(0, 400)) {
          if (out.length >= n) break;
          if (taken.includes(el) || !seen(el) || !keep(el)) continue;
          out.push(el);
        }
        return out;
      };
      const buttons = pick("button,[role=button],input[type=submit],a", 3, (el) => el.tagName !== "A" || painted(el), []);
      const links = pick("nav a,header a", 3, (el) => !painted(el), buttons);
      const cards = pick("article,[class*=card i],[class*=tile i]", 2, () => true, [...buttons, ...links]);
      return [...buttons, ...links, ...cards];
    });
    const targets = [...(await list.getProperties()).values()].flatMap((h) => h.asElement() ?? []).slice(0, 8);
    for (const target of targets) {
      if (stop) break;
      const at = await target.evaluate(async (el) => {
        const watch = (window as unknown as Watch).__boMotion;
        const inView = (r: DOMRect) => r.top >= 0 && r.left >= 0 && r.bottom <= window.innerHeight && r.right <= window.innerWidth;
        let r = el.getBoundingClientRect();
        if (!inView(r)) {
          // Bringing it into view is the capture's doing, not a visitor's scroll: nothing is noted meanwhile.
          watch?.phase("idle");
          el.scrollIntoView({ block: "center", behavior: "instant" });
          await new Promise((done) => setTimeout(done, 80));
          r = el.getBoundingClientRect();
        }
        watch?.phase("hover");
        return inView(r) ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null;
      });
      if (!at || stop) continue;
      await page.mouse.move(at.x, at.y);
      await page.waitForTimeout(120);
      await page.mouse.move(0, 0);
      await page.waitForTimeout(40);
    }
  };
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([probe().catch(() => {}), new Promise<void>((done) => (timer = setTimeout(done, HOVER_LIMIT)))]);
  clearTimeout(timer);
  stop = true;
}

/** The watcher's list once more, after hovering; `null` when the page no longer answers in time. */
async function readPlayed(page: Page): Promise<PlayedMotion[] | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const read = page
    .evaluate(() => (window as unknown as Watch).__boMotion?.read() ?? null)
    .then((v) => (Array.isArray(v) ? cleanPlayed(v) : null))
    .catch(() => null);
  const got = await Promise.race([read, new Promise<null>((done) => (timer = setTimeout(() => done(null), 2000)))]);
  clearTimeout(timer);
  return got;
}

/** The longest one page may take, from opening to the last screenshot. */
export const PAGE_DEADLINE = 75_000;

/** Runs `work`, and closes the page (which ends whatever hangs on it) once `ms` have passed. */
async function within<T>(
  page: Page,
  ms: number,
  what: string,
  work: () => Promise<T>,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      void page.close().catch(() => {});
      reject(
        new Error(`${what} took longer than ${Math.round(ms / 1000)} seconds`),
      );
    }, ms);
  });
  try {
    return await Promise.race([work(), late]);
  } finally {
    clearTimeout(timer);
  }
}

export async function capturePage(
  session: Session,
  url: string,
  kind: "site" | "guideline",
  runDir: string,
  index: number,
  /** Whether to rest the pointer on buttons, links and cards to see their hover transitions (a few seconds more). */
  hover = false,
): Promise<RawPage> {
  const verdict = await session.check(url);
  if (!verdict.public) throw new Error(verdict.reason);
  const page = await session.newPage();
  await page.addInitScript(MOTION_WATCH);
  const started = Date.now();
  const base = `${kind}-${index}`;
  const viewport = `shots/${base}-view.jpg`;
  const screenshot = `shots/${base}-full.jpg`;
  const drop = () => {
    for (const f of [viewport, screenshot])
      fs.rmSync(path.join(runDir, f), { force: true });
  };
  try {
    return await within(
      page,
      PAGE_DEADLINE,
      `Reading ${new URL(url).pathname}`,
      async () => {
        const res = await page
          .goto(url, { waitUntil: "domcontentloaded", timeout: 30000 })
          .catch((e) => {
            throw new Error(session.refusalOf(url) ?? (e as Error).message);
          });
        if (res && res.headers()["x-capture-refused"])
          throw new Error(
            `it led on to an address the capture does not open (${res.headers()["x-capture-refused"]})`,
          );
        if (res && res.status() >= 400)
          throw new Error(
            res.status() === 401 || res.status() === 403 || res.status() === 429
              ? `the site refused the browser (HTTP ${res.status()}); it may keep automated visitors out. Try again later, or add the site's pages as PDFs or text instead`
              : `the site answered with HTTP ${res.status()}`,
          );
        await page.waitForLoadState("load", { timeout: 12000 }).catch(() => {});
        await page
          .waitForLoadState("networkidle", { timeout: 4000 })
          .catch(() => {});
        await dismissOverlays(page);
        const inner = await findInnerScroller(page);
        await setPhase(page, "scroll");
        await autoScroll(page, inner?.selector ?? null);
        await setPhase(page, "idle");
        await Promise.race([
          page.evaluate(() => document.fonts.ready).catch(() => {}),
          page.waitForTimeout(5000),
        ]);
        fs.mkdirSync(path.join(runDir, "shots"), { recursive: true });
        await page.screenshot({
          path: path.join(runDir, viewport),
          type: "jpeg",
          quality: 72,
          timeout: 15000,
        });

        const data = await extractPage(page);

        // Full-page screenshot. Inner-scroller apps get a taller viewport instead. A page too big
        // for Chromium to picture whole keeps its first screen as the full shot.
        try {
          await fullShot();
        } catch {
          fs.copyFileSync(
            path.join(runDir, viewport),
            path.join(runDir, screenshot),
          );
        }
        // Last, with everything measured and pictured: what a hover sets off, when there is time for it.
        if (hover && PAGE_DEADLINE - (Date.now() - started) >= HOVER_NEEDS) {
          await probeHover(page);
          const played = await readPlayed(page);
          if (played) data.played = played;
        }
        return { ...data, kind, screenshot, thumb: viewport, viewport };

        async function fullShot() {
          if (inner) {
            await page.setViewportSize({
              width: 1440,
              height: Math.min(inner.height, 9000),
            });
            await page.waitForTimeout(350);
            await page.screenshot({
              path: path.join(runDir, screenshot),
              type: "jpeg",
              quality: 65,
              timeout: 20000,
            });
          } else {
            const h = await page
              .evaluate(() => document.documentElement.scrollHeight)
              .catch(() => 900);
            await page.screenshot({
              path: path.join(runDir, screenshot),
              type: "jpeg",
              quality: 65,
              timeout: 20000,
              fullPage: h <= 9000,
              clip:
                h > 9000
                  ? { x: 0, y: 0, width: 1440, height: 9000 }
                  : undefined,
            });
          }
        }
      },
    );
  } catch (e) {
    drop();
    throw e;
  } finally {
    await page.close().catch(() => {});
  }
}

/**
 * One file a page names, fetched by the server (`guardedGet`: public addresses only, every
 * redirect hop checked, capped and timed). Not through the browser: Chromium turns some pictures
 * (an .ico served as image/x-icon) into downloads, which a capture's browser does not take.
 */
async function browserGet(session: Session, url: string): Promise<{ buf: Buffer; type: string } | null> {
  if (!/^https?:/i.test(url)) {
    session.refuse(url, "Only web addresses (http or https) are opened.");
    return null;
  }
  return guardedGet(url, { max: MAX_FILE, local: session.local, identity: session.identity, onRefuse: (u, reason) => session.refuse(u, reason) });
}

/** Download a binary into the run folder. */
export async function download(
  session: Session,
  url: string,
  runDir: string,
  dir: string,
): Promise<string | null> {
  const got = await browserGet(session, url);
  if (!got || got.buf.length > MAX_FILE || got.buf.length < 40) return null;
  const ct = got.type;
  // Only pictures are kept: a page that names a text file, a script or a page as its icon gets nothing.
  if (
    !/^image\//i.test(ct) &&
    !(
      /octet-stream|^$/i.test(ct) &&
      /\.(png|jpe?g|webp|avif|gif|svg|ico)(\?|$)/i.test(url)
    )
  )
    return null;
  // What the bytes are wins over the address: image CDNs send WebP or AVIF under a .png name.
  let ext =
    sniffImage(got.buf) ||
    (
      url.split("?")[0].match(/\.(png|jpe?g|webp|avif|gif|svg|ico)$/i)?.[1] || ""
    ).toLowerCase();
  if (!ext)
    ext = ct.includes("svg")
      ? "svg"
      : ct.includes("png")
        ? "png"
        : ct.includes("webp")
          ? "webp"
          : ct.includes("avif")
            ? "avif"
            : ct.includes("icon")
              ? "ico"
              : ct.includes("gif")
                ? "gif"
                : "jpg";
  if (ext === "jpeg") ext = "jpg";
  fs.mkdirSync(path.join(runDir, dir), { recursive: true });
  const file = `${dir}/${hash(url)}.${ext}`;
  fs.writeFileSync(path.join(runDir, file), got.buf);
  return file;
}

export async function fetchText(
  session: Session,
  url: string,
): Promise<string | null> {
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
/** One transition or animation the watcher saw start. */
export interface PlayedMotion {
  type: "transition" | "animation";
  /** The transitioned property or the animation's name; "" when it is not a plain name. */
  name: string;
  duration: number;
  delay: number;
  easing: string;
  /** -1 for an animation that loops for ever. */
  iterations: number;
  element: MotionElement;
  phase: MotionPhase;
  /** A number per element, so that two properties of one button count as one button. */
  target: number;
}
export interface DeclaredAnimation {
  name: string;
  duration: number;
  delay: number;
  easing: string;
  iterations: number;
  count: number;
}
export interface ExtractResult {
  url: string;
  title: string;
  docW: number;
  docH: number;
  canvas: string;
  colors: Record<string, ColorStat>;
  textStyles: RawTextStyle[];
  fontsUsed: Record<
    string,
    {
      chars: number;
      weights: Record<string, number>;
      loaded: boolean;
      stack: string;
    }
  >;
  fontFaces: {
    family: string;
    src: string;
    weight: string;
    style: string;
    base: string;
  }[];
  loadedFonts: string[];
  copy: {
    headlines: { text: string; size: number; y: number }[];
    buttons: string[];
    body: string[];
  };
  buttons: RawButton[];
  cards: RawCard[];
  radii: Record<string, { count: number; where: Record<string, number> }>;
  shadows: Record<string, number>;
  spacing: Record<string, number>;
  /** Transitions declared on visible elements, by milliseconds; `delays` (ms -> count) since the motion watcher. */
  durations: Record<string, { count: number; props: Record<string, number>; delays?: Record<string, number> }>;
  easings: Record<string, number>;
  animations: {
    name: string;
    duration: number;
    easing: string;
    iterations: number;
  }[];
  keyframes: string[];
  // The five below are missing in captures stored before the motion watcher; read them as `?? []`.
  /** What the watcher saw playing, each with what set it off. */
  played?: PlayedMotion[];
  /** CSS animations elements name, visible or not, grouped; `iterations` -1 means it loops for ever. */
  declaredAnimations?: DeclaredAnimation[];
  /** Elements waiting at opacity 0 with a transition on opacity or movement, by milliseconds. */
  reveals?: Record<string, { count: number; easings: Record<string, number> }>;
  /** Animation libraries found, from `MOTION_LIBRARIES`. */
  libraries?: string[];
  /** Whether a stylesheet has a `prefers-reduced-motion` rule. */
  reducedMotion?: boolean;
  cssVars: { name: string; value: string }[];
  logos: {
    score: number;
    svg?: string;
    src?: string;
    w: number;
    h: number;
    nw?: number;
    nh?: number;
    alt?: string;
    bg: string;
  }[];
  favicons: { href: string; sizes: string; type: string; rel: string }[];
  images: {
    src: string;
    alt: string;
    w: number;
    h: number;
    area: number;
    y: number;
    nw: number;
    nh: number;
    css?: boolean;
  }[];
  links: { href: string; text: string; nav: boolean }[];
  headings: string[];
  text: string;
  meta: {
    description: string | null;
    ogImage: string | null;
    themeColor: string | null;
    siteName: string | null;
  };
}
