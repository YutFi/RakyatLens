// Browser checks for Home's live clock, the petrol sparkline, the "Since your last visit" card and reduced motion.
// The location pop-up (locate-prompt.js) is marked as already asked for this visit, so it does not cover the page under test.
// Needs Playwright and a Chromium (not part of CI):
//   NODE_PATH=$(npm root -g) node tests/e2e/recap.e2e.mjs        (SHOTS=/dir saves screenshots)
// The figures come from the preview server's sample data with moved dates. None of the numbers are real.
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import { start } from "./preview_server.mjs";

const results = [];
const check = (name, ok, extra = "") => { results.push([name, !!ok]); console.log((ok ? "PASS " : "FAIL ") + name + (ok ? "" : "  " + String(extra).slice(0, 400))); };
const fresh = await start(8172, "fresh");
const browser = await chromium.launch();

async function open({ prefs = {}, visit = undefined, width = 390, height = 844, lang = "en", reduce = false, fresh: fresh_ = true } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, serviceWorkers: "block", reducedMotion: reduce ? "reduce" : "no-preference" });
  await ctx.addInitScript(() => { try { sessionStorage.setItem("rl.locate.asked", "1"); } catch { /* storage blocked */ } });
  await ctx.addInitScript(([p, v]) => {
    if (!sessionStorage.getItem("seeded")) {
      for (const [k, val] of Object.entries(p)) localStorage.setItem("rl." + k, typeof val === "string" ? val : JSON.stringify(val));
      if (v !== undefined) localStorage.setItem("rl.visit", JSON.stringify(v));
      sessionStorage.setItem("seeded", "1");
    }
  }, [{ lang, theme: "light", area: { state: "selangor" }, ...prefs }, visit]);
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error" && !/status of 503|ERR_FAILED|Failed to load resource/.test(m.text())) errors.push(m.text()); });
  await page.goto("http://localhost:8172/");
  await page.waitForSelector(".rl-spark, .rl-hero", { timeout: 15000 });
  await page.waitForSelector(".rl-clock__time", { timeout: 5000 });
  return { ctx, page, errors };
}
const shot = async (page, name) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage: true }); };

