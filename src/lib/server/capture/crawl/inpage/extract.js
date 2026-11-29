// @ts-nocheck -- runs inside the crawled page (loaded as text by crawl.ts), not as a module of this app
// Runs inside a rendered page (passed to page.evaluate as a string).
// Plain JS on purpose: no transpiler helpers can leak into the browser.
(() => {
  const MAX_EL = 9000;
  const de = document.documentElement;
  const docW = Math.max(de.scrollWidth, window.innerWidth);
  const docH = Math.max(de.scrollHeight, document.body ? document.body.scrollHeight : 0, window.innerHeight);
  const sx = window.scrollX, sy = window.scrollY;
  const px = (v) => parseFloat(v) || 0;
  const round = (v, d = 2) => Math.round(v * 10 ** d) / 10 ** d;

  // Any CSS colour (rgb, oklch, lab, color(), named …) -> {r,g,b,a} via a 1px canvas.
  const cvs = document.createElement("canvas");
  cvs.width = cvs.height = 1;
  const ctx2d = cvs.getContext("2d", { willReadFrequently: true });
  const colorCache = new Map();
  const parseRGBA = (s) => {
    if (!s || s === "none" || s === "transparent") return null;
    if (colorCache.has(s)) return colorCache.get(s);
    let out = null;
    const m = s.match(/^rgba?\(([^)]+)\)$/);
    if (m) {
      const p = m[1].split(/[\s,/]+/).filter(Boolean).map(parseFloat);
      out = { r: p[0], g: p[1], b: p[2], a: p[3] === undefined ? 1 : p[3] };
    } else if (ctx2d) {
      // alpha from the syntax, rgb from the canvas (opaque fill avoids premultiply loss)
      let a = 1;
      const am = s.match(/\/\s*([\d.]+)(%?)\s*\)$/);
      if (am) a = am[2] ? parseFloat(am[1]) / 100 : parseFloat(am[1]);
      const opaque = am ? s.replace(/\/\s*[\d.]+%?\s*\)$/, ")") : s;
      ctx2d.clearRect(0, 0, 1, 1);
      ctx2d.fillStyle = "#000";
      ctx2d.fillStyle = opaque;
      ctx2d.fillRect(0, 0, 1, 1);
      const d = ctx2d.getImageData(0, 0, 1, 1).data;
      out = { r: d[0], g: d[1], b: d[2], a: a * (d[3] / 255) };
    }
    colorCache.set(s, out);
    return out;
  };
  const key = (c) => `${Math.round(c.r)},${Math.round(c.g)},${Math.round(c.b)},${round(c.a, 2)}`;

  const visible = (el) => {
    try {
      return el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true });
    } catch (e) {
      return true;
    }
  };

  const rectOf = (el) => {
    const r = el.getBoundingClientRect();
    const x1 = Math.max(0, r.left + sx), y1 = Math.max(0, r.top + sy);
    const x2 = Math.min(docW, r.right + sx), y2 = Math.min(docH, r.bottom + sy);
    const w = Math.max(0, x2 - x1), h = Math.max(0, y2 - y1);
    return { x: x1, y: y1, w, h, area: w * h, rw: r.width, rh: r.height };
  };

  const describe = (el) => {
    let s = el.tagName.toLowerCase();
    if (el.id && el.id.length < 30) s += "#" + el.id;
    const cls = (typeof el.className === "string" ? el.className : "").trim().split(/\s+/).filter((c) => c && c.length < 25).slice(0, 2);
    if (cls.length) s += "." + cls.join(".");
    return s;
  };

  const paints = (cs) => {
    const bg = parseRGBA(cs.backgroundColor);
    const bc = parseRGBA(cs.borderTopColor);
    return (bg && bg.a > 0.05) || (px(cs.borderTopWidth) > 0 && cs.borderTopStyle !== "none" && bc && bc.a > 0.05);
  };
  // The element that actually paints a button: the link itself or a full-size child.
  const visualOf = (el) => {
    if (paints(getComputedStyle(el))) return el;
    const r = el.getBoundingClientRect();
    let cur = el;
    for (let d = 0; d < 3; d++) {
      const kids = Array.from(cur.children);
      const kid = kids.find((k) => {
        const kr = k.getBoundingClientRect();
        return Math.abs(kr.width - r.width) < 6 && Math.abs(kr.height - r.height) < 6;
      });
      if (!kid) break;
      if (paints(getComputedStyle(kid))) return kid;
      cur = kid;
    }
    return el;
  };
  const isButtonish = (el, cs) => {
    const tag = el.tagName;
    if (tag === "BUTTON" || el.getAttribute("role") === "button" || (tag === "INPUT" && /submit|button/.test(el.type))) return true;
    if (tag === "A") {
      const v = visualOf(el);
      const vcs = v === el ? cs : getComputedStyle(v);
      const r = el.getBoundingClientRect();
      return paints(vcs) && r.height >= 24 && r.height <= 72 && r.width < 420;
    }
    return false;
  };

  // ---------- colours ----------
  const colors = {}; // key -> {area, count, kinds:{background,text,border,graphic}, interactive, where:{}}
  const addColor = (c, area, kind, where, interactive) => {
    if (!c || c.a < 0.04 || area <= 0) return;
    const k = key(c);
    const e = colors[k] || (colors[k] = { area: 0, count: 0, kinds: { background: 0, text: 0, border: 0, graphic: 0 }, interactive: 0, where: {} });
    const w = area * Math.min(1, c.a);
    e.area += w;
    e.count += 1;
    e.kinds[kind] += w;
    if (interactive) e.interactive += w;
    e.where[where] = (e.where[where] || 0) + 1;
  };

  const all = Array.from(document.body ? document.body.querySelectorAll("*") : []).slice(0, MAX_EL);
  const info = new Map();
  const occluderAncestorArea = new Map(); // el -> area to subtract
  const bgEls = [];

  // ---------- motion that the visible elements alone would not show ----------
  const msOf = (d) => (d.endsWith("ms") ? parseFloat(d) : parseFloat(d) * 1000) || 0;
  const listOf = (s) => (s || "").split(/,(?![^(]*\))/).map((x) => x.trim());
  // Declared CSS animations, grouped: an entrance that ended before this script ran is no longer
  // among document.getAnimations(), but its element still names it.
  const declaredAnims = new Map();
  const usedKeyframes = new Set();
  const noteAnimation = (cs) => {
    const names = cs.animationName;
    if (!names || names === "none") return;
    const ds = listOf(cs.animationDuration), es = listOf(cs.animationTimingFunction), dl = listOf(cs.animationDelay), it = listOf(cs.animationIterationCount);
    listOf(names).forEach((n, idx) => {
      if (!n || n === "none") return;
      usedKeyframes.add(n);
      const duration = Math.round(msOf(ds[idx % ds.length] || "0s"));
      if (!duration) return;
      const iter = it[idx % it.length] || "1";
      const a = { name: n.slice(0, 64), duration, delay: Math.round(msOf(dl[idx % dl.length] || "0s")), easing: (es[idx % es.length] || "").slice(0, 80), iterations: iter === "infinite" ? -1 : parseFloat(iter) || 1, count: 0 };
      const k = [a.name, a.duration, a.delay, a.easing, a.iterations].join("|");
      if (!declaredAnims.has(k) && declaredAnims.size >= 60) return;
      const e = declaredAnims.get(k) || a;
      e.count++;
      declaredAnims.set(k, e);
    });
  };
  // Waiting at opacity 0 with a transition on opacity or movement: something that fades or slides in.
  const reveals = {};
  const noteReveal = (cs) => {
    if (cs.display === "none" || cs.visibility !== "visible" || parseFloat(cs.opacity) !== 0) return;
    if (!cs.transitionDuration || cs.transitionDuration === "0s") return;
    const ds = listOf(cs.transitionDuration), es = listOf(cs.transitionTimingFunction), props = listOf(cs.transitionProperty);
    for (let idx = 0; idx < props.length; idx++) {
      if (!/^(opacity|transform|translate|scale|all)$/.test(props[idx])) continue;
      const ms = Math.round(msOf(ds[idx % ds.length] || "0s"));
      if (!ms) continue;
      const e = reveals[ms] || (reveals[ms] = { count: 0, easings: {} });
      e.count++;
      const ease = (es[idx % es.length] || "").slice(0, 80);
      if (ease) e.easings[ease] = (e.easings[ease] || 0) + 1;
      return;
    }
  };

  for (const el of all) {
    if (el.closest("svg") && el.tagName.toLowerCase() !== "svg") continue;
    const cs = getComputedStyle(el);
    noteAnimation(cs);
    if (!visible(el)) {
      noteReveal(cs);
      continue;
    }
    const r = rectOf(el);
    if (r.area < 1) continue;
    info.set(el, { cs, r });
  }

  const interactiveOf = (el) => !!el.closest("a,button,[role=button],input,select,label");

  // Background painted area = own area minus nearest opaque descendants.
  const opaqueOwner = (el) => {
    let p = el.parentElement;
    while (p) {
      const i = info.get(p);
      if (i && i.bgOpaque) return p;
      p = p.parentElement;
    }
    return null;
  };
  for (const [el, i] of info) {
    const bg = parseRGBA(i.cs.backgroundColor);
    const tag = el.tagName;
    const isMedia = /^(IMG|VIDEO|CANVAS|PICTURE|IFRAME)$/.test(tag) || (tag.toLowerCase() === "svg" && i.r.area > 20000);
    const hasBgImage = i.cs.backgroundImage && i.cs.backgroundImage.includes("url(");
    i.bg = bg;
    i.bgOpaque = !!(bg && bg.a > 0.04) || isMedia || hasBgImage;
    i.isMedia = isMedia || hasBgImage;
    if (i.bgOpaque) bgEls.push(el);
  }
  for (const el of bgEls) {
    const owner = opaqueOwner(el);
    const i = info.get(el);
    const key2 = owner || "root";
    occluderAncestorArea.set(key2, (occluderAncestorArea.get(key2) || 0) + i.r.area);
  }
  for (const el of bgEls) {
    const i = info.get(el);
    if (i.isMedia || !i.bg) continue;
    const own = Math.max(0, i.r.area - (occluderAncestorArea.get(el) || 0));
    addColor(i.bg, own, "background", (interactiveOf(el) ? "interactive " : "") + el.tagName.toLowerCase() + " background", interactiveOf(el));
  }
  // canvas colour (html/body)
  const bodyBg = parseRGBA(getComputedStyle(document.body).backgroundColor);
  const htmlBg = parseRGBA(getComputedStyle(de).backgroundColor);
  const canvas = bodyBg && bodyBg.a > 0.5 ? bodyBg : htmlBg && htmlBg.a > 0.5 ? htmlBg : { r: 255, g: 255, b: 255, a: 1 };
  const canvasArea = Math.max(0, docW * docH - (occluderAncestorArea.get("root") || 0));
  addColor(canvas, canvasArea, "background", "page background", false);

  // Text, borders, gradients, svg
  const textStyles = {};
  const copy = { headlines: [], buttons: [], body: [], links: [] };
  const buttons = [];
  const cards = [];
  const fontsUsed = {};
  const radii = {}, shadows = {}, spacing = {}, durations = {}, easings = {};

  const loadedFamilies = new Set();
  try {
    document.fonts.forEach((f) => {
      if (f.status === "loaded") loadedFamilies.add(f.family.replace(/^["']|["']$/g, ""));
    });
  } catch (e) {}
  const resolveFamily = (stack) => {
    const fams = stack.split(",").map((s) => s.trim().replace(/^["']|["']$/g, ""));
    for (const f of fams) if (loadedFamilies.has(f)) return { family: f, loaded: true };
    return { family: fams[0] || "system-ui", loaded: false };
  };

  const effectiveBg = (el) => {
    let p = el;
    while (p) {
      const i = info.get(p);
      if (i && i.bg && i.bg.a > 0.5) return i.bg;
      p = p.parentElement;
    }
    return canvas;
  };

  for (const [el, i] of info) {
    const { cs, r } = i;
    const tag = el.tagName.toLowerCase();
    const inter = interactiveOf(el);

    // direct text
    let text = "";
    for (const n of el.childNodes) if (n.nodeType === 3) text += n.textContent;
    text = text.replace(/\s+/g, " ").trim();
    // A sentence with words in links or emphasis ("U1, U2, and U3") is whole only with them:
    // the element's own text nodes alone would read ", , and ".
    let whole = text;
    if (el.children.length && [...el.children].every((c) => /^(a|span|strong|em|b|i|u|small|mark|br)$/i.test(c.tagName)))
      whole = (el.innerText || "").replace(/\s+/g, " ").trim() || text;
    if (text.length > 1 && r.area > 0) {
      const fs = px(cs.fontSize);
      const col = parseRGBA(cs.color);
      addColor(col, text.length * fs * fs * 0.14, "text", (inter ? "interactive " : "") + tag + " text", inter);
      const fam = resolveFamily(cs.fontFamily);
      const fw = parseInt(cs.fontWeight) || 400;
      fontsUsed[fam.family] = fontsUsed[fam.family] || { chars: 0, weights: {}, loaded: fam.loaded, stack: cs.fontFamily };
      fontsUsed[fam.family].chars += text.length;
      fontsUsed[fam.family].weights[fw] = (fontsUsed[fam.family].weights[fw] || 0) + text.length;

      const lh = cs.lineHeight === "normal" ? null : px(cs.lineHeight);
      const ls = cs.letterSpacing === "normal" ? 0 : px(cs.letterSpacing) / fs;
      const btn = el.closest("button,[role=button],a");
      let kind = "text";
      const btnEl = btn && isButtonish(btn, info.get(btn) ? info.get(btn).cs : getComputedStyle(btn)) ? btn : null;
      // Code shown on the page (a product mock-up, a snippet) is not the site's running text.
      if (el.closest("pre,code,kbd,samp")) kind = "code";
      else if (/^h[1-6]$/.test(tag) || el.closest("h1,h2,h3,h4,h5,h6")) kind = (el.closest("h1,h2,h3,h4,h5,h6").tagName || "h").toLowerCase();
      else if (btnEl) kind = "button";
      else if (el.closest("a")) kind = "link";
      else if (/^(p|li|blockquote|dd|td)$/.test(tag) || text.length > 60) kind = "body";
      const sk = [fam.family, round(fs, 1), fw, lh === null ? "n" : round(lh, 1), round(ls, 3), cs.textTransform, kind].join("|");
      const st = textStyles[sk] || (textStyles[sk] = { family: fam.family, size: round(fs, 1), weight: fw, lineHeight: lh === null ? null : round(lh, 1), letterSpacing: round(ls, 3), transform: cs.textTransform, kind, chars: 0, count: 0, samples: [], color: col ? key(col) : null, top: r.y });
      st.chars += text.length;
      st.count += 1;
      st.top = Math.min(st.top, r.y);
      const sample = kind === "body" ? whole : text;
      if (st.samples.length < 4 && !st.samples.includes(sample.slice(0, 160))) st.samples.push(sample.slice(0, 160));

      if (kind === "button" && text.length < 40) copy.buttons.push(text);
      else if ((kind.startsWith("h") || fs >= 26) && text.length >= 3 && text.length <= 160) {
        // Prefer the whole heading when it is split across spans / <br>
        const block = el.closest("h1,h2,h3,h4,h5,h6") || (el.parentElement && (el.parentElement.innerText || "").length <= 160 ? el.parentElement : el);
        const full = (block.innerText || text).replace(/\s+/g, " ").trim();
        copy.headlines.push({ text: full.length <= 160 ? full : text, size: fs, y: r.y });
      }
      else if (kind === "body" && whole.length >= 40) copy.body.push(whole.slice(0, 500));
    }

    // borders
    for (const side of ["Top", "Right", "Bottom", "Left"]) {
      const w = px(cs["border" + side + "Width"]);
      if (w > 0 && cs["border" + side + "Style"] !== "none") {
        const len = side === "Top" || side === "Bottom" ? r.w : r.h;
        addColor(parseRGBA(cs["border" + side + "Color"]), w * len, "border", tag + " border", inter);
      }
    }
    // outline-ish dividers via hr
    // gradients
    if (cs.backgroundImage && cs.backgroundImage.includes("gradient")) {
      const cols = cs.backgroundImage.match(/(?:rgba?|oklch|oklab|lab|lch|hsla?|color)\([^)]*\)/g) || [];
      for (const c of cols) addColor(parseRGBA(c), (r.area / Math.max(1, cols.length)) * 0.5, "graphic", "gradient on " + tag, inter);
    }

    // shape
    const rad = cs.borderTopLeftRadius;
    if (rad && rad !== "0px" && (i.bgOpaque || px(cs.borderTopWidth) > 0 || cs.boxShadow !== "none")) {
      let v = px(rad);
      if (rad.includes("%") || v >= Math.min(r.rh, r.rw) / 2 - 0.5) v = 9999;
      v = Math.round(v);
      radii[v] = radii[v] || { count: 0, where: {} };
      radii[v].count++;
      radii[v].where[tag] = (radii[v].where[tag] || 0) + 1;
    }
    if (cs.boxShadow && cs.boxShadow !== "none") {
      shadows[cs.boxShadow] = (shadows[cs.boxShadow] || 0) + 1;
    }
    if (r.area > 400 && !/^(span|a|strong|em|b|i)$/.test(tag)) {
      for (const p of ["paddingTop", "paddingBottom", "paddingLeft", "paddingRight", "rowGap", "columnGap", "marginBottom"]) {
        const v = Math.round(px(cs[p]));
        if (v > 0 && v <= 240) spacing[v] = (spacing[v] || 0) + 1;
      }
    }
    // motion
    if (cs.transitionDuration && cs.transitionDuration !== "0s") {
      const ds = cs.transitionDuration.split(",").map((s) => s.trim());
      const es = cs.transitionTimingFunction.split(/,(?![^(]*\))/).map((s) => s.trim());
      const props = cs.transitionProperty.split(",").map((s) => s.trim());
      const dls = listOf(cs.transitionDelay);
      ds.forEach((d, idx) => {
        const ms = d.endsWith("ms") ? parseFloat(d) : parseFloat(d) * 1000;
        if (!ms) return;
        const dk = Math.round(ms);
        durations[dk] = durations[dk] || { count: 0, props: {} };
        durations[dk].count++;
        const pr = props[idx] || props[0];
        durations[dk].props[pr] = (durations[dk].props[pr] || 0) + 1;
        const e = es[idx] || es[0];
        easings[e] = (easings[e] || 0) + 1;
        // A delay is how a group staggers; counted beside the duration it belongs to.
        const wait = Math.round(msOf(dls[idx % dls.length] || "0s"));
        if (wait > 0) {
          const delays = durations[dk].delays || (durations[dk].delays = {});
          if (wait in delays || Object.keys(delays).length < 12) delays[wait] = (delays[wait] || 0) + 1;
        }
      });
    }

    // buttons
    if ((tag === "a" || tag === "button" || el.getAttribute("role") === "button") && isButtonish(el, cs) && r.rw > 30 && r.rh >= 24 && r.rh < 90) {
      const t = (el.innerText || "").replace(/\s+/g, " ").trim();
      if (t && t.length < 40) {
        let labelEl = el;
        // find the element that actually holds the text style
        const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        let tn;
        while ((tn = walker.nextNode())) if (tn.textContent.trim()) { labelEl = tn.parentElement; break; }
        const lcs = getComputedStyle(labelEl);
        const vis = visualOf(el);
        const vcs = vis === el ? cs : getComputedStyle(vis);
        const bg = parseRGBA(vcs.backgroundColor);
        const bcol = parseRGBA(vcs.borderTopColor);
        const hasBorder = px(vcs.borderTopWidth) > 0 && vcs.borderTopStyle !== "none" && bcol && bcol.a > 0.05;
        buttons.push({
          text: t,
          background: bg && bg.a > 0.05 ? key(bg) : null,
          color: key(parseRGBA(lcs.color) || { r: 0, g: 0, b: 0, a: 1 }),
          borderColor: hasBorder ? key(bcol) : null,
          borderWidth: hasBorder ? px(vcs.borderTopWidth) : 0,
          radius: px(vcs.borderTopLeftRadius) >= r.rh / 2 - 0.5 ? 9999 : Math.round(px(vcs.borderTopLeftRadius)),
          paddingX: Math.round(Math.max(px(cs.paddingLeft), px(vcs.paddingLeft))),
          paddingY: Math.round(Math.max(px(cs.paddingTop), px(vcs.paddingTop))),
          height: Math.round(r.rh),
          width: Math.round(r.rw),
          family: resolveFamily(lcs.fontFamily).family,
          size: px(lcs.fontSize),
          weight: parseInt(lcs.fontWeight) || 400,
          letterSpacing: lcs.letterSpacing === "normal" ? 0 : round(px(lcs.letterSpacing) / px(lcs.fontSize), 3),
          transform: lcs.textTransform,
          shadow: vcs.boxShadow !== "none" ? vcs.boxShadow : null,
          y: r.y,
          canvas: key(effectiveBg(el.parentElement)),
        });
      }
    }

    // cards
    if (r.rw >= 180 && r.rw <= 720 && r.rh >= 120 && r.rh <= 760 && !/^(a|button|img|svg|video|picture|span)$/.test(tag)) {
      const bg = i.bg && i.bg.a > 0.5 ? i.bg : null;
      const parentBg = effectiveBg(el.parentElement);
      const border = px(cs.borderTopWidth) > 0 && cs.borderTopStyle !== "none" ? parseRGBA(cs.borderTopColor) : null;
      const shadow = cs.boxShadow !== "none" ? cs.boxShadow : null;
      const differs = bg && key(bg) !== key(parentBg);
      const rad = px(cs.borderTopLeftRadius);
      let media = 0;
      for (const m of el.querySelectorAll("img,video,picture,canvas")) {
        const mr = m.getBoundingClientRect();
        media += mr.width * mr.height;
      }
      const imageCard = media > r.rw * r.rh * 0.45;
      if (!imageCard && (differs || (border && border.a > 0.05) || shadow) && (el.innerText || "").trim().length > 10) {
        cards.push({
          background: bg ? key(bg) : null,
          borderColor: border ? key(border) : null,
          borderWidth: border ? px(cs.borderTopWidth) : 0,
          radius: Math.round(rad),
          shadow,
          padding: Math.round(Math.max(px(cs.paddingTop), px(cs.paddingLeft))),
          canvas: key(parentBg),
          w: Math.round(r.rw),
          h: Math.round(r.rh),
        });
      }
    }
  }

  // svg fills (icons, logos, illustrations)
  for (const shape of Array.from(document.querySelectorAll("svg path, svg rect, svg circle, svg ellipse, svg polygon")).slice(0, 3000)) {
    const svg = shape.closest("svg");
    if (!svg || !info.has(svg)) continue;
    const cs = getComputedStyle(shape);
    const bb = shape.getBoundingClientRect();
    const a = Math.min(bb.width * bb.height, info.get(svg).r.area) * 0.5;
    if (cs.fill && cs.fill !== "none" && !cs.fill.startsWith("url")) addColor(parseRGBA(cs.fill), a, "graphic", "svg fill", interactiveOf(svg));
    if (cs.stroke && cs.stroke !== "none" && !cs.stroke.startsWith("url")) addColor(parseRGBA(cs.stroke), (bb.width + bb.height) * px(cs.strokeWidth), "graphic", "svg stroke", interactiveOf(svg));
  }

  // web animations (Framer, GSAP-with-WAAPI, CSS animations)
  const animations = [];
  try {
    for (const anim of document.getAnimations().slice(0, 200)) {
      const t = anim.effect && anim.effect.getTiming ? anim.effect.getTiming() : null;
      if (!t) continue;
      const d = typeof t.duration === "number" ? t.duration : 0;
      // Kept apart from the transitions: an entrance animation runs once per element as the page
      // appears, a transition is how the site answers a hover or a click.
      animations.push({ name: anim.animationName || anim.constructor.name, duration: Math.round(d), easing: t.easing, iterations: t.iterations });
    }
  } catch (e) {}

  // CSS custom properties + keyframes from readable sheets
  const varNames = new Set();
  const keyframes = [];
  const fontFaces = [];
  let reducedMotion = false;
  const mentionsReduced = (t) => typeof t === "string" && t.includes("prefers-reduced-motion");
  for (const sheet of Array.from(document.styleSheets)) {
    let rules;
    try {
      rules = sheet.cssRules;
    } catch (e) {
      continue;
    }
    try {
      if (mentionsReduced(sheet.media && sheet.media.mediaText)) reducedMotion = true;
    } catch (e) {}
    const walk = (list) => {
      for (const rule of Array.from(list)) {
        // Only whether the site answers the visitor's wish for less motion: the condition, never the rules inside.
        if (mentionsReduced(rule.conditionText) || mentionsReduced(rule.media && rule.media.mediaText)) reducedMotion = true;
        if (rule.style) for (let k = 0; k < rule.style.length; k++) if (rule.style[k].startsWith("--")) varNames.add(rule.style[k]);
        if (rule.type === 7) keyframes.push(rule.name);
        if (rule.type === 5 && fontFaces.length < 400) fontFaces.push({ family: rule.style.getPropertyValue("font-family").replace(/["']/g, "").trim(), src: rule.style.getPropertyValue("src"), weight: rule.style.getPropertyValue("font-weight") || "400", style: rule.style.getPropertyValue("font-style") || "normal", base: sheet.href || location.href });
        if (rule.cssRules) walk(rule.cssRules);
      }
    };
    walk(rules);
  }
  // Animation libraries, from a fixed list: by the global each sets, or the attributes and classes it is known by.
  const libraries = [];
  const has = (sel) => {
    try {
      return !!document.querySelector(sel);
    } catch (e) {
      return false;
    }
  };
  const lib = (name, found) => {
    try {
      if (found()) libraries.push(name);
    } catch (e) {}
  };
  lib("gsap", () => !!(window.gsap || window.TweenMax || window.TweenLite));
  lib("ScrollTrigger", () => !!window.ScrollTrigger);
  lib("lottie", () => !!(window.lottie || window.bodymovin) || has("lottie-player,dotlottie-player,dotlottie-wc"));
  lib("framer-motion", () => has("[data-framer-appear-id],[data-framer-name],[data-projection-id]"));
  lib("aos", () => !!window.AOS || has("[data-aos]"));
  lib("anime", () => typeof window.anime === "function");
  lib("lenis", () => !!window.Lenis || has("html.lenis"));
  lib("swiper", () => !!window.Swiper || has(".swiper,.swiper-container"));

  // What the motion watcher (motion-watch.js) saw playing so far; crawl.ts reads it once more after hovering.
  let played = [];
  try {
    if (window.__boMotion) played = window.__boMotion.read();
  } catch (e) {}

  const rootCs = getComputedStyle(de);
  const cssVars = [];
  for (const n of Array.from(varNames).slice(0, 800)) {
    const v = rootCs.getPropertyValue(n).trim();
    if (v) cssVars.push({ name: n, value: v.slice(0, 200) });
  }

  // logo candidates
  const logos = [];
  const serializeSvg = (svg) => {
    const clone = svg.cloneNode(true);
    const src = [svg, ...svg.querySelectorAll("*")];
    const dst = [clone, ...clone.querySelectorAll("*")];
    src.forEach((s, idx) => {
      const d = dst[idx];
      if (!d || !d.setAttribute) return;
      const cs = getComputedStyle(s);
      // currentColor means "the text colour around me", which an SVG shown on its own does not
      // have: write down the colour the site shows it in.
      for (const attr of ["fill", "stroke", "color", "stop-color", "flood-color"]) {
        const v = d.getAttribute(attr);
        if (v && /currentcolor/i.test(v)) d.setAttribute(attr, cs.color);
      }
      if (s !== svg && cs.fill && cs.fill !== "none" && !cs.fill.startsWith("url")) d.setAttribute("fill", cs.fill);
      if (cs.stroke && cs.stroke !== "none" && !cs.stroke.startsWith("url")) d.setAttribute("stroke", cs.stroke);
    });
    // <use href="#logo-symbol"> points at a symbol elsewhere in the page (a sprite): copy what it
    // points at into the logo, or the logo is an empty frame once it leaves the page.
    // What it points at lies outside this SVG, so currentColor inside it would take the colour of
    // nothing once copied (black on its own, or a guess later): it gets the colour the <use> shows
    // it in, as the logo's own parts got theirs above.
    const defs = document.createElementNS("http://www.w3.org/2000/svg", "defs");
    const copied = new Set();
    const srcUses = Array.from(svg.querySelectorAll("use"));
    Array.from(clone.querySelectorAll("use")).forEach((use, idx) => {
      const ref = (use.getAttribute("href") || use.getAttribute("xlink:href") || "").trim();
      if (!ref.startsWith("#") || copied.has(ref)) return;
      copied.add(ref);
      let target = null;
      try {
        target = document.getElementById(ref.slice(1));
      } catch (e) {}
      if (!target || clone.querySelector(ref.replace(/([^\w#-])/g, "\\$1"))) return;
      const copy = target.cloneNode(true);
      let ink = "";
      try {
        ink = getComputedStyle(srcUses[idx] || svg).color;
      } catch (e) {}
      if (ink) {
        for (const el of [copy, ...copy.querySelectorAll("*")]) {
          if (!el.getAttribute) continue;
          for (const attr of ["fill", "stroke", "color", "stop-color", "flood-color", "style"]) {
            const v = el.getAttribute(attr);
            if (v && /currentcolor/i.test(v)) el.setAttribute(attr, v.replace(/currentcolor/gi, ink));
          }
        }
      }
      defs.appendChild(copy);
    });
    if (defs.childNodes.length) clone.insertBefore(defs, clone.firstChild);
    // An SVG written inside HTML has no namespace of its own; outside the page it needs one.
    clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    const r = svg.getBoundingClientRect();
    if (!clone.getAttribute("viewBox")) clone.setAttribute("viewBox", `0 0 ${r.width} ${r.height}`);
    clone.removeAttribute("class");
    clone.removeAttribute("style");
    clone.setAttribute("width", String(Math.round(r.width)));
    clone.setAttribute("height", String(Math.round(r.height)));
    return clone.outerHTML;
  };
  const home = new URL("/", location.href).href;
  const homeLinks = Array.from(document.querySelectorAll("a[href]")).filter((a) => {
    try {
      const u = new URL(a.href);
      return (u.pathname === "/" || u.pathname === "" || /^\/[a-z]{2}\/?$/.test(u.pathname)) && u.host === location.host;
    } catch (e) {
      return false;
    }
  });
  const logoScore = (el) => {
    const r = el.getBoundingClientRect();
    let s = 0;
    const blob = [el.id, typeof el.className === "string" ? el.className : "", el.getAttribute("alt"), el.getAttribute("aria-label"), el.getAttribute("src"), el.closest("a") && el.closest("a").getAttribute("aria-label")].join(" ").toLowerCase();
    if (/logo|brand|wordmark/.test(blob)) s += 3;
    if (el.closest("header,nav")) s += 2;
    if (homeLinks.some((a) => a.contains(el))) s += 3;
    if (r.top + window.scrollY < 140) s += 2;
    if (r.left < window.innerWidth / 2) s += 1;
    if (r.width < 24 || r.height < 12) s -= 3;
    if (r.width > 400) s -= 2;
    return s;
  };
  const cand = [...Array.from(document.querySelectorAll("svg")).slice(0, 1500), ...Array.from(document.querySelectorAll("img")).slice(0, 1500)].filter((el) => info.has(el) || el.tagName === "svg");
  for (const el of cand) {
    const s = logoScore(el);
    if (s < 5) continue;
    const r = el.getBoundingClientRect();
    const bg = effectiveBg(el);
    if (el.tagName.toLowerCase() === "svg") logos.push({ score: s, svg: serializeSvg(el), w: r.width, h: r.height, bg: key(bg) });
    else logos.push({ score: s, src: el.currentSrc || el.src, alt: (el.getAttribute("alt") || "").trim().slice(0, 120), w: r.width, h: r.height, nw: el.naturalWidth || 0, nh: el.naturalHeight || 0, bg: key(bg) });
  }
  logos.sort((a, b) => b.score - a.score);

  // favicons
  const favicons = Array.from(document.querySelectorAll('link[rel~="icon"], link[rel="apple-touch-icon"], link[rel="shortcut icon"]')).map((l) => ({ href: l.href, sizes: l.getAttribute("sizes") || "", type: l.getAttribute("type") || "", rel: l.rel }));

  // images
  const images = [];
  for (const img of Array.from(document.querySelectorAll("img"))) {
    const i = info.get(img);
    if (!i) continue;
    const src = img.currentSrc || img.src;
    if (!src || src.startsWith("data:") || /\.svg(\?|$)/i.test(src)) continue;
    if (img.naturalWidth < 240 || i.r.area < 50000) continue;
    images.push({ src, alt: img.alt || "", w: Math.round(i.r.rw), h: Math.round(i.r.rh), area: i.r.area, y: i.r.y, nw: img.naturalWidth, nh: img.naturalHeight });
  }
  for (const [el, i] of info) {
    const bi = i.cs.backgroundImage;
    if (bi && bi.includes("url(") && i.r.area > 80000) {
      const m = bi.match(/url\(["']?([^"')]+)["']?\)/);
      let abs = null;
      try {
        abs = m ? new URL(m[1], location.href).href : null;
      } catch (e) {}
      if (abs && !m[1].startsWith("data:") && !/\.svg/i.test(m[1])) images.push({ src: abs, alt: "", w: Math.round(i.r.rw), h: Math.round(i.r.rh), area: i.r.area, y: i.r.y, nw: 0, nh: 0, css: true });
    }
  }

  const links = Array.from(document.querySelectorAll("a[href]")).slice(0, 3000).map((a) => ({ href: a.href, text: (a.innerText || "").trim().slice(0, 60), nav: !!a.closest("header,nav") }));
  const headings = Array.from(document.querySelectorAll("h1,h2,h3")).map((h) => (h.innerText || "").trim()).filter(Boolean).slice(0, 80);
  const meta = (n) => {
    const m = document.querySelector(`meta[name="${n}"], meta[property="${n}"]`);
    return m ? m.getAttribute("content") : null;
  };

  return {
    url: location.href,
    title: document.title,
    docW,
    docH,
    canvas: key(canvas),
    colors,
    textStyles: Object.values(textStyles),
    fontsUsed,
    fontFaces,
    loadedFonts: Array.from(loadedFamilies),
    copy: { headlines: copy.headlines.slice(0, 300), buttons: copy.buttons.slice(0, 300), body: copy.body.slice(0, 300) },
    buttons: buttons.slice(0, 400),
    cards: cards.slice(0, 400),
    radii,
    shadows,
    spacing,
    durations,
    easings,
    animations,
    // Only the keyframes an element uses: a framework's stylesheet defines dozens nobody plays.
    keyframes: Array.from(new Set(keyframes)).filter((k) => usedKeyframes.has(k)).slice(0, 50),
    declaredAnimations: Array.from(declaredAnims.values()),
    reveals,
    played,
    libraries,
    reducedMotion,
    cssVars,
    logos: logos.slice(0, 5),
    favicons,
    images: images.sort((a, b) => b.area - a.area).slice(0, 12),
    links,
    headings,
    text: (document.body ? document.body.innerText : "").slice(0, 60000),
    meta: { description: meta("description"), ogImage: meta("og:image"), themeColor: meta("theme-color"), siteName: meta("og:site_name") },
  };
})()
