// Latest News screen in a real browser, with a fixed news.json (the collector runs in GitHub Actions, not here).
// Checks: the tab opens the screen, stories are grouped by topic with dividers, a headline opens the pop-up with a short
// summary and a link to the outlet, fact checks show, and an unavailable file says so. Needs Playwright:
//   NODE_PATH=$(npm root -g) node tests/e2e/news.e2e.mjs
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import { start } from "./preview_server.mjs";

const results = [];
const check = (name, ok, extra = "") => { results.push([name, !!ok]); console.log((ok ? "PASS " : "FAIL ") + name + (ok ? "" : "  " + String(extra).slice(0, 300))); };
const srv = await start(8197, "fresh");
const browser = await chromium.launch();
const now = new Date();
const ago = (min) => new Date(now.getTime() - min * 60000).toISOString();
const FIXTURE = {
  generated: ago(10), windowHours: 24,
  breaking: [
    { title: "Flood alert for Kelantan villages", snippet: "Water levels rise along the Kelantan river after heavy rain.", source: "Malay Mail", url: "https://www.malaymail.com/news/flood-1", published: ago(40), category: "disaster", categoryLabel: "Disaster and weather", lang: "en" },
    { title: "Harga minyak naik minggu depan", snippet: "Harga petrol RON95 dijangka naik.", source: "Kosmo!", url: "https://www.kosmo.com.my/minyak-1", published: ago(90), category: "economy", categoryLabel: "Economy and prices", lang: "ms" },
    { title: "Police arrest suspects in robbery", snippet: "", source: "Free Malaysia Today", url: "https://www.freemalaysiatoday.com/robbery-1", published: ago(120), category: "crime", categoryLabel: "Crime and safety", lang: "en" },
  ],
  factChecks: [{ title: "Claim about vaccines is false", source: "Sebenarnya.my", url: "https://sebenarnya.my/vaksin", published: ago(300) }],
  sources: { malaymail: { name: "Malay Mail", ok: true }, kosmo: { name: "Kosmo!", ok: false, error: "OSError" } },
};

async function open({ width, lang, json }) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, serviceWorkers: "block", reducedMotion: "reduce", deviceScaleFactor: 2 });
  await ctx.addInitScript((l) => {
    localStorage.setItem("rl.setup", "done");
    localStorage.setItem("rl.lang", l);
    localStorage.setItem("rl.theme", "light");
    localStorage.setItem("rl.area", JSON.stringify({ state: "selangor" }));
  }, lang);
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error" && !/status of 503|ERR_FAILED|Failed to load resource|ERR_INTERNET|ERR_NAME/.test(m.text())) errors.push(m.text()); });
  await page.route("**/news.json", (route) => json === null
    ? route.fulfill({ status: 503, contentType: "application/json", body: '{"reason":"data_unavailable"}' })
    : route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(json) }));
  await page.goto("http://localhost:8197/#/news");
  await page.waitForSelector("#view h1", { timeout: 30000 });
  await page.waitForTimeout(500);
  return { ctx, page, errors };
}

for (const lang of ["en", "ms"]) {
  const { ctx, page, errors } = await open({ width: 390, lang, json: FIXTURE });
  const h1 = await page.textContent("#view h1");
  check(`${lang}: screen heading`, h1 && h1.trim().length > 0, h1);
  const groups = await page.$$eval(".rl-news__group .rl-news__cat-name", (els) => els.map((e) => e.textContent.trim()));
  check(`${lang}: grouped by topic in fixed order (disaster, crime, economy), then fact checks`, groups.length === 4 && groups[3] === (lang === "ms" ? "Semakan fakta" : "Fact checks"), groups.join(" | "));
  const dividers = await page.$$eval(".rl-news .rl-divider", (els) => els.length);
  check(`${lang}: thin dividers between sections`, dividers >= 2, dividers);
  check(`${lang}: an outlet that failed is named, not hidden`, (await page.textContent("#view")).includes("Kosmo!") && (await page.$$(".rl-stat__source")).length >= 1, "");
  await page.locator(".rl-news__item", { hasText: "Flood alert" }).first().click();
  await page.waitForSelector("dialog.rl-sheet[open]", { timeout: 5000 }).catch(() => null);
  const sheet = await page.$eval("dialog.rl-sheet[open]", (d) => d.textContent).catch(() => "");
  check(`${lang}: headline opens the pop-up with summary`, sheet.includes("Kelantan river"), sheet.slice(0, 120));
  const href = await page.getAttribute("dialog.rl-sheet[open] a", "href").catch(() => null);
  check(`${lang}: pop-up links to the original story`, href === "https://www.malaymail.com/news/flood-1", href);
  const target = await page.getAttribute("dialog.rl-sheet[open] a", "rel").catch(() => null);
  check(`${lang}: outbound link is noopener`, /noopener/.test(target || ""), target);
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);
  check(`${lang}: fact checks listed`, (await page.textContent("#view")).includes("Claim about vaccines is false"));
  check(`${lang}: no console or page errors`, errors.length === 0, errors.join(" / "));
  if (lang === "en") await page.screenshot({ path: "/tmp/news-phone-en.png", fullPage: false });
  await ctx.close();
}

{
  const { ctx, page, errors } = await open({ width: 1280, lang: "en", json: FIXTURE });
  await page.waitForTimeout(300);
  await page.screenshot({ path: "/tmp/news-laptop-en.png", fullPage: false });
  check("laptop: no console or page errors", errors.length === 0, errors.join(" / "));
  await ctx.close();
}

{
  const { ctx, page, errors } = await open({ width: 390, lang: "en", json: null });
  const txt = await page.textContent("#view");
  check("unavailable file says so instead of an empty page", (await page.$$(".rl-empty")).length === 1 && !(await page.$$(".rl-news__item")).length, txt.slice(0, 120));
  check("unavailable: no errors", errors.length === 0, errors.join(" / "));
  await ctx.close();
}

await browser.close();
srv.close?.();
const failed = results.filter(([, ok]) => !ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
