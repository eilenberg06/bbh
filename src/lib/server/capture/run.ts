// Orchestrates one brand capture: crawl -> measure -> read guidelines -> the model -> brand.json
import fs from "fs";
import path from "path";
import type { Brand, Entry, RunEvent, RunInput, ImageValue, LogoValue, VoiceTrait, SignatureMove, ImageryValue, Conflict, ColorValue, FontFamilyValue, TextStyleValue, Evidence } from "./types";
import { launchGuardedBrowser, Session, capturePage, download, fetchText, PAGE_DEADLINE, type RawPage } from "./crawl/crawl";
import { CUT_OFF, CUT_OFF_ADVICE, CUT_OFF_REASON, readStart } from "./start.ts";
import {
  aggregateColors,
  colorEntries,
  familySummary,
  mapFontFiles,
  unifyFamilies,
  familyEntries,
  textStyleEntries,
  scaleEntry,
  shapeEntries,
  motionEntries,
  motionFacts,
  buttonEntries,
  cardEntry,
  copyEntries,
  nid,
  shortUrl,
} from "./analyze/observed";
import { parseDeclared, type Declared } from "./analyze/declared";
import { mergeColors, mergeFamilies, mergeStyles, mergeMotion, pct } from "./analyze/merge";
import { analyseBrand, readGuidelines, claudeAvailable, MODEL, type Analysis } from "./analyze/claude";
import { NOTE_FAILED, NOTE_NO_KEY } from "#lib/brand-json.ts";
import { emit, runDir } from "./runs";
import { isPublicAddress } from "./address.ts";
import { takeTurn } from "./queue.ts";
import { acquireBrowser, browserLoad } from "../browsers.ts";
import { currentBrand } from "../brands/context.ts";
import { checkedSvg } from "../logo.ts";
import { isChromatic, parseColor, plural, hexDelta, toOklch, fromKey, deltaE, type RGBA } from "./color";
import { brandName, logoLabel, logoText, taglineOf } from "../intake/website/name.ts";
import { PAGE_TEXT, SITE_FILE, socialHandles, type SiteFacts } from "../intake/website/site.ts";

const MAX_SITE_PAGES = 5;
/** The longest a whole capture may take; then it stops with a sentence that says so. */
export const DEADLINE = 4 * 60_000;
const MAX_GUIDE_PAGES = 10;

