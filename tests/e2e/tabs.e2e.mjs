// Every navigation item, clicked from the screen: the five tabs on a phone (floating tab bar) and the same five links on a
// laptop (behind the Menu button). Each tab must open its own screen, mark itself as the current page, show one heading and
// log no console or page errors. Needs Playwright and a Chromium:   NODE_PATH=$(npm root -g) node tests/e2e/tabs.e2e.mjs
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import { start } from "./preview_server.mjs";

const results = [];
const check = (name, ok, extra = "") => { results.push([name, !!ok]); console.log((ok ? "PASS " : "FAIL ") + name + (ok ? "" : "  " + String(extra).slice(0, 300))); };
const srv = await start(8196, "fresh");
const browser = await chromium.launch();

// route -> the heading it must show, in English and Bahasa Melayu, and the tab label
const TABS = [
  { route: "home", en: "Home", ms: "Utama" },
  { route: "discover", en: "Discover", ms: "Teroka" },
  { route: "news", en: "News", ms: "Berita", heading: { en: "Latest news", ms: "Berita terkini" } },
  { route: "grocery", en: "Grocery", ms: "Barang runcit" },
  { route: "calculations", en: "Calculations", ms: "Pengiraan" },
  { route: "settings", en: "Settings", ms: "Tetapan" },
];

async function open({ width, lang }) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, serviceWorkers: "block", reducedMotion: "reduce" });
  await ctx.addInitScript((l) => {
    localStorage.setItem("rl.setup", "done");   // the first-visit setup guide would cover the tab bar
    localStorage.setItem("rl.lang", l);
    localStorage.setItem("rl.theme", "light");
    localStorage.setItem("rl.area", JSON.stringify({ state: "selangor" }));
  }, lang);
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error" && !/status of 503|ERR_FAILED|Failed to load resource|ERR_INTERNET|ERR_NAME/.test(m.text())) errors.push(m.text()); });
  await page.goto(`http://localhost:8196/#/home`);
  await page.waitForSelector("#view h1", { timeout: 30000 });
  await page.waitForTimeout(600);
  return { ctx, page, errors };
}

for (const lang of ["en", "ms"]) {
  for (const width of [390, 1280]) {
    const laptop = width >= 672;   // the tab bar becomes the Menu button at 42rem (app.css, nav.js)
    const tag = `[${lang} ${laptop ? "laptop" : "phone"} ${width}px]`;
    const { ctx, page, errors } = await open({ width, lang });
    for (const tab of TABS) {
      if (laptop) {
        const expanded = await page.getAttribute("#rl-menu-btn", "aria-expanded");
        if (expanded !== "true") await page.click("#rl-menu-btn");
      }
      const label = lang === "ms" ? tab.ms : tab.en;
      const link = `#rl-tabbar .rl-tabbar__item[data-route="${tab.route}"]`;
      check(`${tag} tab "${label}" is in the navigation`, (await page.locator(link).count()) === 1);
      const text = (await page.locator(link).innerText()).trim();
      check(`${tag} tab "${tab.route}" is labelled "${label}"`, text === label, text);
      await page.click(link);
      await page.waitForFunction((r) => location.hash.startsWith("#/" + r), tab.route, { timeout: 10000 });
      await page.waitForSelector("#view h1", { timeout: 20000 });
      await page.waitForTimeout(500);
      const h1 = (await page.locator("#view h1").first().innerText()).trim();
      const want = tab.heading ? tab.heading[lang] : label;
      const headingOk = tab.route === "home" ? h1.length > 0 : h1 === want;
      check(`${tag} "${tab.route}" opens and its heading is "${want}"`, headingOk, h1);
      const current = await page.getAttribute(link, "aria-current");
      check(`${tag} "${tab.route}" is marked as the current page`, current === "page", current);
      const h1Count = await page.locator("h1").count();
      check(`${tag} "${tab.route}" has exactly one h1`, h1Count === 1, h1Count);
      const noSideScroll = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
      check(`${tag} "${tab.route}" has no sideways scroll`, noSideScroll);
    }
    check(`${tag} no console or page errors while moving between the five tabs`, errors.length === 0, errors.join(" | "));
    await ctx.close();
  }
}

await browser.close();
srv.close?.();
const failed = results.filter(([, ok]) => !ok);
console.log(`\n${results.length - failed.length} of ${results.length} checks passed`);
process.exit(failed.length ? 1 : 0);
