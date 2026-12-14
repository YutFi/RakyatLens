// Browser checks for the Home "Today" parts: the Heads-up strip (warnings, river gauges, air quality), the rain strip,
// The location pop-up (locate-prompt.js) is marked as already asked for this visit, so it does not cover the page under test.
// the groceries card and the card order. Needs Playwright and a Chromium (not part of CI):
//   NODE_PATH=$(npm root -g) node tests/e2e/glance.e2e.mjs        (SHOTS=/dir saves screenshots)
// MetMalaysia and Open-Meteo are replaced by fixed answers inside the browser so the checks do not depend on today's weather;
// river gauges and air quality come from the preview server's sample readings. None of the numbers are real.
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import { start } from "./preview_server.mjs";

const results = [];
const check = (name, ok, extra = "") => { results.push([name, !!ok]); console.log((ok ? "PASS " : "FAIL ") + name + (ok ? "" : "  " + String(extra).slice(0, 400))); };
const fresh = await start(8171, "fresh");
const browser = await chromium.launch();

const myt = (offsetMin) => new Date(Date.now() + 8 * 3600000 + offsetMin * 60000).toISOString().slice(0, 19);
const warn = (over) => ({
  warning_issue: { issued: myt(-30), title_en: "Thunderstorms Warning", title_bm: "Amaran Ribut Petir" }, valid_from: myt(-60), valid_to: myt(180),
  heading_en: "Warning on Thunderstorms", heading_bm: "Amaran Ribut Petir",
  text_en: "Thunderstorms, heavy rain and strong winds are expected over the state of Selangor: Petaling, Klang.", text_bm: "Ribut petir dan hujan lebat dijangka di negeri Selangor: Petaling, Klang.", ...over,
});
const WARNINGS = [
  warn(),
  warn({ warning_issue: { issued: myt(-30), title_en: "Strong Winds and Rough Seas Warning", title_bm: "Amaran Angin Kencang dan Laut Bergelora" }, heading_en: "Warning on Strong Wind and Rough Seas", text_en: "waters of Selangor" }),
  warn({ warning_issue: { issued: myt(-30), title_en: "Heavy Rain Warning", title_bm: "Amaran Hujan Lebat" }, text_en: "Heavy rain over the state of Kelantan: Kota Bharu.", text_bm: "Hujan lebat di Kelantan." }),
  warn({ valid_from: myt(-300), valid_to: myt(-10), warning_issue: { issued: myt(-300), title_en: "Old Warning", title_bm: "x" } }),
];
const wx = (rain, code = 61) => ({ current: { time: myt(0).slice(0, 16), temperature_2m: 31, weather_code: code }, daily: { time: [0, 1, 2].map((d) => myt(d * 1440).slice(0, 10)), weather_code: [code, 95, 3], temperature_2m_max: [33, 32, 34], temperature_2m_min: [24, 24, 25], precipitation_probability_max: [rain, 85, 20] } });

async function open(prefs = {}, { warnings = WARNINGS, rain = 80, flood, aqi, warningsFail = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block" });
  await ctx.addInitScript(() => { try { sessionStorage.setItem("rl.locate.asked", "1"); } catch { /* storage blocked */ } });
  await ctx.addInitScript((p) => { if (!sessionStorage.getItem("seeded")) { for (const [k, v] of Object.entries(p)) localStorage.setItem("rl." + k, typeof v === "string" ? v : JSON.stringify(v)); sessionStorage.setItem("seeded", "1"); } }, prefs);
  const cors = { "access-control-allow-origin": "*" };
  await ctx.route("**/api.data.gov.my/weather/warning/**", (r) => warningsFail ? r.abort() : r.fulfill({ contentType: "application/json", headers: cors, body: JSON.stringify(warnings) }));
  await ctx.route("**/api.open-meteo.com/**", (r) => r.fulfill({ contentType: "application/json", headers: cors, body: JSON.stringify(wx(rain)) }));
  if (flood !== undefined) await ctx.route("**/api/flood", (r) => flood === null ? r.fulfill({ status: 503, contentType: "application/json", body: "{}" }) : r.fulfill({ contentType: "application/json", body: JSON.stringify(flood) }));
  if (aqi !== undefined) await ctx.route("**/api/aqi", (r) => aqi === null ? r.fulfill({ status: 503, contentType: "application/json", body: "{}" }) : r.fulfill({ contentType: "application/json", body: JSON.stringify(aqi) }));
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error" && !/status of 503|ERR_FAILED|Failed to load resource/.test(m.text())) errors.push(m.text()); });
  await page.goto("http://localhost:8171/");
  await page.waitForSelector("#headsup", { timeout: 10000 });
  await page.waitForSelector("#gro-card", { timeout: 10000 });
  return { ctx, page, errors };
}
const text = (page, sel) => page.locator(sel).first().innerText();
const order = (page) => page.$$eval(".rl-view > .rl-home-head > *, .rl-view > .rl-home-petrol > *, .rl-view > .rl-home-ask, .rl-view > .rl-stack > *", (els) => els.filter((e) => !e.classList.contains("rl-divider")).map((e) => e.id === "headsup" ? "headsup" : e.id === "overview" ? "overview" : e.classList.contains("rl-home-ask") ? "ask" : e.querySelector(".rl-hero") ? "fuel" : e.querySelector("#gro-card") ? "groceries" : e.querySelector("#area-card") ? "area" : e.id === "wx-anchor" ? "weather" : e.querySelector(".rl-brieflist") ? "brief" : "tools"));
const shot = async (page, name) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage: false }); };