export async function runBrand(id: string, input: RunInput) {
  const t0 = Date.now();
  const dir = runDir(id);
  const send = (ev: DistributiveOmit<RunEvent, "t">) => emit(id, { ...ev, t: Date.now() - t0 } as RunEvent);
  const step = (sid: string, label: string, status: "active" | "done" | "skipped" = "active") => send({ type: "step", id: sid, label, status });
  const find = (s: string, text: string, extra: Partial<Extract<RunEvent, { type: "finding" }>> = {}) => send({ type: "finding", step: s, text, ...extra });
  const host = shortUrl(input.url);

  // The start and guideline addresses are checked before anything opens: a capture reads the
  // public web only, never this machine or its network (every later request is checked by Session).
  const own = [input.url, input.guidelineUrl].filter(Boolean) as string[];
  for (const address of own) {
    const verdict = await isPublicAddress(address, own);
    if (!verdict.public) {
      send({ type: "error", message: address === input.url ? verdict.reason : `The guideline address: ${verdict.reason}` });
      return;
    }
  }

  // A turn among the captures of this server (two at a time, one per brand).
  let waited = false;
  const release = await takeTurn(currentBrand().brand.id, (ahead) => {
    waited = true;
    step("queue", ahead ? `Waiting for other captures to finish (${ahead} ahead)` : "Waiting for another capture to finish");
  });
  // And a browser among all of this server's (captures, profiles and films share two).
  const load = browserLoad("capture");
  if (load.running >= 2 || load.waiting) {
    waited = true;
    step("queue", "Waiting for a browser: other websites are being read right now");
  }
  let freeBrowser: () => void;
  try {
    freeBrowser = await acquireBrowser("capture");
  } catch (e) {
    release();
    throw e;
  }
  const releaseAll = () => {
    freeBrowser();
    release();
  };
  if (waited) step("queue", "Our turn", "done");

  let guarded: Awaited<ReturnType<typeof launchGuardedBrowser>>;
  // Refusals by the proxy land in the session's list once it exists.
  const early: { url: string; reason: string }[] = [];
  let sink: (url: string, reason: string) => void = (url, reason) => void early.push({ url, reason });
  try {
    guarded = await launchGuardedBrowser((url, reason) => sink(url, reason), own);
  } catch (e) {
    releaseAll();
    send({ type: "error", message: errMsg(e) });
    return;
  }
  const browser = guarded.browser;
  const session = new Session(browser, dir, own);
  for (const r of early) session.refuse(r.url, r.reason);
  sink = (url, reason) => session.refuse(url, reason);
  // The whole capture ends within DEADLINE: closing the browser ends whatever still waits on it.
  let expired = false;
  const deadline = setTimeout(() => {
    expired = true;
    void browser.close().catch(() => {});
  }, DEADLINE);
  const pageEvent = (p: RawPage) => send({ type: "page", url: p.url, title: p.title, kind: p.kind, thumb: p.thumb });
  // What could not be opened, kept for the website reader's notes (site.json).
  const skipped: string[] = [];

  try {
    await session.init();
    // 1. Homepage
    step("open", `Opening ${host}`);
    // A start address that cuts the connection is tried once more, then under its other name
    // (www or bare); each try needs room for a whole page before the capture's own limit.
    const start = await readStart(input.url, (u) => capturePage(session, u, "site", dir, 0, true), {
      mayRetry: () => !expired && DEADLINE - (Date.now() - t0) > PAGE_DEADLINE + 30_000,
    }).catch((e) => {
      throw new Error(`${cap(host)} could not be read: ${plainError(e)}.`);
    });
    const home = start.page;
    if (start.insteadOf) find("open", `${cap(host)} closed the connection, so ${shortUrl(start.url)} was read instead`);
    pageEvent(home);
    find("open", `Rendered “${clip(home.title, 60)}”, ${home.docH.toLocaleString("en")}px tall`);
    step("open", `Opened ${host}`, "done");

    // 2. Pick internal pages + start guideline crawl in parallel
    step("explore", "Choosing which pages to read");
    // The guideline page is read as guidelines, not as one of the site's pages too.
    const picks = pickSitePages(home, start.url).filter((u) => !input.guidelineUrl || norm(u) !== norm(input.guidelineUrl));
    find("explore", picks.length ? `Picked ${plural(picks.length, "page")}: ${picks.map((u) => new URL(u).pathname).join(", ")}` : "No internal pages found, working from the homepage");
    step("explore", `Reading ${plural(picks.length + 1, "page")}`, "done");

    const guidePromise = input.guidelineUrl ? crawlGuidelines(input.guidelineUrl) : Promise.resolve([] as RawPage[]);

    step("pages", `Reading ${plural(picks.length, "page")} on ${host}`);
    const sitePages: RawPage[] = [home];
    await pool(picks, 3, async (u, i) => {
      try {
        // Hovering is tried on the homepage and the first two inner pages: enough to see the site's habit.
        const p = await capturePage(session, u, "site", dir, i + 1, i < 2);
        // A link that redirects off the site (an app store, a login portal) is not the brand's page.
        if (new URL(p.url).host.replace(/^www\./, "") !== new URL(home.url).host.replace(/^www\./, "")) {
          for (const f of [p.screenshot, p.viewport]) fs.rmSync(path.join(dir, f), { force: true });
          find("pages", `Left out ${new URL(u).pathname}: it leads off the site, to ${new URL(p.url).host}`);
          return;
        }
        sitePages.push(p);
        pageEvent(p);
        find("pages", `Read ${new URL(p.url).pathname}: ${p.textStyles.length} text styles, ${Object.keys(p.colors).length} colour values`);
      } catch (e) {
        find("pages", `Skipped ${new URL(u).pathname} (${(e as Error).message.split("\n")[0].slice(0, 60)})`);
        skipped.push(`${new URL(u).pathname} on the site (${errMsg(e)})`);
      }
    });
    sitePages.sort((a, b) => (a === home ? -1 : b === home ? 1 : 0));
    step("pages", `Read ${plural(sitePages.length, "page")} on ${host}`, "done");
    if (session.refused.length)
      find("pages", `Kept the browser off ${plural(session.refused.length, "address")} outside the public web (${clip(session.refused[0].url, 60)}: ${session.refused[0].reason})`);

    // 3. Colours
    step("colour", "Measuring colour by screen area");
    const { clusters, rawCount } = aggregateColors(sitePages);
    let colors = colorEntries(clusters);
    find("colour", `${rawCount} distinct colour values, merged into ${colors.length}`, { swatches: colors.slice(0, 10).map((c) => c.value.hex) });
    const fam = familySummary(colors);
    if (fam) find("colour", cap(fam), { swatches: colors.filter((c) => isChromatic(parseColor(c.value.hex)!)).map((c) => c.value.hex).slice(0, 8) });
    const bg = colors.find((c) => c.role === "background");
    const tx = colors.find((c) => c.role === "text");
    const pr = colors.find((c) => c.role === "primary");
    if (bg) find("colour", `Canvas ${bg.value.hex} covers ${pct(bg.value.share)}${tx ? `, text is ${tx.value.hex}` : ""}${pr ? `, actions in ${pr.value.hex}` : ""}`, { swatches: [bg, tx, pr].filter(Boolean).map((c) => c!.value.hex) });
    step("colour", "Colour measured", "done");

    // 4. Type
    step("type", "Identifying typefaces");
    await session.settle();
    const fontFiles = mapFontFiles(sitePages, session.cssTexts, session.fonts, dir);
    unifyFamilies(sitePages, fontFiles);
    let families = familyEntries(sitePages, fontFiles);
    const fontUrl = (f: Entry<FontFamilyValue>) => (f.value.files[0] ? `/capture/api/${id}/files/${f.value.files[0].file}` : undefined);
    find("type", `Found ${plural(families.length, "typeface")}: ${families.map((f) => f.value.family).join(", ")}`);
    for (const f of families) find("type", `${f.value.family} · ${f.value.usage} · weights ${f.value.weights.join(", ")}`, { font: { family: f.value.family, css: fontUrl(f) } });
    let styles = textStyleEntries(sitePages, families);
    const h1 = styles.find((s) => s.role === "Heading 1");
    const body = styles.find((s) => s.role === "Body");
    if (h1 && body) find("type", `Headlines ${h1.value.family} ${h1.value.size}px/${h1.value.weight}${h1.value.letterSpacing ? ` at ${h1.value.letterSpacing}em` : ""}, body ${body.value.family} ${body.value.size}px`);
    const scale = scaleEntry(styles, sitePages);
    if (scale) find("type", `Scale of ${scale.value.sizes.length} sizes from ${scale.value.sizes[0]} to ${scale.value.sizes.at(-1)}px, ratio ≈ ${scale.value.ratio} (${scale.value.ratioName.toLowerCase()})`);
    step("type", "Type system captured", "done");

    // 5. Shape, space, motion
    step("shape", "Measuring shape, space and motion");
    const shape = shapeEntries(sitePages);
    let motion = motionEntries(sitePages);
    if (shape.radii.length) find("shape", `Corners: ${shape.radii.map((r) => (r.value.px >= 9999 ? "pill" : `${r.value.px}px`)).join(", ")}${shape.shadows.length ? ` · ${plural(shape.shadows.length, "shadow style")}` : ""}`);
    if (shape.baseUnit) find("shape", `Spacing sits on a ${shape.baseUnit}px grid (${shape.spacing.slice(0, 6).map((s) => s.value.px).join(", ")}…)`);
    if (motion.durations.length) find("shape", `Motion: ${motion.durations.map((d) => `${d.value.value} ${d.value.name}`).slice(0, 3).join(", ")}${motion.easings[0] ? ` · ${motion.easings[0].value.name}` : ""}`);
    const buttons = buttonEntries(sitePages, families);
    const card = cardEntry(sitePages);
    if (buttons[0]) {
      const b = buttons[0].value;
      const after = styles.findIndex((s) => s.role === "Link");
      const btnStyle: Entry<TextStyleValue> = { id: nid("type"), value: { family: b.family, cssFamily: b.cssFamily, size: Math.round(b.size), weight: b.weight, lineHeight: null, letterSpacing: b.letterSpacing, transform: b.transform, color: b.color, sample: b.text }, role: "Button", source: "observed", confidence: buttons[0].confidence, evidence: buttons[0].evidence };
      styles.splice(after >= 0 ? after : styles.length, 0, btnStyle);
    }
    if (buttons[0]) find("shape", `Primary button: ${buttons[0].value.background || "outline"}, ${buttons[0].value.radius >= 9999 ? "pill" : buttons[0].value.radius + "px corners"}, “${buttons[0].value.text}”`, { swatches: [buttons[0].value.background, buttons[0].value.color].filter(Boolean) as string[] });
    step("shape", "Shape, space and motion measured", "done");

    // 6. Assets
    step("assets", "Collecting logo, favicon and key imagery");
    const [observedLogo, favicon, images] = await Promise.all([grabObservedLogo(home), grabFavicon(home), grabImages(sitePages)]);
    if (observedLogo) find("assets", `Found the logo in the header (${observedLogo.value.svg ? "inline SVG" : "image"})`);
    if (favicon) find("assets", "Saved the favicon");
    if (images.length) find("assets", `Saved ${plural(images.length, "key image")}`, { image: `/capture/api/${id}/files/${images[0].value.file}` });
    step("assets", "Assets collected", "done");

    // 7. Guidelines
    let declared: Declared | null = null;
    let guidePages: RawPage[] = [];
    let guideFamilies: Entry<FontFamilyValue>[] = [];
    const conflicts: Conflict[] = [];
    let claudeDeclared: Promise<Declared> | null = null;
    if (input.guidelineUrl) {
      step("guide", `Reading the guidelines at ${shortUrl(input.guidelineUrl)}`);
      guidePages = await guidePromise;
      await session.settle();
      const gFiles = mapFontFiles(guidePages, session.cssTexts, session.fonts, dir);
      unifyFamilies(guidePages, gFiles);
      guideFamilies = familyEntries(guidePages, gFiles);
      declared = parseDeclared(guidePages, families.map((f) => f.value.family));
      if (claudeAvailable() && guidePages.length) {
        claudeDeclared = readGuidelines(guidePages.map((p) => ({ url: p.url, text: p.text })), declared).catch((e) => {
          find("guide", `The model couldn't read the guidelines (${errMsg(e)}); using the built-in parser`);
          return declared!;
        });
      }
      find("guide", `Read ${plural(guidePages.length, "guideline page")}: ${guidePages.map((p) => new URL(p.url).pathname).join(", ")}`);
    }

    // 8. The model's brand analysis (runs while we compare)
    const copy = copyEntries(sitePages);
    let analysisP: Promise<Analysis | null> = Promise.resolve(null);
    let analysisError: string | undefined;
    if (claudeAvailable()) {
      step("voice", "Asking the model to read tone of voice, imagery and signature moves");
      analysisP = analyseBrand({
        url: input.url,
        runDir: dir,
        screenshots: sitePages.slice(0, 4).map((p) => ({ file: p.viewport, page: p.url })),
        images: images.slice(0, 3).map((i) => ({ file: i.value.file, alt: i.value.alt })),
        copyByPage: sitePages.map((p) => ({
          page: p.url,
          headlines: dedupe(p.copy.headlines.map((h) => h.text)).slice(0, 12),
          buttons: dedupe(p.copy.buttons).slice(0, 8),
          body: dedupe(p.copy.body).slice(0, 8).map((b) => b.slice(0, 320)),
        })),
        tokenSummary: tokenSummary(colors, families, styles, buttons, shape.radii.map((r) => r.value.px), motion.durations.map((d) => d.value.value)),
      }).catch((e) => {
        analysisError = errMsg(e);
        find("voice", `The model's analysis failed (${errMsg(e)}); falling back to measured heuristics`);
        return null;
      });
    }

    let declaredStyles: Entry<TextStyleValue>[] = [];
    if (declared) {
      if (claudeDeclared) declared = await claudeDeclared;
      find("guide", `Guidelines declare ${plural(declared.colors.length, "colour")}, ${plural(declared.typefaces.length, "typeface")} and ${plural(declared.scale.length, "text style")}`, { swatches: declared.colors.map((c) => c.hex).slice(0, 12) });
      step("guide", "Guidelines read", "done");

      step("compare", "Comparing the guidelines with the live site");
      const mc = mergeColors(colors, declared);
      colors = mc.colors;
      const mf = mergeFamilies(families, declared, guideFamilies);
      families = mf.families;
      const ms = mergeStyles(styles, declared, families);
      styles = ms.styles;
      declaredStyles = ms.declaredStyles;
      motion = mergeMotion(motion, declared);
      conflicts.push(...mc.conflicts, ...mf.conflicts, ...ms.conflicts);
      const matched = colors.filter((c) => c.source === "both").length;
      find("compare", `${matched} of ${declared.colors.length} declared colours appear on the live site`, { swatches: colors.filter((c) => c.source === "both").map((c) => c.value.hex) });
      const fm = families.filter((f) => f.source === "both").length;
      find("compare", `${fm} of ${declared.typefaces.length} declared typefaces in use`);
      if (conflicts.length) find("compare", `${plural(conflicts.length, "open question")} for the brand team`);
      step("compare", "Compared", "done");
    }

    // Logo: prefer the guideline's own file
    const logos: Entry<LogoValue>[] = [];
    if (declared?.logos.length) {
      const pickL = [...declared.logos].sort((a, b) => logoRank(b.name) - logoRank(a.name));
      for (const l of pickL.slice(0, 2)) {
        const svg = await fetchText(session, l.url);
        if (svg && svg.includes("<svg") && safeSvg(svg)) {
          logos.push({ id: nid("logo"), value: { svg: safeSvg(svg)!, src: l.url, kind: /mark/i.test(l.name) && !/word/i.test(l.name) ? "mark" : "wordmark", onDark: /light|white|negative/i.test(l.name) }, role: /mark/i.test(l.name) && !/word/i.test(l.name) ? "logomark" : "primary logo", label: l.name, source: "declared", confidence: 0.95, evidence: [{ page: l.page, where: `download link “${l.name}”` }] });
        }
      }
    }
    if (observedLogo) {
      if (logos[0]) {
        logos[0].source = "both";
        logos[0].evidence.push(...observedLogo.evidence);
      } else logos.push(observedLogo);
    }

    // Final model result
    const voice: Entry<VoiceTrait>[] = [];
    let imagery: Entry<ImageryValue> | null = null;
    let moves: Entry<SignatureMove>[] = [];
    const analysis = await analysisP;
    const corpus = sitePages.map((p) => ({ url: p.url, norm: normText(p.text + "\n" + p.copy.headlines.map((h) => h.text).join("\n")) }));
    if (analysis) {
      let dropped = 0;
      for (const v of analysis.voice.slice(0, 5)) {
        const quotes = v.quotes
          .map((q) => {
            const n = normText(q.text);
            const hit = corpus.find((c) => c.url === q.page && c.norm.includes(n)) || corpus.find((c) => c.norm.includes(n));
            if (!hit || n.length < 4) {
              dropped++;
              return null;
            }
            return { text: q.text.trim(), page: hit.url };
          })
          .filter(Boolean) as { text: string; page: string }[];
        if (!quotes.length) continue;
        voice.push({ id: nid("voice"), value: { trait: v.trait, description: v.description, quotes }, role: "voice trait", source: "observed", confidence: 0.75, evidence: quotes.map((q) => ({ page: q.page, where: `quote: “${clip(q.text, 80)}”` })) });
      }
      find("voice", `Tone of voice: ${voice.map((v) => v.value.trait.toLowerCase()).join(", ")}${dropped ? ` (${dropped} unverifiable quote${dropped > 1 ? "s" : ""} discarded)` : ""}`);
      imagery = { id: nid("imagery"), value: analysis.imagery, role: "imagery style", source: "observed", confidence: 0.7, evidence: sitePages.slice(0, 4).map((p) => ({ page: p.url, where: "screenshot + key images" })) };
      find("voice", `Imagery: ${analysis.imagery.attributes.slice(0, 4).join(", ")}`);
      moves = analysis.signature_moves.slice(0, 5).map((m) => ({ id: nid("move"), value: m, role: "signature move", source: "observed", confidence: 0.7, evidence: sitePages.slice(0, 3).map((p) => ({ page: p.url, where: "screenshots and measured tokens" })) }));
      find("voice", `Signature moves: ${moves.map((m) => m.value.title).join(" · ")}`);
      step("voice", "Voice, imagery and signature moves described", "done");
    } else {
      if (!claudeAvailable()) step("voice", "Voice and imagery need a model key (GEMINI_API_KEY or ANTHROPIC_API_KEY), and none is set", "skipped");
      else step("voice", "The model's analysis is unavailable", "skipped");
      moves = heuristicMoves(colors, families, styles, buttons, shape.radii.map((r) => r.value.px), motion, sitePages);
      if (moves.length) find("voice", `Derived ${plural(moves.length, "signature move")} from the measurements`);
    }

    // The name: what the site states plainly (og:site_name, the logo's label, the part of the
    // titles that recurs) before the model's reading and before guessing from one title, which often
    // carries a tagline beside the name.
    const allPages = [...sitePages, ...guidePages];
    const named = brandName({
      siteName: home.meta.siteName,
      // The logo's alt text or label, then (only when nothing else names the brand) its live letters.
      logoLabels: logos.map((l) => l.value.alt || (l.value.svg ? logoLabel(l.value.svg) : undefined) || ""),
      logoTexts: logos.map((l) => (l.value.svg ? logoText(l.value.svg) : undefined) || ""),
      // Only the site's own titles: the guideline site's ("telli Brand Hub") is not how the site names itself.
      titles: [home.title, ...sitePages.filter((p) => p !== home).map((p) => p.title)],
      host: new URL(input.url).host,
      claude: analysis?.brand_name,
    });
    const name = cleanName(named.name);
    const tagline = taglineOf(home.title, name, copy.headlines.map((h) => h.value));
    // What makes this capture thinner than usual, said where the reader of the source sees it.
    if (sitePages.length < 3)
      skipped.push(`most of the site: only ${plural(sitePages.length, "page")} of ${host} could be read${picks.length ? "" : " (the homepage links to no other pages on its own host and language)"}, so colours, type and words rest on little`);
    if (analysisError) skipped.push(`the model's reading of voice, imagery and signature moves (${analysisError}); they were estimated from the measurements instead`);
    const site: SiteFacts = {
      name,
      nameFrom: named.from,
      ...(home.meta.siteName ? { siteName: home.meta.siteName } : {}),
      ...(home.meta.description?.trim() ? { description: home.meta.description.trim() } : {}),
      ...(tagline ? { tagline } : {}),
      ...(home.meta.themeColor ? { themeColor: home.meta.themeColor } : {}),
      handles: socialHandles(allPages.flatMap((p) => p.links.map((l) => l.href))),
      pages: allPages.map((p) => ({ url: p.url, title: p.title, kind: p.kind, text: p.text.slice(0, PAGE_TEXT) })),
      skipped,
      ...(start.insteadOf ? { readInstead: { given: start.insteadOf, read: start.url } } : {}),
    };
    fs.writeFileSync(path.join(dir, SITE_FILE), JSON.stringify(site, null, 2));

    const brand: Brand = {
      meta: {
        id,
        name,
        url: input.url,
        guidelineUrl: input.guidelineUrl,
        createdAt: new Date().toISOString(),
        durationMs: Date.now() - t0,
        pages: [...sitePages, ...guidePages].map((p) => ({ url: p.url, title: p.title, kind: p.kind, screenshot: p.screenshot, thumb: p.thumb })),
        analysis: analysis ? { by: "model", model: MODEL } : { by: "heuristics", note: claudeAvailable() ? NOTE_FAILED : NOTE_NO_KEY },
      },
      logos,
      colors: sortColors(colors),
      cssVariables: collectVars(sitePages),
      typography: { families, styles: declaredStyles.length ? mergeStyleLists(styles, declaredStyles) : styles, scale },
      shape,
      motion: { ...motion, ...motionFacts(sitePages, session.cssTexts.values()) },
      components: { buttons, card },
      assets: { favicon, images },
      copy,
      voice,
      imagery,
      signatureMoves: moves,
      guidelineRules: (declared?.rules || []).slice(0, 60),
      conflicts: [...conflicts, ...consistencyQuestions(colors, shape.radii.map((r) => r.value.px), buttons, families, styles)].slice(0, 7),
    };
    fs.writeFileSync(path.join(dir, "brand.json"), JSON.stringify(brand, null, 2));
    send({ type: "done", durationMs: Date.now() - t0 });
  } catch (e) {
    if (!expired) console.error(e);
    send({
      type: "error",
      message: expired
        ? `The capture took longer than ${DEADLINE / 60_000} minutes and was stopped: the site answered too slowly or never finished loading. Try again later, or start from a single page of the site.`
        : /(page|context|browser) has been closed|Target closed|browser has disconnected/i.test(errMsg(e))
          ? "The server restarted while the website was being read; read it again."
          : errMsg(e),
    });
  } finally {
    clearTimeout(deadline);
    await session.close();
    await guarded.close();
    releaseAll();
  }

  // ---- helpers bound to this run ----
  async function crawlGuidelines(start: string): Promise<RawPage[]> {
    const out: RawPage[] = [];
    let first: RawPage;
    try {
      first = await capturePage(session, start, "guideline", dir, 0);
    } catch (e) {
      find("guide", `Couldn't open the guideline site (${errMsg(e)})`);
      skipped.push(`the guideline site ${shortUrl(start)} (${errMsg(e)})`);
      return out;
    }
    out.push(first);
    pageEvent(first);
    // The guideline section: the start page's folder, or its parent when the address points at one
    // chapter (design.example.com/brand/color reads /brand/typography as well). Links are followed
    // breadth first from every page read, since many guideline sites list their chapters only on
    // the second page; addresses differing only in a query (?e=...) are one page.
    const host = new URL(first.url).host;
    const sameSite = host.replace(/^www\./, "") === new URL(input.url).host.replace(/^www\./, "");
    const firstPath = new URL(first.url).pathname;
    const startPath = firstPath.replace(/\/[^/]*\.[a-z]+$/, "").replace(/\/$/, "");
    const segs = startPath.split("/").filter(Boolean);
    // Guidelines on the website itself (example.com/brand.html, example.com/brand/) stay under
    // their own path: the rest of the site is read as the site, not as guidelines.
    const prefix = sameSite ? firstPath.replace(/\.[a-z]+$/, "").replace(/\/$/, "") : segs.length >= 2 ? `/${segs.slice(0, -1).join("/")}` : startPath;
    const key = (u: string) => norm(u.replace(/[?#].*$/, ""));
    const seen = new Set([key(first.url), key(start)]);
    const linksOf = (p: RawPage) => {
      const subs: string[] = [];
      for (const l of p.links) {
        try {
          const u = new URL(l.href);
          if (u.host !== host || !/^https?:$/.test(u.protocol)) continue;
          if (prefix && !u.pathname.startsWith(prefix)) continue;
          if (/\.(zip|svg|png|jpe?g|pdf|webp|mp4|woff2?|ai|eps)$/i.test(u.pathname)) continue;
          if (/(login|signin|sign-in|logout)/i.test(u.pathname)) continue;
          u.hash = "";
          const k = key(u.href);
          if (seen.has(k)) continue;
          seen.add(k);
          subs.push(u.href);
        } catch {}
      }
      return subs;
    };
    let wave = linksOf(first);
    let index = 1;
    while (wave.length && out.length < MAX_GUIDE_PAGES) {
      const batch = wave.slice(0, MAX_GUIDE_PAGES - out.length);
      const next: string[] = [];
      await pool(batch, 3, async (u) => {
        try {
          const p = await capturePage(session, u, "guideline", dir, index++);
          out.push(p);
          pageEvent(p);
          next.push(...linksOf(p));
        } catch {}
      });
      wave = next;
    }
    return out;
  }

  async function grabObservedLogo(p: RawPage): Promise<Entry<LogoValue> | null> {
    // The best-scored candidate that yields a clean SVG or a picture; an SVG that fails the check
    // (scripts, outside references) is never kept, not even as a file.
    for (const l of p.logos.slice(0, 3)) {
      let svg = l.svg ? safeSvg(l.svg) : undefined;
      let file: string | undefined;
      if (!svg && !l.svg && l.src) {
        if (/\.svg(\?|$)/i.test(l.src) || /^data:image\/svg/i.test(l.src)) {
          const t = /^https?:/i.test(l.src) ? await fetchText(session, l.src) : null;
          if (t && t.includes("<svg")) svg = safeSvg(t);
        } else file = (await download(session, l.src, dir, "assets")) || undefined;
        if (file?.endsWith(".svg")) {
          const t = fs.readFileSync(path.join(dir, file), "utf8");
          fs.rmSync(path.join(dir, file), { force: true });
          file = undefined;
          svg = safeSvg(t);
        }
      }
      if (!svg && !file) continue;
      const bgc = l.bg.split(",").map(Number);
      const onDark = (bgc[0] + bgc[1] + bgc[2]) / 3 < 100;
      return { id: nid("logo"), value: { svg, file, src: l.src || p.url, kind: l.w / Math.max(1, l.h) > 1.8 ? "wordmark" : "mark", onDark, ...(l.alt ? { alt: l.alt } : {}) }, role: "primary logo", source: "observed", confidence: Math.min(0.95, 0.5 + l.score / 20), evidence: [{ page: p.url, where: `header logo, shown at ${Math.round(l.w)}×${Math.round(l.h)}px${file && l.nw && l.nh ? `, the file is ${l.nw}×${l.nh}px` : ""}` }] };
    }
    return null;
  }

  async function grabFavicon(p: RawPage): Promise<string | null> {
    const score = (f: RawPage["favicons"][number]) => (/svg/.test(f.type) || /\.svg/.test(f.href) ? 1000 : 0) + (parseInt(f.sizes) || (/apple/.test(f.rel) ? 180 : 16));
    const sorted = [...p.favicons].sort((a, b) => score(b) - score(a));
    if (!sorted.length) sorted.push({ href: new URL("/favicon.ico", p.url).href, sizes: "", type: "", rel: "icon" });
    for (const f of sorted.slice(0, 3)) {
      const file = await download(session, f.href, dir, "assets");
      if (!file) continue;
      if (file.endsWith(".svg")) {
        // An SVG favicon is kept only if it passes the same check as a logo.
        const clean = safeSvg(fs.readFileSync(path.join(dir, file), "utf8"));
        if (!clean) {
          fs.rmSync(path.join(dir, file), { force: true });
          continue;
        }
        fs.writeFileSync(path.join(dir, file), clean);
      }
      return file;
    }
    return null;
  }

  async function grabImages(pages: RawPage[]): Promise<Entry<ImageValue>[]> {
    const seen = new Set<string>();
    const cands: { im: RawPage["images"][number]; page: string }[] = [];
    pages.forEach((p) => {
      for (const im of p.images) {
        const k = im.src.split("?")[0];
        if (seen.has(k)) continue;
        seen.add(k);
        cands.push({ im, page: p.url });
      }
    });
    const chosen = cands.sort((a, b) => b.im.area - a.im.area).slice(0, 8);
    const out: Entry<ImageValue>[] = [];
    await Promise.all(
      chosen.map(async ({ im, page }) => {
        const file = await download(session, im.src, dir, "images");
        if (!file || file.endsWith(".svg") || file.endsWith(".ico")) return;
        out.push({ id: nid("img"), value: { file, src: im.src, alt: im.alt, width: im.w, height: im.h }, role: "key image", source: "observed", confidence: 0.8, evidence: [{ page, where: `${im.css ? "background image" : "image"} shown at ${im.w}×${im.h}px` }] });
      })
    );
    const order = new Map(chosen.map((c, i) => [c.im.src, i]));
    return out.sort((a, b) => (order.get(a.value.src) ?? 0) - (order.get(b.value.src) ?? 0)).slice(0, 6);
  }
}

// ---------------- helpers ----------------
type DistributiveOmit<T, K extends keyof never> = T extends unknown ? Omit<T, K> : never;

async function pool<T>(items: T[], n: number, fn: (x: T, i: number) => Promise<void>) {
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (i < items.length) {
        const idx = i++;
        await fn(items[idx], idx);
      }
    })
  );
}

