// Browser checks for the location pop-up (public/rl/locate-prompt.js, locate.js) with a fake geolocation.
// Covers: allowed, denied (browser says no), dismissed ("Not now" and Escape), outside Malaysia, blocked in the
// browser, once per visit, Bahasa Melayu strings, focus trap, reduced motion, and the manual picker still working.
//   NODE_PATH=$(npm root -g) node tests/e2e/locate.e2e.mjs
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import { start } from "./preview_server.mjs";

const results = [];
const check = (name, ok, extra = "") => { results.push([name, !!ok]); console.log((ok ? "PASS " : "FAIL ") + name + (ok ? "" : "  " + extra)); };
const PORT = 8152;
const srv = await start(PORT, "fresh");
const browser = await chromium.launch();

// A fresh browser context per case. `geo` sets the fake position; `grant` gives the site geolocation permission.
async function open({ lang = "en", geo = null, grant = false, reduced = false, blockPermissions = false } = {}) {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 }, serviceWorkers: "block", reducedMotion: reduced ? "reduce" : "no-preference",
    locale: lang === "ms" ? "ms-MY" : "en-MY", ...(geo ? { geolocation: geo } : {}), ...(grant ? { permissions: ["geolocation"] } : {}),
  });
  await ctx.addInitScript((p) => {
    if (!sessionStorage.getItem("__seeded")) { for (const [k, v] of Object.entries(p)) localStorage.setItem("rl." + k, String(v)); sessionStorage.setItem("__seeded", "1"); }
    if (p.__blockPermissions) navigator.permissions.query = async () => ({ state: "denied" });
  }, { lang, setup: "done", __blockPermissions: blockPermissions });   // setup: done = already through the setup guide, so this is the older pop-up's turn
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await page.goto(`http://localhost:${PORT}/#/home`);
  await page.waitForSelector("#view h1");
  return { ctx, page, errors };
}
const sheet = (page) => page.waitForSelector("dialog.rl-sheet[open]", { timeout: 6000 });
const noSheetFor = async (page, ms) => { await page.waitForTimeout(ms); return (await page.locator("dialog.rl-sheet[open]").count()) === 0; };

