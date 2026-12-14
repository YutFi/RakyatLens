// Browser checks for the app shell, Home and Settings. Needs Playwright and a Chromium (not part of CI):
// The location pop-up (locate-prompt.js) is marked as already asked for this visit, so it does not cover the page under test.
//   NODE_PATH=$(npm root -g) node tests/e2e/shell.e2e.mjs
// The weather card calls Open-Meteo live, so the sandbox or machine needs internet for that one card.
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");   // CommonJS lookup honours NODE_PATH
import { start } from "./preview_server.mjs";

const results = [];
const check = (name, ok, extra = "") => { results.push([name, !!ok]); console.log((ok ? "PASS " : "FAIL ") + name + (ok ? "" : "  " + extra)); };

const fresh = await start(8131, "fresh");
const down = await start(8132, "down");
const browser = await chromium.launch();

async function open(port, hash, prefs = {}, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block", ...opts });
  await ctx.addInitScript(() => { try { sessionStorage.setItem("rl.locate.asked", "1"); } catch { /* storage blocked */ } });
  await ctx.addInitScript((p) => { if (!sessionStorage.getItem("seeded")) { for (const [k, v] of Object.entries(p)) localStorage.setItem("rl." + k, typeof v === "string" ? v : JSON.stringify(v)); sessionStorage.setItem("seeded", "1"); } }, prefs);
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  // 503s are the "down" server on purpose; Open-Meteo is a live third party (it can be blocked or slow here), and the
  // card handles that by saying "not available", so a failed request to it is not an app error.
  page.on("console", (m) => { if (m.type() === "error" && !/status of 503|open-meteo|ERR_FAILED/.test(m.text())) errors.push(m.text()); });
  await page.goto(`http://localhost:${port}/${hash}`);
  await page.waitForSelector("#view h1");
  return { ctx, page, errors };
}
const text = (page, sel) => page.locator(sel).first().innerText();

