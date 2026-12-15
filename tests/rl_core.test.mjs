// Store, router, question router, i18n parity, and the shell's wiring (service worker list, icons, string keys).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createStore, memoryStorage } from "../public/rl/store.js";
import { parseHash, buildHash } from "../public/rl/router.js";
import { routeQuestion } from "../public/rl/ask.js";
import { DICTS } from "../public/rl/i18n.js";
import { describeCode, deriveWeather } from "../public/rl/weather.js";
import { STATES, districtsFor, stateById } from "../public/rl/areas.js";
import { SOURCES, SOURCE_ORDER } from "../public/rl/meta.js";

const PUB = new URL("../public/", import.meta.url).pathname;
const read = (f) => fs.readFileSync(path.join(PUB, f), "utf8");
const walk = (dir) => fs.readdirSync(path.join(PUB, dir), { withFileTypes: true }).flatMap((e) =>
  e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]);

test("store: defaults, language from the browser, validation, and clear", () => {
  const s = createStore(memoryStorage(), { language: "ms-MY" });
  assert.equal(s.getLang(), "ms");
  assert.equal(createStore(memoryStorage(), { language: "en-GB" }).getLang(), "en");
  s.setLang("en"); assert.equal(s.getLang(), "en");
  assert.equal(s.getTheme(), "auto"); s.setTheme("dark"); assert.equal(s.getTheme(), "dark"); s.setTheme("neon"); assert.equal(s.getTheme(), "auto");
  assert.equal(s.getGlass(), true); s.setGlass(false); assert.equal(s.getGlass(), false);
  assert.equal(s.getArea(), null);
  s.setArea({ state: "selangor", district: "Petaling" }); assert.deepEqual(s.getArea(), { state: "selangor", district: "Petaling" });
  s.setArea({ state: "atlantis" }); assert.equal(s.getArea(), null, "unknown state is dropped");
  s.setArea({ state: "johor" }); s.set("saved.fuel", "{}");
  assert.ok(s.keys().length >= 4);
  s.clearAll(); assert.deepEqual(s.keys(), []);
});

test("store: corrupt saved area is ignored, and a failing storage does not throw", () => {
  const st = memoryStorage(); st.setItem("rl.area", "{not json");
  assert.equal(createStore(st).getArea(), null);
  const broken = { getItem() { throw new Error("blocked"); }, setItem() { throw new Error("blocked"); }, removeItem() { throw new Error("blocked"); }, key() { return null; }, length: 0 };
  const s = createStore(broken, { language: "en" });
  assert.doesNotThrow(() => { s.setLang("ms"); s.setArea({ state: "johor" }); s.clearAll(); });
  assert.equal(s.getLang(), "en");
});

test("store: listeners are told about changes", () => {
  const s = createStore(memoryStorage(), { language: "en" });
  const seen = []; s.on("lang", (v) => seen.push(v)); s.setLang("ms"); s.setLang("en");
  assert.deepEqual(seen, ["ms", "en"]);
});

test("router: tabs, queries, unknown hashes", () => {
  assert.deepEqual(parseHash("#/settings"), { name: "settings", params: {} });
  assert.deepEqual(parseHash("#/living?topic=fuel&q=how%20much"), { name: "home", params: {} });   // petrol moved to Home (old links land there)
  assert.deepEqual(parseHash("#/living?topic=inflation"), { name: "discover", params: { topic: "inflation" } }, "inflation moved to Discover");
  assert.deepEqual(parseHash("#/living"), { name: "home", params: {} }, "the Living screen is gone: its bare address opens Home");
  assert.equal(parseHash("").name, "home"); assert.equal(parseHash("#/nope").name, "home"); assert.equal(parseHash("#transport").name, "home");
  assert.equal(parseHash("#/DISCOVER").name, "discover", "the Discover address opens the Discover screen again");
  assert.deepEqual(parseHash("#/discover?topic=gdp"), { name: "discover", params: { topic: "gdp" } });
  assert.deepEqual(parseHash("#/discover?topic=states&states=selangor,johor").params, { topic: "states", states: "selangor,johor" });
  assert.equal(parseHash("#/calculations?calc=fuel").name, "calculations");
  assert.equal(parseHash("#/living?calc=pay").name, "calculations", "old calculator links move to Calculations");
  assert.equal(parseHash("#/calculations?topic=jobs").name, "discover", "old Malaysia in numbers links move to Discover");
  assert.equal(parseHash("#/living?topic=groceries").name, "grocery", "old grocery links move to Grocery");
  assert.equal(parseHash("#/grocery?topic=places").name, "grocery");
  assert.equal(parseHash("#/home?q=" + "a".repeat(500)).params.q.length, 200);
  assert.equal(buildHash("discover", { topic: "fuel", q: "a b" }), "#/discover?topic=fuel&q=a+b");
  assert.equal(buildHash("home"), "#/home");
});

