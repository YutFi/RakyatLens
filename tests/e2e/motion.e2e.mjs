// Browser checks for the design pass: aurora background, scroll reveal, slide between tabs, sliding tab bubble, reduced motion.
//   NODE_PATH=$(npm root -g) node tests/e2e/motion.e2e.mjs
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import { start } from "./preview_server.mjs";

const results = [];
const check = (name, ok, extra = "") => { results.push([name, !!ok]); console.log((ok ? "PASS " : "FAIL ") + name + (ok ? "" : "  " + extra)); };
const srv = await start(8151, "fresh");
const browser = await chromium.launch();

async function open(hash, { reduced = false, w = 390, h = 844, theme = "light" } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, serviceWorkers: "block", reducedMotion: reduced ? "reduce" : "no-preference" });
  await ctx.addInitScript((t) => { try { sessionStorage.setItem("rl.locate.asked", "1"); localStorage.setItem("rl.theme", t); localStorage.setItem("rl.lang", "en"); localStorage.setItem("rl.area", JSON.stringify({ state: "selangor" })); } catch { /* storage blocked */ } }, theme);
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(`http://localhost:8151/${hash}`);
  await page.waitForSelector("#view h1");
  return { ctx, page, errors };
}

try {
  // ---- aurora and cards
  for (const theme of ["light", "dark"]) {
    const { ctx, page } = await open("", { theme });
    await page.waitForSelector(".rl-hero");
    const bg = await page.evaluate(() => getComputedStyle(document.body, "::before").backgroundImage);
    check(`${theme}: aurora layer paints gradients`, /radial-gradient/.test(bg), bg.slice(0, 80));
    check(`${theme}: aurora is behind the content and does not take taps`, await page.evaluate(() => { const c = getComputedStyle(document.body, "::before"); return c.position === "fixed" && c.zIndex === "-1" && c.pointerEvents === "none"; }));
    check(`${theme}: no inline style attributes (CSP)`, (await page.locator("[style]").count()) === 0);
    await ctx.close();
  }
  {
    const { ctx, page } = await open("");
    await page.evaluate(() => document.documentElement.setAttribute("data-glass", "off"));
    await page.waitForTimeout(600);   // the colour change is a 240 ms transition
    check("Simple look: aurora does not move", await page.evaluate(() => getComputedStyle(document.body, "::before").animationName === "none"));
    check("Simple look: cards are solid", await page.evaluate(() => { const c = getComputedStyle(document.querySelector(".rl-card")).backgroundColor; return /^rgb\(/.test(c) && !/\//.test(c); }));
    await ctx.close();
  }

  // ---- scroll reveal
  {
    const { ctx, page, errors } = await open("");
    await page.waitForSelector(".rl-brief", { timeout: 8000 });
    const below = await page.evaluate(() => { const e = [...document.querySelectorAll("#view .rl-card, #view .rl-hero")].find((x) => x.getBoundingClientRect().top > innerHeight * 1.2); return e ? e.className : ""; });
    check("a card below the screen waits to be revealed", /rl-reveal/.test(below), below);
    const H = await page.evaluate(() => document.documentElement.scrollHeight);
    for (let y = 0; y < H; y += 300) { await page.evaluate((y) => window.scrollTo(0, y), y); await page.waitForTimeout(120); }
    await page.waitForTimeout(1600);
    check("after scrolling down, every card is shown and the reveal classes are gone", await page.evaluate(() => document.querySelectorAll(".rl-reveal, .rl-reveal--in").length === 0));
    check("every card is fully opaque", await page.evaluate(() => [...document.querySelectorAll("#view .rl-card")].every((e) => getComputedStyle(e).opacity === "1")));
    check("no page errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  }
  {
    const { ctx, page } = await open("", { reduced: true });
    await page.waitForSelector(".rl-brief", { timeout: 8000 });
    check("reduced motion: nothing is held back for reveal", await page.evaluate(() => document.querySelectorAll(".rl-reveal").length === 0));
    check("reduced motion: aurora does not move", await page.evaluate(() => getComputedStyle(document.body, "::before").animationName === "none"));
    await ctx.close();
  }

  // ---- slide between tabs, sliding bubble
  {
    const { ctx, page } = await open("");
    await page.click('.rl-tabbar__item[data-route="grocery"]');
    await page.waitForFunction(() => document.body.dataset.route === "grocery" && document.querySelector("#view h1")?.textContent === "Grocery");
    check("moving forward sets the screen to slide in from the right", (await page.getAttribute("#view", "data-dir")) === "fwd");
    await page.click('.rl-tabbar__item[data-route="discover"]');
    await page.waitForFunction(() => document.body.dataset.route === "discover" && document.querySelector("#view h1")?.textContent === "Discover");
    check("moving back sets the screen to slide in from the left", (await page.getAttribute("#view", "data-dir")) === "back");
    await page.waitForTimeout(700);
    const t = await page.evaluate(() => { const r = getComputedStyle(document.querySelector(".rl-tabbar"), "::before"); return { translate: r.translate, opacity: r.opacity, width: r.width }; });
    check("tab bubble sits under the active tab (second of six)", t.opacity === "1" && /^100%/.test(t.translate), JSON.stringify(t));
    const box = await page.evaluate(() => { const a = document.querySelector('.rl-tabbar__item[aria-current="page"]').getBoundingClientRect(); return [a.left, a.width]; });
    check("the active tab is 44 px or more tall to tap", await page.evaluate(() => document.querySelector('.rl-tabbar__item[aria-current="page"]').getBoundingClientRect().height >= 44), JSON.stringify(box));
    await ctx.close();
  }
} finally {
  await browser.close();
  srv.close?.();
}
const failed = results.filter(([, ok]) => !ok).length;
console.log(`\n${results.length - failed} of ${results.length} checks passed`);
process.exit(failed ? 1 : 0);