const norm = (u: string) => u.replace(/#.*$/, "").replace(/\/$/, "").replace(/^https?:\/\/(www\.)?/, "");
const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + "…" : s);
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const dedupe = (a: string[]) => [...new Set(a)];
// The first line, long enough for a whole sentence of ours with its advice (140 characters cut those short).
const errMsg = (e: unknown) => (e instanceof Error ? e.message.split("\n")[0].slice(0, 320) : String(e));
const normText = (s: string) =>
  s
    .toLowerCase()
    .replace(/[‘’‚′]/g, "'")
    .replace(/[“”„″]/g, '"')
    .replace(/[–—]/g, "-")
    .replace(/ /g, " ")
    .replace(/\s+/g, " ")
    .trim();

/** A first path part that names a language or country version ("/fr/", "/us/", "/de-at/"), lower-cased; else null. */
const localeOf = (segment = "") => segment.toLowerCase().match(/^[a-z]{2}(?:[-_][a-z]{2})?$/)?.[0] ?? null;

/**
 * The inner pages worth reading: on the host the homepage ended up on (after a redirect from
 * ritter-sport.de to www.ritter-sport.com/de, links on the new host count), and inside the
 * homepage's language or country path (/us/ stays /us/, never /fr/en/ or /be/fr/). One page per
 * first section, navigation first.
 */
