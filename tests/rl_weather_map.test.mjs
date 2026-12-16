// Unit tests for the Home weather map's pure data (public/rl/weather-map-data.js) and its strings.
//   node --test tests/rl_weather_map.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { rainFrames, rainTileUrl, floodStations, landWarnings, warningRows, warningPins, stateForName } from "../public/rl/weather-map-data.js";

const NOW = Date.parse("2026-12-16T09:00:00+08:00");

test("rain: frames are sorted oldest first, past and nowcast kept apart, bad paths and hosts refused", () => {
  const j = {
    host: "https://tilecache.rainviewer.com",
    radar: {
      past: [{ time: 1797385200, path: "/v2/radar/1797385200" }, { time: 1797384600, path: "/v2/radar/1797384600" }, { time: "x", path: "/v2/radar/bad" }],
      nowcast: [{ time: 1797386400, path: "/v2/radar/1797386400" }, { time: 1797387000, path: "https://evil.example/x" }],
    },
  };
  const r = rainFrames(j);
  assert.deepEqual(r.frames.map((f) => f.time), [1797384600, 1797385200, 1797386400]);
  assert.deepEqual(r.frames.map((f) => f.kind), ["past", "past", "nowcast"]);
  assert.equal(rainFrames({ ...j, host: "https://evil.example" }), null);
  assert.equal(rainFrames({ host: "https://tilecache.rainviewer.com", radar: { past: [], nowcast: [] } }), null);
  assert.equal(rainFrames(null), null);
});

test("rain: tile template is 256 px, colour scheme 2, smooth and snow (1_1)", () => {
  assert.equal(rainTileUrl("https://tilecache.rainviewer.com", "/v2/radar/1"), "https://tilecache.rainviewer.com/v2/radar/1/256/{z}/{x}/{y}/2/1_1.png");
});

test("floods: only Alert, Warning and Danger gauges with a position; no reading time means no feed", () => {
  const j = {
    updated: "2026-12-16T01:19:47.927Z",
    stations: [
      { id: "1", name: "Beluru", lat: 3.97, lon: 114.1, status: "Danger", river: "Sg. Bakong", district: "Miri", state: "SARAWAK", level: 5.86, dangerLevel: 5.8, ts: 1797381900000 },
      { id: "2", name: "No position", status: "Alert" },
      { id: "3", name: "Normal", lat: 2, lon: 102, status: "Normal" },
      { id: "4", name: "Sebuyau", lat: 1.52, lon: 110.93, status: "Alert", level: 3.28, dangerLevel: 3 },
    ],
  };
  const f = floodStations(j);
  assert.deepEqual(f.stations.map((s) => s.name), ["Beluru", "Sebuyau"]);
  assert.equal(f.stations[0].danger, 5.8);
  assert.equal(f.stations[0].readingMs, 1797381900000);
  assert.equal(f.stations[1].readingMs, null);
  assert.equal(floodStations({ stations: [] }), null);
});

test("warnings: land only, in force now; sea notices left out", () => {
  const rows = [
    { warning_issue: { title_en: "Thunderstorm Warning", title_bm: "Amaran Ribut Petir" }, valid_from: "2026-12-16T00:00:00", valid_to: "2026-12-16T23:59:59",
      heading_en: "THUNDERSTORM", text_en: "Heavy rain is expected over the states of Kelantan (Pasir Puteh, Bachok) • Sarawak: Kapit (Song).", text_bm: "" },
    { warning_issue: { title_en: "Strong Winds and Rough Seas Warning" }, valid_from: "2026-12-16T00:00:00", valid_to: "2026-12-19T23:59:59",
      heading_en: "ROUGH SEAS", text_en: "Waters of Tioman.", text_bm: "" },
    { warning_issue: { title_en: "Old one" }, valid_from: "2026-12-10T00:00:00", valid_to: "2026-12-11T00:00:00", heading_en: "X", text_en: "Kelantan", text_bm: "" },
  ];
  const items = landWarnings(rows, NOW);
  assert.equal(items.length, 1);
  assert.equal(items[0].title_en, "Thunderstorm Warning");
});

test("warnings: places grouped by state, the state marker sits on its capital, Malay title used on request", () => {
  const items = landWarnings([
    { warning_issue: { title_en: "Thunderstorm Warning", title_bm: "Amaran Ribut Petir" }, valid_from: "2026-12-16T00:00:00", valid_to: "2026-12-16T23:59:59",
      heading_en: "THUNDERSTORM", text_en: "Heavy rain is expected over the states of Kelantan (Pasir Puteh, Bachok) • Sarawak: Kapit (Song).", text_bm: "" },
  ], NOW);
  const rows = warningRows(items, "ms");
  assert.equal(rows[0].title, "Amaran Ribut Petir");
  assert.deepEqual(rows[0].groups.map((g) => [g.state, g.stateId]), [["Kelantan", "kelantan"], ["Sarawak", "sarawak"]]);
  assert.deepEqual(rows[0].groups[0].places, ["Pasir Puteh", "Bachok"]);
  const pins = warningPins(rows);
  assert.deepEqual(pins.map((p) => [p.stateId, p.capital]), [["kelantan", "Kota Bharu"], ["sarawak", "Kuching"]]);
  assert.equal(warningRows(items, "en")[0].title, "Thunderstorm Warning");
});

test("state names from feeds resolve to the same state (Penang, W.P. Kuala Lumpur)", () => {
  assert.equal(stateForName("Penang").id, "pulau-pinang");
  assert.equal(stateForName("W.P. Kuala Lumpur").id, "wp-kuala-lumpur");
  assert.equal(stateForName("Atlantis"), null);
});

test("strings: English and Malay keys match, and every mp_ key the map uses exists", () => {
  const keys = (f) => [...readFileSync(f, "utf8").matchAll(/(mp_[a-z_]+):/g)].map((m) => m[1]).sort();
  const en = keys("public/rl/i18n/map.en.js"), ms = keys("public/rl/i18n/map.ms.js");
  assert.deepEqual(en, ms);
  const used = new Set([...readFileSync("public/rl/weather-map.js", "utf8").matchAll(/"(mp_[a-z_]+)"/g)].map((m) => m[1]));
  for (const k of used) assert.ok(en.includes(k), "missing " + k);
});