try {
  // ---- first visit in a new browser: no earlier visit, so no card, but the figures are remembered for next time
  {
    const { ctx, page, errors } = await open({});
    await page.waitForTimeout(400);
    check("first visit: no 'Since your last visit' card yet", (await page.locator("#recap-card").count()) === 0);
    const saved = await page.evaluate(() => localStorage.getItem("rl.visit"));
    check("first visit: this visit's figures are remembered for next time", !!saved && /"seen":"\d{4}-\d{2}-\d{2}"/.test(saved), saved);
    check("no page errors on first visit", errors.length === 0, errors.join(" | "));
    await ctx.close();
  }

  // ---- a later visit, with an earlier visit saved in this browser: the card compares and says what changed
  for (const width of [390, 1280]) {
    const { ctx, page, errors } = await open({ visit: { seen: "2026-12-01", fuel: { date: "2026-11-24", ron95: 2.2 }, cpi: null, jobs: null }, width, height: 900 });
    await page.waitForSelector("#recap-card", { timeout: 15000 });
    const card = await page.locator("#recap-card").innerText();
    check(`[${width}px] card says what changed in RON95 since the last visit`, /RON95 (went down|went up|is still)/.test(card), card);
    check(`[${width}px] card names the date it compares with and says it is kept in this browser`, /Compared with your last visit on 1 Dec 2026/.test(card) && /this browser only/.test(card), card);
    const order = await page.$$eval(".rl-stack > *", (els) => els.map((e) => (e.querySelector("#recap-card") ? "recap" : e.querySelector(".rl-hero") ? "fuel" : e.querySelector("#wx-card, #wx-anchor") ? "weather" : e.querySelector("#area-card") ? "area" : e.id === "headsup" || e.querySelector("#headsup") ? "headsup" : e.classList.contains("rl-divider") ? "divider" : "other")));
    const cards = order.filter((x) => x !== "divider");   // the thin dividers between cards are not cards (ask.e2e.mjs does the same)
    const at = cards.indexOf("recap"), fuelAt = cards.indexOf("fuel");
    check(`[${width}px] the card sits right after the petrol hero`, at === fuelAt + 1, order.join(","));
    check(`[${width}px] no page errors`, errors.length === 0, errors.join(" | "));
    await page.waitForTimeout(1000);
    await shot(page, `home-${width}-recap`);
    await ctx.close();
  }

  // ---- the live clock ticks, in Malaysia time, with seconds
  {
    const { ctx, page } = await open({});
    const a = await page.locator(".rl-clock__time").innerText();
    await page.waitForTimeout(1600);
    const b = await page.locator(".rl-clock__time").innerText();
    check("clock shows Malaysia time with seconds", /\d{1,2}:\d{2}:\d{2}/.test(a), a);
    check("clock keeps ticking", a !== b, a + " / " + b);
    check("clock is labelled as Malaysia time", /Malaysia time/.test(await page.locator(".rl-clock").innerText()));
    await ctx.close();
  }
  {
    const { ctx, page } = await open({ lang: "ms" });
    check("clock label in Bahasa Melayu", /Waktu Malaysia/.test(await page.locator(".rl-clock").innerText()));
    await ctx.close();
  }

  // ---- the petrol "Historical price" chart (replaced the sparkline in #54): drawn from the weekly rows, in words too,
  // and hovering or tapping a point shows its exact value. The chart sits inside a closed disclosure, so open it first.
  {
    const { ctx, page } = await open({});
    const line = await page.locator("#home-fuel svg.rl-chart polyline.rl-chart__line").count();
    check("petrol price chart is drawn when there are weekly prices", line === 1, line);
    const chartBox = page.locator("#home-fuel details.rl-more", { has: page.locator("svg.rl-chart") });
    const label = await page.locator("#home-fuel svg.rl-chart").getAttribute("aria-label");
    check("petrol chart is an image with a text label", (await page.locator("#home-fuel svg.rl-chart").getAttribute("role")) === "img" && label.length > 10);
    await chartBox.locator("> summary").click();
    await page.waitForTimeout(200);
    const range = await chartBox.locator(".rl-more__body").innerText();
    check("petrol chart says the highest and lowest price in words", /Highest RM \d\.\d\d, lowest RM \d\.\d\d in the year\./.test(range), range.slice(0, 200));
    const box = await page.locator("#home-fuel svg.rl-chart").boundingBox();
    await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5);
    await page.waitForTimeout(200);
    const readout = await page.locator("#home-fuel .rl-chart__readout").innerText();
    check("hovering the petrol chart shows the exact RM value for that week", /RM\s?\d\.\d{2}/.test(readout), readout);
    await ctx.close();
  }

  // ---- reduced motion: no clock dot pulse, no line draw-in
  {
    const { ctx, page } = await open({ reduce: true });
    const anim = await page.evaluate(() => ({
      dot: getComputedStyle(document.querySelector(".rl-livedot")).animationName,
      line: getComputedStyle(document.querySelector(".rl-chart__line")).animationName,
    }));
    check("reduced motion: the live dot does not pulse", anim.dot === "none", anim.dot);
    check("reduced motion: the petrol chart line does not animate in", anim.line === "none", anim.line);
    await ctx.close();
  }
  {
    const { ctx, page } = await open({});
    const anim = await page.evaluate(() => getComputedStyle(document.querySelector(".rl-livedot")).animationName);
    check("normal motion: the live dot pulses", anim === "rl-livedot", anim);
    await ctx.close();
  }
} catch (e) {
  check("run finished without an exception", false, e && e.stack);
} finally {
  await browser.close();
  fresh.close && fresh.close();
  const failed = results.filter(([, ok]) => !ok);
  console.log(`\n${results.length - failed.length} of ${results.length} checks passed`);
  process.exit(failed.length ? 1 : 0);
}