export function pickSitePages(home: Pick<RawPage, "url" | "links">, start: string): string[] {
  const base = new URL(home.url);
  const hostOf = (h: string) => h.replace(/^www\./, "");
  const homeSegs = base.pathname.split("/").filter(Boolean);
  // A locale either begins the homepage's own path, or (for a site without one) is any locale-like first part.
  const homeLocale = localeOf(homeSegs[0]) ?? localeOf(new URL(start).pathname.split("/").filter(Boolean)[0]);
  const scored = new Map<string, { score: number; seg: string }>();
  for (const l of home.links) {
    let u: URL;
    try {
      u = new URL(l.href);
    } catch {
      continue;
    }
    if (!/^https?:$/.test(u.protocol) || hostOf(u.host) !== hostOf(base.host)) continue;
    u.hash = "";
    u.search = "";
    const p = u.pathname.replace(/\/(index\.html?)?$/i, "");
    if (!p || p === base.pathname.replace(/\/(index\.html?)?$/i, "") || /^\/[a-z]{2}$/.test(p)) continue;
    if (/\.(pdf|zip|png|jpe?g|svg|xml|json)$/i.test(p)) continue;
    if (/(login|log-in|signin|sign-in|signup|sign-up|register|imprint|impressum|privacy|datenschutz|terms|legal|cookie|agb|careers?\/.+|jobs\/.+|cdn-cgi)/i.test(p) || /(^|\/)(cart|basket|checkout|warenkorb|kasse|merkzettel|wishlist|wunschliste|account|konto|mein-konto|newsletter[^/]*|search|suche)(\/|$)/i.test(p)) continue;
    const segs = p.split("/").filter(Boolean);
    const locale = localeOf(segs[0]);
    // Stay in the same language: the homepage's locale, or none when the homepage has none.
    if (homeLocale ? locale !== homeLocale : !!locale) continue;
    const rel = homeLocale ? segs.slice(1) : segs;
    if (!rel.length) continue;
    const depth = rel.length;
    let score = (l.nav ? 3 : 0) + (depth === 1 ? 3 : depth === 2 ? 1 : -2);
    if (/^(product|platform|features?|about|company|pricing|customers?|solutions?|why|how)/i.test(rel[0] || "")) score += 2;
    if (/^(blog|news|press|resources)$/i.test(rel[0] || "") && depth === 1) score += 1;
    const key = u.origin + p;
    const prev = scored.get(key);
    if (!prev || prev.score < score) scored.set(key, { score, seg: rel[0] || "" });
  }
  const bySeg = new Map<string, number>();
  const out: string[] = [];
  for (const [u, v] of [...scored.entries()].sort((a, b) => b[1].score - a[1].score)) {
    if ((bySeg.get(v.seg) || 0) >= 1) continue;
    bySeg.set(v.seg, (bySeg.get(v.seg) || 0) + 1);
    out.push(u);
    if (out.length >= MAX_SITE_PAGES) break;
  }
  return out;
}

