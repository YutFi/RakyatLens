// Browser checks for the pop-up sheet module (public/rl/sheet.js), driven through the real app shell.
// The location pop-up (locate-prompt.js) is marked as already asked for this visit, so it does not cover the page under test.
//   NODE_PATH=$(npm root -g) node tests/e2e/sheet.e2e.mjs
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import { start } from "./preview_server.mjs";

const results = [];
const check = (name, ok, extra = "") => { results.push([name, !!ok]); console.log((ok ? "PASS " : "FAIL ") + name + (ok ? "" : "  " + extra)); };
const srv = await start(8151, "fresh");
const browser = await chromium.launch();

async function open(opts = {}, prefs = { lang: "en" }) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block", ...opts });
  await ctx.addInitScript(() => { try { sessionStorage.setItem("rl.locate.asked", "1"); } catch { /* storage blocked */ } });
  await ctx.addInitScript((p) => { for (const [k, v] of Object.entries(p)) localStorage.setItem("rl." + k, String(v)); }, prefs);
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await page.goto("http://localhost:8151/#/settings");
  await page.waitForSelector("#view h1");
  // a demo sheet with a few controls, opened from a real button on the page
  await page.evaluate(() => {
    const b = document.createElement("button"); b.id = "demo-open"; b.textContent = "Open demo"; b.className = "rl-btn";
    document.querySelector("#view").append(b);
    window.__closed = 0;
    b.addEventListener("click", async () => {
      const { openSheet } = await import("/rl/sheet.js");
      const { h } = await import("/rl/ui.js");
      window.__sheet = openSheet({ id: "demo", title: "Demo sheet", icon: "calculator", returnFocusTo: b, onClose: () => { window.__closed++; },
        body: h("div", {}, h("label", { for: "d1" }, "First"), h("input", { id: "d1", type: "text" }), h("button", { id: "d2", type: "button" }, "Second"),
          h("div", { style: undefined, class: "demo-tall" }, ...Array.from({ length: 60 }, (_, i) => h("p", {}, "Line " + i)))) });
    });
  });
  return { ctx, page, errors };
}

