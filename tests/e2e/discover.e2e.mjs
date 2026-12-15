// Browser checks for "Malaysia in numbers", which now sits on the Living screen: one short card per topic with an interactive
// chart (hover on a laptop, tap on a phone, the exact value shows) and a "See details" dropdown for the rest. Needs Playwright
// and a Chromium (not part of CI):
//   NODE_PATH=$(npm root -g) node tests/e2e/discover.e2e.mjs --trace off
// The location pop-up (locate-prompt.js) is marked as already asked for this visit, so it does not cover the page under test.
// Uses the preview server's sample data (old numbers with moved dates), so it checks behaviour, not real figures.
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import { start } from "./preview_server.mjs";

const check = (name, ok, extra = "") => { console.log((ok ? "PASS " : "FAIL ") + name + (ok ? "" : "  " + extra)); if (!ok) process.exitCode = 1; };
const fresh = await start(8141, "fresh");
const down = await start(8142, "down");
const browser = await chromium.launch();

async function open(port, hash, prefs = {}, opts = {}, init = null) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block", ...opts });
  await ctx.addInitScript(() => { try { sessionStorage.setItem("rl.locate.asked", "1"); } catch { /* storage blocked */ } });
  await ctx.addInitScript((p) => { if (!sessionStorage.getItem("seeded")) { for (const [k, v] of Object.entries(p)) localStorage.setItem("rl." + k, typeof v === "string" ? v : JSON.stringify(v)); sessionStorage.setItem("seeded", "1"); } }, prefs);
  if (init) await ctx.addInitScript(init);
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error" && !/status of 503/.test(m.text())) errors.push(m.text()); });
  await page.goto(`http://localhost:${port}/${hash}`);
  await page.waitForSelector("#view h1");
  return { ctx, page, errors };
}
const loaded = (page) => page.waitForFunction(() => document.querySelectorAll("#malaysia-numbers .rl-card--loading").length === 0, null, { timeout: 15000 });
const text = (page, sel) => page.locator(sel).first().innerText();
const order = (page) => page.evaluate(() => [...document.querySelectorAll(".rl-dc__grid > .rl-slot")].map((el) => el.id.replace("dc-", "")));
const chartValue = (page, topic) => page.evaluate((id) => {
  const c = document.querySelector("#dc-" + id + " canvas");
  const chart = c && globalThis.Chart && globalThis.Chart.getChart(c);
  if (!chart) return null;
  // The tooltip's own data points: what is shown on screen right now (empty while hidden).
  const tt = chart.tooltip;
  if (!tt || !tt.opacity || !tt.dataPoints || !tt.dataPoints.length) return "";
  const dp = tt.dataPoints[0];
  return dp.dataset.label + ": " + dp.parsed.y;
}, topic);