function logoRank(name: string) {
  const n = name.toLowerCase();
  return (/logo|wordmark/.test(n) ? 3 : 0) + (/dark|black|positive|primary/.test(n) ? 2 : 0) - (/mark/.test(n) && !/word/.test(n) ? 2 : 0) - (/light|white|negative|mono/.test(n) ? 1 : 0);
}

/**
 * A logo SVG from the site, if it passes the same check as every SVG the product keeps
 * (`checkedSvg`: it parses, no scripts, event attributes or outside references); else undefined.
 */
function safeSvg(svg: string): string | undefined {
  try {
    let clean = svg.replace(/<\?xml[^>]*>/g, "").replace(/<!DOCTYPE[^>]*>/gi, "").trim();
    // Inline SVG taken out of an HTML page has no namespace, and nothing renders it without one.
    if (!/<svg[^>]*\sxmlns=/i.test(clean)) clean = clean.replace(/<svg\b/i, '<svg xmlns="http://www.w3.org/2000/svg"');
    if (/<svg[^>]*\sxlink:href=|\sxlink:/i.test(clean) && !/xmlns:xlink=/i.test(clean)) clean = clean.replace(/<svg\b/i, '<svg xmlns:xlink="http://www.w3.org/1999/xlink"');
    return checkedSvg(clean, "logo");
  } catch {
    return undefined;
  }
}

