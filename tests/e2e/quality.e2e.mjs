// Accessibility, language and layout checks at phone sizes, all four screens, light and dark, English and BM.
// The location pop-up (locate-prompt.js) is marked as already asked for this visit, so it does not cover the page under test.
// Needs Playwright and a Chromium (not part of CI):   NODE_PATH=$(npm root -g) node tests/e2e/quality.e2e.mjs
// Optional: AXE=/path/to/axe.min.js adds an axe-core scan (npm i axe-core somewhere outside the repo).
// These are automated checks only. They do not replace a screen reader, a real phone, or a native BM reviewer.
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import { start } from "./preview_server.mjs";

const results = [];
const check = (name, ok, extra = "") => { results.push([name, !!ok]); console.log((ok ? "PASS " : "FAIL ") + name + (ok ? "" : "  " + extra)); };
const srv = await start(8161, "fresh");
const browser = await chromium.launch();
const ROUTES = ["home", "discover", "grocery", "calculations", "settings"];

async function open(route, { lang = "en", theme = "light", width = 390, height = 844, reducedMotion = "no-preference", throttle = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, serviceWorkers: "block", reducedMotion });
  await ctx.addInitScript(() => { try { sessionStorage.setItem("rl.locate.asked", "1"); } catch { /* storage blocked */ } });
  await ctx.addInitScript(([l, th]) => {
    localStorage.setItem("rl.lang", l); localStorage.setItem("rl.theme", th); localStorage.setItem("rl.area", JSON.stringify({ state: "selangor" }));
    window.__cls = 0;
    new PerformanceObserver((list) => { for (const e of list.getEntries()) if (!e.hadRecentInput) window.__cls += e.value; }).observe({ type: "layout-shift", buffered: true });
  }, [lang, theme]);
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error" && !/open-meteo|ERR_FAILED|ERR_INTERNET|ERR_NAME/.test(m.text())) errors.push(m.text()); });
  if (throttle) {
    const cdp = await ctx.newCDPSession(page);
    await cdp.send("Network.enable");
    await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 300, downloadThroughput: 80 * 1024, uploadThroughput: 20 * 1024 });
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  }
  await page.goto(`http://localhost:8161/#/${route}`);
  await page.waitForSelector("#view h1", { timeout: 30000 });
  await page.waitForTimeout(throttle ? 7000 : 2500);
  return { ctx, page, errors };
}