test("ask: keyword routing in English and Bahasa Melayu, whole-word rule for short words", () => {
  assert.deepEqual(routeQuestion("How much is petrol?"), { route: "home", topic: "fuel" });
  assert.deepEqual(routeQuestion("harga minyak hari ini"), { route: "home", topic: "fuel" });
  assert.equal(routeQuestion("Is inflation going up").topic, "inflation");
  assert.equal(routeQuestion("will it rain today").route, "home");
  assert.equal(routeQuestion("hujan tak hari ni").topic, "weather");
  assert.equal(routeQuestion("hotel prices"), null, "'hot' must not match 'hotel'");
  assert.equal(routeQuestion("unemployment rate").route, "discover");
  assert.equal(routeQuestion("dark mode").route, "settings");
  assert.equal(routeQuestion("   "), null); assert.equal(routeQuestion("zzz"), null); assert.equal(routeQuestion(null), null);
});

test("i18n: English and Bahasa Melayu have exactly the same keys and the same {placeholders}", () => {
  const en = Object.keys(DICTS.en).sort(), ms = Object.keys(DICTS.ms).sort();
  assert.deepEqual(en.filter((k) => !ms.includes(k)), [], "missing in ms");
  assert.deepEqual(ms.filter((k) => !en.includes(k)), [], "missing in en");
  const ph = (s) => (s.match(/\{\w+\}/g) || []).sort().join(",");
  for (const k of en) {
    assert.ok(DICTS.en[k].trim() && DICTS.ms[k].trim(), "empty string for " + k);
    assert.equal(ph(DICTS.ms[k]), ph(DICTS.en[k]), "placeholders differ for " + k);
  }
});