/** A failure in plain words: the browser's codes for the usual ones, anything else as it came. */
export function plainError(e: unknown): string {
  const m = errMsg(e);
  const known: [RegExp, string][] = [
    [/ERR_NAME_NOT_RESOLVED|ENOTFOUND/, "the address could not be found; check its spelling"],
    [/ERR_CONNECTION_REFUSED|ECONNREFUSED/, "nothing answered at that address"],
    [CUT_OFF, `${CUT_OFF_REASON}. ${CUT_OFF_ADVICE}`],
    // The guard proxy could not connect to any of the site's addresses (a refusal by the guard is said before this).
    [/ERR_TUNNEL_CONNECTION_FAILED|ERR_PROXY_CONNECTION_FAILED/, "this server could not connect to the site; try again in a moment"],
    [/ERR_CERT|ERR_SSL/, "the site's certificate is not valid, so it was not read"],
    [/ERR_TOO_MANY_REDIRECTS/, "the site keeps redirecting and never shows a page"],
    [/ERR_BLOCKED_BY_CLIENT/, "the address leads to a private network or this server, which a capture does not open"],
    [/ERR_UNSAFE_PORT/, "the browser does not open addresses on that port"],
    [/ERR_ABORTED/, "the page stopped loading (it may have started a download instead of showing a page)"],
    [/Timeout \d+ms exceeded|ERR_TIMED_OUT|took longer than/, "the site did not answer in time"],
    [/(page|context|browser) has been closed|Target closed|browser has disconnected/i, "the server restarted while the website was being read; read it again"],
  ];
  const hit = known.find(([re]) => re.test(m));
  return hit ? hit[1] : m.replace(/^page\.\w+:\s*/, "").replace(/\.$/, "");
}

