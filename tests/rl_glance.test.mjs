// Home "Today": warnings, river gauges, air quality, rain advice, grocery movers, long weekends, card order, the live-feed rules
// in the data layer (fake network and clock), and the strings. node --test tests/rl_glance.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  stateKey, deriveWarnings, warningKind, deriveFlood, deriveAir, aqiLevel, aqiAlert, AQI_CITIES, rainAdvice,
  groceryMovers, rm100, longWeekend, homeScores, orderByScore, ageMinutes, parseLocations, withoutLocations,
} from "../public/rl/glance.js";
import { deriveWeather, weatherUrl } from "../public/rl/weather.js";
import { deriveGroceries } from "../public/rl/derive-living.js";
import { createData } from "../public/rl/data.js";
import { createStore, memoryStorage } from "../public/rl/store.js";
import { STATES } from "../public/rl/areas.js";
import { SOURCES, SOURCE_ORDER } from "../public/rl/meta.js";
import { DICTS } from "../public/rl/i18n.js";
import enGlance from "../public/rl/i18n/glance.en.js";
import msGlance from "../public/rl/i18n/glance.ms.js";

const NOW = Date.parse("2026-12-09T10:00:00+08:00");            // 10:00 Malaysia time
const real = (f) => JSON.parse(fs.readFileSync(new URL("../public/" + f, import.meta.url), "utf8"));
const W = (over) => ({
  warning_issue: { issued: "2026-12-09T08:00:00", title_en: "Thunderstorms Warning", title_bm: "Amaran Ribut Petir" },
  valid_from: "2026-12-09T09:00:00", valid_to: "2026-12-09T15:00:00", heading_en: "Warning on Thunderstorms", heading_bm: "Amaran Ribut Petir",
  text_en: "Thunderstorms, heavy rain and strong winds are expected over the state of Selangor: Petaling, Klang.", text_bm: "Ribut petir dijangka di negeri Selangor.", ...over,
});

test("state names in feeds map to one key, whatever the spelling", () => {
  assert.equal(stateKey("SELANGOR"), "selangor");
  assert.equal(stateKey("W.P. Kuala Lumpur"), "wp-kuala-lumpur"); assert.equal(stateKey("Kuala Lumpur"), "wp-kuala-lumpur");
  assert.equal(stateKey("Wilayah Persekutuan Putrajaya"), "wp-putrajaya");
  assert.equal(stateKey("Penang"), "pulau-pinang"); assert.equal(stateKey("Pulau Pinang"), "pulau-pinang");
  assert.equal(stateKey("Negeri Sembilan"), "negeri-sembilan");
  for (const s of STATES) assert.equal(stateKey(s.geo), s.id, s.geo);
});

test("warnings: only in-force, on-land warnings; a state keeps the ones whose text names it; times are Malaysia time", () => {
  const rows = [
    W(),
    W({ warning_issue: { title_en: "Strong Winds and Rough Seas Warning", title_bm: "x" }, heading_en: "Warning on Strong Wind and Rough Seas", text_en: "waters of Pahang • Selangor" }),
    W({ valid_from: "2026-12-09T11:00:00" }),                                   // not started yet
    W({ valid_to: "2026-12-09T09:59:00" }),                                     // ended a minute ago
    W({ valid_from: null, valid_to: null, warning_issue: { title_en: "No Advisory", title_bm: "" } }),
    W({ text_en: "Heavy rain is expected over Kelantan: Kota Bharu.", text_bm: "Hujan lebat di Kelantan." }),
    W(),                                                                         // an exact repeat
    null, 7, {},
  ];
  const sel = deriveWarnings(rows, "selangor", NOW);
  assert.equal(sel.scope, "state"); assert.equal(sel.items.length, 1);
  assert.equal(sel.items[0].kind, "rain"); assert.equal(sel.items[0].until, "2026-12-09T15:00:00");
  assert.equal(sel.items[0].untilMs, Date.parse("2026-12-09T15:00:00+08:00"));
  const kel = deriveWarnings(rows, "kelantan", NOW); assert.equal(kel.items.length, 1);
  const none = deriveWarnings(rows, "perlis", NOW); assert.equal(none.items.length, 0);
  const all = deriveWarnings(rows, null, NOW); assert.equal(all.scope, "national"); assert.equal(all.items.length, 2);   // no state: every land warning in force
  assert.equal(deriveWarnings({}, "selangor", NOW), null); assert.equal(deriveWarnings(null, null, NOW), null);
  // Kuala Lumpur and Penang are found by their usual names, and "Kuala Selangor" does not make a Kuala Lumpur warning
  assert.equal(deriveWarnings([W({ text_en: "rain over Penang island" })], "pulau-pinang", NOW).items.length, 1);
  assert.equal(deriveWarnings([W({ text_en: "rain over Kuala Selangor" })], "wp-kuala-lumpur", NOW).items.length, 0);
  assert.equal(deriveWarnings([W({ text_en: "rain over Kuala Lumpur and Putrajaya" })], "wp-putrajaya", NOW).items.length, 1);
});

