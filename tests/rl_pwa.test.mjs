// PWA wiring: service worker rules, update flow (pwa.js with fakes), manifest, module preloads, string coverage, tap targets.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createPwa } from "../public/rl/pwa.js";
import { DICTS } from "../public/rl/i18n.js";
import { SOURCES } from "../public/rl/meta.js";
import { licenceText } from "../public/rl/ui.js";
import { setLang } from "../public/rl/i18n.js";

const PUB = new URL("../public/", import.meta.url).pathname;
const read = (f) => fs.readFileSync(path.join(PUB, f), "utf8");
const sw = read("sw.js");
const code = sw.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/[^\n]*/g, "$1");   // the source without its (long) comments

/* ---------- service worker rules ---------- */

test("sw: versioned rakyatlens cache, and the update waits for the person (no automatic skipWaiting)", () => {
  assert.match(sw, /const VERSION\s*=\s*"rakyatlens-v\d+"/);
  const install = code.slice(code.indexOf('addEventListener("install"'), code.indexOf('addEventListener("activate"'));
  assert.ok(!/skipWaiting/.test(install), "install must not skip waiting");
  assert.match(code, /addEventListener\("message"[\s\S]*"skip-waiting"[\s\S]*skipWaiting\(\)/);
  assert.ok(!/mygov-v/.test(code), "old cache prefix is gone");
});

test("sw: a half-finished precache is not allowed to activate", () => {
  const install = code.slice(code.indexOf('addEventListener("install"'), code.indexOf('addEventListener("activate"'));
  assert.match(install, /throw e/, "a failed non-optional asset must fail the install");
  assert.match(code, /OPTIONAL\s*=\s*\/\^\\\/brand\\\//, "only icons may be skipped");
});

test("sw: figures and location lookups are never stored; the shell is served from this version's cache", () => {
  assert.match(code, /isPrivate\s*=[\s\S]*\/api\/reverse[\s\S]*\/api\/geocode[\s\S]*\/api\/geoip/);
  assert.match(code, /if \(isPrivate\(url\)\) return;/);
  assert.match(code, /\\\.json\$\/\.test\(url\.pathname\)\) return;/, "same-origin *.json data files bypass the worker");
  const list = [...code.slice(code.indexOf("const SHELL_ASSETS"), code.indexOf("];", code.indexOf("const SHELL_ASSETS"))).matchAll(/"(\/[^"]*)"/g)].map((m) => m[1]);
  assert.deepEqual(list.filter((u) => /\.json$|\/api\//.test(u)), [], "the precache holds no data");
  assert.match(code, /caches\.match\("\/", \{ cacheName: SHELL \}\)/, "the app opens from this version's cache");
  assert.match(code, /text\\\/html/, "an HTML fallback page is never stored under a script URL");
  assert.match(code, /NAV_TIMEOUT_MS/);
});

test("sw: every module the page preloads is in the precache", () => {
  const list = [...code.slice(code.indexOf("const SHELL_ASSETS"), code.indexOf("];", code.indexOf("const SHELL_ASSETS"))).matchAll(/"(\/[^"]*)"/g)].map((m) => m[1]);
  for (const m of read("index.html").matchAll(/rel="modulepreload" href="([^"]+)"/g)) assert.ok(list.includes(m[1]), m[1]);
  assert.ok(list.includes("/rl/pwa.js"));
});

/* ---------- module preloads match the real import graph ---------- */

function graph(entry) {
  const seen = new Set();
  (function visit(f) {
    if (seen.has(f)) return; seen.add(f);
    const s = read(f);
    for (const m of s.matchAll(/^\s*(?:import|export)[^"';]*?from\s*"(\.[^"]+)"/gm)) visit(path.posix.join(path.posix.dirname(f), m[1]));
  })(entry);
  return seen;
}

test("index.html preloads exactly what app.js imports statically, plus Home", () => {
  const want = new Set([...graph("rl/app.js"), ...graph("rl/views/home.js")]);
  want.delete("rl/app.js");   // loaded by its own <script type=module>
  const have = new Set([...read("index.html").matchAll(/rel="modulepreload" href="\/([^"]+)"/g)].map((m) => m[1]));
  assert.deepEqual([...want].filter((f) => !have.has(f)), [], "imported but not preloaded");
  assert.deepEqual([...have].filter((f) => !want.has(f)), [], "preloaded but not imported (wasted request)");
});

/* ---------- manifest ---------- */

test("manifest: installable on Android and iOS", () => {
  const m = JSON.parse(read("manifest.webmanifest"));
  assert.equal(m.id, "/"); assert.equal(m.start_url, "/"); assert.equal(m.scope, "/"); assert.equal(m.display, "standalone");
  assert.ok(m.name && m.short_name && m.short_name.length <= 12 && m.description);
  assert.equal(m.orientation, undefined, "do not lock orientation");
  assert.match(m.theme_color, /^#[0-9a-f]{6}$/i); assert.match(m.background_color, /^#[0-9a-f]{6}$/i);
  const has = (sizes, purpose) => m.icons.some((i) => i.sizes === sizes && i.purpose === purpose && i.type === "image/png");
  assert.ok(has("192x192", "any") && has("512x512", "any") && has("512x512", "maskable"));
  for (const i of [...m.icons, ...m.shortcuts.flatMap((s) => s.icons)]) assert.ok(fs.existsSync(path.join(PUB, i.src)), i.src);
  for (const s of m.shortcuts) assert.match(s.url, /^\/#\/(calculations|discover|settings)$/);
  const html = read("index.html");
  assert.match(html, /rel="apple-touch-icon" href="\/brand\/apple-touch-icon\.png"/);
  assert.match(html, /name="apple-mobile-web-app-capable"/);
  assert.match(html, /viewport-fit=cover/);
  assert.ok(!/user-scalable\s*=\s*no|maximum-scale/.test(html), "pinch zoom must stay allowed");
});

/* ---------- pwa.js with fakes ---------- */

function fakeWorker(state) {
  const w = { state, listeners: {}, posted: [], addEventListener(ev, fn) { (this.listeners[ev] ||= []).push(fn); }, postMessage(m) { this.posted.push(m); },
    set(next) { this.state = next; (this.listeners.statechange || []).forEach((f) => f()); } };
  return w;
}
function fakeEnv({ controller = null, waiting = null, ua = "Mozilla/5.0 (Linux; Android 14) Chrome/120", standalone = false } = {}) {
  const sw = { controller, listeners: {}, regListeners: {}, addEventListener(ev, fn) { (this.listeners[ev] ||= []).push(fn); }, fire(ev) { (this.listeners[ev] || []).forEach((f) => f()); } };
  const reg = { waiting, active: controller, updates: 0, installing: null, addEventListener(ev, fn) { sw.regListeners[ev] = fn; }, update() { this.updates++; return Promise.resolve(); } };
  sw.register = () => Promise.resolve(reg);
  const wl = {}; const reloads = { n: 0 };
  const win = { location: { protocol: "https:", hostname: "x.example", reload() { reloads.n++; } }, matchMedia: () => ({ matches: standalone }),
    addEventListener(ev, fn) { wl[ev] = fn; } };
  const docL = {}; const doc = { visibilityState: "visible", addEventListener(ev, fn) { docL[ev] = fn; } };
  let t = 1000; const nav = { serviceWorker: sw, userAgent: ua, maxTouchPoints: 0 };
  return { sw, reg, win, doc, nav, wl, docL, reloads, now: () => t, tick: (ms) => { t += ms; }, pwa: createPwa({ nav, win, doc, now: () => t }) };
}

test("pwa: first install is offline-ready, never an update prompt", async () => {
  const e = fakeEnv();
  await e.pwa.start();
  assert.equal(e.pwa.state().updateReady, false);
  assert.equal(e.pwa.state().offlineReady, false);
  e.sw.controller = {}; e.sw.fire("controllerchange");      // the first worker claims the page
  assert.equal(e.pwa.state().offlineReady, true);
  assert.equal(e.pwa.state().updateReady, false);
  assert.equal(e.reloads.n, 0, "a first install must not reload the page");
});

test("pwa: an update installs in the background, waits, and reloads once only after the person taps Update", async () => {
  const e = fakeEnv({ controller: {} });
  const seen = []; e.pwa.on((s) => seen.push(s.updateReady));
  await e.pwa.start();
  assert.equal(e.pwa.state().offlineReady, true);
  const w = fakeWorker("installing");
  e.reg.installing = w; e.sw.regListeners.updatefound();
  w.set("installed");
  assert.equal(e.pwa.state().updateReady, true);
  assert.equal(e.reloads.n, 0, "nothing reloads by itself");
  e.sw.fire("controllerchange");                              // another tab or the browser switching: still no reload without a tap
  assert.equal(e.reloads.n, 0);
  assert.equal(e.pwa.applyUpdate(), true);
  assert.deepEqual(w.posted, ["skip-waiting"]);
  e.sw.fire("controllerchange"); e.sw.fire("controllerchange");
  assert.equal(e.reloads.n, 1, "one reload, however many controllerchange events");
});

test("pwa: Later hides the prompt; a waiting worker found at start is offered; no waiting worker means no update", async () => {
  const waiting = fakeWorker("installed");
  const e = fakeEnv({ controller: {}, waiting });
  await e.pwa.start();
  assert.equal(e.pwa.state().updateReady, true);
  e.pwa.dismissUpdate();
  assert.equal(e.pwa.state().updateReady, false);
  assert.equal(fakeEnv().pwa.applyUpdate(), false);
});

test("pwa: checks for a new version when the app comes back, at most every 30 minutes", async () => {
  const e = fakeEnv({ controller: {} });
  await e.pwa.start();
  e.docL.visibilitychange(); assert.equal(e.reg.updates, 1);
  e.tick(5 * 60 * 1000); e.docL.visibilitychange(); assert.equal(e.reg.updates, 1);
  e.tick(30 * 60 * 1000); e.docL.visibilitychange(); assert.equal(e.reg.updates, 2);
});

test("pwa: install offer on Chrome/Android, steps on iPhone Safari, nothing once installed, no worker on http", async () => {
  const a = fakeEnv(); await a.pwa.start();
  const prompt = { prevented: false, preventDefault() { this.prevented = true; }, async prompt() {}, userChoice: Promise.resolve({ outcome: "accepted" }) };
  a.wl.beforeinstallprompt(prompt);
  assert.equal(prompt.prevented, true); assert.equal(a.pwa.state().canInstall, true);
  assert.equal(await a.pwa.install(), "accepted"); assert.equal(a.pwa.state().canInstall, false);
  assert.equal(await a.pwa.install(), "unavailable");

  const ios = fakeEnv({ ua: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1" });
  assert.equal(ios.pwa.state().iosHint, true);
  const iosChrome = fakeEnv({ ua: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 CriOS/120 Mobile/15E148 Safari/604.1" });
  assert.equal(iosChrome.pwa.state().iosHint, false, "only Safari can Add to Home Screen on iOS");
  const done = fakeEnv({ ua: ios.nav.userAgent, standalone: true });
  assert.equal(done.pwa.state().iosHint, false); assert.equal(done.pwa.state().standalone, true);

  const http = fakeEnv(); http.win.location.protocol = "http:"; http.win.location.hostname = "example.org";
  assert.equal(await http.pwa.start(), null); assert.equal(http.pwa.state().supported, false);
});

/* ---------- the update bar, strings, tap targets ---------- */

test("update bar: markup, translated text, and real buttons", () => {
  const html = read("index.html");
  assert.match(html, /id="rl-update"[^>]*role="status"[^>]*hidden/);
  assert.match(html, /<button[^>]*id="rl-update-go"/); assert.match(html, /<button[^>]*id="rl-update-later"/);
  for (const m of html.matchAll(/data-i18n(?:-label)?="([a-z_]+)"/g)) for (const l of ["en", "ms"]) assert.ok(DICTS[l][m[1]], `${l}: ${m[1]}`);
  for (const k of ["app_title", "app_offline_ready", "app_offline_not_ready", "app_offline_unsupported", "app_install_btn", "app_install_done", "app_install_ios", "app_install_other"])
    for (const l of ["en", "ms"]) assert.ok(DICTS[l][k], `${l}: ${k}`);
});

test("licences: every source licence is a licence name or a translated phrase, in both languages", () => {
  for (const id of Object.keys(SOURCES)) {
    const lic = SOURCES[id].licence;
    for (const l of ["en", "ms"]) {
      setLang(l);
      const shown = licenceText(lic);
      assert.ok(!/^\[/.test(shown), `${id}: missing string`);
      if (l === "ms") assert.ok(/^CC BY|^Hak|^OGL|^Open|^CC0/.test(lic) || shown !== lic, `${id}: licence sentence is English in BM: ${lic}`);
    }
  }
  setLang("en");
});

test("css: tap targets are at least 44 px, first cards reserve their height, reduced motion zeroes the durations", () => {
  const comp = read("rl/components.css"), app = read("rl/app.css"), tok = read("rl/tokens.css");
  assert.match(comp, /\.rl-seg__btn \{[^}]*min-height: 2\.75rem/);
  assert.match(app, /\.rl-header__brand \{[^}]*min-height: 2\.75rem/);
  assert.match(app, /\.rl-greet__sub a \{[^}]*min-height: 2\.75rem/);
  for (const v of ["a", "b", "s"]) assert.match(app, new RegExp(`\\.rl-card--reserve-${v} \\{ min-height`));
  for (const f of ["views/home.js", "views/kit.js"]) assert.match(read("rl/" + f), /rl-card--reserve-/);
  // Discover's hero cards are all the same height while loading and once loaded (so nothing below them moves)
  assert.match(read("rl/discover.css"), /\.rl-hcard \{[^}]*min-height: 9\.75rem/);
  assert.match(tok, /prefers-reduced-motion: reduce\)[\s\S]*--rl-dur: 0\.01ms/);
});