function cleanName(n: string) {
  return n.length > 40 ? n.slice(0, 40) : n;
}

function tokenSummary(colors: Entry<ColorValue>[], families: Entry<FontFamilyValue>[], styles: Entry<TextStyleValue>[], buttons: { value: { background: string | null; radius: number; color: string } }[], radii: number[], durations: string[]) {
  return [
    `Colours (role, share of screen): ${colors.slice(0, 10).map((c) => `${c.value.hex} ${c.role} ${pct(c.value.share)}`).join("; ")}`,
    `Typefaces: ${families.map((f) => `${f.value.family} (${f.value.usage}, weights ${f.value.weights.join("/")})`).join("; ")}`,
    `Text styles: ${styles.map((s) => `${s.role}: ${s.value.family} ${s.value.size}px/${s.value.weight}, tracking ${s.value.letterSpacing}em`).join("; ")}`,
    `Buttons: ${buttons.map((b) => `bg ${b.value.background ?? "none"}, text ${b.value.color}, radius ${b.value.radius >= 9999 ? "pill" : b.value.radius + "px"}`).join("; ")}`,
    `Corner radii: ${radii.map((r) => (r >= 9999 ? "pill" : r + "px")).join(", ")}; durations: ${durations.join(", ")}`,
  ].join("\n");
}

function heuristicMoves(colors: Entry<ColorValue>[], families: Entry<FontFamilyValue>[], styles: Entry<TextStyleValue>[], buttons: { value: { radius: number; background: string | null } }[], radii: number[], motion: ReturnType<typeof motionEntries>, pages: RawPage[]): Entry<SignatureMove>[] {
  const moves: SignatureMove[] = [];
  const h1 = styles.find((s) => s.role === "Heading 1");
  const body = styles.find((s) => s.role === "Body");
  if (h1 && body && h1.value.family !== body.value.family) moves.push({ title: `${h1.value.family} over ${body.value.family}`, description: `Headlines are set in ${h1.value.family} (${h1.value.size}px, weight ${h1.value.weight}) against ${body.value.family} for running text, a deliberate two-family contrast.` });
  if (h1 && h1.value.letterSpacing <= -0.015) moves.push({ title: "Tight headline tracking", description: `Large headlines are tracked in to ${h1.value.letterSpacing}em, giving them a dense, edited feel.` });
  const bg = colors.find((c) => c.role === "background");
  if (bg && bg.value.hex !== "#FFFFFF" && !isChromatic(parseColor(bg.value.hex)!)) moves.push({ title: `${bg.value.hex} canvas, not white`, description: `Pages sit on ${bg.value.hex}${bg.value.name ? ` (${bg.value.name})` : ""} which covers ${pct(bg.value.share)} of the screen, so the whole site reads slightly warm or tinted rather than clinical white.` });
  if (buttons[0]?.value.radius >= 9999) moves.push({ title: "Pill-shaped actions", description: `Buttons are fully rounded${buttons[0].value.background ? ` and filled ${buttons[0].value.background}` : ""}; ${radii.includes(9999) ? "the pill shape repeats across tags and controls." : ""}` });
  const pr = colors.find((c) => c.role === "primary");
  if (pr && pr.value.share < 0.05) moves.push({ title: `${pr.value.hex} used sparingly`, description: `The one strong colour, ${pr.value.hex}, covers only ${pct(pr.value.share)} of the screen and is saved for actions and emphasis.` });
  if (h1 && h1.value.weight <= 300 && h1.value.size >= 48) moves.push({ title: "Light, oversized headlines", description: `The hero headline runs at ${h1.value.size}px in weight ${h1.value.weight}: large but thin, so scale carries the emphasis instead of boldness.` });
  else if (h1 && body && h1.value.size / body.value.size >= 3.5) moves.push({ title: "Oversized hero type", description: `Hero headlines are ${(h1.value.size / body.value.size).toFixed(1)}× the body size (${h1.value.size}px vs ${body.value.size}px).` });
  const btnStyle = styles.find((s) => s.role === "Button");
  if (btnStyle && btnStyle.value.transform === "uppercase") moves.push({ title: `Uppercase ${/mono/i.test(btnStyle.value.family) ? "mono " : ""}labels`, description: `Actions are set in ${btnStyle.value.family} capitals${btnStyle.value.letterSpacing > 0 ? `, tracked out to ${btnStyle.value.letterSpacing}em` : ""}, which reads technical and deliberate.` });
  if (buttons[0] && buttons[0].value.radius <= 4) moves.push({ title: "Hard-edged buttons", description: `Buttons keep ${buttons[0].value.radius}px corners, almost square, where most sites round them off.` });
  const loud = colors.find((c) => c.value.share > 0 && toOklchSafe(c.value.hex).C > 0.17);
  if (loud) moves.push({ title: `Electric ${loud.value.family}`, description: `${loud.value.hex} is unusually saturated and stands out against the otherwise ${bg && !isChromatic(parseColor(bg.value.hex)!) ? "neutral" : "calm"} palette.` });
  const ease = motion.easings[0];
  if (ease && /expressive|quint|expo/.test(ease.value.name || "")) moves.push({ title: "Soft, long entrances", description: `Elements ease in with ${ease.value.value} over ${motion.durations.at(-1)?.value.value}, slow to settle rather than snappy.` });
  // Most distinctive first: generic observations (tracking, sparing colour) only fill gaps.
  const rank = (t: string) => ([/ over /, /oversized|Light,/, /Uppercase/, /Electric/, /canvas/, /Hard-edged|Pill/, /entrances/, /tracking/, /sparingly/].findIndex((r) => r.test(t)) + 1 || 99);
  moves.sort((a, b) => rank(a.title) - rank(b.title));
  return moves.slice(0, 5).map((m) => ({ id: nid("move"), value: m, role: "signature move", source: "observed" as const, confidence: 0.5, label: "derived from measurements", evidence: pages.slice(0, 2).map((p) => ({ page: p.url, where: "measured tokens" })) }));
}

