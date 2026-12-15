/* Scroll reveal. A card that starts below the visible screen waits (a little low and see-through), then rises in as it scrolls
 * into view; cards that reach the screen together come in one after another. Opacity and translate only, so nothing shifts.
 * A card already on screen is left alone (it keeps its normal rise), and nothing here runs for anyone who asks for reduced motion,
 * or where IntersectionObserver is missing: the cards are simply shown. The classes are removed when the move ends, so a card
 * is an ordinary card afterwards (hover lift, tests and screenshots see it as usual). Pop-up sheets are never touched. */
const SELECTOR = ".rl-card, .rl-hero, .rl-dcat__head";
const MAX_STEP = 3;     // cards that arrive in one go are delayed by at most three steps
const FALLBACK_MS = 1200;

export const reducedMotion = (doc = document, win = window) =>
  doc.documentElement.dataset.motion === "reduce" ||
  (typeof win.matchMedia === "function" && win.matchMedia("(prefers-reduced-motion: reduce)").matches);

/* Pure rule, testable without a browser: does this element start hidden? Only when its top edge is clearly below the screen. */
export function startsHidden(top, viewportHeight) {
  return Number.isFinite(top) && Number.isFinite(viewportHeight) && top > viewportHeight * 0.96;
}

export function startReveal(view, { doc = document, win = window } = {}) {
  if (!view || typeof win.IntersectionObserver !== "function" || typeof win.MutationObserver !== "function") return null;
  const seen = new WeakSet();

  const done = (el) => el.classList.remove("rl-reveal", "rl-reveal--in", "rl-reveal--d1", "rl-reveal--d2", "rl-reveal--d3");
  const io = new win.IntersectionObserver((entries) => {
    let step = 0;
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      const el = e.target;
      io.unobserve(el);
      if (step > 0) el.classList.add("rl-reveal--d" + Math.min(step, MAX_STEP));
      step++;
      el.classList.add("rl-reveal--in");
      let finished = false;
      const end = () => { if (finished) return; finished = true; done(el); };
      el.addEventListener("transitionend", (ev) => { if (ev.target === el && ev.propertyName === "opacity") end(); });
      win.setTimeout(end, FALLBACK_MS);
    }
  }, { rootMargin: "0px 0px -6% 0px", threshold: 0 });

  function scan() {
    if (reducedMotion(doc, win)) return;
    const h = win.innerHeight || doc.documentElement.clientHeight;
    for (const el of view.querySelectorAll(SELECTOR)) {
      if (seen.has(el)) continue;
      seen.add(el);
      if (el.closest("dialog, .rl-sheet, .rl-reveal")) continue;
      if (!startsHidden(el.getBoundingClientRect().top, h)) continue;
      el.classList.remove("rl-rise", "rl-delay-1", "rl-delay-2", "rl-delay-3", "rl-delay-4", "rl-delay-5", "rl-delay-6");
      el.classList.add("rl-reveal");
      io.observe(el);
    }
  }
  const mo = new win.MutationObserver(scan);
  mo.observe(view, { childList: true, subtree: true });
  scan();
  return { stop() { mo.disconnect(); io.disconnect(); } };
}
