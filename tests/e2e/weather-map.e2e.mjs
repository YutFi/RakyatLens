// Browser checks for the Home weather map (public/rl/weather-map.js). Every outside feed and tile is mocked here,
// because the sandbox cannot reach OpenStreetMap, RainViewer or data.gov.my. The map's own code, Leaflet and the sheet are real.
//   NODE_PATH=$(npm root -g) node tests/e2e/weather-map.e2e.mjs
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import { start } from "./preview_server.mjs";
import { mkdirSync } from "node:fs";

const SHOTS = process.env.SHOTS || "";          // a folder to write screenshots to (optional)
const results = [];
const check = (name, ok, extra = "") => { results.push([name, !!ok]); console.log((ok ? "PASS " : "FAIL ") + name + (ok ? "" : "  " + extra)); };
const srv = await start(8152, "fresh");
const browser = await chromium.launch();

const now = Math.floor(Date.now() / 1000);
const PX = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
const PNG = Buffer.from(PX, "base64");
const rainIndex = {
  host: "https://tilecache.rainviewer.com",
  radar: {
    past: [{ time: now - 1200, path: "/v2/radar/a" }, { time: now - 600, path: "/v2/radar/b" }, { time: now - 0, path: "/v2/radar/c" }],
    nowcast: [{ time: now + 600, path: "/v2/radar/d" }],
  },
};
const flood = {
  updated: new Date().toISOString(),
  stations: [
    { id: "1", name: "Beluru", lat: 3.973, lon: 114.104, status: "Danger", river: "Sg. Bakong", district: "Miri", state: "SARAWAK", level: 5.86, dangerLevel: 5.8, ts: Date.now() - 60000 },
    { id: "2", name: "Sebuyau", lat: 1.521, lon: 110.933, status: "Alert", river: "Sg. Sebuyau", district: "Samarahan", state: "SARAWAK", level: 3.28, dangerLevel: 3 },
  ],
};
const warnings = [
  { warning_issue: { title_en: "Thunderstorm Warning", title_bm: "Amaran Ribut Petir" }, valid_from: "2026-01-01T00:00:00", valid_to: "2099-12-31T23:59:59",
    heading_en: "THUNDERSTORM WARNING", text_en: "Heavy rain is expected over the states of Kelantan (Pasir Puteh, Bachok) • Sarawak: Kapit (Song), Sibu (Kanowit).", text_bm: "" },
];
const weather = { current: { time: new Date().toISOString().slice(0, 16), temperature_2m: 29.4, weather_code: 3 },
  daily: { time: ["2026-12-16"], temperature_2m_max: [31], temperature_2m_min: [24], precipitation_probability_max: [60], weather_code: [3] } };

async function open(width, height, name) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, serviceWorkers: "block" });
  await ctx.addInitScript(() => {
    try { sessionStorage.setItem("rl.locate.asked", "1"); localStorage.setItem("rl.setup", "done"); localStorage.setItem("rl.lang", "en");
      localStorage.setItem("rl.area", JSON.stringify({ state: "sarawak" })); } catch { /* storage blocked */ }
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error" && !/ERR_FAILED|Failed to load resource/.test(m.text())) errors.push(m.text()); });
  await page.route("**/*", (route) => {
    const u = route.request().url();
    if (u.startsWith("http://localhost:8152")) {
      if (/\/api\/flood$/.test(u)) return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(flood) });
      if (/\/api\/aqi$/.test(u)) return route.fulfill({ status: 503, body: "{}" });
      return route.continue();
    }
    if (u.includes("api.open-meteo.com")) return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(weather) });
    if (u === "https://api.rainviewer.com/public/weather-maps.json") return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(rainIndex) });
    if (u.startsWith("https://tilecache.rainviewer.com/") || u.startsWith("https://tile.openstreetmap.org/")) return route.fulfill({ status: 200, contentType: "image/png", body: PNG });
    if (u.startsWith("https://api.data.gov.my/weather/warning")) return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(warnings), headers: { "access-control-allow-origin": "*" } });
    return route.abort();
  });
  await page.goto("http://localhost:8152/#/home");
  await page.waitForSelector("#wx-card", { timeout: 20000 });
  return { ctx, page, errors, name };
}

