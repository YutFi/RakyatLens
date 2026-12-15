// Discover: derivations, explain rules, freshness through the data layer (fake network), sharing, and the strings.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  derivePopulation, deriveStates, deriveDistrictRows, deriveGdp, deriveLabour, deriveTourism, deriveVehicles, yearBefore,
  explainPopulation, explainGdp, explainLabour, explainTourism, explainVehicles, explainStates, explainDistricts,
  topicFrom, parseStates, shareOrCopy, MAX_COMPARE, explainAir,
} from "../public/rl/discover.js";
import { deriveAirStates } from "../public/rl/glance.js";
import { createData } from "../public/rl/data.js";
import { createStore, memoryStorage } from "../public/rl/store.js";
import { routeQuestion } from "../public/rl/ask.js";
import { DICTS } from "../public/rl/i18n.js";

const file = (f) => JSON.parse(fs.readFileSync(new URL("../public/" + f, import.meta.url), "utf8"));
const slow = file("slow.json"), series = file("series.json"), geo = file("geo.json"), tourism = file("tourism.json");
const F = { n: (x, d = 1) => x.toFixed(d), month: (iso) => iso.slice(0, 7), people: (k) => String(k) };

test("population: latest year, one-year and ten-year change found by date", () => {
  const p = derivePopulation(slow);
  assert.equal(p.year, 2026); assert.equal(p.thousands, 34389.4);
  assert.equal(p.prevYear, 2025); assert.equal(p.tenYear, 2016);
  const byYear = new Map(slow.population.trend.map((r) => [r[0].slice(0, 4), r[1]]));
  assert.equal(p.yearChangePct, Math.round((34389.4 / byYear.get("2025") - 1) * 1000) / 10);
  assert.equal(p.tenYearPct, Math.round((34389.4 / byYear.get("2016") - 1) * 1000) / 10);
  assert.equal(derivePopulation({}), null); assert.equal(derivePopulation({ population: { trend: [["x", 1]] } }), null);
  // a gap in the years must not turn "a year ago" into another span
  const gap = derivePopulation({ population: { trend: [["2020-01-01", 100], ["2026-01-01", 130]] } });
  assert.equal(gap.yearChangePct, null); assert.equal(gap.tenYearPct, null);
});

test("states: 16 rows, age shares from the bands, territories keep null where the data has none", () => {
  const s = deriveStates(geo);
  assert.equal(s.rows.length, 16); assert.equal(s.year, 2026);
  const sel = s.rows.find((r) => r.id === "selangor");
  assert.equal(sel.pop, 7454.2); assert.ok(sel.over65 > 3 && sel.over65 < 20 && sel.under15 > 10 && sel.under15 < 40);
  assert.equal(sel.yearChangePct, Math.round((7454.2 / 7408.7 - 1) * 1000) / 10);
  const kl = s.rows.find((r) => r.id === "wp-kuala-lumpur");
  assert.equal(kl.pop, 2082.3); assert.ok(kl.fiveYearPct != null);
  assert.ok(Math.abs(s.rows.reduce((a, r) => a + r.sharePct, 0) - 100) < 0.5);
  assert.equal(deriveStates({}), null); assert.equal(deriveStates({ state: { years: [2026], trend: {}, latest: 2020 } }), null);
});

test("districts: biggest first, only the chosen state, none for a federal territory", () => {
  const d = deriveDistrictRows(geo, "selangor");
  assert.equal(d.rows[0].name, "Petaling"); assert.equal(d.rows.length, 9); assert.equal(d.year, 2025);
  assert.ok(d.rows.every((r, i, a) => i === 0 || a[i - 1].pop >= r.pop));
  assert.deepEqual(deriveDistrictRows(geo, "wp-putrajaya").rows, []);
  assert.equal(deriveDistrictRows(geo, "atlantis"), null); assert.equal(deriveDistrictRows({}, "johor"), null);
});

