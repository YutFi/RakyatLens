// Browser checks for the Discover screen. Needs Playwright and a Chromium (not part of CI):
//   NODE_PATH=$(npm root -g) node tests/e2e/discover.e2e.mjs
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
const loaded = (page) => page.waitForFunction(() => document.querySelectorAll(".rl-card--loading").length === 0, null, { timeout: 15000 });
const text = (page, sel) => page.locator(sel).first().innerText();

try {
  // ---- English, light, state chosen
  {
    const { ctx, page, errors } = await open(8141, "#/discover", { lang: "en", theme: "light", area: { state: "selangor" } },
      {}, () => { navigator.share = async (d) => { window.__shared = d; }; });
    await loaded(page);
    const body = await text(page, "#view");
    check("one h1 and the Discover tab is marked", (await page.locator("h1").count()) === 1 && (await page.getAttribute('.rl-tabbar__item[data-route="discover"]', "aria-current")) === "page");
    for (const id of ["population", "gdp", "jobs", "states", "districts", "tourism", "transport"]) check("card present: " + id, (await page.locator("#dc-" + id).count()) === 1);
    check("population card: sentence, source, period, coverage, updated", /million people live in Malaysia/.test(await text(page, "#dc-population")) && /Source: OpenDOSM · Year \d{4} · Malaysia \(national\) · Updated/.test(await text(page, "#dc-population")), await text(page, "#dc-population"));
    check("economy card says real GDP growth with its quarter", /The economy (grew|shrank) [\d.]+% in Q[1-4] \d{4}/.test(await text(page, "#dc-gdp")) && /Real GDP in the quarter: RM [\d.,]+ billion/.test(await text(page, "#dc-gdp")));
    check("jobs card shows rate, participation and people in work", /unemployed in/.test(await text(page, "#dc-jobs")) && /working or looking for work/.test(await text(page, "#dc-jobs")) && /million people were in work/.test(await text(page, "#dc-jobs")));
    check("tourism and vehicles cards carry their sources", /Source: Tourism Malaysia/.test(await text(page, "#dc-tourism")) && /Source: data\.gov\.my \(JPJ\)/.test(await text(page, "#dc-transport")));
    check("no cost-of-living claim, and the explorer is linked", /does not rank states by cost of living/.test(body) && (await page.locator('a[href="/explorer"]').count()) >= 1);
    check("no inline style attributes before a chart opens", (await page.locator("[style]").count()) === 0);
    check("no horizontal scroll at 390px", await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));

    // Explain this: three written parts, licence and publisher link
    await page.locator("#dc-gdp summary", { hasText: "Explain this" }).click();
    const ex = await text(page, "#dc-gdp .rl-dc__explain");
    check("Explain this gives meaning, why and comparison, plus licence", /What it means/.test(ex) && /Why you may care/.test(ex) && /How it compares/.test(ex) && /Licence: CC BY 4\.0/.test(ex), ex);
    check("explain text stays inside what the data holds (real GDP, national figure)", /price rises are taken out/.test(ex) && /national figure/.test(ex));

    // Chart: loads Chart.js only now
    check("Chart.js is not loaded until a chart is opened", !(await page.evaluate(() => !!window.Chart)));
    await page.locator("#dc-population summary", { hasText: "See the chart" }).click();
    await page.waitForFunction(() => !!window.Chart && document.querySelector("#dc-population canvas") && document.querySelector("#dc-population canvas").width > 0, null, { timeout: 10000 });
    check("chart draws, has a text alternative and a table for screen readers", /Line chart of Malaysia's population/.test(await page.getAttribute("#dc-population canvas", "aria-label")) && (await page.locator("#dc-population table.rl-table").count()) === 1);

    // Compare states: Selangor is chosen from My area; add two, then hit the limit
    check("My area state is preselected", (await page.getAttribute('.rl-pick[data-state="selangor"]', "aria-pressed")) === "true");
    await page.click('.rl-pick[data-state="johor"]');
    await page.click('.rl-pick[data-state="perak"]');
    let tbl = await text(page, "#dc-states table");
    check("table lists each chosen state with people, change and 65+ share", /Selangor/.test(tbl) && /Johor/.test(tbl) && /Perak/.test(tbl) && /million/.test(tbl) && /%/.test(tbl), tbl);
    await page.click('.rl-pick[data-state="sabah"]');
    await page.click('.rl-pick[data-state="kedah"]');
    check("a fifth state is refused with a message", /up to 4/.test(await text(page, "#dc-states .rl-card .rl-stat__source[role=status]")) && (await page.getAttribute('.rl-pick[data-state="kedah"]', "aria-pressed")) === "false");
    check("the choice is kept in the address", /states=selangor%2Cjohor%2Cperak%2Csabah/.test(page.url()), page.url());
    check("a chosen state is marked by a tick and a word-free state, not colour alone", await page.evaluate(() => getComputedStyle(document.querySelector('.rl-pick[data-state="johor"]'), "::before").content.includes("✓")));
    await page.locator("#dc-states summary", { hasText: "Explain this" }).click();
    check("state explanation compares only the chosen states", /times as many people as/.test(await text(page, "#dc-states .rl-dc__explain")));
    await page.click('.rl-pick[data-state="selangor"]'); await page.click('.rl-pick[data-state="johor"]'); await page.click('.rl-pick[data-state="perak"]'); await page.click('.rl-pick[data-state="sabah"]');
    check("with nothing chosen it asks for a state, no numbers", /Pick a state above/.test(await text(page, "#dc-states .rl-dc__results")) && (await page.locator("#dc-states table").count()) === 0);

    // Districts
    check("districts follow My area", (await page.inputValue("#dc-dist-state")) === "selangor" && /Petaling/.test(await text(page, "#dc-districts")));
    await page.selectOption("#dc-dist-state", "wp-putrajaya");
    await page.waitForFunction(() => /has no districts in our data/.test(document.querySelector("#dc-districts").textContent));
    check("a federal territory says it has no districts", true);
    await page.selectOption("#dc-dist-state", "sabah");
    await page.waitForSelector("#dc-districts .rl-dc__row");
    check("Sabah shows its biggest districts first with a 'show all' button", (await page.locator("#dc-districts .rl-dc__row").count()) === 8 && (await page.locator("#dc-districts button", { hasText: "Show all" }).count()) === 1);
    await page.locator("#dc-districts button", { hasText: "Show all" }).click();
    await page.waitForFunction(() => document.querySelectorAll("#dc-districts .rl-dc__row").length > 8);
    check("show all lists every district", true);

    // Share: native sheet when there is one
    await page.locator("#dc-gdp .rl-dc__share button").click();
    await page.waitForFunction(() => !!window.__shared);
    const shared = await page.evaluate(() => window.__shared);
    check("native share gets a deep link to the card and the headline", /#\/discover\?topic=gdp$/.test(shared.url) && /The economy/.test(shared.text), JSON.stringify(shared));
    check("share confirms", /Shared/.test(await text(page, "#dc-gdp .rl-dc__status")));
    check("no console errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  }

  // ---- Share falls back to copying the link
  {
    const { ctx, page } = await open(8141, "#/discover", { lang: "en" }, { permissions: ["clipboard-read", "clipboard-write"] }, () => { Object.defineProperty(navigator, "share", { value: undefined }); });
    await loaded(page);
    await page.locator("#dc-jobs .rl-dc__share button").click();
    await page.waitForFunction(() => /Link copied/.test(document.querySelector("#dc-jobs .rl-dc__status").textContent));
    const clip = await page.evaluate(() => navigator.clipboard.readText());
    check("without a share sheet the link is copied", /#\/discover\?topic=jobs$/.test(clip), clip);
    await ctx.close();
  }

  // ---- Deep link and the Ask box
  {
    const { ctx, page } = await open(8141, "#/discover?topic=jobs&q=unemployment", { lang: "en" });
    await loaded(page);
    await page.waitForFunction(() => window.scrollY > 200, null, { timeout: 5000 });
    check("a deep link scrolls to its card", true);
    check("the question is echoed", /You asked: “unemployment”/.test(await text(page, "#view")));
    await ctx.close();
    const b = await open(8141, "#/home", { lang: "en" });
    await b.page.fill("#ask-input", "unemployment rate");
    await b.page.press("#ask-input", "Enter");
    await b.page.waitForSelector(".rl-answer:not(.rl-card--loading)");
    check("Ask box answers an unemployment question on Home, with a link to the Jobs card", /unemployed in/.test(await text(b.page, ".rl-answer")) && /topic=jobs/.test(await b.page.getAttribute('.rl-answer a[href*="discover"]', "href")));
    await b.page.click('.rl-answer a[href*="discover"]');
    await b.page.waitForSelector("#dc-jobs");
    check("the link opens the Jobs card", /#\/discover\?topic=jobs/.test(b.page.url()));
    await b.ctx.close();
  }

  // ---- Bahasa Melayu, dark
  {
    const { ctx, page, errors } = await open(8141, "#/discover", { lang: "ms", theme: "dark", area: { state: "johor" } });
    await loaded(page);
    const body = await text(page, "#view");
    check("BM text, no missing-key markers", /Terokai Malaysia/.test(body) && /Pekerjaan/.test(body) && /Kenderaan baharu/.test(body) && !/\[dc_|\[src_/.test(body), body.slice(0, 300));
    check("BM source line", /Sumber: OpenDOSM/.test(await text(page, "#dc-population")), await text(page, "#dc-population"));
    await page.locator("#dc-jobs summary", { hasText: "Lihat carta" }).click();
    await page.waitForFunction(() => !!window.Chart && document.querySelector("#dc-jobs canvas").width > 0, null, { timeout: 10000 });
    const before = await page.evaluate(() => Chart.getChart(document.querySelector("#dc-jobs canvas")).data.datasets[0].borderColor);
    await page.evaluate(() => document.documentElement.setAttribute("data-theme", "light"));
    await page.waitForFunction((b) => Chart.getChart(document.querySelector("#dc-jobs canvas")).data.datasets[0].borderColor !== b, before);
    check("charts follow a theme change", true);
    // switching language rebuilds the screen in the other language
    await page.click('.rl-header [data-lang="en"]');
    await page.waitForFunction(() => /Explore Malaysia/.test(document.body.textContent));
    check("language switch updates the screen without reload", true);
    check("no console errors in BM", errors.length === 0, errors.join(" | "));
    await ctx.close();
  }

  // ---- Data down: honest empty states, no numbers
  {
    const { ctx, page } = await open(8142, "#/discover", { lang: "en", area: { state: "perak" } });
    await loaded(page);
    const body = await text(page, "#view");
    check("every data card says unavailable", ["Population is not available", "The economy figure is not available", "Jobs figures are not available", "State figures are not available", "District figures are not available", "Tourism figures are not available", "Vehicle registrations are not available"].every((s) => body.includes(s)), body.slice(0, 400));
    check("no figure is shown while the data is down", !/\d+(\.\d+)? million|[\d.]+%|RM [\d.]+ billion/.test(body.replace(/Pick up to 4|Aged 65\+/g, "")), body);
    check("retry is offered", (await page.locator("button", { hasText: "Try again" }).count()) >= 1);
    check("the explorer link and the 'does not show' note remain", /does not rank states by cost of living/.test(body));
    await ctx.close();
  }

  // ---- Narrow phone, reduced motion
  {
    const { ctx, page } = await open(8141, "#/discover", { lang: "ms" }, { reducedMotion: "reduce", viewport: { width: 320, height: 640 } });
    await loaded(page);
    await page.click('.rl-pick[data-state="johor"]').catch(() => {});
    check("no horizontal scroll at 320px in BM", await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    const dur = await page.locator("#dc-population .rl-card").evaluate((e) => parseFloat(getComputedStyle(e).animationDuration));
    check("reduced motion removes card animation time", dur < 0.001, String(dur));
    await page.locator("#dc-population summary", { hasText: "Lihat carta" }).click();
    await page.waitForFunction(() => !!window.Chart && Chart.getChart(document.querySelector("#dc-population canvas")), null, { timeout: 10000 });
    check("chart animation is off with reduced motion", await page.evaluate(() => Chart.getChart(document.querySelector("#dc-population canvas")).options.animation === false));
    await ctx.close();
  }
} finally {
  await browser.close(); fresh.close(); down.close();
}
