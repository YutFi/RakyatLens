// Every page tells the reader, in one short line under its heading, what the page is for (English and Bahasa Melayu, phone and laptop).
// Needs Playwright and a Chromium:   NODE_PATH=$(npm root -g) node tests/e2e/pageguide.e2e.mjs
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import { start } from "./preview_server.mjs";

const results = [];
const check = (name, ok, extra = "") => { results.push([name, !!ok]); console.log((ok ? "PASS " : "FAIL ") + name + (ok ? "" : "  " + extra)); };
const PORT = 8173;
const srv = await start(PORT, "fresh");
const browser = await chromium.launch();
const ROUTES = ["home", "discover", "news", "grocery", "calculations", "settings"];
const MAX_WORDS = 20;   // brief on purpose: one plain line, not a paragraph

async function open(route, { lang, width, height }) {
  const ctx = await browser.newContext({ viewport: { width, height }, serviceWorkers: "block", reducedMotion: "reduce" });
  await ctx.addInitScript((l) => { localStorage.setItem("rl.setup", "done"); localStorage.setItem("rl.lang", l); localStorage.setItem("rl.area", JSON.stringify({ state: "selangor" })); }, lang);
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(`http://localhost:${PORT}/#/${route}`);
  await page.waitForSelector("#view h1", { timeout: 30000 });
  await page.waitForTimeout(500);
  return { ctx, page, errors };
}
/* The guide line is the first .rl-greet__sub that follows the heading and is not the live clock or the "Showing <state>" line. */
const guide = (page) => page.evaluate(() => {
  const h1 = document.querySelector("#view h1");
  const el = document.querySelector("#view .rl-pageguide") || h1.parentElement.querySelector(":scope > .rl-greet__sub") || h1.nextElementSibling;
  return el ? { text: el.textContent.trim(), top: el.getBoundingClientRect().top, h1Bottom: h1.getBoundingClientRect().bottom } : null;
});

try {
  const seen = new Map();
  for (const [lang, width, height] of [["en", 390, 844], ["ms", 390, 844], ["en", 1280, 800]]) {
    for (const route of ROUTES) {
      const { ctx, page, errors } = await open(route, { lang, width, height });
      const g = await guide(page);
      const words = g ? g.text.split(/\s+/).filter(Boolean).length : 0;
      const tag = `${route} (${lang}, ${width}px)`;
      check(`${tag}: a line under the heading says what the page is for`, g && words >= 4, JSON.stringify(g));
      check(`${tag}: it is brief (${MAX_WORDS} words or fewer)`, g && words <= MAX_WORDS, g && `${words} words: ${g.text}`);
      check(`${tag}: no missing-text marker, no page error`, g && !/undefined|\[\[|\{\w+\}|missing/i.test(g.text) && errors.length === 0, (g && g.text) + " " + errors.join("|"));
      if (lang === "en" && width === 390) seen.set(route, g && g.text);
      await ctx.close();
    }
  }
  check("each page has its own line (no two pages repeat the same sentence)", new Set(seen.values()).size === ROUTES.length, JSON.stringify([...seen]));
} catch (e) {
  results.push(["unexpected error", false]);
  console.log("FAIL unexpected error: " + (e && e.stack || e));
} finally {
  await browser.close();
  srv.close();
  const failed = results.filter(([, ok]) => !ok);
  console.log(`\n${results.length - failed.length} of ${results.length} checks passed`);
  process.exitCode = failed.length ? 1 : 0;
}
