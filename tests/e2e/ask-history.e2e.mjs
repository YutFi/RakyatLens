// Browser checks for the history questions and the "did you mean" help in Ask RakyatLens. Needs Playwright and Chromium (not part of CI):
//   NODE_PATH=$(npm root -g) node tests/e2e/ask-history.e2e.mjs
// Runs against tests/e2e/preview_server.mjs (sample data with moved dates). Screenshots go to the folder given in ASK_SHOTS (optional).
import { createRequire } from "node:module";
import fs from "node:fs";
const { chromium } = createRequire(import.meta.url)("playwright");
import { start } from "./preview_server.mjs";

const results = [];
const check = (name, ok, extra = "") => { results.push([name, !!ok]); console.log((ok ? "PASS " : "FAIL ") + name + (ok ? "" : "  " + String(extra).slice(0, 400))); };
const shots = process.env.ASK_SHOTS || "";
if (shots) fs.mkdirSync(shots, { recursive: true });

const server = await start(8161, "fresh");
const browser = await chromium.launch();

async function open(width, lang = "en") {
  const ctx = await browser.newContext({ viewport: { width, height: width < 600 ? 844 : 900 }, deviceScaleFactor: 2, serviceWorkers: "block" });
  await ctx.addInitScript(() => { try { sessionStorage.setItem("rl.locate.asked", "1"); } catch { /* storage blocked */ } });
  await ctx.addInitScript((l) => { if (!sessionStorage.getItem("seeded")) { localStorage.setItem("rl.setup", "done"); localStorage.setItem("rl.lang", l); sessionStorage.setItem("seeded", "1"); } }, lang);
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error" && !/status of 503|open-meteo|ERR_FAILED|429/.test(m.text())) errors.push(m.text()); });
  await page.goto("http://localhost:8161/#/home");
  await page.waitForSelector("#ask-input");
  // the cold-start splash (boot.js sets data-splash) covers the page until it clears; wait so screenshots are of the app
  await page.waitForFunction(() => !document.documentElement.hasAttribute("data-splash"), null, { timeout: 8000 }).catch(() => {});
  return { ctx, page, errors };
}
async function ask(page, q) {
  await page.fill("#ask-input", q);
  await page.press("#ask-input", "Enter");
  await page.waitForSelector(".rl-answer:not(.rl-card--loading)", { timeout: 10000 });
  await page.waitForTimeout(150);
}
const answerText = (page) => page.locator(".rl-answer").first().innerText();

try {
  // ---- a phone: "petrol last two weeks"
  {
    const { ctx, page, errors } = await open(390);
    await ask(page, "petrol last two weeks");
    const txt = await answerText(page);
    check("phone: 'petrol last two weeks' gives a comparison headline", /RON95 petrol (went up|went down|has not changed)/.test(txt), txt);
    check("phone: the comparison says it is not a forecast", /not a forecast/.test(txt), txt);
    check("phone: the answer carries the Estimate chip", (await page.locator(".rl-answer .rl-chip, .rl-answer [class*=chip]").count()) > 0 || /Estimate/i.test(txt), txt);
    if (shots) await page.locator(".rl-answer").first().screenshot({ path: shots + "/ask-petrol-two-weeks-phone.png" });
    check("phone: no page errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  }
  // ---- a laptop: inflation over the last year, and the did-you-mean button
  {
    const { ctx, page, errors } = await open(1440);
    await ask(page, "inflation over the last year");
    const txt = await answerText(page);
    check("laptop: inflation over the last year compares two yearly rates", /yearly inflation rate (rose|eased|held steady)/.test(txt), txt);
    if (shots) await page.locator(".rl-answer").first().screenshot({ path: shots + "/ask-inflation-year-laptop.png" });
    await ask(page, "hujn");
    const dym = page.locator("[data-dym]");
    check("laptop: a misspelt word offers a 'Did you mean' button", (await dym.count()) === 1, await answerText(page));
    if (shots) await page.locator(".rl-answer").first().screenshot({ path: shots + "/ask-did-you-mean-laptop.png" });
    if ((await dym.count()) === 1) {
      await dym.click();
      await page.waitForFunction(() => document.getElementById("ask-input").value === "hujan", null, { timeout: 5000 }).catch(() => {});
      check("laptop: pressing the button asks the fixed question", (await page.inputValue("#ask-input")) === "hujan");
    }
    check("laptop: no page errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  }
  // ---- Bahasa Melayu on a phone (for the native review)
  {
    const { ctx, page, errors } = await open(390, "ms");
    await ask(page, "petrol 2 minggu lepas");
    const txt = await answerText(page);
    check("BM phone: 'petrol 2 minggu lepas' answers in Bahasa Melayu", /dalam 2 minggu lepas/.test(txt), txt);
    if (shots) await page.locator(".rl-answer").first().screenshot({ path: shots + "/ask-petrol-two-weeks-phone-ms.png" });
    check("BM phone: no page errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  }
} finally {
  await browser.close();
  server.close();
}
const failed = results.filter(([, ok]) => !ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
process.exit(failed.length ? 1 : 0);
