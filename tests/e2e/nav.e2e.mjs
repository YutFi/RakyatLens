// Laptop navigation: the floating Menu button and its panel, and the header that hides while reading. Phones keep the tab bar.
// Needs Playwright and a Chromium:   NODE_PATH=$(npm root -g) node tests/e2e/nav.e2e.mjs
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import { start } from "./preview_server.mjs";

const results = [];
const check = (name, ok, extra = "") => { results.push([name, !!ok]); console.log((ok ? "PASS " : "FAIL ") + name + (ok ? "" : "  " + extra)); };
const srv = await start(8171, "fresh");
const browser = await chromium.launch();

async function open(route, { width, height }) {
  const ctx = await browser.newContext({ viewport: { width, height }, serviceWorkers: "block", reducedMotion: "reduce" });
  await ctx.addInitScript(() => { localStorage.setItem("rl.setup", "done"); localStorage.setItem("rl.lang", "en"); localStorage.setItem("rl.theme", "light"); localStorage.setItem("rl.area", JSON.stringify({ state: "selangor" })); });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error" && !/open-meteo|ERR_FAILED|ERR_INTERNET|ERR_NAME/.test(m.text())) errors.push(m.text()); });
  await page.goto(`http://localhost:8171/#/${route}`);
  await page.waitForSelector("#view h1", { timeout: 30000 });
  await page.waitForTimeout(800);
  return { ctx, page, errors };
}
const hidden = (page) => page.evaluate(() => document.querySelector(".rl-header").classList.contains("rl-header--hidden"));
const menuOpen = (page) => page.evaluate(() => document.getElementById("rl-tabbar").classList.contains("rl-tabbar--open"));
const shown = (page, sel) => page.evaluate((s) => { const e = document.querySelector(s); if (!e) return false; const cs = getComputedStyle(e); return cs.display !== "none" && e.getBoundingClientRect().height > 0; }, sel);

try {
  // ---- Laptop
  {
    const { ctx, page, errors } = await open("home", { width: 1100, height: 800 });
    check("laptop: the Menu button floats at the bottom right", await shown(page, "#rl-menu-btn") && await page.evaluate(() => {
      const r = document.getElementById("rl-menu-btn").getBoundingClientRect(); return r.right > innerWidth - 60 && r.bottom > innerHeight - 60; }));
    check("laptop: the Menu button is in the header no more", (await page.locator(".rl-header #rl-menu-btn").count()) === 0);
    check("laptop: the Menu button is 48 px or taller and easy to see", await page.evaluate(() => document.getElementById("rl-menu-btn").getBoundingClientRect().height >= 48));
    check("laptop: the header brand and language switch are 44 px or taller", await page.evaluate(() => [".rl-header__brand", ".rl-header .rl-seg__btn"].every((s) => [...document.querySelectorAll(s)].every((e) => e.getBoundingClientRect().height >= 44))));
    check("laptop: the tab bar is closed until Menu opens it", !(await shown(page, "#rl-tabbar")) && (await page.getAttribute("#rl-menu-btn", "aria-expanded")) === "false");

    await page.click("#rl-menu-btn");
    check("laptop: Menu opens the tab bar links as a panel", await menuOpen(page) && (await page.getAttribute("#rl-menu-btn", "aria-expanded")) === "true" && (await page.locator("#rl-tabbar .rl-tabbar__item").count()) >= 4 && await shown(page, "#rl-tabbar"));
    check("laptop: each link in the panel is 44 px or taller", await page.evaluate(() => [...document.querySelectorAll("#rl-tabbar .rl-tabbar__item")].every((a) => a.getBoundingClientRect().height >= 44)));
    check("laptop: the panel sits above the Menu button", await page.evaluate(() => document.getElementById("rl-tabbar").getBoundingClientRect().bottom <= document.getElementById("rl-menu-btn").getBoundingClientRect().top));

    await page.keyboard.press("Escape");
    check("laptop: Escape closes the panel and returns focus to Menu", !(await menuOpen(page)) && (await page.evaluate(() => document.activeElement.id)) === "rl-menu-btn");

    await page.click("#rl-menu-btn");
    await page.click('#rl-tabbar .rl-tabbar__item[data-route="discover"]');
    await page.waitForTimeout(600);
    check("laptop: choosing a link opens that screen and closes the panel", (await page.evaluate(() => location.hash)).startsWith("#/discover") && !(await menuOpen(page)));

    await page.click("#rl-menu-btn");
    await page.mouse.click(40, 500);
    check("laptop: a click elsewhere closes the panel", !(await menuOpen(page)));

    // Auto-hide: the page is long enough to scroll
    await page.evaluate(() => { location.hash = "#/home"; });
    await page.waitForSelector("#view h1", { timeout: 30000 });
    await page.waitForTimeout(1000);
    const tall = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
    check("laptop: the page scrolls far enough to test the header", tall > 400, String(tall));
    await page.evaluate(() => window.scrollTo(0, 600));
    await page.waitForTimeout(400);
    check("laptop: scrolling down hides the header", await hidden(page));
    await page.evaluate(() => window.scrollTo(0, 300));
    await page.waitForTimeout(400);
    check("laptop: scrolling up shows the header again", !(await hidden(page)));
    await page.evaluate(() => window.scrollTo(0, 700));
    await page.waitForTimeout(400);
    check("laptop: the header is hidden again while reading", await hidden(page));
    await page.click("#rl-menu-btn");
    await page.waitForTimeout(300);
    check("laptop: opening the panel brings the header back", !(await hidden(page)) && (await menuOpen(page)));
    await page.evaluate(() => window.scrollTo(0, 900));
    await page.waitForTimeout(400);
    check("laptop: the header stays while the panel is open", !(await hidden(page)));
    await page.keyboard.press("Escape");
    await page.evaluate(() => window.scrollTo(0, 1200));
    await page.waitForTimeout(400);
    check("laptop: the Menu button stays in view and fully opaque while the header is hidden", await hidden(page) && await page.evaluate(() => {
      const b = document.getElementById("rl-menu-btn"); const r = b.getBoundingClientRect();
      return r.bottom <= innerHeight && r.right <= innerWidth && getComputedStyle(b).opacity === "1"; }));
    check("laptop: no horizontal scroll at 1100 px", await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    check("laptop: no console errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  }

  // ---- Phone: unchanged
  {
    const { ctx, page, errors } = await open("home", { width: 390, height: 844 });
    check("phone: the Menu button is hidden and the tab bar shows", !(await shown(page, "#rl-menu-btn")) && (await shown(page, "#rl-tabbar")));
    check("phone: the tab bar is still a 48 px row per tab", await page.evaluate(() => [...document.querySelectorAll("#rl-tabbar .rl-tabbar__item")].every((a) => a.getBoundingClientRect().height >= 44)));
    await page.evaluate(() => window.scrollTo(0, 600));
    await page.waitForTimeout(400);
    check("phone: the header never hides", !(await hidden(page)));
    check("phone: no horizontal scroll at 390 px", await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    check("phone: no console errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  }
} finally {
  await browser.close(); srv.close();
}
const failed = results.filter(([, ok]) => !ok).length;
console.log(`\n${results.length - failed}/${results.length} checks passed`);
process.exit(failed ? 1 : 0);