test("warning kinds", () => {
  const k = (title) => warningKind({ title_en: title, heading_en: "" });
  assert.equal(k("Thunderstorms Warning"), "rain"); assert.equal(k("Continuous Rain Warning"), "rain"); assert.equal(k("Strong Wind Warning"), "wind");
  assert.equal(k("Heat Wave Warning"), "heat"); assert.equal(k("Something else"), "other");
});

const FL = (stations, updated = "2026-12-09T01:50:00Z") => ({ updated, at_risk: stations.length, stations });
const st = (state, status, over = {}) => ({ state, status, river: "Sg. A", name: "Stn", district: "Dist", margin: 0.5, trend: "Rising", ...over });

test("river gauges: counts per level for the state, the worst two listed, other states ignored", () => {
  const j = FL([st("Selangor", "Alert"), st("Selangor", "Danger", { name: "Bridge", margin: -0.2 }), st("Selangor", "Warning"), st("Selangor", "Alert", { margin: 0.1 }),
    st("Kelantan", "Danger"), st("W.P. Kuala Lumpur", "Warning"), st("Selangor", "Normal")]);
  const v = deriveFlood(j, "selangor");
  assert.equal(v.scope, "state"); assert.deepEqual([v.danger, v.warning, v.alert], [1, 1, 2]);
  assert.equal(v.worst.length, 2); assert.equal(v.worst[0].status, "Danger"); assert.equal(v.worst[0].station, "Bridge"); assert.equal(v.worst[1].status, "Warning");
  assert.equal(v.updatedMs, Date.parse("2026-12-09T01:50:00Z"));
  assert.deepEqual(deriveFlood(j, "wp-kuala-lumpur").warning, 1);
  const zero = deriveFlood(j, "perlis"); assert.deepEqual([zero.danger, zero.warning, zero.alert, zero.worst.length], [0, 0, 0, 0]);
  const nat = deriveFlood(j, null); assert.equal(nat.scope, "national");
  assert.deepEqual(nat.dangerStates.map((x) => [x.state, x.count]), [["Selangor", 1], ["Kelantan", 1]]);
  assert.deepEqual(nat.dangerStates[0].districts, [{ district: "Dist", count: 1 }]);
  const grouped = deriveFlood(FL([st("Selangor", "Danger", { district: "Ulu Langat" }), st("Selangor", "Danger", { district: "Ulu Langat" }),
    st("Selangor", "Danger", { district: "Petaling" }), st("Selangor", "Alert", { district: "Hulu Selangor" })]), null);
  assert.deepEqual(grouped.dangerStates, [{ state: "Selangor", count: 3, districts: [{ district: "Ulu Langat", count: 2 }, { district: "Petaling", count: 1 }] }]);
  assert.equal(deriveFlood({ stations: [] }, "selangor"), null);                    // no time stamp: cannot be judged
  assert.equal(deriveFlood({ updated: "2026-12-09T01:50:00Z" }, "selangor"), null);
  assert.equal(deriveFlood(null, "selangor"), null);
});