test("gdp: year-on-year from the same quarter a year earlier, previous quarter, quarter label", () => {
  const g = deriveGdp(series);
  assert.equal(g.date, "2026-01-01"); assert.equal(g.q, 1); assert.equal(g.year, 2026);
  const map = new Map(series.economy.gdp);
  assert.equal(g.yoyPct, Math.round((map.get("2026-01-01") / map.get("2025-01-01") - 1) * 1000) / 10);
  assert.equal(g.prevQuarter.q, 4); assert.equal(g.prevQuarter.year, 2025);
  assert.ok(g.growth.length === 12 && g.growth.every((p) => typeof p[1] === "number"));
  assert.equal(deriveGdp({ economy: { gdp: [] } }), null);
  assert.equal(deriveGdp({ economy: { gdp: [["2026-01-01", 100]] } }).yoyPct, null, "no earlier quarter: no growth claim");
});

test("labour: rate, participation, employed, year-ago comparison and the peak since the series starts", () => {
  const l = deriveLabour(series);
  assert.equal(l.month, "2026-05-01"); assert.equal(l.unemployment, 3.0); assert.equal(l.participation, 70.9); assert.equal(l.employed, 16824.8);
  assert.ok(l.peak.rate >= l.unemployment); assert.equal(l.since, "2010-01-01");
  assert.ok(l.series.length === 36);
  assert.equal(deriveLabour({ economy: { lfs: [["2026-05-01", 3, null, 1]] } }), null, "a row missing a field is dropped");
});

test("tourism and vehicles: the publisher's growth figures, top countries, EV share", () => {
  const t = deriveTourism(tourism);
  assert.equal(t.month, "2026-05-01"); assert.equal(t.arrivals, 3497541); assert.equal(t.yoyPct, -1.7);
  assert.equal(t.top[0].country, "Singapore"); assert.ok(t.top[0].sharePct > 50 && t.top.length === 5);
  assert.equal(deriveTourism({ totals: { cur: 5 }, asOf: { year: 2026, month: 13 } }), null);
  const v = deriveVehicles(series);
  assert.equal(v.month, "2026-07-01"); assert.equal(v.total, 160534);
  assert.equal(v.evShare, Math.round(8129 / 160534 * 1000) / 10);
  assert.equal(deriveVehicles({ mobility: { months: [], total: [] } }), null);
});

test("explain rules: only what the data holds, one rule per direction", () => {
  const pop = explainPopulation(derivePopulation(slow), F);
  assert.equal(pop.means.key, "dc_pop_means"); assert.match(pop.compare[0].key, /^dc_pop_cmp_year_(up|down|same)$/);
  const g = explainGdp({ yoyPct: 5.4, prevQuarter: { q: 2, year: 2026, yoyPct: 6.2 } }, F);
  assert.deepEqual(g.compare.map((c) => c.key), ["dc_gdp_cmp_year_up", "dc_gdp_cmp_prev_slower"]);
  assert.equal(explainGdp({ yoyPct: -0.01, prevQuarter: null }, F).compare[0].key, "dc_gdp_cmp_year_same", "a move that rounds to 0.0 is 'about the same'");
  assert.equal(explainGdp({ yoyPct: null, prevQuarter: null }, F).compare.length, 0, "no year-ago quarter, no comparison");
  const lab = explainLabour({ unemployment: 3, unemploymentYearAgo: 3.3, peak: { rate: 5.3, month: "2020-05-01" }, since: "2010-01-01", employedChangePct: 2.1 }, F);
  assert.deepEqual(lab.compare.map((c) => c.key), ["dc_jobs_cmp_year_down", "dc_jobs_cmp_peak", "dc_jobs_cmp_employed_up"]);
  assert.equal(explainLabour({ unemployment: 5.3, unemploymentYearAgo: null, peak: { rate: 5.3, month: "2020-05-01" }, since: "2010-01-01", employedChangePct: null }, F).compare[0].key, "dc_jobs_cmp_peak_now");
  assert.deepEqual(explainTourism(deriveTourism(tourism), F).compare.map((c) => c.key), ["dc_tour_cmp_year_down", "dc_tour_cmp_2019_up", "dc_tour_cmp_top"]);
  assert.deepEqual(explainVehicles({ totalChangePct: 7.6, evShare: 5.1, evShareYearAgo: 3 }, F).compare.map((c) => c.key), ["dc_veh_cmp_total_up", "dc_veh_cmp_ev_up"]);
  assert.deepEqual(explainVehicles({ totalChangePct: null, evShare: null, evShareYearAgo: null }, F).compare, []);
});