test("i18n: every key the code asks for exists, including built-up keys", () => {
  const keys = new Set(Object.keys(DICTS.en));
  const files = walk("rl").filter((f) => f.endsWith(".js") && !f.includes("styleguide") && !f.startsWith("rl/i18n/"));
  const missing = [];
  const live = (k) => !k.endsWith("_");      // "title_" + name is built at run time and checked below
  for (const f of files) {
    for (const m of read(f).matchAll(/\bt\("([a-z_0-9]+)"/g)) if (live(m[1]) && !keys.has(m[1])) missing.push(f + ": " + m[1]);
    for (const m of read(f).matchAll(/(?:titleKey|labelKey|hintKey|key)\s*[:=,(]\s*"([a-z_0-9]+)"/g)) if (live(m[1]) && !keys.has(m[1]) && /_/.test(m[1])) missing.push(f + ": " + m[1]);
    for (const m of read(f).matchAll(/(?:unavailableBox|card|missing|link|fig|row)\([^"\n]*"([a-z_]+_[a-z_0-9]+)"/g)) if (live(m[1]) && !keys.has(m[1])) missing.push(f + ": " + m[1]);
  }
  for (const m of read("index.html").matchAll(/data-i18n(?:-label)?="([a-z_]+)"/g)) if (!keys.has(m[1])) missing.push("index.html: " + m[1]);
  for (const id of SOURCE_ORDER) for (const part of ["name", "measures", "coverage", "freq"]) if (!keys.has(`src_${id}_${part}`)) missing.push(`src_${id}_${part}`);
  for (const id of ["weather"]) if (!keys.has(`src_${id}_updated`)) missing.push(`src_${id}_updated`);
  for (const r of ["home", "discover", "grocery", "calculations", "settings"]) if (!keys.has("title_" + r)) missing.push("title_" + r);
  for (const s of ["live", "latest", "historical", "estimate", "warning", "unavailable"]) for (const p of ["status_", "legend_"]) if (!keys.has(p + s)) missing.push(p + s);
  for (const r of ["network", "no_data_yet", "kv_error", "too_old", "no_data", "bad_data", "no_area", "other"]) if (!keys.has("why_" + r)) missing.push("why_" + r);
  for (const [, key] of [[0, "wx_clear"], [0, "wx_partly"], [0, "wx_cloudy"], [0, "wx_fog"], [0, "wx_drizzle"], [0, "wx_rain_word"], [0, "wx_storm"], [0, "wx_unknown"]]) if (!keys.has(key)) missing.push(key);
  assert.deepEqual(missing, []);
});

test("shell: the service worker precaches every module, style and icon the app loads", () => {
  const sw = read("sw.js");
  const list = [...sw.slice(sw.indexOf("const SHELL_ASSETS"), sw.indexOf("];", sw.indexOf("const SHELL_ASSETS"))).matchAll(/"(\/[^"]*)"/g)].map((m) => m[1]);
  // grocery-photos/ are data the page loads when a row is shown, not shell: they are not precached.
  const need = walk("rl").filter((f) => !/styleguide|LUCIDE|grocery-photos\//.test(f)).map((f) => "/" + f);
  assert.deepEqual(need.filter((f) => !list.includes(f)), [], "files under public/rl missing from SHELL_ASSETS");
  for (const f of list) assert.ok(f === "/" || fs.existsSync(path.join(PUB, f)), "precached file does not exist: " + f);
  for (const m of read("index.html").matchAll(/(?:href|src)="(\/rl\/[^"#]+)/g)) assert.ok(list.includes(m[1]), "index.html loads a file the service worker does not precache: " + m[1]);
  assert.match(sw, /const VERSION\s*=\s*"rakyatlens-v\d+"/);
});

test("shell: only sprite icons that exist are used, and the page has no inline script or style", () => {
  const sprite = read("rl/icons.svg");
  const have = new Set([...sprite.matchAll(/<symbol id="([^"]+)"/g)].map((m) => m[1]));
  const used = new Set();
  for (const f of walk("rl").filter((f) => f.endsWith(".js") && !f.includes("styleguide"))) {
    for (const m of read(f).matchAll(/icon\("([a-z0-9-]+)"/g)) used.add(m[1]);
  }
  for (const m of read("rl/ui.js").matchAll(/\["([a-z0-9-]+)", "status_/g)) used.add(m[1]);
  for (const m of read("rl/weather.js").matchAll(/"(cloud[a-z-]*|sun)"\]/g)) used.add(m[1]);
  for (const m of read("index.html").matchAll(/icons\.svg#([a-z0-9-]+)/g)) used.add(m[1]);
  for (const m of read("rl/views/home.js").matchAll(/link\("([a-z-]+)"/g)) used.add(m[1]);
  for (const m of read("rl/views/settings.js").matchAll(/"(sun-moon|sun|moon)"/g)) used.add(m[1]);
  assert.deepEqual([...used].filter((i) => !have.has(i)), []);
  const html = read("index.html");
  assert.ok(!/<script(?![^>]*\bsrc=)(?![^>]*ld\+json)[^>]*>/.test(html), "inline script");
  assert.ok(!/\sstyle="/.test(html) && !/<style/.test(html), "inline style");
  assert.ok(!/\son[a-z]+="/.test(html), "inline handler");
  for (const f of walk("rl").filter((f) => f.endsWith(".js") && !/styleguide/.test(f))) assert.ok(!/\.innerHTML\s*=|insertAdjacentHTML/.test(read(f)), f + " writes markup");
  for (const f of walk("rl").filter((f) => f.endsWith(".js") && !/styleguide/.test(f))) assert.ok(!/\.style\.|setAttribute\("style"/.test(read(f)), f + " sets inline style");
});

test("shell: the dashboard moved to explorer.html and the new shell is at index.html", () => {
  assert.match(read("index.html"), /RakyatLens/); assert.match(read("index.html"), /type="module" src="\/rl\/app\.js"/);
  assert.match(read("explorer.html"), /RakyatLens Explorer/); assert.match(read("explorer.html"), /src="\/app\.js"/);
  const man = JSON.parse(read("manifest.webmanifest"));
  assert.equal(man.short_name, "RakyatLens");
  for (const i of man.icons) assert.ok(fs.existsSync(path.join(PUB, i.src)), i.src);
});

test("areas and sources: 16 states, districts only where the data has them", () => {
  assert.equal(STATES.length, 16);
  assert.equal(new Set(STATES.map((s) => s.id)).size, 16);
  for (const s of STATES) assert.ok(s.lat > 0 && s.lon > 99 && s.capital, s.id);
  const geo = JSON.parse(read("geo.json"));
  const geoStates = new Set(geo.district.list.map((d) => d.s));
  for (const s of STATES) assert.ok(geoStates.has(s.geo), "state name must match geo.json: " + s.geo);
  assert.equal(districtsFor("wp-putrajaya", geo).length, 0);
  assert.ok(districtsFor("selangor", geo).includes("Petaling"));
  assert.deepEqual(districtsFor("johor", null), []);
  assert.equal(stateById("nope"), null);
  const slow = JSON.parse(read("slow.json")); const hol = new Set(slow.holidays.flatMap((h) => h[3]));
  for (const s of STATES) assert.ok(hol.has(s.hol), "holiday id must match the feed: " + s.hol);
  for (const id of SOURCE_ORDER) { assert.ok(SOURCES[id].url.startsWith("https://")); assert.ok(SOURCES[id].licence); }
});

test("weather: codes map to words and icons, and unusable payloads give null", () => {
  assert.deepEqual(describeCode(0), { key: "wx_clear", icon: "sun" });
  assert.equal(describeCode(95).icon, "cloud-lightning"); assert.equal(describeCode(61).key, "wx_rain_word"); assert.equal(describeCode(999).key, "wx_unknown");
  assert.equal(deriveWeather({}), null); assert.equal(deriveWeather({ current: { temperature_2m: 30, weather_code: 3 } }), null);
  const w = deriveWeather({ current: { time: "2026-12-09T10:45", temperature_2m: 30.6, weather_code: 3 } });
  assert.deepEqual(w, { temp: 31, code: 3, time: "2026-12-09T10:45", high: null, low: null, rainChance: null, days: [] });
});