test("air quality: bands, the highest city of the state, states with no city, only unhealthy readings alert", () => {
  assert.deepEqual([0, 50, 51, 100, 101, 150, 151, 200, 201, 300, 301].map(aqiLevel), ["good", "good", "moderate", "moderate", "sensitive", "sensitive", "unhealthy", "unhealthy", "very", "very", "hazardous"]);
  assert.equal(aqiLevel(-1), null); assert.equal(aqiLevel(NaN), null);
  const j = { updated: "2026-12-09T01:50:00Z", stations: [{ name: "Kuching", aqi: 160 }, { name: "Miri", aqi: 90 }, { name: "Shah Alam", aqi: 120 }, { name: "Petaling Jaya", aqi: 130 }, { name: "Mars", aqi: 999 }, { name: "Ipoh", aqi: null }] };
  const sw = deriveAir(j, "sarawak"); assert.deepEqual([sw.city, sw.aqi, sw.level, sw.cities], ["Kuching", 160, "unhealthy", 2]);
  assert.equal(deriveAir(j, "selangor").city, "Petaling Jaya");
  const none = deriveAir(j, "perlis"); assert.equal(none.city, null); assert.equal(aqiAlert(none), false);
  assert.equal(aqiAlert(deriveAir(j, "sarawak")), true); assert.equal(aqiAlert({ level: "moderate" }), false); assert.equal(aqiAlert(null), false);
  assert.equal(deriveAir(j, null).city, "Kuching");                                  // no state: the highest anywhere (unknown stations ignored)
  assert.equal(deriveAir({ stations: [] }, "selangor"), null);
  // every city in the map belongs to a real state
  for (const id of Object.values(AQI_CITIES)) assert.ok(STATES.some((s) => s.id === id), id);
});

test("rain advice thresholds are fixed", () => {
  assert.equal(rainAdvice(null), null);
  assert.equal(rainAdvice({ code: 3, rainChance: 29 }), null);
  assert.deepEqual(rainAdvice({ code: 3, rainChance: 30 }), { key: "gl_wx_rain_some", level: "some" });
  assert.deepEqual(rainAdvice({ code: 3, rainChance: 59 }), { key: "gl_wx_rain_some", level: "some" });
  assert.deepEqual(rainAdvice({ code: 3, rainChance: 60 }), { key: "gl_wx_rain_high", level: "high" });
  assert.deepEqual(rainAdvice({ code: 95, rainChance: 10 }), { key: "gl_wx_storm", level: "high" });
  assert.equal(rainAdvice({ code: 3, rainChance: null }), null);                     // no rain chance in the data: no advice
});

test("weather: three days come from the daily arrays; a day without a rain chance is left out", () => {
  const j = { current: { time: "2026-12-09T10:45", temperature_2m: 31, weather_code: 61 }, daily: {
    time: ["2026-12-09", "2026-12-10", "2026-12-11"], weather_code: [61, 95, 3], temperature_2m_max: [33, 32, 34], temperature_2m_min: [24, 24, 25], precipitation_probability_max: [70, 80, null] } };
  const w = deriveWeather(j);
  assert.equal(w.rainChance, 70); assert.equal(w.days.length, 2);
  assert.deepEqual(w.days[1], { date: "2026-12-10", code: 95, high: 32, low: 24, rainChance: 80 });
  assert.match(weatherUrl(3.07, 101.52), /forecast_days=3/); assert.match(weatherUrl(3.07, 101.52), /daily=weather_code,/);
});