test("explain states and districts: ranks for one state, differences for several, nothing for none", () => {
  const s = deriveStates(geo);
  const one = explainStates(s, ["selangor"], F);
  assert.deepEqual(one.compare[0].params, { state: "Selangor", n: 1, of: 16 });
  assert.equal(one.compare[1].key, "dc_states_cmp_growth_rank");
  const many = explainStates(s, ["selangor", "perlis", "johor"], F);
  assert.equal(many.compare[0].params.big, "Selangor"); assert.equal(many.compare[0].params.small, "Perlis");
  assert.ok(many.compare.some((c) => c.key === "dc_states_cmp_old"));
  assert.deepEqual(explainStates(s, [], F).compare, []);
  assert.deepEqual(explainStates(s, ["nope"], F).compare, []);
  const d = explainDistricts(deriveDistrictRows(geo, "selangor"), F);
  assert.equal(d.compare[0].params.name, "Petaling");
});

test("topics, states in the address, and the Ask box send people to the right card", () => {
  assert.equal(topicFrom("GDP"), "gdp"); assert.equal(topicFrom("economy"), "gdp"); assert.equal(topicFrom("nope"), null); assert.equal(topicFrom(undefined), null);
  assert.deepEqual(parseStates("selangor,johor,selangor,atlantis,perak,sabah,kedah,perlis"), ["selangor", "johor", "perak", "sabah"]);
  assert.equal(parseStates("x").length, 0); assert.equal(MAX_COMPARE, 4);
  assert.equal(yearBefore("2026-03-01"), "2025-03-01"); assert.equal(yearBefore("nope"), null);
  const want = { "how many people live here": "population", "compare states": "states", "gdp growth": "gdp", "unemployment rate": "jobs", "kadar pengangguran": "jobs",
    "tourism numbers": "tourism", "electric vehicles": "transport", "harga petrol": null };
  for (const [q, topic] of Object.entries(want)) {
    const hit = routeQuestion(q);
    if (topic) { assert.equal(hit.route, "discover", q); assert.equal(hit.topic, topic, q); } else assert.equal(hit.route, "living");
  }
});

test("share: native sheet, else copy, else by hand; a cancelled share is not an error", async () => {
  const p = { title: "T", text: "x", url: "https://x/#/discover?topic=gdp" };
  const calls = [];
  assert.equal(await shareOrCopy({ share: async (d) => { calls.push(d); } }, p), "shared"); assert.deepEqual(calls[0], p);
  assert.equal(await shareOrCopy({ share: async () => { const e = new Error("x"); e.name = "AbortError"; throw e; } }, p), "cancelled");
  let copied = null;
  const clip = { writeText: async (u) => { copied = u; } };
  assert.equal(await shareOrCopy({ clipboard: clip }, p), "copied"); assert.equal(copied, p.url);
  assert.equal(await shareOrCopy({ share: async () => { throw new Error("denied"); }, clipboard: clip }, p), "copied", "a failed share falls back to copying");
  assert.equal(await shareOrCopy({ clipboard: { writeText: async () => { throw new Error("blocked"); } } }, p), "manual");
  assert.equal(await shareOrCopy({}, p), "manual"); assert.equal(await shareOrCopy(null, p), "manual");
});

// ---- Through the data layer: freshness labels, empty KV, outage, saved copy
const NOW = new Date("2026-08-14T03:00:00Z");
const json = (b, status = 200) => new Response(JSON.stringify(b), { status, headers: { "content-type": "application/json" } });
const net = (routes) => async (url) => { const r = routes[new URL(url, "https://x.test").pathname]; const o = r ? r() : json({ error: "data_unavailable", reason: "no_data_yet" }, 503); if (o instanceof Error) throw o; return o; };
const mk = (routes, now = NOW, store = createStore(memoryStorage(), { language: "en" })) => ({ store, data: createData({ fetchFn: net(routes), store, now: () => now }) });
const ALL = { "/slow.json": () => json(slow), "/series.json": () => json(series), "/geo.json": () => json(geo), "/tourism.json": () => json(tourism) };

