// Browser checks for the Discover screen (#/discover): five categories, each card leads with its insight, then the figures,
// the source line, an interactive chart (hover on a laptop, tap on a phone), and "See details". Old #/discover links still
// land here. Needs Playwright and a Chromium (not part of CI):
//   NODE_PATH=$(npm root -g) node tests/e2e/discover-categories.e2e.mjs --trace off
// Uses the preview server's sample data (old numbers with moved dates), so it checks behaviour, not real figures. The air
// quality feed (/api/aqi) is answered by the test itself, so the air card can be checked without the live Worker.
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import { start } from "./preview_server.mjs";

const check = (name, ok, extra = "") => { console.log((ok ? "PASS " : "FAIL ") + name + (ok ? "" : "  " + extra)); if (!ok) process.exitCode = 1; };
const port = 8161;
const server = await start(port, "fresh");
const browser = await chromium.launch();
const CATEGORY_TOPICS = ["gdp", "jobs", "inflation", "income", "population", "districts", "transport", "air", "states"];
const CHART_TOPICS = CATEGORY_TOPICS.filter((t) => t !== "inflation" && t !== "income");   // the inflation and income cards are figures and text, no chart
const aqiFeed = () => ({
  updated: new Date().toISOString(), reading_time: new Date().toISOString(),
  stations: [
    { name: "Kuala Lumpur", aqi: 166, pm25: "57.0", time: "" }, { name: "Kuching", aqi: 160, pm25: "57.5", time: "" },
    { name: "Miri", aqi: 99, pm25: "30.0", time: "" }, { name: "Ipoh", aqi: 119, pm25: "31.9", time: "" },
    { name: "Kota Kinabalu", aqi: 62, pm25: "15.0", time: "" },
  ],
});

async function open(hash, prefs = {}, opts = {}, { aqi = true } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block", ...opts });
  await ctx.addInitScript(() => { try { sessionStorage.setItem("rl.locate.asked", "1"); } catch { /* storage blocked */ } });
  await ctx.addInitScript((p) => { if (!sessionStorage.getItem("seeded")) { for (const [k, v] of Object.entries(p)) localStorage.setItem("rl." + k, typeof v === "string" ? v : JSON.stringify(v)); sessionStorage.setItem("seeded", "1"); } }, prefs);
  const page = await ctx.newPage();
  if (aqi) await page.route("**/api/aqi", (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(aqiFeed()) }));
  else await page.route("**/api/aqi", (r) => r.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ reason: "kv_error" }) }));
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error" && !/status of 503/.test(m.text())) errors.push(m.text()); });
  await page.goto(`http://localhost:${port}/${hash}`);
  await page.waitForSelector("#view h1");
  return { ctx, page, errors };
}
const loaded = (page) => page.waitForFunction(() => document.querySelectorAll(".rl-dc__grid .rl-card--loading").length === 0, null, { timeout: 20000 });
const chartValue = (page, topic) => page.evaluate((id) => {
  const c = document.querySelector("#dc-" + id + " canvas");
  const chart = c && globalThis.Chart && globalThis.Chart.getChart(c);
  if (!chart) return null;
  const tt = chart.tooltip;
  if (!tt || !tt.opacity || !tt.dataPoints || !tt.dataPoints.length) return "";
  const dp = tt.dataPoints[0];
  return dp.dataset.label + ": " + dp.parsed.y;
}, topic);