// ---- phone: the Home weather card opens the map ----
{
  const { ctx, page, errors, name } = await open(390, 844, "phone");
  const btn = page.locator("#wx-card .rl-wxcard__map");
  check("phone: weather card has the map button", (await btn.count()) === 1);
  await btn.click();
  await page.waitForSelector('dialog[data-sheet="wx-map"][open]', { timeout: 10000 });
  check("phone: the map sheet opens", true);
  await page.waitForSelector(".leaflet-container", { timeout: 15000 });
  check("phone: Leaflet map is drawn", true);
  await page.waitForSelector(".leaflet-tile-loaded", { timeout: 15000 }).catch(() => {});
  const tiles = await page.locator("img.leaflet-tile-loaded").count();
  check("phone: map tiles and radar tiles load", tiles > 0, "tiles=" + tiles);
  check("phone: rain, river and warning buttons are on", (await page.locator('.rl-wmap__toggle[aria-pressed="true"]').count()) === 3);
  const flood = page.locator(".rl-wmap-dot--danger, .rl-wmap-dot--alert");
  check("phone: two river gauge markers", (await flood.count()) === 2, "count=" + (await flood.count()));
  check("phone: state warning marker drawn", (await page.locator(".rl-wmap-dot--storm").count()) >= 2);
  // the slider moves through the radar frames and says which time it is
  const before = await page.locator(".rl-wmap__frame-out").textContent();
  await page.locator(".rl-wmap__frame input").fill("0");
  const after = await page.locator(".rl-wmap__frame-out").textContent();
  check("phone: radar slider changes the time shown", before !== after && /Radar at/.test(after), before + " -> " + after);
  // a tap on a gauge opens its popup with the exact values
  // (Sebuyau is in view from the Sarawak capital; Beluru is further east and off this screen)
  await page.locator(".rl-wmap-dot--alert").first().click({ force: true });
  await page.waitForSelector(".leaflet-popup-content", { timeout: 5000 });
  const pop = await page.locator(".leaflet-popup-content").textContent();
  check("phone: tapping a gauge shows its exact level", /Sebuyau/.test(pop) && /3\.28 m/.test(pop) && /3\.00 m/.test(pop), pop);
  // the warning list is grouped by state with its places, and the list is not repeated in the popup
  const states = await page.locator(".rl-wmap__state strong").allTextContents();
  check("phone: warnings grouped by state", states.join("|") === "Kelantan|Sarawak", states.join("|"));
  // turning the river layer off removes its markers
  await page.locator('.rl-wmap__toggle[data-layer="flood"]').click();
  check("phone: toggling a layer off hides its markers", (await page.locator(".rl-wmap-dot--danger").count()) === 0 && (await page.locator('.rl-wmap__toggle[data-layer="flood"]').getAttribute("aria-pressed")) === "false");
  if (SHOTS) {
    mkdirSync(SHOTS, { recursive: true });
    await page.locator('.rl-wmap__toggle[data-layer="flood"]').click();
    await page.waitForTimeout(400);
    await page.screenshot({ path: SHOTS + "/map-phone.png" });
  }
  check("phone: no page errors", errors.length === 0, errors.slice(0, 3).join(" | "));
  // closing with Escape, then Back, leaves Home as it was
  await page.keyboard.press("Escape");
  await page.waitForSelector('dialog[data-sheet="wx-map"]', { state: "detached", timeout: 5000 }).catch(() => {});
  check("phone: Escape closes the map and removes its map", (await page.locator(".leaflet-container").count()) === 0);
  await ctx.close();
}

// ---- laptop: the same sheet as a centred panel with the whole of Malaysia ----
{
  const { ctx, page, errors } = await open(1440, 900, "laptop");
  await page.locator("#wx-card .rl-wxcard__map").click();
  await page.waitForSelector(".leaflet-container", { timeout: 15000 });
  await page.waitForTimeout(700);
  // hover a gauge: the popup opens without a click
  const dot = page.locator(".rl-wmap-dot--alert").first();
  await dot.hover({ force: true });
  await page.waitForSelector(".leaflet-popup-content", { timeout: 5000 }).catch(() => {});
  check("laptop: hovering a gauge opens its popup", (await page.locator(".leaflet-popup-content").count()) > 0);
  check("laptop: attribution is visible (OSM and RainViewer)", /OpenStreetMap/.test(await page.locator(".leaflet-control-attribution").textContent()) && /RainViewer/.test(await page.locator(".leaflet-control-attribution").textContent()));
  if (SHOTS) {
    await page.mouse.move(10, 10);
    await page.waitForTimeout(300);
    await page.screenshot({ path: SHOTS + "/map-laptop.png" });
  }
  check("laptop: no page errors", errors.length === 0, errors.slice(0, 3).join(" | "));
  await ctx.close();
}

const failed = results.filter(([, ok]) => !ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
await browser.close();
srv.close?.();
process.exit(failed ? 1 : 0);