test("grocery movers: the month still being collected is never used; same-name items counted once; small moves ignored", () => {
  const g = deriveGroceries(real("prices.json"));
  assert.ok(g.partial); const mv = groceryMovers(g);
  assert.equal(mv.toMonth, g.months[g.months.length - 2]); assert.equal(mv.fromMonth, g.months[g.months.length - 3]);
  assert.ok(mv.compared > 50);
  for (const x of [...mv.risers, ...mv.fallers]) assert.ok(Math.abs(x.pct) >= 5);
  assert.ok(mv.risers.every((x, i, a) => !i || a[i - 1].pct >= x.pct)); assert.ok(mv.risers.length <= 3 && mv.fallers.length <= 2);
  assert.equal(new Set([...mv.risers, ...mv.fallers].map((x) => x.name)).size, mv.risers.length + mv.fallers.length);
  const mini = { months: ["2026-09", "2026-10", "2026-11"], partial: "2026-11", items: [
    { n: "EGG", u: "10pcs", p: [10, 10.4, 99] }, { n: "RICE", u: "5kg", p: [20, 24, 1] }, { n: "RICE", u: "5kg", p: [20, 21, 1] }, { n: "OIL", u: "1kg", p: [10, 8, 1] }, { n: "GAP", u: "", p: [null, 5, 5] }] };
  const m = groceryMovers(mini);
  assert.deepEqual(m.risers.map((x) => [x.name, x.pct, x.from, x.to]), [["Rice (5kg)", 20, 20, 24]]);       // 99 and 1 are the partial month: ignored; the bigger RICE move kept
  assert.deepEqual(m.fallers.map((x) => [x.name, x.pct]), [["Oil (1kg)", -20]]);
  assert.equal(m.compared, 4);                                                                               // GAP has no first price
  assert.equal(groceryMovers({ months: ["2026-10", "2026-11"], partial: "2026-11", items: [] }), null);       // only one complete month
  assert.equal(groceryMovers(null), null);
  assert.equal(rm100(1.9), 101.9); assert.equal(rm100(-2.5), 97.5); assert.equal(rm100(NaN), null);
});

test("long weekends: Friday or Monday holidays, never guessed for states with other rest days", () => {
  assert.deepEqual(longWeekend("2026-12-25", "selangor"), { scope: "state", start: "2026-12-25", end: "2026-12-27" });   // a Friday
  assert.deepEqual(longWeekend("2026-12-14", "johor"), { scope: "state", start: "2026-12-12", end: "2026-12-14" });        // a Monday
  assert.deepEqual(longWeekend("2026-12-25", null), { scope: "most", start: "2026-12-25", end: "2026-12-27" });
  assert.equal(longWeekend("2026-12-23", "selangor"), null);                                                              // Wednesday
  assert.equal(longWeekend("2026-12-26", "selangor"), null);                                                              // already a weekend day
  for (const s of ["kedah", "kelantan", "terengganu"]) assert.equal(longWeekend("2026-12-25", s), null);
  assert.equal(longWeekend("nope", "selangor"), null);
});

test("card order: petrol first, tools last, the rest by score; ties keep the usual order", () => {
  const ids = ["fuel", "area", "weather", "groceries", "brief", "tools"];
  assert.deepEqual(orderByScore(ids, homeScores({ hasArea: true })), ["fuel", "area", "groceries", "weather", "brief", "tools"]);
  assert.deepEqual(orderByScore(ids, homeScores({ hasArea: true, weather: { code: 61, rainChance: 80 } })), ["fuel", "weather", "area", "groceries", "brief", "tools"]);
  assert.deepEqual(orderByScore(ids, homeScores({ hasArea: true, movers: { risers: [{ pct: 12 }] } })).slice(0, 3), ["fuel", "groceries", "area"]);
  assert.equal(homeScores({ movers: { risers: [{ pct: 9.9 }] } }).groceries, 40);                       // under 10%: no lift
  assert.deepEqual(orderByScore(ids, homeScores({ hasArea: true, holidayDays: 3 })).slice(0, 3), ["fuel", "brief", "area"]);        // a holiday this week outranks the steady area card
  assert.equal(homeScores({ holidayDays: 7 }).brief, 60); assert.equal(homeScores({ holidayDays: 8 }).brief, 30);
  const noArea = ["fuel", "weather", "groceries", "brief", "tools"];
  assert.deepEqual(orderByScore(noArea, homeScores({})), ["fuel", "groceries", "brief", "weather", "tools"]);       // no state: the weather card is only an invitation, so it goes below the economy
  assert.deepEqual(orderByScore(["fuel", "x", "y", "tools"], {}), ["fuel", "x", "y", "tools"]);
  assert.equal(ageMinutes(NOW - 90 * 60000, NOW), 90); assert.equal(ageMinutes(NOW + 5000, NOW), 0);
});