try {
  // ---- Layout and tap targets, every screen
  for (const route of ROUTES) {
    const { ctx, page, errors } = await open(route);
    await page.evaluate(() => document.querySelectorAll("details").forEach((d) => (d.open = true)));
    const small = await page.evaluate(() => [...document.querySelectorAll("a[href],button,select,summary,[role=button]")].filter((e) => {
      const cs = getComputedStyle(e); if (cs.display === "none" || cs.visibility === "hidden" || e.closest(".rl-sr-only,.rl-skip,[hidden]")) return false;
      const r = e.getBoundingClientRect(); if (!r.width) return false;
      if (e.tagName === "A" && cs.display === "inline") return false;      // a link inside a sentence
      return r.height < 43.5 || r.width < 43.5;
    }).map((e) => `${e.tagName.toLowerCase()} "${(e.textContent || e.getAttribute("aria-label") || "").trim().slice(0, 20)}" ${Math.round(e.getBoundingClientRect().width)}x${Math.round(e.getBoundingClientRect().height)}`));
    check(`${route}: every button, select and block link is at least 44 px`, small.length === 0, small.join("; "));
    check(`${route}: one h1, a main landmark, every nav labelled`, (await page.locator("h1").count()) === 1 && (await page.locator("main").count()) === 1 && (await page.locator("nav").count()) >= 1 && (await page.locator("nav:not([aria-label])").count()) === 0);
    const styled = await page.evaluate(() => [...document.querySelectorAll("#view [style]")].filter((e) => !e.closest("canvas, [class*=chart]") && e.tagName !== "CANVAS").map((e) => e.tagName + "." + e.className));
    check(`${route}: no inline style attributes (Chart.js sizes its own canvas once a chart is opened)`, styled.length === 0, styled.join(", "));
    const noName = await page.evaluate(() => [...document.querySelectorAll("button,a[href],input,select")].filter((e) => !e.closest("[hidden]") && !(e.getAttribute("aria-label") || e.getAttribute("aria-labelledby") || (e.labels && e.labels.length) || e.textContent.trim() || e.title)).map((e) => e.outerHTML.slice(0, 60)));
    check(`${route}: every control has an accessible name`, noName.length === 0, noName.join("; "));
    check(`${route}: no console errors`, errors.length === 0, errors.join(" | "));
    await ctx.close();
  }

  // ---- Narrow phone (320 px) and landscape-height phone
  for (const route of ROUTES) {
    const { ctx, page } = await open(route, { width: 320, height: 640 });
    check(`${route}: no sideways scrolling at 320 px`, await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), String(await page.evaluate(() => document.documentElement.scrollWidth)));
    await ctx.close();
  }

  // ---- Layout shift on a slow phone (4x CPU, ~80 KB/s, 300 ms latency)
  for (const route of ROUTES) {
    const { ctx, page } = await open(route, { throttle: true });
    const cls = await page.evaluate(() => window.__cls);
    check(`${route}: layout shift stays under 0.05 on a slow connection (measured ${cls.toFixed(3)})`, cls < 0.05);
    await ctx.close();
  }

  // ---- Keyboard: skip link, tab order reaches the tab bar, focus is visible, no trap
  {
    const { ctx, page } = await open("home");
    await page.evaluate(() => { document.activeElement && document.activeElement.blur(); });
    await page.keyboard.press("Tab");
    check("first Tab stop is the skip link and it becomes visible", await page.evaluate(() => { const a = document.activeElement; return a && a.classList.contains("rl-skip") && a.getBoundingClientRect().top >= 0; }));
    await page.keyboard.press("Enter");
    check("skip link moves focus into the content", await page.evaluate(() => document.activeElement && document.activeElement.id === "view"));
    const stops = new Set(); let tabbar = false, ringless = [];
    for (let i = 0; i < 80; i++) {
      await page.keyboard.press("Tab");
      const s = await page.evaluate(() => {
        const e = document.activeElement; if (!e || e === document.body) return null;
        if (e.getAttribute('tabindex') === '-1') return null;   // headings and #view take focus from code, not from Tab
        const cs = getComputedStyle(e), field = e.closest(".rl-field");
        const fcs = field ? getComputedStyle(field) : null;
        const ring = (cs.outlineStyle !== "none" && parseFloat(cs.outlineWidth) > 0) || (cs.boxShadow !== "none") || (fcs && fcs.boxShadow !== "none") || (e.closest(".rl-choice") && getComputedStyle(e.closest(".rl-choice")).outlineStyle !== "none");
        return { k: e.tagName + (e.textContent || "").trim().slice(0, 15) + Math.round(e.getBoundingClientRect().x) + "," + Math.round(e.getBoundingClientRect().y + scrollY), tab: !!e.closest(".rl-tabbar"), ring: !!ring, name: e.tagName + ' "' + (e.textContent || "").trim().slice(0, 15) + '"' };
      });
      if (!s) continue; stops.add(s.k);
      if (s.tab) tabbar = true; if (!s.ring) ringless.push(s.name);
      if (tabbar && s.tab && /Settings|Tetapan/.test(s.name)) break;   // the last stop of the page
    }
    check("Tab reaches the bottom tab bar (no keyboard trap)", tabbar, [...stops].join(","));
    check("every focused control shows a focus ring", ringless.length === 0, ringless.join(", "));
    await ctx.close();
  }

  // ---- Reduced motion: nothing animates or transitions for longer than a blink
  {
    const { ctx, page } = await open("home", { reducedMotion: "reduce" });
    const bad = await page.evaluate(() => [...document.querySelectorAll("body *")].filter((e) => {
      const cs = getComputedStyle(e);
      const dur = (v) => Math.max(0, ...v.split(",").map((x) => parseFloat(x) * (x.includes("ms") ? 1 : 1000)));
      return (cs.animationName !== "none" && dur(cs.animationDuration) > 50 && cs.animationIterationCount !== "1") || dur(cs.transitionDuration) > 50;
    }).slice(0, 5).map((e) => e.tagName + "." + e.className));
    check("reduced motion: no looping animation and no transition over 50 ms", bad.length === 0, bad.join(", "));
    await ctx.close();
  }

  // ---- BM: no missing keys, no English UI leaking, on every screen with details opened
  for (const route of ROUTES) {
    const { ctx, page } = await open(route, { lang: "ms" });
    await page.evaluate(() => document.querySelectorAll("details").forEach((d) => (d.open = true)));
    const text = await page.evaluate(() => document.body.innerText);
    check(`${route} in BM: no missing string keys like [dc_x]`, !/\[[a-z]{1,4}_[a-z0-9_]+\]/.test(text), (text.match(/\[[a-z]{1,4}_[a-z0-9_]+\]/g) || []).join());
    const eng = (text.match(/\b(You are offline|Try again|Not available|Source:|Updated|Explain this|Settings|Loading)\b/g) || []);
    check(`${route} in BM: none of the common English interface words appear`, eng.length === 0, eng.join());
    check(`${route} in BM: html lang is ms`, (await page.getAttribute("html", "lang")) === "ms");
    await ctx.close();
  }

  // ---- Optional axe scan
  if (process.env.AXE) {
    for (const theme of ["light", "dark"]) for (const lang of ["en", "ms"]) for (const route of ROUTES) {
      const { ctx, page } = await open(route, { lang, theme });
      await page.addScriptTag({ path: process.env.AXE });
      const v = await page.evaluate(() => axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa", "best-practice"] } }).then((r) => r.violations.map((x) => x.id + " x" + x.nodes.length)));
      check(`axe ${theme}/${lang}/${route}: no violations`, v.length === 0, v.join(", "));
      await ctx.close();
    }
  }
} finally {
  await browser.close(); srv.close();
}
const failed = results.filter(([, ok]) => !ok).length;
console.log(`\n${results.length - failed}/${results.length} checks passed`);
process.exit(failed ? 1 : 0);
