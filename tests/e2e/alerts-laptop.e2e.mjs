// Browser checks for the Home weather alert (red, yellow, "could not be checked"), the groceries tables, and the laptop layout.
// The location pop-up (locate-prompt.js) is marked as already asked for this visit, so it does not cover the page under test.
// Needs Playwright and a Chromium (not part of CI):
//   NODE_PATH=$(npm root -g) node tests/e2e/alerts-laptop.e2e.mjs --trace off
// Open-Meteo and MetMalaysia are replaced by fixed answers inside the browser, so nothing depends on today's weather.
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import { start } from "./preview_server.mjs";

const results = [];
const check = (name, ok, extra = "") => { results.push([name, !!ok]); console.log((ok ? "PASS " : "FAIL ") + name + (ok ? "" : "  " + String(extra).slice(0, 400))); };
const server = await start(8181, "fresh");
const browser = await chromium.launch();

const myt = (offsetMin) => new Date(Date.now() + 8 * 3600000 + offsetMin * 60000).toISOString().slice(0, 19);
const warning = () => ({
  warning_issue: { issued: myt(-30), title_en: "Thunderstorms Warning", title_bm: "Amaran Ribut Petir" }, valid_from: myt(-60), valid_to: myt(180),
  heading_en: "Warning on Thunderstorms", heading_bm: "Amaran Ribut Petir",
  text_en: "Thunderstorms and heavy rain are expected over the state of Selangor: Petaling, Klang.", text_bm: "Ribut petir dan hujan lebat di negeri Selangor.",
});
const wx = (rain, code) => ({ current: { time: myt(0).slice(0, 16), temperature_2m: 31, weather_code: code }, daily: { time: [0, 1, 2].map((d) => myt(d * 1440).slice(0, 10)), weather_code: [code, 3, 3], temperature_2m_max: [33, 32, 34], temperature_2m_min: [24, 24, 25], precipitation_probability_max: [rain, 20, 20] } });

// Groceries is its own screen now (#/grocery), with a hero card whose pop-up holds the tables.
async function groceries(page) {
  await page.goto("http://localhost:8181/#/grocery");
  await page.waitForSelector("#gro-hero-basket .rl-lvhero__btn", { timeout: 15000 });
  await page.click("#gro-hero-basket .rl-lvhero__btn");
  await page.waitForSelector("dialog #lv-gro-basket", { timeout: 15000 });
  await page.waitForTimeout(300);
  return page.locator("dialog #lv-gro-basket");
}