/** Questions the live site raises about itself, guidelines or not. */
function consistencyQuestions(colors: Entry<ColorValue>[], radii: number[], buttons: { id: string; value: { background: string | null; radius: number }; evidence: Evidence[] }[], families: Entry<FontFamilyValue>[], styles: Entry<TextStyleValue>[]): Conflict[] {
  const out: Conflict[] = [];
  const seen = colors.filter((c) => c.value.share > 0);
  const darks = seen.filter((c) => {
    const rgb = parseColor(c.value.hex)!;
    return !isChromatic(rgb) && luminanceOf(rgb) < 0.08;
  });
  if (darks.length >= 3)
    out.push({ id: nid("q"), topic: "colour", question: `${darks.length} near-black values (${darks.map((d) => d.value.hex).join(", ")}) are in use. Is one of them the intended black, and the rest drift?`, observed: darks.map((d) => d.value.hex).join(" "), related: darks.map((d) => d.id), evidence: darks.flatMap((d) => d.evidence.slice(0, 1)) });
  const greys = seen.filter((c) => {
    const rgb = parseColor(c.value.hex)!;
    const l = luminanceOf(rgb);
    return !isChromatic(rgb) && l >= 0.08 && l < 0.6;
  });
  if (greys.length >= 3)
    out.push({ id: nid("q"), topic: "colour", question: `${greys.length} mid greys (${greys.map((d) => d.value.hex).join(", ")}) appear across text and borders. Is there a defined grey ramp?`, observed: greys.map((d) => d.value.hex).join(" "), related: greys.map((d) => d.id), evidence: greys.flatMap((d) => d.evidence.slice(0, 1)) });
  const corners = radii.filter((r) => r < 9999);
  if (corners.length >= 4) out.push({ id: nid("q"), topic: "shape", question: `Corners come in ${corners.length} sizes (${corners.join(", ")}px${radii.includes(9999) ? " plus pills" : ""}). Which radius is the rule for cards and inputs?`, related: [], evidence: [] });
  const pr = colors.find((c) => c.role === "primary");
  const b = buttons[0];
  if (pr && b?.value.background && hexDeltaSafe(b.value.background, pr.value.hex) > 0.05 && isChromatic(parseColor(b.value.background)!))
    out.push({ id: nid("q"), topic: "colour", question: `Main buttons are filled ${b.value.background}, while the most-used brand colour is ${pr.value.hex}. Which one signals “act here”?`, observed: `${b.value.background} ${pr.value.hex}`, related: [b.id, pr.id], evidence: [...b.evidence.slice(0, 1), ...pr.evidence.slice(0, 1)] });
  const h1 = styles.find((s) => s.role === "Heading 1");
  if (families.filter((f) => f.value.share > 0.03).length >= 3)
    out.push({ id: nid("q"), topic: "type", question: `${families.length} typefaces render on the site (${families.map((f) => f.value.family).join(", ")}). Are all of them part of the brand, or are some product or embed fonts?`, related: families.map((f) => f.id), evidence: families.flatMap((f) => f.evidence.slice(0, 1)) });
  void h1;
  return out;
}
const luminanceOf = (c: { r: number; g: number; b: number }) => {
  const f = (v: number) => ((v /= 255) <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
  return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
};
const hexDeltaSafe = (a: string, b: string) => hexDelta(a, b);
const toOklchSafe = (hex: string) => toOklch(parseColor(hex)!);

const ROLE_ORDER = ["background", "surface", "text", "primary", "primary tint", "accent", "muted text", "neutral", "border", "brand", "gradient", "declared"];
function sortColors(c: Entry<ColorValue>[]) {
  const r = (e: Entry<ColorValue>) => (ROLE_ORDER.indexOf(e.role) + 1 || 99);
  return [...c].sort((a, b) => (b.value.share > 0 ? 1 : 0) - (a.value.share > 0 ? 1 : 0) || r(a) - r(b) || b.value.share - a.value.share);
}

/**
 * The site's custom properties. A colour variable is kept only when some element on the pages
 * read shows that colour: design systems ship dozens of colours for toasts, command menus and
 * states that no page uses (Linear's `--color-layer-toasts` #880000), and those are not the brand's.
 */
function collectVars(pages: RawPage[]) {
  const shown: RGBA[] = [];
  const keys = new Set<string>();
  for (const p of pages) for (const k of Object.keys(p.colors)) keys.add(k);
  for (const k of keys) shown.push(fromKey(k));
  const isShown = (c: RGBA) => shown.some((x) => deltaE(x, c) < 0.012);
  const out: Brand["cssVariables"] = [];
  const seen = new Set<string>();
  for (const p of pages)
    for (const v of p.cssVars) {
      if (seen.has(v.name)) continue;
      seen.add(v.name);
      const colour = parseColor(v.value);
      if (colour && colour.a > 0.05 && !isShown({ ...colour, a: 1 })) continue;
      out.push({ name: v.name, value: v.value, page: p.url });
    }
  return out.slice(0, 400);
}

/** Observed roles first (H1…Body…), then declared-only styles the site didn't match. */
function mergeStyleLists(observed: Entry<TextStyleValue>[], declared: Entry<TextStyleValue>[]) {
  return [...observed, ...declared.map((d) => ({ ...d, role: d.role.startsWith("guide: ") ? d.role : `guide: ${d.role}` }))];
}