/* ---- the live feeds through the data layer, with a fake network and a fake clock ---- */
const respond = (body, status = 200) => ({ ok: status < 200 || status >= 300 ? false : true, status, json: async () => body });
function harness(routes, clock = { t: NOW }) {
  const calls = [];
  const fetchFn = async (url) => {
    const u = new URL(url, "https://x.test"); calls.push(u.pathname);
    const r = routes[u.pathname];
    if (r instanceof Error) throw r;
    return r === undefined ? respond({ error: "x" }, 503) : respond(r);
  };
  const store = createStore(memoryStorage(), { language: "en" });
  return { data: createData({ fetchFn, store, now: () => new Date(clock.t) }), calls, clock, store };
}
const iso = (min) => new Date(NOW - min * 60000).toISOString();

test("live feeds: warnings are live; flood and air are live, then historical, then not shown, judged in minutes", async () => {
  const warn = { "/weather/warning/": [W()] };
  let h = harness({ ...warn, "/api/flood": FL([st("Selangor", "Danger")], iso(30)), "/api/aqi": { updated: iso(30), stations: [{ name: "Shah Alam", aqi: 155 }] } });
  const w = await h.data.warnings("selangor"); assert.equal(w.status, "live"); assert.equal(w.value.items.length, 1); assert.equal(w.id, "warnings");
  const f = await h.data.flood("selangor"); assert.equal(f.status, "live"); assert.equal(f.value.danger, 1); assert.equal(f.id, "flood"); assert.equal(f.meta.updated, iso(30));
  const a = await h.data.air("selangor"); assert.equal(a.status, "live"); assert.equal(a.value.level, "unhealthy");
  h = harness({ "/api/flood": FL([], iso(121)), "/api/aqi": { updated: iso(360), stations: [{ name: "Shah Alam", aqi: 155 }] } });
  assert.equal((await h.data.flood("selangor")).status, "historical"); assert.equal((await h.data.air("selangor")).status, "historical");
  h = harness({ "/api/flood": FL([], iso(361)), "/api/aqi": { updated: iso(400), stations: [{ name: "Shah Alam", aqi: 155 }] } });
  const old = await h.data.flood("selangor"); assert.equal(old.status, "unavailable"); assert.equal(old.reason, "too_old"); assert.equal(old.value, null);
  assert.equal((await h.data.air("selangor")).reason, "too_old");
});

test("live feeds: a failed request is unavailable, never a saved copy; bad data is bad_data", async () => {
  const h = harness({ "/api/flood": FL([st("Selangor", "Danger")], iso(5)), "/weather/warning/": [W()] });
  assert.equal((await h.data.flood("selangor")).status, "live");
  assert.equal((await h.data.warnings("selangor")).status, "live");
  // same page, later: the network now fails. Nothing from before may be shown as current.
  const bad = harness({ "/api/flood": new Error("offline"), "/weather/warning/": new Error("offline"), "/api/aqi": { nope: 1 } });
  const f = await bad.data.flood("selangor"), w = await bad.data.warnings("selangor"), a = await bad.data.air("selangor");
  assert.deepEqual([f.status, f.reason, w.status, w.reason, a.status, a.reason], ["unavailable", "network", "unavailable", "network", "unavailable", "bad_data"]);
  const keys = []; for (let i = 0; i < 40; i++) { const k = h.store.get("saved." + ["flood", "warnings", "aqi"][i % 3]); if (k) keys.push(k); }
  assert.equal(keys.length, 0);                                                                   // no saved copy is ever written for these
  assert.equal((await harness({ "/weather/warning/": { not: "a list" } }).data.warnings("selangor")).reason, "bad_data");
});

