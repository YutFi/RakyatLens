// Browser checks for the PWA: install, offline shell, saved copy, update prompt, what the service worker may store.
// The location pop-up (locate-prompt.js) is marked as already asked for this visit, so it does not cover the page under test.
// Needs Playwright and a Chromium (not part of CI):   NODE_PATH=$(npm root -g) node tests/e2e/pwa.e2e.mjs
// A real service worker runs on localhost. A small front server stands in for "a new deploy" by changing the VERSION line
// of /sw.js on request, so the update flow is exercised end to end. Open-Meteo is a live third party and is not needed.
import { createRequire } from "node:module";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const { chromium } = createRequire(import.meta.url)("playwright");
import { start } from "./preview_server.mjs";

const PUB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../public");
const results = [];
const check = (name, ok, extra = "") => { results.push([name, !!ok]); console.log((ok ? "PASS " : "FAIL ") + name + (ok ? "" : "  " + extra)); };

const origin = await start(8141, "fresh");
let deployed = "";        // "" = the file as it is; otherwise a suffix that makes the service worker file differ (a "new deploy")
const front = http.createServer((req, res) => {
  const p = new URL(req.url, "http://x").pathname;
  const up = http.request({ host: "localhost", port: 8141, path: req.url, method: req.method, headers: { ...req.headers, "accept-encoding": "identity" } }, (r) => {
    if (p === "/sw.js" && deployed) {
      let body = ""; r.on("data", (c) => (body += c));
      r.on("end", () => { body = body.replace(/(const VERSION\s*=\s*"[^"]+)"/, `$1${deployed}"`); res.writeHead(r.statusCode, { ...r.headers, "content-length": Buffer.byteLength(body), "cache-control": "no-cache" }); res.end(body); });
      return;
    }
    res.writeHead(r.statusCode, { ...r.headers, ...(p === "/sw.js" ? { "cache-control": "no-cache" } : {}) }); r.pipe(res);
  });
  up.on("error", () => { res.writeHead(502); res.end(); });
  req.pipe(up);
});
await new Promise((r) => front.listen(8142, r));
const URLB = "http://localhost:8142";
const browser = await chromium.launch();
const text = (page, sel) => page.locator(sel).first().innerText();
const cacheNames = (page) => page.evaluate(() => caches.keys());
const cached = (page) => page.evaluate(async () => { const out = []; for (const n of await caches.keys()) { const c = await caches.open(n); out.push(...(await c.keys()).map((r) => n + " " + new URL(r.url).pathname)); } return out; });
async function ready(page) { await page.waitForFunction(() => navigator.serviceWorker.controller !== null, null, { timeout: 15000 }); }

try {
  // ---- Manifest and icons
  {
    const ctx = await browser.newContext({ serviceWorkers: "block" });
    const m = await (await ctx.request.get(URLB + "/manifest.webmanifest")).json();
    check("manifest: name, short name, id, scope, standalone, start URL", m.name && m.short_name && m.id === "/" && m.scope === "/" && m.start_url === "/" && m.display === "standalone");
    check("manifest: does not lock the screen to portrait", m.orientation === undefined);
    const need = [["192x192", "any"], ["512x512", "any"], ["512x512", "maskable"]];
    check("manifest: 192, 512 and 512 maskable PNG icons", need.every(([sz, pu]) => m.icons.some((i) => i.sizes === sz && i.purpose === pu && i.type === "image/png")));
    let ok = true, why = "";
    for (const i of m.icons) {
      const r = await ctx.request.get(URLB + i.src);
      if (!r.ok()) { ok = false; why += " " + i.src + " " + r.status(); continue; }
      if (i.type === "image/png") { const b = await r.body(); const w = b.readUInt32BE(16), hgt = b.readUInt32BE(20); if (`${w}x${hgt}` !== i.sizes) { ok = false; why += ` ${i.src} is ${w}x${hgt}`; } }
    }
    check("manifest: every icon loads and matches its declared size", ok, why);
    check("manifest: shortcuts point at real routes", m.shortcuts.length >= 3 && m.shortcuts.every((s) => /^\/#\/(living|discover|settings)$/.test(s.url)));
    const ap = await ctx.request.get(URLB + "/brand/apple-touch-icon.png"); const b = await ap.body();
    check("iOS touch icon is 180x180", b.readUInt32BE(16) === 180 && b.readUInt32BE(20) === 180);
    const html = await (await ctx.request.get(URLB + "/")).text();
    check("page links manifest, touch icon, theme colours, iOS standalone meta", /rel="manifest"/.test(html) && /rel="apple-touch-icon"/.test(html) && (html.match(/name="theme-color"/g) || []).length === 2 && /apple-mobile-web-app-capable/.test(html) && /viewport-fit=cover/.test(html));
    await ctx.close();
  }

  // ---- First install, offline shell, saved copy
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "allow" });
  await ctx.addInitScript(() => { try { sessionStorage.setItem("rl.locate.asked", "1"); } catch { /* storage blocked */ } });
  await ctx.addInitScript(() => { if (!sessionStorage.getItem("seeded")) { localStorage.setItem("rl.lang", "en"); localStorage.setItem("rl.area", JSON.stringify({ state: "selangor" })); sessionStorage.setItem("seeded", "1"); } });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(URLB + "/#/home");
  await page.waitForSelector("#wx-anchor");
  await ready(page);
  const names1 = await cacheNames(page);
  const v1 = names1.find((n) => /-shell$/.test(n));
  check("first visit: the worker installs and takes control, in a rakyatlens-* cache", !!v1 && /^rakyatlens-v\d+-shell$/.test(v1) && names1.every((n) => n.startsWith("rakyatlens-")), names1.join());
  check("first visit does NOT show the update bar", await page.locator("#rl-update").isHidden());
  const list1 = await cached(page);
  check("shell precache holds the page, every module and the icons", ["/", "/rl/app.js", "/rl/pwa.js", "/rl/views/living.js", "/rl/views/grocery.js", "/rl/icons.svg", "/brand/icon-192.png", "/manifest.webmanifest"].every((u) => list1.some((x) => x.endsWith(" " + u))), list1.length + " entries");
  check("no data file and no location lookup is ever in a cache", !list1.some((x) => /\.json$|\/api\//.test(x) && !/manifest/.test(x)), list1.filter((x) => /\.json$|\/api\//.test(x)).join());
  await page.waitForSelector("#headsup", { timeout: 8000 }).catch(() => {});   // the Heads-up reads live feeds; the glance suite checks its content with fixed answers
  const list1b = await cached(page);
  check("the Heads-up feeds (warnings, river gauges, air quality) are never in any cache", !list1b.some((x) => /\/api\/(flood|aqi)|weather\/warning/.test(x)), list1b.filter((x) => /api|weather/.test(x)).join());
  await page.goto(URLB + "/#/home");
  await page.waitForSelector("#lv-fuel", { timeout: 15000 });
  await page.waitForFunction(() => !!document.querySelector("#lv-fuel .rl-figs"), null, { timeout: 15000 }).catch(() => {});
  check("online Home shows fuel from the live endpoint, not labelled as saved", !/Saved copy/.test(await page.locator("#lv-fuel").textContent()));

  // Offline: reload the app and open every tab.
  await ctx.setOffline(true);
  await page.reload();
  await page.waitForSelector("#view h1");
  check("offline: the app shell opens from the cache", /RON95|Selamat|Good|Home/i.test(await text(page, "#view")));
  check("offline: the banner says so", await page.locator("#rl-offline").isVisible());
  await page.goto(URLB + "/#/home");                      // petrol is on Home now
  await page.waitForSelector("#lv-fuel", { timeout: 15000 });
  await page.waitForFunction(() => !!document.querySelector("#lv-fuel .rl-figs"), null, { timeout: 15000 }).catch(() => {});
  const hero = await page.locator("#lv-fuel").textContent();
  check("offline: the last good fuel price is shown as a dated saved copy", /Saved copy from/.test(hero) && /3\.77/.test(hero), hero);
  check("offline: it is marked Historical, not Live", /Historical/.test(hero) && !/\bLive\b/.test(hero));
  for (const r of ["living", "discover", "settings"]) {
    await page.goto(URLB + "/#/" + r);
    await page.waitForSelector("#view h1");
    check(`offline: ${r} opens with its own scripts and styles`, (await page.locator("#view h1").count()) === 1 && !/^\[/.test(await text(page, "#view h1")));
  }
  const settings = await text(page, "#view");
  check("Settings explains offline use and install", /opens without a connection/.test(settings) && /Install on this device|Add to Home Screen|Install app/.test(settings), settings.slice(0, 200));
  // A page never visited before still gets the app, not the browser's offline error page.
  const r = await page.goto(URLB + "/explorer").catch(() => null);
  check("offline: an unvisited page falls back to the app shell", r && r.status() === 200 && (await page.locator(".rl-tabbar").count()) === 1);
  await ctx.setOffline(false);
  await page.goto(URLB + "/#/home");
  await page.reload();
  await page.waitForSelector("#wx-anchor");

  // ---- Update flow
  const oldCaches = await cacheNames(page);
  deployed = "-next";
  await page.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => r.update()));
  await page.waitForSelector("#rl-update:not([hidden])", { timeout: 15000 });
  const bar = await text(page, "#rl-update");
  check("update: a visible bar offers the new version with Update and Later", /new version/i.test(bar) && (await page.locator("#rl-update-go").isVisible()) && (await page.locator("#rl-update-later").isVisible()), bar);
  const waitingNames = await cacheNames(page);
  check("update: the old version keeps running until the person chooses", waitingNames.includes(v1) && waitingNames.length > oldCaches.length, waitingNames.join());
  check("update bar buttons are real buttons at least 44px tall", (await page.locator("#rl-update-go").evaluate((b) => b.tagName === "BUTTON" && b.getBoundingClientRect().height >= 44)));
  // Later hides it for this visit
  await page.click("#rl-update-later");
  check("Later hides the bar", await page.locator("#rl-update").isHidden());
  // The new worker is still waiting, so the next visit offers it again.
  const navDone = page.waitForNavigation({ waitUntil: "load" }).catch(() => null);
  await page.evaluate(() => location.reload());
  await navDone;
  await page.waitForSelector("#rl-update:not([hidden])", { timeout: 15000 });
  check("a waiting update is offered again on the next visit", await page.locator("#rl-update-go").isVisible());
  const reloaded = page.waitForNavigation({ waitUntil: "load", timeout: 15000 });
  await page.click("#rl-update-go");
  await reloaded;
  await page.waitForSelector("#wx-anchor");
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  const names2 = await cacheNames(page);
  check("update: after the tap the page reloads on the new version and the old caches are gone", names2.length >= 1 && names2.every((n) => /-next-(shell|api)$/.test(n)) && !names2.includes(v1), names2.join());
  check("update: the bar is gone and the app works", await page.locator("#rl-update").isHidden() && (await page.locator("#wx-anchor").count()) === 1);
  check("no page errors through install, offline and update", errors.length === 0, errors.join(" | "));
  await ctx.close();

  // ---- Worker rules that are easiest to verify on its source text and with a direct fetch
  {
    const c2 = await browser.newContext({ serviceWorkers: "allow" });
    const p = await c2.newPage();
    await p.goto(URLB + "/#/home"); await p.waitForSelector("#wx-anchor"); await ready(p);
    const out = await p.evaluate(async () => {
      const a = await fetch("/api/reverse?lat=3.1&lon=101.6").catch(() => null);
      const b = await fetch("/slow.json").catch(() => null);
      const keys = []; for (const n of await caches.keys()) { const c = await caches.open(n); keys.push(...(await c.keys()).map((r) => new URL(r.url).pathname + new URL(r.url).search)); }
      return { a: !!a, b: !!b, keys };
    });
    check("location lookups and data files are fetched but never stored by the worker", !out.keys.some((k) => /api\/reverse|slow\.json/.test(k)), out.keys.filter((k) => /api|json/.test(k)).join());
    await c2.close();
  }
} finally {
  await browser.close();
  front.close(); origin.close();
}
const failed = results.filter(([, ok]) => !ok).length;
console.log(`\n${results.length - failed}/${results.length} checks passed`);
process.exit(failed ? 1 : 0);
