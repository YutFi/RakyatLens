/* The data layer. Every figure the screens show comes from here as
 *   { id, value, status, reason, meta }
 *   status : "live" | "latest" | "historical" | "unavailable"   (estimates come with the calculators, later)
 *   meta   : { source, url, licence, observed, updated, saved, savedAt }   (from the registry in meta.js)
 *   reason : why it is unavailable: "network" | "no_data_yet" | "kv_error" | "too_old" | "no_data" | "bad_data" | "no_area"
 * A failed or empty source becomes status "unavailable" and the screen says so. A number is never invented, and a
 * figure past its maximum age is never shown as current (see statusFor in derive.js).
 *
 * Offline: the last good copy of each figure is kept in this browser (rl.saved.*). It is used ONLY when the network
 * fails, always comes back as status "historical" with meta.saved = true, and is dropped once too old. */
import { SOURCES } from "./meta.js";
import { deriveFuel, deriveInflation, deriveJobs, nextHoliday, statusFor } from "./derive.js";
import { deriveFuelDetail, deriveCpiDetail, deriveStateCpi, deriveIncome, deriveDistrictIncome, deriveGroceries } from "./derive-living.js";
import { districtsFor, stateById } from "./areas.js";
import { deriveWeather, weatherUrl } from "./weather.js";
import { todayMY } from "./format.js";
import { discoverApi } from "./discover-data.js";
import { glanceApi } from "./glance-data.js";
import { centresFromGeo } from "./district-lookup.js";

const TIMEOUT_MS = 12000;
/* Weather is live data: a saved reading is shown only when the live request fails, and only for the same 30 minutes
 * the Worker feeds use. Older than that, the card says "not available" rather than showing an old forecast. */
const WEATHER_SAVED_MAX_MS = 30 * 60 * 1000;