try {
  {
    const { ctx, page, errors } = await open();
    await page.evaluate(() => { const pad = document.createElement("div"); pad.className = "demo-pad"; pad.append(...Array.from({ length: 80 }, (_, i) => Object.assign(document.createElement("p"), { textContent: "Filler " + i }))); document.querySelector("#view").append(pad); });
    const heightBefore = await page.evaluate(() => document.documentElement.clientWidth);
    await page.focus("#demo-open"); await page.keyboard.press("Enter");
    await page.waitForSelector("dialog.rl-sheet[open]");
    const d = page.locator("dialog.rl-sheet");
    check("opens as a modal dialog named by its visible title", await d.evaluate((el) => el.open && document.getElementById(el.getAttribute("aria-labelledby")).textContent === "Demo sheet"));
    check("focus moves to the title", await page.evaluate(() => document.activeElement && document.activeElement.classList.contains("rl-sheet__title")));
    check("the page behind is inert (a control behind cannot be focused)", await page.evaluate(() => { document.getElementById("demo-open").focus(); return document.activeElement !== document.getElementById("demo-open"); }));
    check("page scroll is locked and the page does not change width", await page.evaluate((w) => document.documentElement.classList.contains("rl-scroll-lock") && document.documentElement.clientWidth === w, heightBefore));
    // Tab cycle: close, first, second, then back to close
    await page.evaluate(() => document.querySelector(".rl-sheet__title").focus());
    const seen = [];
    for (let i = 0; i < 4; i++) { await page.keyboard.press("Tab"); seen.push(await page.evaluate(() => document.activeElement.id || document.activeElement.className)); }
    check("Tab stays inside the sheet and wraps", seen.join(",") === "rl-sheet__close,d1,d2,rl-sheet__close", seen.join(","));
    await page.keyboard.press("Shift+Tab");
    check("Shift+Tab wraps backwards", (await page.evaluate(() => document.activeElement.id)) === "d2");
    check("the sheet scrolls inside itself", await page.evaluate(() => { const b = document.querySelector(".rl-sheet__body"); return b.scrollHeight > b.clientHeight && getComputedStyle(b).overflowY === "auto"; }));
    check("close button is a real button, 48px, labelled", await page.evaluate(() => { const b = document.querySelector(".rl-sheet__close"); const r = b.getBoundingClientRect(); return b.tagName === "BUTTON" && r.height >= 47.5 && r.width >= 47.5 && b.getAttribute("aria-label") === "Close"; }));
    check("no inline style attributes inside the sheet (CSP)", (await page.locator("dialog.rl-sheet [style]").count()) === 0);
    await page.keyboard.press("Escape");
    await page.waitForSelector("dialog.rl-sheet", { state: "detached" });
    check("Escape closes it, unlocks scrolling and returns focus to the opener", await page.evaluate(() => document.activeElement.id === "demo-open" && !document.documentElement.classList.contains("rl-scroll-lock") && window.__closed === 1));
    check("closing leaves the address and history where they were", (await page.evaluate(() => location.hash)) === "#/settings");

    // Close button, then the Back button of a phone
    await page.click("#demo-open"); await page.waitForSelector("dialog.rl-sheet[open]");
    await page.click(".rl-sheet__close"); await page.waitForSelector("dialog.rl-sheet", { state: "detached" });
    check("the Close button closes it and focus returns", await page.evaluate(() => document.activeElement.id === "demo-open"));
    await page.click("#demo-open"); await page.waitForSelector("dialog.rl-sheet[open]");
    await page.goBack();
    await page.waitForSelector("dialog.rl-sheet", { state: "detached" });
    check("Back closes the sheet and stays on the same screen", (await page.evaluate(() => location.hash)) === "#/settings" && (await page.locator("#view h1").count()) === 1);
    // tapping the dim area
    await page.click("#demo-open"); await page.waitForSelector("dialog.rl-sheet[open]");
    await page.mouse.click(195, 30);
    await page.waitForSelector("dialog.rl-sheet", { state: "detached" });
    check("tapping the dim area closes it", true);
    // a route change closes it at once
    await page.click("#demo-open"); await page.waitForSelector("dialog.rl-sheet[open]");
    await page.evaluate(() => { location.hash = "#/discover"; });
    await page.waitForSelector("dialog.rl-sheet", { state: "detached" });
    check("a route change closes it and unlocks scrolling", await page.evaluate(() => !document.documentElement.classList.contains("rl-scroll-lock")));
    check("no console errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  }
  {   // reduced motion + dark + BM + wide screen
    const { ctx, page } = await open({ reducedMotion: "reduce", viewport: { width: 1000, height: 800 }, colorScheme: "dark" }, { lang: "ms" });
    await page.click("#demo-open"); await page.waitForSelector("dialog.rl-sheet[open]");
    check("reduced motion: the sheet does not animate", await page.evaluate(() => parseFloat(getComputedStyle(document.querySelector(".rl-sheet__panel")).animationDuration) < 0.001));
    check("BM: the close button says Tutup", (await page.locator(".rl-sheet__close").getAttribute("aria-label")) === "Tutup");
    await page.waitForTimeout(500);
    const pr = await page.evaluate(() => { const r = document.querySelector(".rl-sheet__panel").getBoundingClientRect(); return [r.left, r.right, r.top, r.bottom]; });
    check("wide screen: the panel is centred, not wider than the reading column", pr[1] - pr[0] <= 641 && Math.abs((pr[0] + pr[1]) / 2 - 500) < 2 && pr[2] > 0 && pr[3] < 800, pr.join(","));
    check("dark: the panel is dark", await page.evaluate(() => { const c = getComputedStyle(document.querySelector(".rl-sheet__panel")).backgroundColor.match(/\d+/g).map(Number); return c[0] < 80; }));
    await page.keyboard.press("Escape");
    await ctx.close();
  }
} finally {
  await browser.close(); srv.close();
}
const failed = results.filter(([, ok]) => !ok).length;
console.log(`\n${results.length - failed}/${results.length} browser checks passed`);
process.exit(failed ? 1 : 0);