try {
  // ---- English, light, Selangor saved: Living shows the section, charts and dropdowns
  {
    const { ctx, page, errors } = await open(8141, "#/living", { lang: "en", theme: "light", area: { state: "selangor" } });
    await loaded(page);
    await page.waitForFunction(() => [...document.querySelectorAll("#malaysia-numbers canvas")].length >= 6 && [...document.querySelectorAll("#malaysia-numbers canvas")].every((c) => globalThis.Chart && globalThis.Chart.getChart(c)), null, { timeout: 15000 });
    check("one h1 and the Living tab is marked", (await page.locator("h1").count()) === 1 && (await page.getAttribute('.rl-tabbar__item[data-route="living"]', "aria-current")) === "page");
    check("Malaysia in numbers is on Living, with its heading", (await page.locator("#malaysia-numbers h2").first().innerText()) === "Malaysia in numbers");
    check("Calculations no longer has the section", await (async () => {
      const other = await open(8141, "#/calculations", { lang: "en", theme: "light" });
      await loaded(other.page).catch(() => {});
      const has = (await other.page.locator("#malaysia-numbers").count()) === 0 && (await other.page.locator("#dc-population").count()) === 0;
      await other.ctx.close();
      return has;
    })());
    for (const id of ["population", "gdp", "jobs", "states", "districts", "tourism", "transport"]) {
      check("card with a chart: " + id, (await page.locator(`#dc-${id} .rl-fcard canvas`).count()) === 1);
    }
    check("with Selangor saved: population, then compare states and districts come first", (await order(page)).join() === "population,states,districts,gdp,jobs,tourism,transport", (await order(page)).join());
    check("cards are short: no source line or explain text until See details is opened", await page.evaluate(() => {
      const grid = document.querySelector(".rl-dc__grid");
      const visible = [...grid.querySelectorAll(".rl-fcard__sec")].map((s) => s.innerText).join(" ");
      return !/Source:/.test(visible) && !/What it means/.test(visible);
    }));
    check("every card has one See details dropdown, closed", (await page.locator("#malaysia-numbers details.rl-more:not([open]) > summary").count()) === 7 && (await page.locator("#malaysia-numbers details.rl-more[open]").count()) === 0);
    check("the chart sits on the card and says how to read it", (await page.locator("#dc-gdp .rl-dc__chart").count()) === 1 && /Hover over the chart/.test(await text(page, "#dc-gdp")));

    // Hover on a laptop: the exact value and the KPI name show
    const c = page.locator("#dc-population canvas");
    await c.scrollIntoViewIfNeeded();
    const box = await c.boundingBox();
    await page.mouse.move(box.x + box.width * 0.9, box.y + box.height * 0.5);
    await page.waitForTimeout(250);
    const hover = await chartValue(page, "population");
    check("hover on the population chart shows the KPI and the exact value", /^People \(millions\): \d+(\.\d+)?$/.test(hover || ""), hover);
    const gdpHover = await (async () => {
      const g = page.locator("#dc-gdp canvas"); await g.scrollIntoViewIfNeeded(); const gb = await g.boundingBox();
      await page.mouse.move(gb.x + gb.width * 0.9, gb.y + gb.height * 0.5); await page.waitForTimeout(250);
      return chartValue(page, "gdp");
    })();
    check("hover on the economy chart shows the quarter's growth with its unit", /^Change from the same quarter a year earlier \(%\): [+−\-]?\d/.test(gdpHover || "") || /: -?\d/.test(gdpHover || ""), gdpHover);

    // See details: the dropdown opens and shows the source, period, coverage, what it means, and the licence
    await page.locator("#dc-population summary").click();
    const det = await text(page, "#dc-population .rl-fcard__more");
    check("See details shows what it means, why, the source line and the licence", /What it means/.test(det) && /Why you may care/.test(det) && /Source: OpenDOSM/.test(det) && /Licence: CC BY 4\.0/.test(det), det);
    check("no pop-up opens for a card", (await page.locator("dialog.rl-sheet").count()) === 0);

    // States: the picks are inside See details; picking changes the chart and the grouped list
    await page.locator("#dc-states summary").click();
    await page.locator('#dc-states .rl-pick[data-state="kedah"]').click();
    await page.waitForTimeout(300);
    const statesLegend = await page.evaluate(() => { const c = document.querySelector("#dc-states canvas"); const ch = c && globalThis.Chart.getChart(c); return ch ? ch.data.datasets.map((d) => d.label) : null; });
    check("picking a state adds it to the states chart", Array.isArray(statesLegend) && statesLegend.some((x) => /Kedah/.test(x)) && statesLegend.some((x) => /Selangor/.test(x)), JSON.stringify(statesLegend));
    const groups = await page.evaluate(() => [...document.querySelectorAll("#dc-states .rl-fgroup__name")].map((x) => x.textContent));
    check("the states list is grouped by state, with a heading each", groups.includes("Selangor") && groups.includes("Kedah"), groups.join("|"));
    check("the states list uses bullets under each state", (await page.locator("#dc-states .rl-fgroup ul.rl-bullets li").count()) >= 6);

    // Districts: choosing a state lists its districts under the state name
    await page.locator("#dc-districts summary").click();
    await page.selectOption("#dc-districts select", "sabah");
    await page.waitForSelector("#dc-districts .rl-fgroup__name");
    const dGroup = await text(page, "#dc-districts .rl-fgroup");
    check("the districts list is under the state name, as bullets", /^Sabah/.test(dGroup) && (await page.locator("#dc-districts .rl-fgroup ul.rl-bullets li").count()) === 8, dGroup);
    check("the districts card shows the chosen state", /Sabah/.test(await text(page, "#dc-districts")));

    // Tourism and new vehicles have their own charts
    check("tourism and vehicles cards have charts and details", (await page.locator("#dc-tourism .rl-fcard__more").count()) === 1 && (await page.locator("#dc-transport canvas").count()) === 1);

    // Chart.js sets its own canvas size; the page's markup has no style attributes.
    check("no inline style attributes in the cards (CSP)", (await page.locator("#malaysia-numbers [style]:not(canvas)").count()) === 0);
    check("no cost-of-living claim, and the explorer is linked", /does not show|not rank states|does not rank states/.test(await text(page, "#malaysia-numbers")) && (await page.locator('#malaysia-numbers a[href="/explorer"]').count()) === 1);
    check("no horizontal scroll at 390px", await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    check("no console errors on Living", errors.length === 0, errors.join(" | "));
    await ctx.close();
  }

  // ---- Phone with touch: tapping a point shows its exact value (no hover on a phone)
  {
    const { ctx, page, errors } = await open(8141, "#/living", { lang: "en", theme: "light" }, { hasTouch: true });
    await loaded(page);
    await page.waitForFunction(() => { const c = document.querySelector("#dc-population canvas"); return c && globalThis.Chart && globalThis.Chart.getChart(c); }, null, { timeout: 15000 });
    const c = page.locator("#dc-population canvas");
    await c.scrollIntoViewIfNeeded();
    const box = await c.boundingBox();
    await page.touchscreen.tap(box.x + box.width * 0.85, box.y + box.height * 0.5);
    await page.waitForTimeout(250);
    const tapped = await chartValue(page, "population");
    check("a tap on the phone chart shows the exact value", /^People \(millions\): \d/.test(tapped || ""), tapped);
    check("no console errors on the phone", errors.length === 0, errors.join(" | "));
    await ctx.close();
  }

  // ---- Deep link: #/living?topic=gdp brings that card to the top and focuses its heading
  {
    const { ctx, page } = await open(8141, "#/living?topic=gdp", { lang: "en", theme: "light" });
    await loaded(page);
    await page.waitForTimeout(900);
    const focused = await page.evaluate(() => document.activeElement && document.activeElement.closest && !!document.activeElement.closest("#dc-gdp"));
    check("a link to the economy card focuses that card", focused);
    await ctx.close();
  }

  // ---- Old Calculations links with a topic land on Living
  {
    const { ctx, page } = await open(8141, "#/calculations?topic=jobs", { lang: "en", theme: "light" });
    await loaded(page).catch(() => {});
    check("#/calculations?topic=jobs shows the Living screen with the section", (await page.locator("#malaysia-numbers").count()) === 1 && (await page.getAttribute('.rl-tabbar__item[data-route="living"]', "aria-current")) === "page");
    await ctx.close();
  }

  // ---- Unavailable data: the card says Not available, with a chip and Try again inside See details
  {
    const { ctx, page } = await open(8142, "#/living", { lang: "en", theme: "light" });
    await page.waitForFunction(() => document.querySelectorAll("#malaysia-numbers .rl-card--loading").length === 0, null, { timeout: 15000 });
    const tour = await text(page, "#dc-tourism");
    check("tourism says Not available when its data is missing, with no number", /Not available/.test(tour) && !/visitors from abroad ·/.test(tour), tour);
    check("the unavailable card offers Try again in See details", (await page.locator("#dc-tourism button", { hasText: "Try again" }).count()) === 1);
    await ctx.close();
  }

  // ---- Malay: the section is in Bahasa Melayu and the charts still show values
  {
    const { ctx, page, errors } = await open(8141, "#/living", { lang: "ms", theme: "light" });
    await loaded(page);
    check("BM: the section heading is in Bahasa Melayu", (await page.locator("#malaysia-numbers h2").first().innerText()) === "Malaysia dalam angka");
    check("BM: no missing-key markers", !/\{[a-z_0-9]+\}|dc_[a-z_]+/.test(await text(page, "#malaysia-numbers")));
    check("BM: no console errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  }
} finally {
  await browser.close();
  fresh.close?.();
  down.close?.();
}