try {
  // 1. Allowed: the pop-up appears after the first paint, the browser grants the fake position, the state is saved.
  {
    const { ctx, page, errors } = await open({ geo: { latitude: 3.0738, longitude: 101.5183 }, grant: true });   // Shah Alam
    await sheet(page);
    const d = page.locator("dialog.rl-sheet");
    check("pop-up opens as a modal dialog named by its title", await d.evaluate((el) => el.open && document.getElementById(el.getAttribute("aria-labelledby")).textContent === "Find your state"));
    check("the pop-up says the location stays on the device", (await page.locator(".rl-loc__privacy").innerText()).includes("stays on this device"));
    check("focus moves to the title", await page.evaluate(() => document.activeElement && document.activeElement.classList.contains("rl-sheet__title")));
    await page.getByRole("button", { name: "Allow location" }).click();
    await page.waitForSelector("text=You are in Selangor.");
    check("allowed: the state is found and shown", true);
    check("allowed: only the state id is saved", (await page.evaluate(() => localStorage.getItem("rl.area"))) === '{"state":"selangor","district":null}', await page.evaluate(() => localStorage.getItem("rl.area")));
    check("allowed: no coordinates are saved anywhere", await page.evaluate(() => Object.values(localStorage).every((v) => !/3\.07|101\.51|latitude|longitude/.test(v))));
    // The nearest district is shown, and only saved when the person taps "Use this district".
    const near = await page.locator("[data-testid=loc-district]").innerText();
    check("allowed: the nearest district is named with its distance", /^Nearest district: .+, about \d+(\.\d)? km away\.$/.test(near), near);
    check("allowed: the district is not saved until it is chosen", (await page.evaluate(() => localStorage.getItem("rl.area"))) === '{"state":"selangor","district":null}');
    await page.getByRole("button", { name: "Use this district" }).click();
    await page.waitForSelector("dialog.rl-sheet", { state: "detached" });
    check("allowed: the pop-up closes after Use this district", true);
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("rl.area")));
    check("allowed: the chosen district is saved with the state", saved.state === "selangor" && typeof saved.district === "string" && near.includes(saved.district), JSON.stringify(saved));
    check("allowed: the Home screen shows the chosen state", await page.evaluate(() => document.getElementById("view").innerText.includes("Selangor")));
    check("no page errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  }

  // 2. Denied by the person or the browser: a plain message, and the Settings picker is still there.
  {
    const { ctx, page, errors } = await open({ geo: { latitude: 3.0738, longitude: 101.5183 }, grant: false });
    await sheet(page);
    await page.getByRole("button", { name: "Allow location" }).click();
    await page.waitForSelector("text=Location is off for RakyatLens");
    check("denied: a clear message appears", true);
    check("denied: no state is saved", (await page.evaluate(() => localStorage.getItem("rl.area"))) === null);
    check("denied: the link to Settings is there", (await page.locator('dialog.rl-sheet a[href="#/settings"]').count()) === 1);
    check("denied: no retry button (asking again would not help)", (await page.locator('dialog.rl-sheet button:has-text("Try again")').count()) === 0);
    await page.locator('dialog.rl-sheet a[href="#/settings"]').click();
    await page.waitForSelector("#state-select");
    await page.selectOption("#state-select", "kedah");
    check("denied: the manual state picker still works", (await page.evaluate(() => localStorage.getItem("rl.area"))).includes('"kedah"'));
    check("no page errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  }

  // 3. Not now: nothing saved, and the pop-up does not come back during this visit (even after a reload).
  {
    const { ctx, page, errors } = await open({ geo: { latitude: 3.0738, longitude: 101.5183 }, grant: true });
    await sheet(page);
    await page.getByRole("button", { name: "Not now" }).click();
    await page.waitForSelector("dialog.rl-sheet", { state: "detached" });
    check("not now: the pop-up closes", true);
    check("not now: no state is saved", (await page.evaluate(() => localStorage.getItem("rl.area"))) === null);
    await page.goto(`http://localhost:${PORT}/#/discover`);
    await page.waitForSelector("#view h1");
    check("not now: not shown again in this visit", await noSheetFor(page, 2500));
    check("no page errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  }

  // 4. Escape closes it the same way as Not now; focus is trapped inside while it is open.
  {
    const { ctx, page } = await open({ grant: true, geo: { latitude: 3.0738, longitude: 101.5183 } });
    await sheet(page);
    await page.evaluate(() => document.querySelector(".rl-sheet__title").focus());
    const seen = [];
    for (let i = 0; i < 5; i++) { await page.keyboard.press("Tab"); seen.push(await page.evaluate(() => !!document.activeElement.closest("dialog.rl-sheet"))); }
    check("focus stays inside the pop-up while tabbing", seen.every(Boolean), seen.join(","));
    await page.keyboard.press("Escape");
    await page.waitForSelector("dialog.rl-sheet", { state: "detached" });
    check("Escape closes the pop-up", true);
    check("Escape saves nothing", (await page.evaluate(() => localStorage.getItem("rl.area"))) === null);
    await ctx.close();
  }

  // 5. Outside Malaysia (Singapore): a clear message, nothing saved.
  {
    const { ctx, page } = await open({ grant: true, geo: { latitude: 1.2897, longitude: 103.8501 } });
    await sheet(page);
    await page.getByRole("button", { name: "Allow location" }).click();
    await page.waitForSelector("text=could not match your location");
    check("outside Malaysia: a clear message, nothing saved", (await page.evaluate(() => localStorage.getItem("rl.area"))) === null);
    await ctx.close();
  }

  // 6. Blocked in the browser already: no pop-up at all.
  {
    const { ctx, page } = await open({ grant: true, geo: { latitude: 3.0738, longitude: 101.5183 }, blockPermissions: true });
    check("blocked in the browser: no pop-up", await noSheetFor(page, 2500));
    await ctx.close();
  }

  // 7. Bahasa Melayu, reduced motion (orb does not pulse), and labelled buttons.
  {
    const { ctx, page } = await open({ lang: "ms", grant: true, reduced: true, geo: { latitude: 5.3296, longitude: 103.137 } });   // Kuala Terengganu
    await sheet(page);
    check("BM: title and button text", (await page.locator(".rl-sheet__title").innerText()).includes("Cari negeri anda") && (await page.getByRole("button", { name: "Benarkan lokasi" }).count()) === 1);
    check("reduced motion: the orb does not animate", await page.evaluate(() => getComputedStyle(document.querySelector(".rl-loc__orb")).animationName === "none"));
    await page.getByRole("button", { name: "Benarkan lokasi" }).click();
    await page.waitForSelector("text=Anda berada di Terengganu.");
    check("BM: the state is found in Bahasa Melayu", true);
    await ctx.close();
  }

  // 8. Normal (not reduced) motion: the orb pulses.
  {
    const { ctx, page } = await open({ grant: true, geo: { latitude: 3.0738, longitude: 101.5183 } });
    await sheet(page);
    check("normal motion: the orb pulses", await page.evaluate(() => getComputedStyle(document.querySelector(".rl-loc__orb")).animationName === "rl-loc-pulse"));
    await ctx.close();
  }
} catch (e) {
  results.push(["unexpected error", false]);
  console.log("FAIL unexpected error: " + (e && e.stack || e));
} finally {
  await browser.close();
  srv.close();
  const failed = results.filter(([, ok]) => !ok);
  console.log(`\n${results.length - failed.length} of ${results.length} checks passed`);
  process.exitCode = failed.length ? 1 : 0;
}
