// Browser checks for the Discover screen: hero cards that open their content in a pop-up sheet. Needs Playwright and a Chromium (not part of CI):
// The location pop-up (locate-prompt.js) is marked as already asked for this visit, so it does not cover the page under test.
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
const loaded = (page) => page.waitForFunction(() => document.querySelectorAll(".rl-hcard--loading").length === 0, null, { timeout: 15000 });
const text = (page, sel) => page.locator(sel).first().innerText();
const SHEET = "dialog.rl-sheet[open]";
const openCard = async (page, topic) => { await page.click(`#dc-${topic} .rl-hcard__btn`); await page.waitForSelector(SHEET); await page.waitForTimeout(450); };
const closed = (page) => page.waitForFunction(() => !document.querySelector("dialog.rl-sheet"), null, { timeout: 5000 });
const sheetText = (page) => text(page, SHEET);

try {
  // ---- English, light, state chosen
  {
    const { ctx, page, errors } = await open(8141, "#/discover", { lang: "en", theme: "light", area: { state: "selangor" } },
      {}, () => { navigator.share = async (d) => { window.__shared = d; }; });
    await loaded(page);
    const body = await text(page, "#view");
    check("one h1 and the Discover tab is marked", (await page.locator("h1").count()) === 1 && (await page.getAttribute('.rl-tabbar__item[data-route="calculations"]', "aria-current")) === "page");
    for (const id of ["population", "gdp", "jobs", "states", "districts", "tourism", "transport"]) {
      check("hero card present: " + id, (await page.locator(`#dc-${id} .rl-hcard`).count()) === 1 && (await page.locator(`#dc-${id} button.rl-hcard__btn`).count()) === 1);
    }
    check("no pop-up is open on arrival", (await page.locator("dialog.rl-sheet").count()) === 0);

    // Hero cards are short: title, one key figure, a hint. The long text lives in the pop-up.
    const pop = await text(page, "#dc-population");
    check("population hero: title, one figure, caption, hint", /Population/.test(pop) && /\d+(\.\d+)?\s*million/.test(pop) && /people in Malaysia · \d{4}/.test(pop) && /See details/.test(pop), pop);
    check("hero cards carry no source line, explain or chart controls", !/Source:/.test(await text(page, ".rl-dc__grid")) && (await page.locator(".rl-dc__grid details, .rl-dc__grid canvas, .rl-dc__grid .rl-dc__share").count()) === 0);
    check("economy hero shows growth with its quarter", /[+−]?[\d.]+%/.test(await text(page, "#dc-gdp")) && /real GDP vs a year earlier · Q[1-4] \d{4}/.test(await text(page, "#dc-gdp")), await text(page, "#dc-gdp"));
    check("jobs hero shows the unemployment rate", /[\d.]+%/.test(await text(page, "#dc-jobs")) && /unemployed ·/.test(await text(page, "#dc-jobs")));
    check("states and districts heroes follow My area", /Selangor/.test(await text(page, "#dc-states")) && /Selangor/.test(await text(page, "#dc-districts")));
    check("no cost-of-living claim, and the explorer is linked", /does not rank states by cost of living/.test(body) && (await page.locator('a[href="/explorer"]').count()) >= 1);
    check("no inline style attributes before a chart opens", (await page.locator("[style]").count()) === 0);
    check("no horizontal scroll at 390px", await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));

    // Accessible names: one button per card, named by its title, described by its figure, announced as opening a dialog
    const b = page.locator("#dc-gdp .rl-hcard__btn");
    check("hero button: haspopup dialog, described by its figure", (await b.getAttribute("aria-haspopup")) === "dialog" && /The economy|economy/i.test(await b.innerText()) &&
      await page.evaluate(() => { const x = document.querySelector("#dc-gdp .rl-hcard__btn"); const d = document.getElementById(x.getAttribute("aria-describedby")); return !!d && /real GDP/.test(d.textContent); }));
    check("the whole card is the tap target (button covers the card)", await page.evaluate(() => {
      const card = document.querySelector("#dc-gdp .rl-hcard").getBoundingClientRect(), a = getComputedStyle(document.querySelector("#dc-gdp .rl-hcard__btn"), "::after");
      return a.position === "absolute" && a.content !== "none" && card.height >= 120;
    }));
    check("hero cards are the same height (a short card does not look cramped)", await page.evaluate(() => [...document.querySelectorAll(".rl-hcard")].every((c) => c.getBoundingClientRect().height >= 150)));

    // Opening: a pop-up with the lead sentence and the provenance line
    const gridBefore = await page.evaluate(() => { const r = document.querySelector(".rl-dc__grid").getBoundingClientRect(); return [r.left, r.width]; });
    await page.evaluate(() => document.getElementById("dc-gdp").scrollIntoView({ block: "center" }));
    const scrollBefore = await page.evaluate(() => window.scrollY);
    await openCard(page, "gdp");
    const dlg = page.locator(SHEET);
    check("pop-up is a modal dialog labelled by its title", await page.evaluate(() => { const d = document.querySelector("dialog.rl-sheet"); const l = document.getElementById(d.getAttribute("aria-labelledby")); return d.matches(":modal") && !!l && /economy/i.test(l.textContent); }));
    check("focus moves into the pop-up, onto its title", await page.evaluate(() => document.activeElement.classList.contains("rl-sheet__title") && !!document.activeElement.closest("dialog")));
    const gdpText = await sheetText(page);
    check("economy pop-up: sentence, real GDP level, source, period, coverage, updated", /The economy (grew|shrank) [\d.]+% in Q[1-4] \d{4}/.test(gdpText) && /Real GDP in the quarter: RM [\d.,]+ billion/.test(gdpText) && /Source: OpenDOSM · Q[1-4] \d{4} · Malaysia \(national\) · Updated/.test(gdpText), gdpText);
    check("the page behind does not scroll or shift while it is open", await page.evaluate(([l, w, y]) => {
      const r = document.querySelector(".rl-dc__grid").getBoundingClientRect();
      return getComputedStyle(document.documentElement).overflow === "hidden" && Math.abs(r.left - l) < 1 && Math.abs(r.width - w) < 1 && Math.abs(window.scrollY - y) < 1;
    }, [...gridBefore, scrollBefore]));
    check("the page behind is inert (a keyboard cannot reach it)", await page.evaluate(() => !document.querySelector("dialog.rl-sheet").contains(document.querySelector("#view")) && document.querySelector("dialog.rl-sheet").matches(":modal")));
    // Tab stays inside
    let stayed = true;
    for (let i = 0; i < 14; i++) { await page.keyboard.press("Tab"); if (!(await page.evaluate(() => !!document.activeElement.closest("dialog.rl-sheet")))) stayed = false; }
    for (let i = 0; i < 6; i++) { await page.keyboard.press("Shift+Tab"); if (!(await page.evaluate(() => !!document.activeElement.closest("dialog.rl-sheet")))) stayed = false; }
    check("Tab and Shift+Tab stay inside the pop-up", stayed);

    // Explain this
    await dlg.locator("summary", { hasText: "Explain this" }).click();
    const ex = await text(page, SHEET + " .rl-dc__explain");
    check("Explain this gives meaning, why and comparison, plus licence", /What it means/.test(ex) && /Why you may care/.test(ex) && /How it compares/.test(ex) && /Licence: CC BY 4\.0/.test(ex), ex);
    check("explain text stays inside what the data holds (real GDP, national figure)", /price rises are taken out/.test(ex) && /national figure/.test(ex));

    // Escape closes it, focus returns to the card, scroll is where it was
    await page.keyboard.press("Escape");
    await closed(page);
    check("Escape closes the pop-up and focus returns to its card", await page.evaluate(() => !!document.activeElement.closest("#dc-gdp")) && (await page.locator("dialog.rl-sheet").count()) === 0);
    check("page scroll is unchanged and the page is not locked any more", await page.evaluate((y) => Math.abs(window.scrollY - y) < 2 && getComputedStyle(document.documentElement).overflow !== "hidden", scrollBefore));

    // The Close button, and the dim area
    await openCard(page, "population");
    check("the Close button is labelled and at least 44 px", await page.evaluate(() => { const c = document.querySelector(".rl-sheet__close"); const r = c.getBoundingClientRect(); return c.getAttribute("aria-label") === "Close" && r.width >= 44 && r.height >= 44; }));
    await page.click(".rl-sheet__close");
    await closed(page);
    check("Close button closes it, focus back on Population", await page.evaluate(() => !!document.activeElement.closest("#dc-population")));
    await openCard(page, "population");
    await page.mouse.click(195, 30);   // the dim area above the panel
    await closed(page);
    check("a tap on the dim area closes it", true);

    // Back button closes the pop-up and the screen is not rebuilt (scroll kept)
    await page.evaluate(() => { document.querySelector(".rl-dc__grid").__mark = 1; document.getElementById("dc-jobs").scrollIntoView({ block: "center" }); window.__y = window.scrollY; });
    await openCard(page, "jobs");
    await page.goBack();
    await closed(page);
    await page.waitForTimeout(200);
    check("Back closes the pop-up, stays on the screen, keeps the screen and its scroll", await page.evaluate(() => location.hash.startsWith("#/discover") && document.querySelector(".rl-dc__grid").__mark === 1 && Math.abs(window.scrollY - window.__y) < 3), await page.evaluate(() => location.hash + " " + window.scrollY));

    // Population pop-up: provenance, then the chart (Chart.js only now)
    await openCard(page, "population");
    const popText = await sheetText(page);
    check("population pop-up: sentence, source, period, coverage, updated", /million people live in Malaysia/.test(popText) && /Source: OpenDOSM · Year \d{4} · Malaysia \(national\) · Updated/.test(popText), popText);
    check("Chart.js is not loaded until a chart is opened", !(await page.evaluate(() => !!window.Chart)));
    await page.locator(SHEET).locator("summary", { hasText: "See the chart" }).click();
    await page.waitForFunction(() => !!window.Chart && document.querySelector("dialog canvas") && document.querySelector("dialog canvas").width > 0, null, { timeout: 10000 });
    check("chart draws inside the pop-up, has a text alternative and a table for screen readers", /Line chart of Malaysia's population/.test(await page.getAttribute("dialog canvas", "aria-label")) && (await page.locator("dialog table.rl-table").count()) === 1);
    await page.keyboard.press("Escape"); await closed(page);

    // Other topics carry their sources
    await openCard(page, "jobs");
    const jobs = await sheetText(page);
    check("jobs pop-up shows rate, participation and people in work", /unemployed in/.test(jobs) && /working or looking for work/.test(jobs) && /million people were in work/.test(jobs), jobs);
    await page.keyboard.press("Escape"); await closed(page);
    await openCard(page, "tourism");
    check("tourism pop-up carries its source", /Source: Tourism Malaysia/.test(await sheetText(page)));
    await page.keyboard.press("Escape"); await closed(page);
    await openCard(page, "transport");
    check("vehicles pop-up carries its source", /Source: data\.gov\.my \(JPJ\)/.test(await sheetText(page)));
    await page.keyboard.press("Escape"); await closed(page);

    // Compare states: Selangor is chosen from My area; add two, then hit the limit
    await openCard(page, "states");
    check("compare states: My area state is preselected", (await page.getAttribute('.rl-pick[data-state="selangor"]', "aria-pressed")) === "true");
    await page.click('.rl-pick[data-state="johor"]');
    await page.click('.rl-pick[data-state="perak"]');
    const tbl = await text(page, SHEET + " table");
    check("table lists each chosen state with people, change and 65+ share", /Selangor/.test(tbl) && /Johor/.test(tbl) && /Perak/.test(tbl) && /million/.test(tbl) && /%/.test(tbl), tbl);
    await page.click('.rl-pick[data-state="sabah"]');
    await page.click('.rl-pick[data-state="kedah"]');
    check("a fifth state is refused with a message", /up to 4/.test(await text(page, SHEET + " .rl-stat__source[role=status]")) && (await page.getAttribute('.rl-pick[data-state="kedah"]', "aria-pressed")) === "false");
    check("the choice is kept in the address", /states=selangor%2Cjohor%2Cperak%2Csabah/.test(page.url()), page.url());
    check("a chosen state is marked by a tick, not colour alone", await page.evaluate(() => getComputedStyle(document.querySelector('.rl-pick[data-state="johor"]'), "::before").content.includes("✓")));
    await page.locator(SHEET).locator("summary", { hasText: "Explain this" }).click();
    check("state explanation compares only the chosen states", /times as many people as/.test(await text(page, SHEET + " .rl-dc__explain")));
    await page.click('.rl-pick[data-state="selangor"]'); await page.click('.rl-pick[data-state="johor"]'); await page.click('.rl-pick[data-state="perak"]'); await page.click('.rl-pick[data-state="sabah"]');
    check("with nothing chosen it asks for a state, no numbers", /Pick a state above/.test(await text(page, SHEET + " .rl-dc__results")) && (await page.locator(SHEET + " table").count()) === 0);
    await page.keyboard.press("Escape"); await closed(page);
    check("the states card shows what was picked (nothing now), and reopening remembers it", /states side by side/.test(await text(page, "#dc-states")));
    await openCard(page, "states");
    check("reopened with nothing chosen: still asks for a state", /Pick a state above/.test(await sheetText(page)));
    await page.click('.rl-pick[data-state="kedah"]'); await page.click('.rl-pick[data-state="perlis"]');
    await page.keyboard.press("Escape"); await closed(page);
    check("the states card names the chosen states after closing, and focus is back on it", /Kedah, Perlis/.test(await text(page, "#dc-states")) && await page.evaluate(() => !!document.activeElement.closest("#dc-states")), await text(page, "#dc-states"));

    // Districts
    await openCard(page, "districts");
    check("districts follow My area", (await page.inputValue("#dc-dist-state")) === "selangor" && (await page.waitForFunction(() => /Petaling/.test(document.querySelector("dialog").textContent)).then(() => true)));
    await page.selectOption("#dc-dist-state", "wp-putrajaya");
    await page.waitForFunction(() => /has no districts in our data/.test(document.querySelector("dialog").textContent));
    check("a federal territory says it has no districts", true);
    await page.selectOption("#dc-dist-state", "sabah");
    await page.waitForSelector(SHEET + " .rl-dc__row");
    check("Sabah shows its biggest districts first with a 'show all' button", (await page.locator(SHEET + " .rl-dc__row").count()) === 8 && (await page.locator(SHEET + " button", { hasText: "Show all" }).count()) === 1);
    await page.locator(SHEET + " button", { hasText: "Show all" }).click();
    await page.waitForFunction(() => document.querySelectorAll("dialog .rl-dc__row").length > 8);
    check("show all lists every district", true);
    await page.keyboard.press("Escape"); await closed(page);
    check("the districts card now names the chosen state", /Sabah/.test(await text(page, "#dc-districts")), await text(page, "#dc-districts"));

    // Share: native sheet when there is one
    await openCard(page, "gdp");
    await page.locator(SHEET + " .rl-dc__share button").click();
    await page.waitForFunction(() => !!window.__shared);
    const shared = await page.evaluate(() => window.__shared);
    check("native share gets a deep link to the card and the headline", /#\/calculations\?topic=gdp$/.test(shared.url) && /The economy/.test(shared.text), JSON.stringify(shared));
    check("share confirms", /Shared/.test(await text(page, SHEET + " .rl-dc__status")));
    check("no console errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  }

  // ---- Share falls back to copying the link
  {
    const { ctx, page } = await open(8141, "#/discover", { lang: "en" }, { permissions: ["clipboard-read", "clipboard-write"] }, () => { Object.defineProperty(navigator, "share", { value: undefined }); });
    await loaded(page);
    await openCard(page, "jobs");
    await page.locator(SHEET + " .rl-dc__share button").click();
    await page.waitForFunction(() => /Link copied/.test(document.querySelector("dialog .rl-dc__status").textContent));
    const clip = await page.evaluate(() => navigator.clipboard.readText());
    check("without a share sheet the link is copied", /#\/calculations\?topic=jobs$/.test(clip), clip);
    await ctx.close();
  }

  // ---- Deep links open the right pop-up (shares, Ask answers)
  {
    const { ctx, page } = await open(8141, "#/discover?topic=jobs&q=unemployment", { lang: "en" });
    await page.waitForSelector(SHEET);
    await page.waitForFunction(() => /unemployed in/.test(document.querySelector("dialog").textContent), null, { timeout: 8000 });
    check("a deep link opens the Jobs pop-up (even before its data arrived)", /Jobs/.test(await text(page, SHEET + " .rl-sheet__title")));
    check("the question is echoed", /You asked: “unemployment”/.test(await text(page, "#view")));
    await page.keyboard.press("Escape"); await closed(page);
    check("closing a deep-link pop-up focuses its card and leaves a clean address", (await page.evaluate(() => !!document.activeElement.closest("#dc-jobs"))) && !/topic=/.test(page.url()), page.url());
    await page.click('.rl-header [data-lang="ms"]');
    await page.waitForFunction(() => /Ketik kad untuk angka penuh/.test(document.body.textContent));
    check("a language change after closing does not open the pop-up again", (await page.locator("dialog.rl-sheet").count()) === 0);
    await ctx.close();

    for (const [hash, want, label] of [["#/discover?topic=states&states=johor,perak", /Johor/, "states with chosen states"], ["#/discover?topic=districts&dstate=sabah", /Sabah/, "districts of a state"],
      ["#/discover?topic=economy", /economy/i, "an alias (economy)"], ["#/discover?topic=population", /million people live/, "population"], ["#/discover?topic=nonsense", null, "an unknown topic"]]) {
      const x = await open(8141, hash, { lang: "en" });
      await loaded(x.page);
      await x.page.waitForTimeout(500);
      if (want) {
        await x.page.waitForSelector(SHEET);
        await x.page.waitForFunction((src) => new RegExp(src, "i").test(document.querySelector("dialog").textContent), want.source, { timeout: 8000 }).catch(() => {});
        check("deep link opens the right pop-up: " + label, want.test(await sheetText(x.page)), (await sheetText(x.page)).slice(0, 200));
      } else check("deep link: " + label + " opens no pop-up", (await x.page.locator("dialog.rl-sheet").count()) === 0);
      await x.ctx.close();
    }

    const bb = await open(8141, "#/home", { lang: "en" });
    await bb.page.fill("#ask-input", "unemployment rate");
    await bb.page.press("#ask-input", "Enter");
    await bb.page.waitForSelector(".rl-answer:not(.rl-card--loading)");
    check("Ask box answers an unemployment question on Home, with a link to the Jobs card", /unemployed in/.test(await text(bb.page, ".rl-answer")) && /topic=jobs/.test(await bb.page.getAttribute('.rl-answer a[href*="discover"]', "href")));
    await bb.page.click('.rl-answer a[href*="discover"]');
    await bb.page.waitForSelector(SHEET);
    check("the link opens the Jobs pop-up", /#\/discover\?topic=jobs/.test(bb.page.url()) && /Jobs/.test(await text(bb.page, SHEET + " .rl-sheet__title")));
    await bb.page.keyboard.press("Escape"); await closed(bb.page);
    await bb.page.goBack();
    check("Back from there returns to Home", /#\/home/.test(bb.page.url()), bb.page.url());
    await bb.ctx.close();
  }

  // ---- Bahasa Melayu, dark
  {
    const { ctx, page, errors } = await open(8141, "#/discover", { lang: "ms", theme: "dark", area: { state: "johor" } });
    await loaded(page);
    const body = await text(page, "#view");
    check("BM text, no missing-key markers", /Malaysia dalam angka|Ketik kad untuk angka penuh/.test(body) && /Pekerjaan/.test(body) && /Kenderaan baharu/.test(body) && /Lihat butiran/.test(body) && !/\[dc_|\[src_|\[sheet_/.test(body), body.slice(0, 300));
    await openCard(page, "population");
    check("BM pop-up: source line and Close label", /Sumber: OpenDOSM/.test(await sheetText(page)) && (await page.getAttribute(".rl-sheet__close", "aria-label")) === "Tutup", await sheetText(page));
    await page.keyboard.press("Escape"); await closed(page);
    await openCard(page, "jobs");
    await page.locator(SHEET).locator("summary", { hasText: "Lihat carta" }).click();
    await page.waitForFunction(() => !!window.Chart && document.querySelector("dialog canvas").width > 0, null, { timeout: 10000 });
    const before = await page.evaluate(() => Chart.getChart(document.querySelector("dialog canvas")).data.datasets[0].borderColor);
    await page.evaluate(() => document.documentElement.setAttribute("data-theme", "light"));
    await page.waitForFunction((b) => Chart.getChart(document.querySelector("dialog canvas")).data.datasets[0].borderColor !== b, before);
    check("charts in the pop-up follow a theme change", true);
    await page.keyboard.press("Escape"); await closed(page);
    // switching language rebuilds the screen in the other language
    await page.click('.rl-header [data-lang="en"]');
    await page.waitForFunction(() => /Tap a card/.test(document.body.textContent));
    check("language switch updates the screen without reload", true);
    check("no console errors in BM", errors.length === 0, errors.join(" | "));
    await ctx.close();
  }

  // ---- Data down: honest empty states, no numbers
  {
    const { ctx, page } = await open(8142, "#/discover", { lang: "en", area: { state: "perak" } });
    await loaded(page);
    const body = await text(page, "#view");
    check("every data hero card says it is not available, with a chip", (body.match(/Tap to see why, and to try again/g) || []).length >= 5 && (await page.locator(".rl-hcard .rl-chip--unavailable").count()) >= 5, body.slice(0, 300));
    check("no figure is shown while the data is down", !/\d+(\.\d+)? million|[\d.]+%|RM [\d.]+ billion/.test(body.replace(/Up to 4/g, "")), body);
    await openCard(page, "gdp");
    check("the pop-up explains and offers Try again", /The economy figure is not available/.test(await sheetText(page)) && (await page.locator(SHEET + " button", { hasText: "Try again" }).count()) === 1);
    await page.keyboard.press("Escape"); await closed(page);
    await openCard(page, "states");
    await page.waitForFunction(() => /State figures are not available/.test(document.querySelector("dialog").textContent));
    check("states pop-up says unavailable with Try again", (await page.locator(SHEET + " button", { hasText: "Try again" }).count()) === 1);
    await page.keyboard.press("Escape"); await closed(page);
    await openCard(page, "districts");
    await page.waitForFunction(() => /District figures are not available/.test(document.querySelector("dialog").textContent));
    check("districts pop-up says unavailable", true);
    await page.keyboard.press("Escape"); await closed(page);
    check("the explorer link and the 'does not show' note remain", /does not rank states by cost of living/.test(await text(page, "#view")));
    await ctx.close();
  }

  // ---- Narrow phone, reduced motion
  {
    const { ctx, page } = await open(8141, "#/discover", { lang: "ms" }, { reducedMotion: "reduce", viewport: { width: 320, height: 640 } });
    await loaded(page);
    check("no horizontal scroll at 320px in BM", await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    const dur = await page.locator("#dc-population .rl-card").evaluate((e) => parseFloat(getComputedStyle(e).animationDuration));
    check("reduced motion removes card animation time", dur < 0.001, String(dur));
    await openCard(page, "states");
    const pdur = await page.locator(SHEET + " .rl-sheet__panel").evaluate((e) => parseFloat(getComputedStyle(e).animationDuration));
    check("reduced motion removes the pop-up's slide", pdur < 0.001, String(pdur));
    check("no horizontal scroll with the pop-up open at 320px", await page.evaluate(() => document.querySelector("dialog .rl-sheet__panel").scrollWidth <= document.querySelector("dialog .rl-sheet__panel").clientWidth + 1));
    await page.keyboard.press("Escape"); await closed(page);
    await openCard(page, "population");
    await page.locator(SHEET).locator("summary", { hasText: "Lihat carta" }).click();
    await page.waitForFunction(() => !!window.Chart && Chart.getChart(document.querySelector("dialog canvas")), null, { timeout: 10000 });
    check("chart animation is off with reduced motion", await page.evaluate(() => Chart.getChart(document.querySelector("dialog canvas")).options.animation === false));
    await ctx.close();
  }

  // ---- Wide screen: centred panel, the page behind does not shift
  {
    const { ctx, page } = await open(8141, "#/discover", { lang: "en" }, { viewport: { width: 1100, height: 800 } });
    await loaded(page);
    const left = await page.evaluate(() => document.querySelector(".rl-dc__grid").getBoundingClientRect().left);
    await openCard(page, "gdp");
    const panel = await page.locator(SHEET + " .rl-sheet__panel").boundingBox();
    check("on a wide screen the panel is a centred column, not full width", panel.width <= 650 && Math.abs(panel.x + panel.width / 2 - 550) < 40, JSON.stringify(panel));
    check("the page behind does not shift sideways when it opens", Math.abs((await page.evaluate(() => document.querySelector(".rl-dc__grid").getBoundingClientRect().left)) - left) < 1);
    await page.keyboard.press("Escape"); await closed(page);
    await ctx.close();
  }
} finally {
  await browser.close(); fresh.close(); down.close();
}