export function createData({ fetchFn = (...a) => globalThis.fetch(...a), store = null, now = () => new Date() } = {}) {
  const files = new Map();    // name -> Promise<{ ok, json?, reason? }>
  const urls = new Map();     // url -> Promise<{ ok, json?, reason? }>  (live feeds: weather, warnings, flood, air)
  const weatherNow = new Map();   // state id -> Promise of the weather result, so the ranking and the card share one request

  /* live: hourly feeds (weather, warnings, river gauges, air quality). They are asked for with cache "no-store", which is also
   * the sign the service worker (public/sw.js) uses to leave them alone, so an old warning or all-clear never comes back from a cache. */
  async function fetchJson(url, live = false) {
    const ctl = typeof AbortController === "function" ? new AbortController() : null;
    const timer = ctl ? setTimeout(() => ctl.abort(), TIMEOUT_MS) : null;
    try {
      const res = await fetchFn(url, { headers: { accept: "application/json" }, signal: ctl ? ctl.signal : undefined, ...(live ? { cache: "no-store" } : {}) });
      if (!res.ok) {
        let reason = "http_" + res.status;
        try { const b = await res.json(); if (b && typeof b.reason === "string") reason = b.reason; } catch { /* not JSON */ }
        return { ok: false, reason };
      }
      return { ok: true, json: await res.json() };
    } catch {
      return { ok: false, reason: "network" };
    } finally { if (timer) clearTimeout(timer); }
  }

  /* One request per file per page load, shared by every card that needs it. */
  function loadFile(name) {
    if (!files.has(name)) files.set(name, fetchJson("/" + name + ".json"));
    return files.get(name);
  }
  /* Live feeds are reused for a few minutes (the card, the ranking and the Heads-up strip share one request), then asked again,
   * so a Home screen opened an hour later does not show an hour-old warning. */
  const LIVE_REUSE_MS = 5 * 60000;
  function loadUrl(url) {
    const hit = urls.get(url), t = now().getTime();
    if (hit && t - hit.t < LIVE_REUSE_MS) return hit.p;
    const p = fetchJson(url, true);
    urls.set(url, { t, p });
    return p;
  }
  const forget = () => { files.clear(); urls.clear(); weatherNow.clear(); };   // "Try again" buttons call this

  const saveKey = (k) => "saved." + k;
  function readSaved(k) { try { return JSON.parse(store && store.get(saveKey(k))); } catch { return null; } }
  function writeSaved(k, v) { if (store) { try { store.set(saveKey(k), JSON.stringify(v)); } catch { /* quota: not fatal */ } } }

  const meta = (id, extra) => ({ source: SOURCES[id].source, url: SOURCES[id].url, licence: SOURCES[id].licence, observed: null, updated: null, saved: false, savedAt: null, ...extra });
  const unavailable = (id, reason, extra) => ({ id, value: null, status: "unavailable", reason, meta: meta(id, extra) });

  /* Shared path for the date-based datasets: fetch, derive, judge freshness, remember, or fall back to the saved copy. */
  async function dated(id, key, derive, observedOf, updatedOf) {
    const today = todayMY(now());
    const file = await loadFile(SOURCES[id].file);
    if (file.ok) {
      const value = derive(file.json);
      if (value == null) return unavailable(id, "bad_data");
      const observed = observedOf(value), updated = updatedOf(file.json);
      const status = statusFor(id, observed, updated, today);
      if (status === "unavailable") return unavailable(id, "too_old", { observed, updated });
      writeSaved(key, { value, observed, updated, savedAt: now().toISOString() });
      return { id, value, status, reason: null, meta: meta(id, { observed, updated }) };
    }
    const s = readSaved(key);
    if (s && s.value != null && statusFor(id, s.observed, s.updated, today) !== "unavailable") {
      return { id, value: s.value, status: "historical", reason: null, meta: meta(id, { observed: s.observed, updated: s.updated, saved: true, savedAt: s.savedAt }) };
    }
    return unavailable(id, file.reason);
  }

  const api = {
    forget,

    fuel: () => dated("fuel", "fuel", deriveFuel, (v) => v.date, (j) => j.generated),
    cpi: () => dated("cpi", "cpi", deriveInflation, (v) => v.month, (j) => j.generated),
    jobs: () => dated("jobs", "jobs", deriveJobs, (v) => v.month, (j) => j.generated),

    /* Detail for the Calculations, Grocery and Discover screens: the same sources as above with more detail, each judged and saved under its own key. */
    fuelDetail: () => dated("fuel", "fueldetail", deriveFuelDetail, (v) => v.date, (j) => j.generated),
    cpiDetail: () => dated("cpi", "cpidetail", deriveCpiDetail, (v) => v.month, (j) => j.generated),
    income: () => dated("income", "income", deriveIncome, (v) => v.date, (j) => j.generated),
    groceries: () => dated("groceries", "groceries", deriveGroceries, (v) => v.asOf, (j) => j.generated),

    /* Year-on-year change of one state's CPI (a rate over time, never a price level). Needs a chosen state. */
    async stateCpi(stateId) {
      const today = todayMY(now());
      const st = stateById(stateId);
      if (!st) return unavailable("cpi", "no_area");
      const file = await loadFile("series");
      if (!file.ok) return unavailable("cpi", file.reason);
      const value = deriveStateCpi(file.json, st.geo);
      const updated = file.json && file.json.generated ? String(file.json.generated).slice(0, 10) : null;
      const url = "https://open.dosm.gov.my/data-catalogue/cpi_state";
      if (!value) return unavailable("cpi", "no_data", { url, updated });
      const status = statusFor("cpi", value.month, updated, today);
      if (status === "unavailable") return unavailable("cpi", "too_old", { url, observed: value.month, updated });
      return { id: "cpi", value: { ...value, name: st.name }, status, reason: null, meta: meta("cpi", { url, observed: value.month, updated }) };
    },

    /* Median household income of one district. The data carries the survey wave but not its year, so freshness is
     * judged on when the collector last ran and the screen says the year is not recorded. */
    async districtIncome(stateId, district) {
      const today = todayMY(now());
      const st = stateById(stateId);
      if (!st || !district) return unavailable("districts", "no_area");
      const file = await loadFile("geo");
      if (!file.ok) return unavailable("districts", file.reason);
      const value = deriveDistrictIncome(file.json, st.geo, district);
      const updated = file.json && file.json.generated ? String(file.json.generated).slice(0, 10) : null;
      const url = "https://open.dosm.gov.my/data-catalogue/hh_income_district";
      if (!value) return unavailable("districts", "no_data", { url, updated });
      const status = statusFor("districts", updated, updated, today);
      if (status === "unavailable") return unavailable("districts", "too_old", { url, updated });
      return { id: "districts", value, status, reason: null, meta: meta("districts", { url, updated }) };
    },

    /* Centre points of the districts (geo.json rows that have lat and lon), for the nearest-district pick after the location
     * is found. Empty when geo.json cannot be read. */
    async districtCentres() {
      const file = await loadFile("geo");
      return file.ok ? centresFromGeo(file.json) : [];
    },

    /* Next public holiday for the area (national holidays only when no state is chosen). Empty data is "unavailable",
     * and the screen leaves the line out rather than guess. */
    async holiday(stateId) {
      const today = todayMY(now());
      const file = await loadFile("slow");
      if (!file.ok) return unavailable("holidays", file.reason);
      const st = stateById(stateId);
      const value = nextHoliday(file.json, st ? st.hol : null, today);
      const updated = file.json && file.json.generated ? String(file.json.generated).slice(0, 10) : null;
      if (!value) return unavailable("holidays", "no_data", { updated });
      const status = statusFor("holidays", updated, updated, today);
      if (status === "unavailable") return unavailable("holidays", "too_old", { updated });
      return { id: "holidays", value, status, reason: null, meta: meta("holidays", { observed: value.date, updated }) };
    },

    /* Weather now, for the state's capital. Needs a chosen state. */
    weather(stateId) {
      const hit = weatherNow.get(stateId), t = now().getTime();
      if (hit && t - hit.t < LIVE_REUSE_MS) return hit.p;
      const p = api.weatherFresh(stateId);
      weatherNow.set(stateId, { t, p });
      return p;
    },
    async weatherFresh(stateId) {
      const st = stateById(stateId);
      if (!st) return unavailable("weather", "no_area");
      const res = await loadUrl(weatherUrl(st.lat, st.lon));
      const value = res.ok ? deriveWeather(res.json) : null;
      const key = "weather." + st.id;
      if (value) {
        writeSaved(key, { value, savedAt: now().toISOString() });
        return { id: "weather", value, status: "live", reason: null, meta: meta("weather", { observed: value.time.slice(0, 10), updated: value.time }) };
      }
      const s = readSaved(key);
      if (s && s.value && now().getTime() - Date.parse(s.savedAt) < WEATHER_SAVED_MAX_MS) {
        return { id: "weather", value: s.value, status: "historical", reason: null, meta: meta("weather", { observed: s.value.time.slice(0, 10), updated: s.value.time, saved: true, savedAt: s.savedAt }) };
      }
      return unavailable("weather", res.ok ? "bad_data" : res.reason);
    },

    /* Districts we have data for, in a state. [] for federal territories. */
    async districts(stateId) {
      const today = todayMY(now());
      const file = await loadFile("geo");
      if (!file.ok) return unavailable("districts", file.reason);
      const list = districtsFor(stateId, file.json);
      const d = file.json && file.json.district;
      const observed = d && d.year ? d.year + "-01-01" : null;
      const updated = file.json && file.json.generated ? String(file.json.generated).slice(0, 10) : null;
      const status = statusFor("districts", observed, updated, today);
      if (status === "unavailable") return unavailable("districts", "too_old", { observed, updated });
      return { id: "districts", value: list, status, reason: null, meta: meta("districts", { observed, updated }) };
    },
  };
  Object.assign(api, glanceApi({ loadUrl, now, meta, unavailable }));            // Heads-up strip (glance-data.js)
  Object.assign(api, discoverApi({ dated, unavailable }));   // Discover screen figures (discover-data.js)
  return api;
}
