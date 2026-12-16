/* Data for the Home weather map (a pop-up sheet opened from the weather card). Three layers:
 *   - rain radar: RainViewer's free public frame list (no key). Only the list is fetched; the tiles come from its tile host.
 *   - river gauges: JPS readings from the Worker's /api/flood, the ones at Alert, Warning or Danger, each with its own position.
 *   - warnings: MetMalaysia land warnings from data.gov.my. The feed has no coordinates, so each warning is drawn at the
 *     capital of every state its own text names, and listed by state with the places it names.
 * Everything here is pure (no fetch, no DOM) so tests/rl_weather_map.test.mjs can check it. */
import { STATES, stateById } from "./areas.js";
import { stateKey, parseLocations, deriveWarnings } from "./glance.js";

export const RAIN_INDEX_URL = "https://api.rainviewer.com/public/weather-maps.json";
const TILE_HOST = /^https:\/\/([a-z0-9-]+\.)*rainviewer\.com$/;
const PATH = /^\/[\w/.-]+$/;
export const LEVELS = ["Danger", "Warning", "Alert"];

const num = (v) => (Number.isFinite(v) ? v : null);

/* A state from a name a feed might use ("Penang", "W.P. Kuala Lumpur", "Pulau Pinang"), or null. */
export function stateForName(name) {
  const key = stateKey(name);
  return STATES.find((s) => s.id === key || stateKey(s.geo) === key) || null;
}

/* RainViewer's weather-maps.json -> { host, frames: [{ time (unix seconds), path, kind: "past" | "nowcast" }] } oldest first,
 * or null when the host or the frame list is not usable. */
export function rainFrames(j) {
  if (!j || typeof j.host !== "string" || !TILE_HOST.test(j.host) || !j.radar) return null;
  const take = (list, kind) => (Array.isArray(list) ? list : [])
    .filter((f) => f && Number.isFinite(f.time) && typeof f.path === "string" && PATH.test(f.path))
    .map((f) => ({ time: f.time, path: f.path, kind }));
  const frames = [...take(j.radar.past, "past"), ...take(j.radar.nowcast, "nowcast")].sort((a, b) => a.time - b.time);
  return frames.length ? { host: j.host, frames } : null;
}

/* Leaflet tile template for one frame: 256 px, Universal Blue colour scheme (2), smoothed and snow-aware (1_1). */
export function rainTileUrl(host, path) {
  return host + path + "/256/{z}/{x}/{y}/2/1_1.png";
}

/* /api/flood -> { updatedMs, stations } with only the gauges at Alert, Warning or Danger that have a position. */
export function floodStations(j) {
  if (!j || !Array.isArray(j.stations)) return null;
  const updatedMs = Date.parse(j.updated);
  if (!Number.isFinite(updatedMs)) return null;
  const stations = j.stations
    .filter((s) => s && LEVELS.includes(s.status) && Number.isFinite(s.lat) && Number.isFinite(s.lon))
    .map((s) => ({
      id: String(s.id ?? s.name ?? ""), name: String(s.name || ""), lat: s.lat, lon: s.lon, status: s.status,
      river: String(s.river || ""), district: String(s.district || ""), state: String(s.state || ""),
      level: num(s.level), danger: num(s.dangerLevel), readingMs: Number.isFinite(s.ts) ? s.ts : null,
    }));
  return { updatedMs, stations };
}

/* MetMalaysia warnings -> land warnings in force now (sea, cyclone and "no advisory" notices are left out, as on Home). */
export function landWarnings(rows, nowMs) {
  const d = deriveWarnings(rows, null, nowMs);
  return d ? d.items : null;
}

/* Warnings -> rows for the list and the popups: a title, when it ends, and the places it names grouped by state. */
export function warningRows(items, lang = "en") {
  return (items || []).map((it) => {
    const groups = parseLocations(it.text_en).map((g) => {
      const st = stateForName(g.state);
      return { state: g.state, stateId: st ? st.id : null, places: g.places };
    });
    return { title: lang === "ms" && it.title_bm ? it.title_bm : it.title_en, untilMs: it.untilMs, groups };
  });
}

/* Rows -> one marker per state they name, drawn at that state's capital, with the rows that name it. */
export function warningPins(rows) {
  const by = new Map();
  for (const r of rows) {
    for (const g of r.groups) {
      const st = g.stateId ? stateById(g.stateId) : null;
      if (!st) continue;
      if (!by.has(st.id)) by.set(st.id, { stateId: st.id, name: st.name, capital: st.capital, lat: st.lat, lon: st.lon, rows: [] });
      const pin = by.get(st.id);
      if (!pin.rows.includes(r)) pin.rows.push(r);
    }
  }
  return [...by.values()];
}