test("data layer: each figure carries its source, period and update; older data is labelled Historical", async () => {
  const { data } = mk(ALL);
  const pop = await data.population();
  assert.equal(pop.status, "latest"); assert.equal(pop.meta.source, "OpenDOSM"); assert.equal(pop.meta.observed, "2026-01-01"); assert.equal(pop.meta.updated, "2026-08-11");
  const gdp = await data.gdp();
  assert.equal(gdp.status, "latest", "Q1 2026 is 225 days old, inside the 240-day window");
  const lab = await data.labour(); assert.equal(lab.status, "historical", "May 2026 is 105 days old: past the 90-day window, inside 200");
  const veh = await data.vehicles(); assert.equal(veh.status, "latest"); assert.equal(veh.meta.source, "data.gov.my (JPJ)");
  const tour = await data.tourism(); assert.equal(tour.status, "historical", "May 2026 data, 105 days old");
  const st = await data.states(); assert.equal(st.status, "latest"); assert.equal(st.value.rows.length, 16);
  const dist = await data.districtPopulation("johor"); assert.equal(dist.status, "latest"); assert.ok(dist.value.rows.length > 5);
});

test("data layer: far too old is unavailable (never shown as current); a collector that stopped makes it Historical", async () => {
  const late = new Date("2027-12-01T03:00:00Z");
  const old = await mk(ALL, late).data.gdp();
  assert.equal(old.status, "unavailable"); assert.equal(old.reason, "too_old"); assert.equal(old.value, null);
  const stale = await mk(ALL, new Date("2026-08-30T03:00:00Z")).data.population();
  assert.equal(stale.status, "historical", "the file was collected 19 days ago and the limit is 4");
});

test("data layer: empty KV and outage are unavailable with a reason, never a number; the saved copy is only for network failure", async () => {
  const empty = mk({});
  for (const k of ["population", "gdp", "labour", "vehicles", "tourism", "states"]) {
    const r = await empty.data[k]();
    assert.equal(r.status, "unavailable", k); assert.equal(r.reason, "no_data_yet", k); assert.equal(r.value, null, k);
  }
  const good = mk(ALL); await good.data.gdp();
  const store = good.store;
  const out = mk({ "/series.json": () => new Error("offline") }, NOW, store);
  const r = await out.data.gdp();
  assert.equal(r.status, "historical"); assert.equal(r.meta.saved, true); assert.ok(r.value.level > 0);
  const none = await mk({ "/series.json": () => new Error("offline") }).data.gdp();
  assert.equal(none.status, "unavailable"); assert.equal(none.reason, "network");
  const bad = await mk({ "/series.json": () => json({ economy: { gdp: "oops" } }) }).data.gdp();
  assert.equal(bad.reason, "bad_data");
  assert.equal((await mk(ALL).data.districtPopulation("atlantis")).reason, "no_area");
});

test("strings: the Discover text exists in both languages with matching placeholders", () => {
  const keys = Object.keys(DICTS.en).filter((k) => k.startsWith("dc_"));
  assert.ok(keys.length > 100);
  for (const k of keys) assert.ok(DICTS.ms[k], "missing in ms: " + k);
  for (const dir of ["up", "down", "same"]) for (const k of ["dc_pop_cmp_year_", "dc_gdp_cmp_year_", "dc_jobs_cmp_year_", "dc_tour_cmp_year_", "dc_tour_cmp_2019_", "dc_veh_cmp_total_", "dc_veh_cmp_ev_", "dc_jobs_cmp_employed_"]) assert.ok(DICTS.en[k + dir], k + dir);
  for (const dir of ["up", "down"]) assert.ok(DICTS.en["dc_pop_cmp_ten_" + dir]);
  for (const dir of ["faster", "slower", "same"]) assert.ok(DICTS.en["dc_gdp_cmp_prev_" + dir]);
  for (const k of ["up", "down", "same", "none"]) assert.ok(DICTS.en["dc_gdp_headline_" + k]);
  for (const id of ["population", "states", "gdp", "labour", "tourism", "vehicles"]) for (const part of ["name", "measures", "coverage", "freq"]) assert.ok(DICTS.en[`src_${id}_${part}`] && DICTS.ms[`src_${id}_${part}`]);
  // the written rules never promise cost-of-living comparisons
  for (const l of ["en", "ms"]) assert.ok(!/cheapest|dearest|termurah|termahal/i.test(Object.values(DICTS[l]).filter((v, i) => Object.keys(DICTS[l])[i].startsWith("dc_")).join(" ")));
});

/* ---------------------------------------------------------------- hero cards and the pop-up (Discover as a grid) */
const text = (f) => fs.readFileSync(new URL("../public/" + f, import.meta.url), "utf8");

