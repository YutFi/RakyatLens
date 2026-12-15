// Splash screen: the mark matches the logo, its text matches the dictionaries, no inline styles or inline scripts (CSP),
// it is precached, its timing stays near 2 seconds, and boot.js decides when it shows.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

const PUB = new URL("../public/", import.meta.url).pathname;
const read = (f) => fs.readFileSync(path.join(PUB, f), "utf8");
const html = read("index.html");
const css = read("rl/splash.css");
const boot = read("rl/boot.js");
const sw = read("sw.js");
const logo = read("brand/logo-mark.svg");
const en = read("rl/i18n/en.js");
const ms = read("rl/i18n/ms.js");
const splash = html.slice(html.indexOf("<!-- Splash"), html.indexOf('<a class="rl-skip"'));

const PERSON = 'M-24.0 -81.0C-24.0 -116.0 -12.0 -124 0 -124C12.0 -124 24.0 -116.0 24.0 -81.0Z';
const LENS = "M256 222Q256 256 290 256Q256 256 256 290Q256 256 222 256Q256 256 256 222Z";
const count = (s, needle) => s.split(needle).length - 1;
const angles = (s) => [...s.matchAll(/rotate\((\d+\.\d+)\)/g)].map((m) => Number(m[1]));

/* ---------- the mark is the logo ---------- */

test("splash: the eight people and the lens use the logo's geometry", () => {
  assert.equal(count(splash, PERSON), 8);
  assert.equal(count(logo, PERSON), 8);
  assert.equal(count(splash, 'cx="0" cy="-158" r="19.0"'), 8, "heads");
  assert.equal(count(logo, 'cx="0" cy="-158" r="19.0"'), 8, "heads in the logo");
  assert.equal(count(splash, LENS), 1);
  assert.equal(count(logo, LENS), 1);
  assert.deepEqual(angles(splash), angles(logo), "same ring of people, same angles");
  for (const colour of ["#14161c", "#1f4fe0", 'stop-color="#e0ddd6"', 'stop-color="#f4f3f0"']) {
    assert.ok(splash.includes(colour), `splash uses ${colour}`);
    assert.ok(logo.includes(colour), `logo uses ${colour}`);
  }
});

test("splash: each person has its own delay class, and the halo sits behind the people", () => {
  for (let i = 1; i <= 8; i++) assert.ok(splash.includes(`rl-splash__p${i}`), `p${i}`);
  assert.ok(splash.indexOf("rl-splash__halo") < splash.indexOf("rl-splash__person"), "halo drawn first");
  assert.ok(splash.indexOf("rl-splash__person") < splash.indexOf("rl-splash__lens"), "lens drawn last");
});

/* ---------- text and language ---------- */

test("splash: the tagline in each language is the app's own tagline", () => {
  assert.match(en, /tagline: "Made in Malaysia, Only for Malaysian\."/);
  assert.match(ms, /tagline: "Dibuat di Malaysia, Hanya untuk Rakyat Malaysia\."/);
  assert.ok(splash.includes('lang="en">Made in Malaysia, Only for Malaysian.<'), "English line");
  assert.ok(splash.includes('lang="ms">Dibuat di Malaysia, Hanya untuk Rakyat Malaysia.<'), "Bahasa Melayu line");
  assert.ok(splash.includes(">RakyatLens<"), "wordmark");
});

test("splash: one tagline per language, picked by the page's lang attribute", () => {
  assert.match(css, /html\[lang="en"\] \.rl-splash__ms,\s*html\[lang="ms"\] \.rl-splash__en \{ display: none; \}/);
});

/* ---------- CSP, no-JS and precache ---------- */

test("splash: no inline styles and no inline scripts (the CSP refuses them)", () => {
  assert.ok(!/\sstyle=/.test(splash), "no style attributes in the splash");
  assert.ok(!/<script(?![^>]*\bsrc=)[^>]*>/.test(html), "no inline <script> in index.html");
  assert.ok(!/<style[\s>]/.test(css + splash), "no <style> element");
});

test("splash: the stylesheet is linked in the head, before the body, so it is ready for first paint", () => {
  const link = html.indexOf('href="/rl/splash.css"');
  assert.ok(link > 0 && link < html.indexOf("<body"), "linked in the head");
});

test("splash: hidden by default, so with no JavaScript nothing shows", () => {
  assert.match(css, /\.rl-splash \{ display: none; \}/);
});

test("splash: the stylesheet is in the service worker's precache, and the version moved past 110", () => {
  assert.ok(sw.includes('"/rl/splash.css"'), "precached");
  const version = Number(/const VERSION\s*=\s*"rakyatlens-v(\d+)"/.exec(sw)[1]);
  assert.ok(version >= 111, `version ${version}`);
  assert.match(sw, /v111: splash screen/);
});

test("splash: no external fonts, images or imports in its stylesheet", () => {
  assert.ok(!/url\(\s*["']?(https?:|\/\/)/.test(css), "no external url()");
  assert.ok(!/@import/.test(css), "no @import");
});

/* ---------- timing ---------- */

test("splash: the whole intro is about two seconds, and it ends after the last animation", () => {
  const exit = /rl-splash-exit (\d+(?:\.\d+)?)s [a-z-]+ (\d+(?:\.\d+)?)s/.exec(css);
  assert.ok(exit, "exit animation has duration and delay");
  const end = Number(exit[1]) + Number(exit[2]);
  assert.ok(end >= 2 && end <= 2.3, `ends at ${end}s`);
  const delays = [...css.matchAll(/animation(?:-delay)?:[^;]*?(\d+(?:\.\d+)?)s\b/g)].map((m) => Number(m[1]));
  assert.ok(Math.max(...delays) < Number(exit[2]) + 0.01, "every intro animation starts before the fade");
});

test("splash: reduced motion keeps the logo still and removes it after 0.9 seconds", () => {
  assert.match(css, /data-motion="reduce"\] \.rl-splash \{\s*animation: rl-splash-gone 0s linear 0\.9s both;/);
  assert.match(css, /html\[data-motion="reduce"\] \.rl-splash \* \{ animation: none; \}/);
});

/* ---------- boot.js decides when the splash shows ---------- */

function runBoot({ nav = { type: "navigate" }, reduce = false } = {}) {
  const attrs = {};
  const root = { lang: "", setAttribute: (k, v) => { attrs[k] = v; } };
  const ctx = {
    document: { documentElement: root },
    navigator: { language: "en-MY" },
    localStorage: { getItem: () => null },
    performance: { getEntriesByType: () => (nav ? [nav] : []) },
    window: { matchMedia: (q) => ({ matches: reduce && /reduced-motion/.test(q) }) },
  };
  vm.runInNewContext(boot, ctx);
  return attrs;
}

test("boot: a cold start turns the splash on", () => {
  assert.equal(runBoot()["data-splash"], "on");
  assert.equal(runBoot()["data-motion"], undefined);
});

test("boot: reduced motion is recorded for the stylesheet", () => {
  assert.equal(runBoot({ reduce: true })["data-motion"], "reduce");
});

test("boot: going back or forward to a page is not a start, so no splash", () => {
  assert.equal(runBoot({ nav: { type: "back_forward" } })["data-splash"], undefined);
});

test("boot: only boot.js turns the splash on, so a change of screen inside the app never shows it", () => {
  assert.ok(!read("rl/app.js").includes("data-splash"));
  assert.ok(!read("rl/router.js").includes("data-splash"));
});
