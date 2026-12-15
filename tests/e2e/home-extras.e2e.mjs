// Browser checks for Home's live clock, the petrol price chart and reduced motion. The "Since your last visit" card was removed,
// so this also checks that it does not come back and that nothing is written to this browser for it.
// The location pop-up (locate-prompt.js) is marked as already asked for this visit, so it does not cover the page under test.
// Needs Playwright and a Chromium (not part of CI):
//   NODE_PATH=$(npm root -g) node tests/e2e/home-extras.e2e.mjs        (SHOTS=/dir saves screenshots)
// The figures come from the preview server's sample data with moved dates. None of the numbers are real.
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import { start } from "./preview_server.mjs";

const results = [];
const check = (name, ok, extra = "") => { results.push([name, !!ok]); console.log((ok ? "PASS " : "FAIL ") + name + (ok ? "" : "  " + String(extra).slice(0, 400))); };
const fresh = await start(8172, "fresh");
const browser = await chromium.launch();

async function open({ prefs = {}, width = 390, height = 844, lang = "en", reduce = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, serviceWorkers: "block", reducedMotion: reduce ? "reduce" : "no-preference" });
  await ctx.addInitScript(() => { try { sessionStorage.setItem("rl.locate.asked", "1"); } catch { /* storage blocked */ } });
  await ctx.addInitScript((p) => {
    if (!sessionStorage.getItem("seeded")) {
      for (const [k, val] of Object.entries(p)) localStorage.setItem("rl." + k, typeof val === "string" ? val : JSON.stringify(val));
      sessionStorage.setItem("seeded", "1");
    }
  }, { lang, theme: "light", area: { state: "selangor" }, ...prefs });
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
  // ---- the "Since your last visit" card is gone, on a first visit and on a return visit, and Home keeps no visit record
  for (const width of [390, 1280]) {
    const { ctx, page, errors } = await open({ width, height: 900 });
    await page.waitForTimeout(1200);
    check(`[${width}px] Home has no "Since your last visit" card`, (await page.locator("#recap-card").count()) === 0);
    check(`[${width}px] the words "Since your last visit" do not appear on Home`, !/Since your last visit/i.test(await page.locator("main, #app, body").first().innerText()));
    const visit = await page.evaluate(() => localStorage.getItem("rl.visit"));
    check(`[${width}px] Home writes no visit record to this browser`, visit === null, visit);
    check(`[${width}px] no page errors`, errors.length === 0, errors.join(" | "));
    await shot(page, `home-${width}-no-recap`);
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