try {
  // ---- Selangor, English, light: a storm warning that names the state, gauges at Danger and Alert, rain likely
  {
    const { ctx, page, errors } = await open({ lang: "en", theme: "light", area: { state: "selangor" } });
    const hu = await text(page, "#headsup");
    check("Heads-up is titled for the saved state", /Heads-up for Selangor/.test(hu), hu);
    check("the storm warning is shown with its end time, what it means and where it came from", /Thunderstorms Warning/.test(hu) && /Until/.test(hu) && /flash|flood low-lying|Heavy rain can flood/.test(hu) && /MetMalaysia/.test(hu) && /names Selangor/.test(hu), hu);
    check("it is marked as an official warning", /Official warning/.test(hu));
    check("sea warnings, another state's warning and an ended warning are left out", !/Rough Seas/.test(hu) && !/Heavy Rain Warning/.test(hu) && !/Old Warning/.test(hu), hu);
    check("river gauges for the state are counted and the highest is named", /River gauges in Selangor: 1 at Danger, 1 at Alert/.test(hu) && /Highest: Sample Bridge, Sg\. Sample \(Klang\), Danger/.test(hu), hu);
    check("the gauge line says what Danger means and names JPS", /Danger means the water is above/.test(hu) && /JPS Info Banjir/.test(hu));
    check("another state's gauge is not counted", !/Kelantan|Sample Gauge/.test(hu));
    check("good air quality is not shown as an alert", !/Air quality in/.test(hu));
    check("the full warning text opens from a disclosure", (await page.locator("#headsup details summary", { hasText: "Full warning text" }).count()) === 1);
    check("the strip says it is not a flood forecast and how the state is matched", /not a flood forecast/.test(await page.$$eval("#headsup .rl-more__body", (els) => els.map((e) => e.textContent).join(" "))));
    const o = await order(page);
    check("order: Heads-up, Malaysia today, petrol, the question box, then rain-likely weather before the rest, tools last", o[0] === "headsup" && o[1] === "overview" && o[2] === "fuel" && o[3] === "ask" && o[4] === "weather" && o[o.length - 1] === "tools", o.join());
    const w = await text(page, "#wx-anchor");
    check("weather: rain advice and a three-day strip with today and tomorrow", /Rain is likely today|It is raining near the capital/.test(w) && /Rain chance, next three days/.test(w) && /Today/.test(w) && /Tomorrow/.test(w) && /80%/.test(w) && /85%/.test(w), w);
    const hero = await text(page, ".rl-hero");
    check("petrol shows what the change means for a 50-litre fill", /filling 50 litres costs RM \d+\.\d\d (less|more) than it did that week/.test(hero), hero);
    const g = await text(page, "#gro-card");
    check("groceries: basket change in RM 100 terms, biggest rises, source and a link to Living", /costs [\d.]+% (more|less) than in/.test(g) && /RM 100/.test(g) && /Biggest rises/.test(g) && /PriceCatcher/.test(g) && /Source:/.test(g), g);
    check("groceries card links to the grocery section of Living", (await page.locator('#gro-card a[href="#/living?topic=groceries"]').count()) === 1);
    check("economy lines add what the inflation figure means in RM", /a typical basket that cost RM 100 a year ago costs about RM/.test(await text(page, ".rl-stack > .rl-slot .rl-brieflist")));
    check("no inline style attributes (CSP)", (await page.locator("[style]").count()) === 0);
    check("no console or page errors", errors.length === 0, errors.join(" | "));
    await shot(page, "home-en-light-warning");
    await ctx.close();
  }
  // ---- Sarawak: only air quality is high; no warning names it
  {
    const { ctx, page, errors } = await open({ lang: "en", theme: "light", area: { state: "sarawak" } }, { rain: 10 });
    const hu = await text(page, "#headsup");
    check("high air quality is a heads-up with a plain so-what and the model caveat", /Air quality in Kuching is unhealthy \(US AQI 160\)/.test(hu) && /cut down on long or hard outdoor activity/.test(hu), hu);
    await page.locator("#headsup summary").first().click();
    check("the air quality caveat says it is a model, not the official reading", /model estimate/.test(await page.$$eval("#headsup .rl-more__body", (els) => els.map((e) => e.textContent).join(" "))));
    check("no warning is invented for a state none names", !/Thunderstorms Warning/.test(hu) && !/River gauges/.test(hu), hu);
    const o = await order(page);
    check("dry weather: the area-less steady order has weather below groceries", o.indexOf("weather") > o.indexOf("groceries"), o.join());
    check("no errors (Sarawak)", errors.length === 0, errors.join(" | "));
    await ctx.close();
  }
  // ---- Johor: nothing active; an honest, dated all-clear that names what was checked
  {
    const { ctx, page } = await open({ lang: "en", theme: "light", area: { state: "johor" } }, { rain: 10 });
    const hu = await text(page, "#headsup");
    check("all clear says what was checked and when, without promising anything", /No active MetMalaysia warning names Johor, and no river gauge there is at Alert or above\. Checked \d/.test(hu), hu);
    await page.locator("#headsup summary").first().click();
    check("the all-clear notes it is a check of two feeds, not a promise", /not a promise/.test(await page.$$eval("#headsup .rl-more__body", (els) => els.map((e) => e.textContent).join(" "))));
    await ctx.close();
  }
  // ---- Feeds down: it must not look like an all-clear
  {
    const { ctx, page, errors } = await open({ lang: "en", area: { state: "selangor" } }, { warningsFail: true, flood: null, aqi: null });
    const hu = await text(page, "#headsup");
    check("feeds down: the strip says it could not check, and never says no warnings", /could not be checked right now/.test(hu) && !/No active|no river gauge/.test(hu), hu);
    check("no errors when the feeds fail", errors.length === 0, errors.join(" | "));
    await ctx.close();
  }
  // ---- Only some feeds read: no all-clear is claimed for the missing one
  {
    const { ctx, page } = await open({ lang: "en", area: { state: "johor" } }, { rain: 10, flood: null, aqi: null });
    const hu = await text(page, "#headsup");
    check("only warnings read: the all-clear covers warnings only", /No active MetMalaysia warning names Johor\. Checked/.test(hu) && !/river gauge/.test(hu), hu);
    await ctx.close();
  }
  // ---- A river feed older than 6 hours is not shown at all
  {
    const old = { updated: new Date(Date.now() - 8 * 3600000).toISOString(), at_risk: 1, states: [], stations: [{ name: "Old", state: "Selangor", status: "Danger", river: "R", district: "D", margin: -1 }] };
    const { ctx, page } = await open({ lang: "en", area: { state: "selangor" } }, { rain: 10, flood: old });
    const hu = await text(page, "#headsup");
    check("a river feed 8 hours old is not shown as current", !/River gauges in Selangor/.test(hu) && !/Old/.test(hu), hu);
    await ctx.close();
  }
  // ---- No state chosen: national
  {
    const { ctx, page } = await open({ lang: "en" }, { rain: 10 });
    const hu = await text(page, "#headsup");
    check("no state: national heading, land warnings in force, and gauges at Danger by state", /Heads-up for Malaysia/.test(hu) && /Thunderstorms Warning/.test(hu) && /River gauges at Danger level:/.test(hu) && /Selangor \(1 gauge\)/.test(hu) && !/Old Warning|Rough Seas/.test(hu), hu);
    const o = await order(page);
    check("no state: the weather card (only an invitation) goes below the economy", o.indexOf("weather") > o.indexOf("brief"), o.join());
    await ctx.close();
  }
  // ---- Bahasa Melayu, dark
  {
    const { ctx, page, errors } = await open({ lang: "ms", theme: "dark", area: { state: "selangor" } });
    const hu = await text(page, "#headsup");
    check("BM: title, warning in BM, end time, official-warning chip, river line", /Perhatian untuk Selangor/.test(hu) && /Amaran Ribut Petir/.test(hu) && /Sehingga/.test(hu) && /Amaran rasmi/.test(hu) && /Tolok sungai di Selangor: 1 pada tahap Bahaya, 1 pada tahap Waspada/.test(hu), hu);
    check("BM: no English left in the strip", !/Thunderstorms Warning|Until|River gauges|Heads-up/.test(hu), hu);
    const home = await text(page, "#view");
    check("BM: groceries, rain strip and tank line are in Malay", /Barangan runcit bulan ini/.test(home) && /Kebarangkalian hujan, tiga hari akan datang/.test(home) && /Hari ini/.test(home) && /Esok/.test(home) && /mengisi 50 liter/.test(home), home.slice(0, 600));
    check("BM: no missing-string markers anywhere on Home", !/\[[a-z]{2}_[a-z0-9_]+\]/.test(home), home.match(/\[[a-z]{2}_[a-z0-9_]+\]/g));
    check("no errors (BM, dark)", errors.length === 0, errors.join(" | "));
    await shot(page, "home-ms-dark-warning");
    await ctx.close();
  }
} finally {
  await browser.close(); fresh.close();
}
const bad = results.filter(([, ok]) => !ok);
console.log(`\n${results.length - bad.length}/${results.length} browser checks passed`);
process.exit(bad.length ? 1 : 0);