test("hero card strings exist in both languages with the same placeholders", () => {
  const keys = Object.keys(DICTS.en).filter((k) => /^dc_hc_/.test(k));
  assert.ok(keys.length >= 10, "hero keys exist");
  for (const k of keys) {
    assert.ok(DICTS.ms[k], "BM has " + k);
    const ph = (s) => (s.match(/\{\w+\}/g) || []).sort().join();
    assert.equal(ph(DICTS.ms[k]), ph(DICTS.en[k]), "same placeholders in " + k);
  }
  assert.ok(DICTS.en.sheet_close && DICTS.ms.sheet_close);
});

test("hero cards are short: captions and the hint are brief and the long text stays in the pop-up", () => {
  for (const lang of ["en", "ms"]) for (const k of Object.keys(DICTS[lang]).filter((x) => /^dc_hc_/.test(x))) {
    assert.ok(DICTS[lang][k].length <= 60, `${lang} ${k} is ${DICTS[lang][k].length} characters`);
  }
});

test("Malaysia in numbers: each card is short, with a chart and a See details dropdown, and builds nothing from strings", () => {
  const view = text("rl/views/calc-facts.js");
  assert.match(view, /liveChart\(/);
  assert.match(view, /dc_chart_hint/);
  assert.match(view, /<details|h\("details"/);
  assert.match(view, /dc_hc_open/);
  assert.doesNotMatch(view, /innerHTML|insertAdjacentHTML|outerHTML/);
  // every topic has a card and a deep-link id
  for (const id of ["population", "gdp", "jobs", "states", "districts", "tourism", "transport"]) assert.match(view, new RegExp(`${id}: \\(\\) =>`));
});

test("the service worker precaches the pop-up module and the cache version was bumped past v98", () => {
  const sw = text("sw.js");
  assert.match(sw, /"\/rl\/sheet\.js"/);
  assert.ok(Number(/VERSION\s*=\s*"rakyatlens-v(\d+)"/.exec(sw)[1]) >= 99);
});

test("the address-only change guard is in place so closing a pop-up with Back does not rebuild the screen", () => {
  const app = text("rl/app.js");
  assert.match(app, /renderedRoute/);
  assert.match(app, /hashchange", \(\) => \{ if \(JSON\.stringify\(currentRoute\(\)\) !== renderedRoute\) render\(\)/);
});

test("environment: air quality per state is the worst city of each state, worst first, and a missing feed gives null", () => {
  const feed = { updated: "2026-12-14T08:00:00Z", stations: [
    { name: "Kuala Lumpur", aqi: 166 }, { name: "Petaling Jaya", aqi: 120 }, { name: "Kuching", aqi: 160 },
    { name: "Miri", aqi: 99 }, { name: "Atlantis", aqi: 300 }, { name: "Ipoh", aqi: "bad" },
  ] };
  const v = deriveAirStates(feed);
  assert.deepEqual(v.rows.map((r) => [r.id, r.aqi, r.level]), [["wp-kuala-lumpur", 166, "unhealthy"], ["sarawak", 160, "unhealthy"], ["selangor", 120, "sensitive"]],
    "Selangor keeps its worst city (Petaling Jaya), Sarawak its worst (Kuching); the unknown city and the bad reading are left out");
  assert.equal(v.updatedMs, Date.parse("2026-12-14T08:00:00Z"));
  assert.equal(deriveAirStates({ updated: "2026-12-14T08:00:00Z", stations: [{ name: "Atlantis", aqi: 300 }] }), null, "no station can be placed");
  assert.equal(deriveAirStates({ stations: [] }), null);
});

test("environment: the air explanation names the highest and lowest reading, and says it is an estimate in its means", () => {
  const f = { n: (x) => String(Math.round(x)), month: (x) => x, people: (x) => String(x) };
  const v = deriveAirStates({ updated: "2026-12-14T08:00:00Z", stations: [{ name: "Kuala Lumpur", aqi: 166 }, { name: "Miri", aqi: 99 }] });
  const ex = explainAir(v, f);
  assert.equal(ex.means.key, "dc_air_means");
  assert.deepEqual(ex.compare.map((c) => c.key), ["dc_air_cmp_worst", "dc_air_cmp_best"]);
  assert.equal(ex.compare[0].params.state, "W.P. Kuala Lumpur");
  assert.equal(explainAir({ rows: [] }, f).compare.length, 0);
});