test("live feeds: one request is shared for 5 minutes, then asked again; Try again asks at once; weather shares too", async () => {
  const clock = { t: NOW };
  const wx = { current: { time: "2026-12-09T10:00", temperature_2m: 30, weather_code: 3 }, daily: { time: ["2026-12-09"], precipitation_probability_max: [10] } };
  const h = harness({ "/api/flood": FL([], iso(1)), "/v1/forecast": wx }, clock);
  await Promise.all([h.data.flood("selangor"), h.data.flood(null), h.data.flood("johor")]);
  assert.equal(h.calls.filter((c) => c === "/api/flood").length, 1);
  await Promise.all([h.data.weather("selangor"), h.data.weather("selangor")]);
  assert.equal(h.calls.filter((c) => c === "/v1/forecast").length, 1);
  clock.t = NOW + 4 * 60000; await h.data.flood("selangor"); assert.equal(h.calls.filter((c) => c === "/api/flood").length, 1);
  clock.t = NOW + 5 * 60000 + 1; await h.data.flood("selangor"); await h.data.weather("selangor");
  assert.equal(h.calls.filter((c) => c === "/api/flood").length, 2); assert.equal(h.calls.filter((c) => c === "/v1/forecast").length, 2);
  h.data.forget(); await h.data.flood("selangor"); assert.equal(h.calls.filter((c) => c === "/api/flood").length, 3);
  const w = await h.data.weather("selangor"); assert.equal(w.status, "live");
});

test("live feeds are requested with cache no-store (the sign the service worker leaves them alone); dated files are not", async () => {
  const opts = [];
  const fetchFn = async (url, o) => { opts.push([new URL(url, "https://x.test").pathname, o.cache]); return respond({ updated: iso(1), stations: [] }); };
  const data = createData({ fetchFn, store: createStore(memoryStorage(), { language: "en" }), now: () => new Date(NOW) });
  await data.flood("selangor"); await data.air("selangor"); await data.warnings("selangor"); await data.fuel();
  const by = Object.fromEntries(opts);
  assert.equal(by["/api/flood"], "no-store"); assert.equal(by["/api/aqi"], "no-store"); assert.equal(by["/weather/warning/"], "no-store"); assert.equal(by["/slow.json"], undefined);
  const sw = fs.readFileSync(new URL("../public/sw.js", import.meta.url), "utf8");
  assert.match(sw, /request\.cache === "no-store" && isApi\(url\)\) return;/);
});

test("the new sources are registered with their Data sources text and a real licence", () => {
  for (const id of ["warnings", "flood", "aqi"]) {
    assert.ok(SOURCE_ORDER.includes(id)); const s = SOURCES[id];
    assert.ok(s.url.startsWith("https://") && s.licence && s.source);
    for (const part of ["name", "measures", "coverage", "freq", "updated"]) for (const lang of ["en", "ms"]) assert.ok(DICTS[lang][`src_${id}_${part}`], `${lang} src_${id}_${part}`);
  }
});