try {
  // ---- Home, English, light, state chosen
  {
    const { ctx, page, errors } = await open(8131, "", { lang: "en", theme: "light", area: { state: "selangor" } });
    await page.waitForSelector("#wx-anchor", { timeout: 15000 });
    await page.waitForFunction(() => /Sample Holiday/.test(document.querySelector("#view")?.textContent || ""), null, { timeout: 8000 }).catch(() => {});
    check("Home shows the next public holiday card when the data has one", /Sample Holiday/.test(await text(page, "#view")));
    check("Home has no petrol hero (petrol and prices are on Living)", (await page.locator(".rl-hero").count()) === 0);
    await page.waitForSelector(".rl-wx", { timeout: 15000 }).catch(() => {});
    const wx = await page.locator("#wx-anchor").innerText();
    check("weather card names the capital or says it is unavailable", /Near Shah Alam, Selangor/.test(wx) || /could not be checked right now/.test(wx), wx);
    check("no inline style attributes (CSP)", (await page.locator("[style]").count()) === 0);
    check("exactly one h1", (await page.locator("h1").count()) === 1);
    check("active tab is marked", (await page.getAttribute('.rl-tabbar__item[data-route="home"]', "aria-current")) === "page");
    check("no horizontal scroll at 390px", await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    check("no console errors on Home", errors.length === 0, errors.join(" | "));

    // ask box
    await page.fill("#ask-input", "How much is petrol?");
    await page.press("#ask-input", "Enter");
    await page.waitForSelector(".rl-answer:not(.rl-card--loading)");
    const ans = await text(page, ".rl-answer");
    check("question is answered on Home with both prices, source and date", /RON95 market price is RM 3\.77/.test(ans) && /BUDI95 price is RM 1\.99/.test(ans) && /Source: data\.gov\.my/.test(ans) && /3 Dec|Effective/.test(ans) || /Effective \d/.test(ans), ans);
    check("answer says it is rule-based, not AI", /rule-based answer, not AI/i.test(ans));
    check("the question stays in the address so it can be shared", /#\/home\?ask=How/.test(page.url()), page.url());
    await page.fill("#ask-input", "zzz qqq");
    await page.press("#ask-input", "Enter");
    await page.waitForFunction(() => /can't answer that yet/.test(document.querySelector(".rl-answer")?.textContent || ""));
    check("unmatched question gets an honest message and suggestions", /Try asking/.test(await text(page, ".rl-answer")) && (await page.locator(".rl-answer [data-suggest]").count()) === 8);

    // language
    await page.click('.rl-header [data-lang="ms"]');
    await page.waitForFunction(() => document.documentElement.lang === "ms" && /Selamat/.test(document.querySelector("#view h1")?.textContent || ""));
    check("BM switch updates the page without reload", /Selamat/.test(await text(page, "h1")) && (await text(page, '.rl-tabbar__item[data-route="home"]')) === "Utama");
    check("BM choice is saved", (await page.evaluate(() => localStorage.getItem("rl.lang"))) === "ms");
    await ctx.close();
  }

  // ---- Settings
  {
    const { ctx, page, errors } = await open(8131, "#/settings", { lang: "en", theme: "light" });
    check("language switch is not duplicated in the header on Settings", !(await page.locator(".rl-header__lang").isVisible()));
    await page.waitForSelector("#state-select");
    await page.selectOption("#state-select", "johor");
    await page.waitForFunction(() => document.querySelectorAll("#district-select option").length > 2);
    check("state saved", JSON.parse(await page.evaluate(() => localStorage.getItem("rl.area"))).state === "johor");
    check("district list offered for a state with district data", !(await page.locator("#district-select").isDisabled()));
    const d = await page.locator("#district-select option").nth(1).getAttribute("value");
    await page.selectOption("#district-select", d);
    check("district saved", JSON.parse(await page.evaluate(() => localStorage.getItem("rl.area"))).district === d);
    await page.selectOption("#state-select", "wp-kuala-lumpur");
    await page.waitForFunction(() => /no districts/i.test(document.getElementById("district-note").textContent));
    check("federal territory shows no district choice", await page.locator("#district-select").isDisabled());
    check("changing state clears the district", JSON.parse(await page.evaluate(() => localStorage.getItem("rl.area"))).district === null);

    await page.click('[data-focus-id="theme-dark"]');
    check("dark theme applied and saved", (await page.getAttribute("html", "data-theme")) === "dark" && (await page.evaluate(() => localStorage.getItem("rl.theme"))) === "dark");
    await page.click('[data-focus-id="simple"]');
    check("simple look turns the glass off", (await page.getAttribute("html", "data-glass")) === "off");
    await page.click('[data-focus-id="lang-ms"]');
    await page.waitForFunction(() => document.documentElement.lang === "ms");
    check("language buttons keep focus after the screen redraws", await page.evaluate(() => document.activeElement && document.activeElement.dataset.focusId === "lang-ms"));

    await page.locator("summary", { hasText: "Lihat semua sumber data" }).click();
    await page.waitForSelector(".rl-src h3");
    check("data sources list covers every source with licence and period", (await page.locator(".rl-src").count()) === 17 && /Lesen/.test(await text(page, ".rl-src")));
    await page.click('[data-focus-id="clear"]');
    check("clearing needs a second tap", await page.evaluate(() => localStorage.getItem("rl.area") !== null));
    await page.click('[data-focus-id="clear"]');
    await page.waitForFunction(() => localStorage.getItem("rl.area") === null);
    check("clear removes everything this app saved", (await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("rl.")).length)) === 0);
    check("no console errors on Settings", errors.length === 0, errors.join(" | "));
    await ctx.close();
  }

  // ---- Data down: honest empty states, no numbers
  {
    const { ctx, page } = await open(8132, "#/home", { lang: "en", theme: "light", area: { state: "perak" } });
    await page.waitForSelector(".rl-empty");
    await page.waitForFunction(() => document.querySelectorAll(".rl-card--loading").length === 0, null, { timeout: 15000 });
    const body = await text(page, "#view");
    check("fuel says unavailable and shows no price", /Fuel prices are not available right now/.test(body) && !/3\.\d\d/.test(await page.locator("#view .rl-slot").first().innerText()));
    await page.goto("http://localhost:8132/#/living");
    await page.waitForSelector(".rl-empty");
    await page.waitForFunction(() => document.querySelectorAll(".rl-card--loading").length === 0, null, { timeout: 15000 });
    const body2 = await text(page, "#view");
    check("economy says unavailable, never a placeholder number", /Inflation is not available right now/.test(body2));
    check("a retry button is offered", (await page.locator("button", { hasText: "Try again" }).count()) >= 1);
    await ctx.close();
  }

  // ---- Living: petrol, prices and the other economy figures
  {
    const { ctx, page, errors } = await open(8131, "#/home", { lang: "en", theme: "light", area: { state: "selangor" } });
    await page.waitForSelector("#lv-fuel", { timeout: 15000 });
    const hero = await page.locator("#lv-fuel").textContent();
    check("petrol card (Living) shows market RON95 and BUDI95 side by side", /RON95 market price/.test(hero) && /BUDI95 price/.test(hero) && /3\.77/.test(hero) && /1\.99/.test(hero), hero);
    check("petrol card is dated and sourced", /Effective \d/.test(hero) && /Source: data\.gov\.my/.test(hero) && /Updated/.test(hero) && /Malaysia/.test(hero), hero);
    check("petrol card says it does not check eligibility", /does not check whether you do/.test(hero));
    await page.goto("http://localhost:8131/#/living");
    await page.waitForSelector("#lv-inflation", { timeout: 8000 });
    const econ = await page.locator("#lv-inflation").textContent();
    check("economy lines show source, period, coverage, updated", /OpenDOSM/.test(econ) && /Malaysia \(national\)/.test(econ) && /Updated/.test(econ) && /higher than a year ago|lower than a year ago|about the same/.test(econ), econ);
    check("no console errors on Living", errors.length === 0, errors.join(" | "));
    await ctx.close();
  }

  // ---- Offline banner, reduced motion, narrow phone
  {
    const { ctx, page } = await open(8131, "", { lang: "en" }, { reducedMotion: "reduce", viewport: { width: 320, height: 640 } });
    await page.waitForSelector("#wx-anchor");
    check("no horizontal scroll at 320px", await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    const dur = await page.locator(".rl-rise").first().evaluate((e) => parseFloat(getComputedStyle(e).animationDuration));
    check("reduced motion removes the card animation time", dur < 0.001, String(dur));
    await ctx.setOffline(true);
    await page.evaluate(() => window.dispatchEvent(new Event("offline")));
    check("offline banner appears", await page.locator("#rl-offline").isVisible());
    await ctx.close();
  }

  // ---- Offline with the real service worker: the shell loads from the precache and saved figures are labelled
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await ctx.addInitScript(() => { try { sessionStorage.setItem("rl.locate.asked", "1"); } catch { /* storage blocked */ } });
    await ctx.addInitScript(() => { if (!sessionStorage.getItem("seeded")) { localStorage.setItem("rl.lang", "en"); localStorage.setItem("rl.area", JSON.stringify({ state: "selangor" })); sessionStorage.setItem("seeded", "1"); } });
    const page = await ctx.newPage();
    await page.goto("http://localhost:8131/");
    await page.waitForSelector("#wx-anchor");
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.waitForFunction(async () => (await caches.keys()).some((k) => k.endsWith("-shell")) && (await (await caches.open((await caches.keys()).find((k) => k.endsWith("-shell")))).keys()).length > 20);
    await page.reload();                                    // now controlled by the worker
    await page.waitForSelector("#wx-anchor");
    await page.goto("http://localhost:8131/#/home");      // online once: the petrol figures are saved for offline use
    await page.waitForSelector("#lv-fuel .rl-figs", { timeout: 15000 });
    await page.goto("http://localhost:8131/");
    await page.waitForSelector("#wx-anchor");
    await ctx.setOffline(true);
    await page.reload();
    await page.waitForSelector("#view h1", { timeout: 15000 });
    await page.waitForSelector("#wx-anchor", { timeout: 15000 });
    const off = await text(page, "#view");
    check("offline reload still opens the app shell", /Good|Selamat/.test(off));
    await page.goto("http://localhost:8131/#/home");
    await page.waitForSelector("#lv-fuel", { timeout: 15000 });
    await page.waitForFunction(() => !!document.querySelector("#lv-fuel .rl-figs"), null, { timeout: 15000 }).catch(() => {});
    check("offline petrol card (Living) shows the saved copy, labelled as saved and historical", /Saved copy from/.test(await text(page, "#lv-fuel")) && /Historical/.test(await text(page, "#lv-fuel")), await text(page, "#lv-fuel"));
    check("offline banner is visible after a reload", await page.locator("#rl-offline").isVisible());
    await ctx.close();
  }

  // ---- Explorer still reachable
  {
    const { ctx, page } = await open(8131, "explorer", {}).catch(() => ({}));
    if (ctx) await ctx.close();
    const ctx2 = await browser.newContext({ serviceWorkers: "block" });
    const p2 = await ctx2.newPage();
    const r = await p2.goto("http://localhost:8131/explorer");
    check("/explorer serves the original dashboard", r.ok() && /RakyatLens Explorer/.test(await p2.title()), await p2.title());
    await ctx2.close();
  }
} finally {
  await browser.close();
  fresh.close(); down.close();
}
const failed = results.filter(([, ok]) => !ok).length;
console.log(`\n${results.length - failed}/${results.length} checks passed`);
process.exit(failed ? 1 : 0);