try {
  // ---- Phone, English, Selangor saved: the screen, its five categories and every card
  {
    const { ctx, page, errors } = await open("#/discover", { lang: "en", theme: "light", area: { state: "selangor" } });
    await loaded(page);
    await page.waitForFunction(() => [...document.querySelectorAll(".rl-dc__grid canvas")].length >= 7 && [...document.querySelectorAll(".rl-dc__grid canvas")].every((c) => globalThis.Chart && globalThis.Chart.getChart(c)), null, { timeout: 20000 });
    check("one h1, titled Discover, and the Discover tab is marked", (await page.locator("h1").count()) === 1 && (await page.locator("h1").innerText()) === "Discover"
      && (await page.getAttribute('.rl-tabbar__item[data-route="discover"]', "aria-current")) === "page");
    check("the tab bar has a Discover tab between Home and News, then Grocery", (await page.locator(".rl-tabbar__item").allInnerTexts()).join("|") === "Home|Discover|News|Grocery|Calculations|Settings", (await page.locator(".rl-tabbar__item").allInnerTexts()).join("|"));
    const cats = await page.evaluate(() => [...document.querySelectorAll("section.rl-dcat")].map((s) => s.querySelector("h2").innerText.trim()));
    check("five categories, in order", cats.length === 5 && cats[0] === "Economy and jobs" && cats[4] === "State comparisons", cats.join(" | "));
    const topics = await page.evaluate(() => [...document.querySelectorAll(".rl-dc__grid > .rl-slot")].map((el) => el.id.replace("dc-", "")));
    check("every card is there: " + CATEGORY_TOPICS.join(", "), CATEGORY_TOPICS.every((t) => topics.includes(t)) && topics.length === CATEGORY_TOPICS.length, topics.join(","));
    check("each card with a figure series has a chart", (await page.locator(".rl-dc__grid .rl-fcard canvas").count()) === CHART_TOPICS.length);
    // Insight first: the lead sentence comes before the chart in every card, and the source line is visible before See details.
    const order = await page.evaluate(() => [...document.querySelectorAll(".rl-dc__grid .rl-fcard")].map((card) => {
      const lead = card.querySelector(".rl-dc__lead"), canvas = card.querySelector("canvas"), src = card.querySelector(".rl-fcard__sec .rl-stat__source");
      return { lead: !!lead, chart: !!canvas, leadFirst: lead && canvas ? !!(lead.compareDocumentPosition(canvas) & Node.DOCUMENT_POSITION_FOLLOWING) : false, source: !!src && /Source:/.test(src.innerText), open: card.querySelector("details").open };
    }));
    check("every card leads with its insight, before the chart (cards with no chart: the insight is there)", order.length === CATEGORY_TOPICS.length && order.every((c) => c.lead && (!c.chart || c.leadFirst)), JSON.stringify(order));
    check("every card shows its source line without opening See details", order.every((c) => c.source) && order.every((c) => !c.open));
    check("the stats are compact: a figure label and a value", (await page.locator(".rl-dc__stat").count()) >= 12);
    check("the states card shows the picked state with its Selangor heading", /Selangor/.test(await page.locator("#dc-states").innerText()));
    check("charts give exact values on hover (population)", await (async () => {
      const c = page.locator("#dc-population canvas"); await c.scrollIntoViewIfNeeded(); const b = await c.boundingBox();
      await page.mouse.move(b.x + b.width * 0.9, b.y + b.height * 0.5); await page.waitForTimeout(250);
      return /^People \(millions\): \d/.test((await chartValue(page, "population")) || "");
    })(), "no tooltip");
    check("no inline style attributes in the cards (CSP; Chart.js sizes its own canvas)", (await page.locator("#view [style]:not(canvas)").count()) === 0);
    check("no horizontal scroll at 390px", await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    check("the air card names the worst state and says it is a model estimate", await (async () => {
      const full = await page.locator("#dc-air").evaluate((el) => el.textContent);   // textContent: the See details text is closed, so it is not in innerText
      return /The air is worst in W\.P\. Kuala Lumpur right now: AQI 166/.test(full) && /model estimate/.test(full);
    })());
    check("no console errors on the phone", errors.length === 0, errors.join(" / "));
    await ctx.close();
  }

  // ---- Old links: a card anchor, a state comparison, and the districts of one state
  {
    const a = await open("#/discover?topic=gdp", { lang: "en", theme: "light", area: { state: "selangor" } });
    await loaded(a.page);
    check("#/discover?topic=gdp focuses the economy card", (await a.page.evaluate(() => document.activeElement && document.activeElement.id)) === "dc-h-gdp", await a.page.evaluate(() => document.activeElement && document.activeElement.id));
    await a.ctx.close();
    const b = await open("#/discover?topic=states&states=selangor,johor", { lang: "en", theme: "light" });
    await loaded(b.page);
    const pressed = await b.page.evaluate(() => [...document.querySelectorAll('.rl-pick[aria-pressed="true"]')].map((x) => x.dataset.state).join(","));
    check("#/discover?topic=states&states=selangor,johor picks those two states", pressed.split(",").sort().join(",") === "johor,selangor", pressed);
    check("the picked states get their own headings and bullets", (await b.page.locator("#dc-states .rl-fgroup__name").count()) === 2 && (await b.page.locator("#dc-states .rl-fgroup ul.rl-bullets li").count()) >= 6);
    await b.ctx.close();
    const c = await open("#/discover?topic=districts&dstate=johor", { lang: "en", theme: "light" });
    await loaded(c.page);
    check("#/discover?topic=districts&dstate=johor shows Johor's districts", (await c.page.locator("#dc-dist-state").inputValue()) === "johor");
    await c.ctx.close();
  }

  // ---- Air card when the feed is down: the honest empty state, no number
  {
    const d = await open("#/discover", { lang: "en", theme: "light" }, {}, { aqi: false });
    await loaded(d.page);
    const txt = await d.page.locator("#dc-air").innerText();
    check("with the feed down, the air card says it is not available and shows no AQI number", /not available/i.test(txt) && !/AQI\s*\d/.test(txt), txt.slice(0, 200));
    await d.ctx.close();
  }

  // ---- Laptop: two cards across in a category, and the page does not scroll sideways
  {
    const e = await open("#/discover", { lang: "en", theme: "light", area: { state: "selangor" } }, { viewport: { width: 1280, height: 900 } });
    await loaded(e.page);
    const widths = await e.page.evaluate(() => {
      const pop = document.getElementById("dc-population").getBoundingClientRect().width, dist = document.getElementById("dc-districts").getBoundingClientRect();
      return { pop, distLeft: dist.left, popLeft: document.getElementById("dc-population").getBoundingClientRect().left };
    });
    check("on a laptop the population and districts cards sit side by side", Math.abs(widths.popLeft - widths.distLeft) > 100 || widths.distLeft > widths.popLeft, JSON.stringify(widths));
    check("no horizontal scroll at 1280px", await e.page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    await e.ctx.close();
  }

  // ---- Bahasa Melayu: the heading and a category title are translated, and no key is missing
  {
    const f = await open("#/discover", { lang: "ms", theme: "light" });
    await loaded(f.page);
    const txt = await f.page.locator("#view").innerText();
    check("BM: the screen heading and a category are in Bahasa Melayu", /Teroka/.test(await f.page.locator("h1").innerText()) && /Ekonomi dan pekerjaan/.test(txt), txt.slice(0, 120));
    check("BM: no missing-key markers", !/\b(dc_|dcat_)[a-z_0-9]+\b/.test(txt));
    check("BM: no console errors", f.errors.length === 0, f.errors.join(" / "));
    await f.ctx.close();
  }
} catch (e) {
  console.error(e);
  process.exitCode = 1;
} finally {
  await browser.close();
  await server.close?.();
  process.exit(process.exitCode || 0);
}