test("strings: English and Malay have the same keys and the same {values}; nothing says a shop is cheapest or promises safety", () => {
  assert.deepEqual(Object.keys(enGlance).sort(), Object.keys(msGlance).sort());
  const vars = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(",");
  for (const k of Object.keys(enGlance)) { assert.equal(vars(enGlance[k]), vars(msGlance[k]), k); assert.ok(k.startsWith("gl_") || k.startsWith("src_"), k); assert.ok(msGlance[k].length > 3, k); }
  for (const lang of ["en", "ms"]) for (const [k, v] of Object.entries(lang === "en" ? enGlance : msGlance)) {
    assert.ok(!/\b(cheapest|termurah)\b/i.test(v), k);
    assert.ok(!/\b(is safe|are safe|no risk|tiada risiko|selamat sepenuhnya|guarantee)\b/i.test(v), k);
  }
  // every key the Today code asks for exists
  const src = fs.readFileSync(new URL("../public/rl/views/home-glance.js", import.meta.url), "utf8") + fs.readFileSync(new URL("../public/rl/glance.js", import.meta.url), "utf8");
  for (const m of src.matchAll(/["'](gl_[a-z0-9_]+)["']/g)) if (!m[1].endsWith("_")) assert.ok(DICTS.en[m[1]] && DICTS.ms[m[1]], m[1]);
  for (const kind of ["rain", "wind", "heat", "other"]) assert.ok(DICTS.en["gl_warn_" + kind]);          // "gl_warn_" + kind is built at run time
  for (const lvl of ["sensitive", "unhealthy", "very", "hazardous"]) assert.ok(DICTS.en["gl_aqi_" + lvl]);
  for (const lvl of ["danger", "warning", "alert"]) assert.ok(DICTS.en["gl_lvl_" + lvl]);
});

test("warning locations: the states and places named in the text, in order; text without places gives none", () => {
  const en = "Thunderstorms, heavy rain and strong winds are expected over the states of Kelantan (Pasir Puteh, Bachok, Kota Bharu, Tumpat and Pasir Mas) • Terengganu (Marang, Kuala Terengganu, Kuala Nerus, Setiu and Besut) • Sarawak: Kapit (Song), Sibu (Kanowit), Sarikei (Julau) until 12:00 PM; Monday, 14 December 2026.";
  assert.deepEqual(parseLocations(en), [
    { state: "Kelantan", places: ["Pasir Puteh", "Bachok", "Kota Bharu", "Tumpat", "Pasir Mas"] },
    { state: "Terengganu", places: ["Marang", "Kuala Terengganu", "Kuala Nerus", "Setiu", "Besut"] },
    { state: "Sarawak", places: ["Kapit (Song)", "Sibu (Kanowit)", "Sarikei (Julau)"] },
  ]);
  assert.deepEqual(parseLocations("Heavy rain over the state of Selangor: Petaling, Klang."), [{ state: "Selangor", places: ["Petaling", "Klang"] }]);
  assert.deepEqual(parseLocations("Ribut petir dijangka di negeri Selangor: Petaling, Klang."), [{ state: "Selangor", places: ["Petaling", "Klang"] }]);
  assert.deepEqual(parseLocations("Strong winds over the waters of Selangor."), []);
  assert.deepEqual(parseLocations(""), []);
});

test("warning text without its location list: the list is not repeated, the time stays", () => {
  const en = "Thunderstorms, heavy rain and strong winds are expected over the states of Kelantan (Pasir Puteh, Bachok) • Sarawak: Kapit (Song), Sibu (Kanowit) until 12:00 PM; Monday, 14 December 2026.";
  assert.equal(withoutLocations(en, "areas listed below"), "Thunderstorms, heavy rain and strong winds are expected over the areas listed below until 12:00 PM; Monday, 14 December 2026.");
  assert.equal(withoutLocations("Heavy rain over the state of Selangor: Petaling, Klang.", "areas listed below"), "Heavy rain over the areas listed below.");
  assert.equal(withoutLocations("Ribut petir di negeri Selangor: Petaling, Klang.", "kawasan yang disenaraikan di bawah"), "Ribut petir di kawasan yang disenaraikan di bawah.");
  assert.equal(withoutLocations("Strong winds over the waters of Selangor.", "areas listed below"), "Strong winds over the waters of Selangor.");
});
