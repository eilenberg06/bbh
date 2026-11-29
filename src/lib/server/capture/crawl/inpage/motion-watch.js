// @ts-nocheck -- runs inside the crawled page (installed by crawl.ts before the page loads), not as a module of this app
// Watches which transitions and animations really play, and when: as the page loads, as it is
// scrolled, or as the pointer rests on something. Computed styles only say what is declared; a
// site with 150 ms on every link and one 600 ms entrance reads very differently once it is known
// which of them a visitor actually sees.
// Plain JS on purpose: no transpiler helpers can leak into the browser.
// Nothing of the page's own text is kept: a CSS property or animation name of plain characters
// (64 at most), numbers, and words from the fixed lists below. crawl.ts checks all of it again.
(() => {
  if (window.top !== window) return;
  // At most 400 entries in all, shared out so that a busy load cannot crowd out the hovers.
  const CAPS = { load: 150, scroll: 150, hover: 100 };
  const counts = { load: 0, scroll: 0, hover: 0 };
  const NAME = /^[A-Za-z0-9_-]{1,64}$/;
  const played = [];
  const ids = new WeakMap();
  let nextId = 1;
  // "idle" (between the phases) records nothing: a carousel turning by itself is no answer to a scroll or a hover.
  let phase = "load";

  const painted = (el) => {
    const cs = getComputedStyle(el);
    const bg = cs.backgroundColor;
    if (bg && bg !== "transparent" && !/,\s*0\)$|\/\s*0\)$/.test(bg)) return true;
    return parseFloat(cs.borderTopWidth) > 0 && cs.borderTopStyle !== "none";
  };
  // One of: button, link, card, media, section, other.
  const classOf = (el) => {
    try {
      if (el.closest("button,[role=button],input[type=submit],input[type=button],summary")) return "button";
      const a = el.closest("a");
      if (a) return painted(a) ? "button" : "link";
      if (el.closest("article,[class*=card i],[class*=tile i]")) return "card";
      if (el.closest("img,picture,video,canvas,svg,figure")) return "media";
      if (el.closest("section,header,footer,nav,main,aside")) return "section";
    } catch (e) {}
    return "other";
  };

  const record = (type, ev) => {
    const p = phase;
    if (!(p in CAPS) || counts[p] >= CAPS[p]) return;
    const el = ev.target;
    if (!el || el.nodeType !== 1) return;
    try {
      if (p === "hover") {
        // Only what the pointer set off: the element under it, or something inside one that is.
        const h = el.closest(":hover");
        if (!h || h === document.body || h === document.documentElement) return;
      }
      const raw = type === "animation" ? ev.animationName : ev.propertyName;
      const pseudo = ev.pseudoElement || "";
      let timing = null;
      let easing = "";
      for (const a of el.getAnimations(pseudo ? { subtree: true } : undefined)) {
        const eff = a.effect;
        if (!eff || eff.target !== el || (eff.pseudoElement || "") !== pseudo) continue;
        if ((type === "animation" ? a.animationName : a.transitionProperty) !== raw) continue;
        timing = eff.getTiming();
        // A CSS animation carries its timing function on its keyframes; the effect's own is always linear.
        if (type === "animation") {
          const frames = eff.getKeyframes ? eff.getKeyframes() : [];
          if (frames[0] && frames[0].easing) easing = frames[0].easing;
        }
        break;
      }
      if (!timing || typeof timing.duration !== "number" || !(timing.duration > 0)) return;
      let id = ids.get(el);
      if (!id) ids.set(el, (id = nextId++));
      counts[p]++;
      played.push({
        type,
        name: typeof raw === "string" && NAME.test(raw) ? raw : "",
        duration: Math.round(timing.duration),
        delay: Math.round(timing.delay || 0),
        easing: String(easing || timing.easing || "").slice(0, 80),
        iterations: timing.iterations === Infinity ? -1 : Number(timing.iterations) || 1,
        element: classOf(el),
        phase: p,
        target: id,
      });
    } catch (e) {}
  };
  document.addEventListener("animationstart", (ev) => record("animation", ev), true);
  document.addEventListener("transitionrun", (ev) => record("transition", ev), true);

  // The one way in and out: crawl.ts sets the phase, extract.js (and crawl.ts, after hovering) reads the list.
  const watch = Object.freeze({
    phase: (p) => {
      if (p === "load" || p === "scroll" || p === "hover" || p === "idle") phase = p;
    },
    read: () => played.slice(),
  });
  try {
    Object.defineProperty(window, "__boMotion", { value: watch });
  } catch (e) {}
})();