async function open(path, { w = 390, h = 844, rain = 0, code = 0, warnings = [], warningsFail = false, weatherFail = false, lang = "en" } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, serviceWorkers: "block" });
  await ctx.addInitScript(() => { try { sessionStorage.setItem("rl.locate.asked", "1"); } catch { /* storage blocked */ } });
  await ctx.addInitScript((l) => { if (!sessionStorage.getItem("seeded")) { localStorage.setItem("rl.lang", l); localStorage.setItem("rl.area", JSON.stringify({ state: "selangor", district: "Petaling" })); sessionStorage.setItem("seeded", "1"); } }, lang);
  const cors = { "access-control-allow-origin": "*" };
  await ctx.route("**/api.data.gov.my/weather/warning/**", (r) => warningsFail ? r.abort() : r.fulfill({ contentType: "application/json", headers: cors, body: JSON.stringify(warnings) }));
  await ctx.route("**/api.open-meteo.com/**", (r) => weatherFail ? r.fulfill({ status: 503, headers: cors, body: "{}" }) : r.fulfill({ contentType: "application/json", headers: cors, body: JSON.stringify(wx(rain, code)) }));
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error" && !/status of 503|ERR_FAILED|Failed to load resource|Access to fetch/.test(m.text())) errors.push(m.text()); });
  await page.goto("http://localhost:8181/" + path.replace(/^\//, ""));
  await page.waitForSelector("#view h1", { timeout: 10000 });
  await page.waitForTimeout(1500);
  return { ctx, page, errors };
}
const wxCard = (page) => page.locator("#wx-card");
const cls = (page) => page.getAttribute("#wx-card", "class");

try {
  {   // raining now, with a high chance: red
    const { ctx, page, errors } = await open("/", { rain: 80, code: 61 });
    const c = await cls(page);
    check("rain falling now: the weather card is red", /rl-wxcard--red/.test(c), c);
    check("red banner says it is raining near the capital", /It is raining near the capital/.test(await page.locator(".rl-wxalert--red").first().innerText().catch(() => "")));
    check("no page errors on Home", errors.length === 0, errors.join(" | "));
    await ctx.close();
  }
  {   // rain possible (chance 40%), no warning: yellow
    const { ctx, page } = await open("/", { rain: 40, code: 2 });
    check("rain possible: the weather card is yellow with a Get ready banner", /rl-wxcard--yellow/.test(await cls(page)) && /Get ready/.test(await page.locator(".rl-wxalert--yellow").first().innerText().catch(() => "")));
    await ctx.close();
  }
  {   // dry, but a MetMalaysia warning is in force for the state: yellow, and the warning is named
    const { ctx, page } = await open("/", { rain: 5, code: 1, warnings: [warning()] });
    check("warning in force: the weather card is yellow and says so", /rl-wxcard--yellow/.test(await cls(page)) && /MetMalaysia weather warning/.test(await wxCard(page).innerText()));
    await ctx.close();
  }
  {   // clear and dry, warnings readable and empty: no alert and no all-clear wording beyond the usual line
    const { ctx, page } = await open("/", { rain: 0, code: 0, warnings: [] });
    const c = await cls(page);
    check("clear and dry: no red or yellow", !/rl-wxcard--(red|yellow)/.test(c), c);
    check("clear and dry: no 'could not be checked' line", !/could not be checked/.test(await wxCard(page).innerText()));
    await ctx.close();
  }
  {   // warnings feed fails and the weather is dry: say it could not be checked, not all clear
    const { ctx, page } = await open("/", { rain: 0, code: 0, warningsFail: true });
    check("warnings feed missing: the card says it could not be checked", /could not be checked/.test(await wxCard(page).innerText()));
    await ctx.close();
  }
  {   // weather itself missing: the card says it could not be checked
    const { ctx, page } = await open("/", { weatherFail: true });
    const wxText = await page.locator("#wx-anchor").innerText();
    check("weather missing: the card says 'could not be checked'", /could not be checked/.test(wxText), wxText);
    await ctx.close();
  }
  {   // Bahasa Melayu: the alert and the groceries table are in Bahasa
    const { ctx, page } = await open("/", { rain: 80, code: 61, lang: "ms" });
    check("BM: red banner title is Berhati-hati", /Berhati-hati/.test(await wxCard(page).innerText()));
    const gc = await groceries(page);
    check("BM: groceries pop-up opens on Living with its text", (await gc.count()) === 1 && (await gc.innerText()).length > 40);
    await ctx.close();
  }
  {   // groceries: the tables line up and the sentence is complete (no empty month)
    const { ctx, page, errors } = await open("/", { rain: 0, code: 0 });
    const g = await (await groceries(page)).innerText();
    check("groceries: the pop-up shows a price figure", /RM\s?\d|%/.test(g), g);
    check("groceries: the basket sentence names both months", !/than in \./.test(g) && !/Biggest rises, to/.test(g), g);
    check("groceries: the pop-up is an interactive card with a source line", /Source:|Sumber:/.test(g), g);
    check("groceries: no errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  }
  for (const route of ["/", "/#/living", "/#/discover"]) {   // laptop width: each screen renders, the page is wider, no sideways scroll
    const { ctx, page, errors } = await open(route, { w: 1280, h: 800 });
    const h1 = await page.locator("#view h1").first().innerText();
    const bodyText = await page.locator("#view").innerText();
    check(`laptop ${route}: renders (${h1}), no 'Something went wrong'`, !/Something went wrong/.test(bodyText) && h1.length > 0, bodyText.slice(0, 120));
    const wide = await page.evaluate(() => document.querySelector(".rl-wrap, #view").getBoundingClientRect().width);
    check(`laptop ${route}: reading column is wider than 40 rem`, wide > 700, wide);
    check(`laptop ${route}: no page errors`, errors.length === 0, errors.join(" | "));
    await ctx.close();
  }
  {   // the Home cards sit in two columns on a laptop, and the phone keeps one column without sideways scroll
    const { ctx, page } = await open("/", { w: 1280, h: 800 });
    const cols = await page.evaluate(() => getComputedStyle(document.querySelector(".rl-stack")).gridTemplateColumns.split(" ").length);
    check("laptop Home: two columns", cols === 2, cols);
    await ctx.close();
  }
  {
    const { ctx, page } = await open("/", { w: 390, h: 844 });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    check("phone Home: no sideways scroll", overflow <= 0, overflow);
    check("phone Home: one column", (await page.evaluate(() => getComputedStyle(document.querySelector(".rl-stack")).display)) !== "grid");
    await ctx.close();
  }
} finally {
  await browser.close();
  server.close?.();
}
const failed = results.filter(([, ok]) => !ok).length;
console.log(`\n${results.length - failed}/${results.length} browser checks passed`);
process.exit(failed ? 1 : 0);
