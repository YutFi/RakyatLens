/* The weather map: a pop-up sheet opened from the Home weather card. Rain radar, river gauges and MetMalaysia warnings
 * on one OpenStreetMap base. Leaflet is the vendored copy (SRI-pinned), loaded only when the sheet opens.
 *
 * Rules it keeps:
 *  - each layer says when its feed could not be checked; a failed feed is never shown as an all-clear;
 *  - every marker gives its exact values in a popup, opened by hover (laptop) or tap (phone);
 *  - the OpenStreetMap attribution is always visible, and tiles are left to the browser's own cache (no prefetch);
 *  - feeds are kept in memory for 5 minutes, so switching layers or reopening the sheet does not refetch them. */
import { t, getLang } from "./i18n.js";
import { h, icon, chip, divider } from "./ui.js";
import { openSheet } from "./sheet.js";
import { stateById } from "./areas.js";
import { WARNINGS_URL } from "./glance-data.js";
import { RAIN_INDEX_URL, rainFrames, rainTileUrl, floodStations, landWarnings, warningRows, warningPins } from "./weather-map-data.js";

const LEAFLET = {
  js: "/vendor/leaflet.min.js", jsSri: "sha384-u5N8qJeJOO2iqNjIKTdl6KeKsEikMAmCUBPc6sC6uGpgL34aPJ4VgNhuhumedpEk",
  css: "/vendor/leaflet.min.css", cssSri: "sha384-b8ANgTJvdlAnWM5YGMpKn7Kodm+1k7NYNG9zdjTCcZcKatzYHwZ0RLdWarbJJVzU",
};
const OSM_TILES = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const OSM_ATTR = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
const RAIN_ATTR = 'Weather data by <a href="https://www.rainviewer.com/">RainViewer</a>';
const COLORS = { Danger: "#c62828", Warning: "#ef6c00", Alert: "#f9a825", storm: "#263238" };
const FEED_TTL = 5 * 60 * 1000;
const LIVE_MIN = 120;

/* ---- feeds: fetched once, reused for five minutes; a failure is not kept ---- */
const feeds = new Map();
function feed(key, load) {
  const hit = feeds.get(key), now = Date.now();
  if (hit && now - hit.t < FEED_TTL) return hit.p;
  const p = load().catch((e) => { feeds.delete(key); throw e; });
  feeds.set(key, { t: now, p });
  return p;
}
async function getJson(url, init) {
  const r = await fetch(url, init);
  if (!r.ok) throw new Error("HTTP " + r.status);
  return r.json();
}
const need = (v, what) => { if (!v) throw new Error("unusable " + what); return v; };
const loadRain = () => feed("rain", async () => need(rainFrames(await getJson(RAIN_INDEX_URL)), "rain"));
const loadFlood = () => feed("flood", async () => need(floodStations(await getJson("/api/flood", { cache: "no-store" })), "flood"));
const loadWarnings = () => feed("warn", async () => need(landWarnings(await getJson(WARNINGS_URL, { cache: "no-store" }), Date.now()), "warnings"));

/* ---- Leaflet, loaded on first use ---- */
let leaflet = null;
function loadLeaflet() {
  if (window.L) return Promise.resolve(window.L);
  if (leaflet) return leaflet;
  leaflet = new Promise((resolve, reject) => {
    if (!document.querySelector("link[data-rl-leaflet]")) {
      const link = document.createElement("link");
      link.rel = "stylesheet"; link.href = LEAFLET.css; link.integrity = LEAFLET.cssSri; link.crossOrigin = "anonymous";
      link.dataset.rlLeaflet = "1";
      document.head.append(link);
    }
    const s = document.createElement("script");
    s.src = LEAFLET.js; s.integrity = LEAFLET.jsSri; s.crossOrigin = "anonymous"; s.async = true;
    s.onload = () => (window.L ? resolve(window.L) : (leaflet = null, reject(new Error("no Leaflet"))));
    s.onerror = () => { leaflet = null; reject(new Error("leaflet script failed")); };
    document.head.append(s);
  });
  return leaflet;
}

/* ---- the sheet ---- */
let liveMap = null;

export function openWeatherMap({ stateId = null, opener } = {}) {
  return openSheet({
    id: "wx-map", title: () => t("mp_title"), icon: "map-pin", returnFocusTo: opener,
    body: () => buildBody(stateId),
    onClose: () => { if (liveMap) { liveMap.remove(); liveMap = null; } },
  });
}

const clock = (ms, lang) => new Intl.DateTimeFormat(lang === "ms" ? "ms-MY" : "en-GB",
  { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kuala_Lumpur" }).format(new Date(ms));
const unavailable = (layer) => h("p", { class: "rl-wmap__unavail" }, chip("unavailable"), " ", t("mp_unavailable", { layer: t(layer) }));

function buildBody(stateId) {
  const lang = getLang();
  const ctl = {};                                   // filled in by mount(): toggles and the frame slider
  const mapEl = h("div", { class: "rl-wmap__map", role: "region", "aria-label": t("mp_map_label") }, h("p", { class: "rl-stat__source" }, t("mp_loading")));
  const frameInput = h("input", { type: "range", min: "0", max: "0", value: "0", "aria-label": t("mp_frame_label"),
    oninput: (e) => ctl.frame && ctl.frame(Number(e.currentTarget.value)) });
  const frameOut = h("output", { class: "rl-wmap__frame-out", "aria-live": "polite" }, "");
  const frameRow = h("div", { class: "rl-wmap__frame", hidden: "" }, h("label", { class: "rl-wmap__frame-label" }, t("mp_frame_label"), frameInput), frameOut);
  const toggle = (key, iconName, labelKey) => h("button", { class: "rl-wmap__toggle", type: "button", "aria-pressed": "true", "data-layer": key,
    onclick: (e) => ctl.toggle && ctl.toggle(key, e.currentTarget) }, icon(iconName), t(labelKey));
  const rainBtn = toggle("rain", "cloud-rain", "mp_rain"), floodBtn = toggle("flood", "waves", "mp_flood"), stormBtn = toggle("storm", "triangle-alert", "mp_storm");
  const floodStatus = h("div", { class: "rl-wmap__status" }), rainStatus = h("div", { class: "rl-wmap__status" }), warnBox = h("div", { class: "rl-wmap__warn" });

  const root = h("div", { class: "rl-wmap" },
    h("p", { class: "rl-wmap__intro" }, t("mp_intro")),
    h("div", { class: "rl-wmap__layers", role: "group", "aria-label": t("mp_layers") }, rainBtn, floodBtn, stormBtn),
    frameRow,
    mapEl,
    h("ul", { class: "rl-wmap__legend" },
      h("li", {}, h("span", { class: "rl-wmap__key rl-wmap__key--radar" }), t("mp_legend_radar")),
      h("li", {}, h("span", { class: "rl-wmap__dot rl-wmap__dot--danger" }), t("mp_legend_danger")),
      h("li", {}, h("span", { class: "rl-wmap__dot rl-wmap__dot--warning" }), t("mp_legend_warning")),
      h("li", {}, h("span", { class: "rl-wmap__dot rl-wmap__dot--alert" }), t("mp_legend_alert")),
      h("li", {}, h("span", { class: "rl-wmap__dot rl-wmap__dot--storm" }), t("mp_legend_storm"))),
    h("section", { class: "rl-wmap__section" }, h("h3", { class: "rl-wmap__h" }, icon("waves"), t("mp_flood")), floodStatus, h("p", { class: "rl-stat__source" }, t("mp_flood_note"))),
    divider(),
    h("section", { class: "rl-wmap__section" }, h("h3", { class: "rl-wmap__h" }, icon("triangle-alert"), t("mp_storm")), h("p", { class: "rl-stat__source" }, t("mp_storm_note")), warnBox),
    divider(),
    h("section", { class: "rl-wmap__section" }, h("h3", { class: "rl-wmap__h" }, icon("cloud-rain"), t("mp_rain")), rainStatus, h("p", { class: "rl-stat__source" }, t("mp_rain_note"))),
    h("p", { class: "rl-stat__source rl-wmap__credit" }, t("mp_credit")));

  // mount after the sheet has put this node in the page (openSheet appends it synchronously, right after this returns)
  queueMicrotask(() => mount(root, { mapEl, frameRow, frameInput, frameOut, rainBtn, floodBtn, stormBtn, floodStatus, rainStatus, warnBox, ctl }, stateId, lang));
  return root;
}

async function mount(root, els, stateId, lang) {
  const [rain, flood, warn] = await Promise.allSettled([loadRain(), loadFlood(), loadWarnings()]);
  if (!root.isConnected) return;
  const ok = (r) => (r.status === "fulfilled" ? r.value : null);
  const R = ok(rain), F = ok(flood), W = ok(warn);
  const nowMs = Date.now();

  // river gauges: the feed's own reading time decides live or historical; no reading is never an all-clear
  if (F) {
    const age = (nowMs - F.updatedMs) / 60000;
    els.floodStatus.replaceChildren(chip(age <= LIVE_MIN ? "live" : "historical"), " ",
      h("span", { class: "rl-stat__plain" }, t("mp_flood_checked", { time: clock(F.updatedMs, lang) })));
    if (!F.stations.length) els.floodStatus.append(h("p", { class: "rl-stat__source" }, t("mp_flood_none")));
  } else els.floodStatus.replaceChildren(unavailable("mp_flood"));

  // warnings: listed by state, each state's places in a bullet list, with a divider between warnings
  const rows = W ? warningRows(W, lang) : null;
  if (!W) els.warnBox.replaceChildren(unavailable("mp_storm"));
  else if (!rows.length) els.warnBox.replaceChildren(h("p", { class: "rl-stat__plain" }, t("mp_warn_none")));
  else {
    const list = [];
    rows.forEach((r, i) => {
      if (i) list.push(divider());
      list.push(h("div", { class: "rl-wmap__warnrow" },
        h("p", { class: "rl-wmap__warntitle" }, h("strong", {}, r.title)),
        h("p", { class: "rl-stat__plain" }, t("gl_warn_until", { until: clock(r.untilMs, lang) })),
        r.groups.length
          ? r.groups.map((g) => h("div", { class: "rl-wmap__state" }, h("p", {}, h("strong", {}, g.state)), h("ul", { class: "rl-wmap__places" }, g.places.map((p) => h("li", {}, p)))))
          : h("p", { class: "rl-stat__source" }, t("mp_warn_nostate"))));
    });
    els.warnBox.replaceChildren(...list);
  }

  // rain: the radar frames, latest observed frame first; the slider moves through them
  if (R) {
    const latest = R.frames[lastPast(R.frames)];
    els.rainStatus.replaceChildren(chip(latest.kind === "past" ? "live" : "historical"), " ",
      h("span", { class: "rl-stat__plain" }, t("mp_frame_past", { time: clock(latest.time * 1000, lang) })));
  } else els.rainStatus.replaceChildren(unavailable("mp_rain"));

  if (!root.isConnected) return;
  let L = null;
  try { L = await loadLeaflet(); } catch { L = null; }
  if (!root.isConnected) return;
  if (!L) { els.mapEl.replaceChildren(h("p", { class: "rl-stat__source" }, t("mp_map_fail"))); return; }
  drawMap(L, els, { stateId, lang, R, F, W: rows, pins: rows ? warningPins(rows) : [] });
}

function drawMap(L, els, { stateId, lang, R, F, W, pins }) {   // W: the warning rows (or null), pins: one per state
  if (liveMap) liveMap.remove();
  els.mapEl.replaceChildren();
  const map = L.map(els.mapEl, { attributionControl: true });
  liveMap = map;
  map.attributionControl.setPrefix(false);
  L.tileLayer(OSM_TILES, { maxZoom: 18, attribution: OSM_ATTR }).addTo(map);

  // the view: the chosen state's capital, or all of Malaysia
  const st = stateId ? stateById(stateId) : null;
  if (st) map.setView([st.lat, st.lon], 8); else map.fitBounds([[0.8, 99.5], [7.5, 119.5]]);
  setTimeout(() => { if (liveMap === map) map.invalidateSize(); }, 420);   // the sheet slides in first

  const active = { rain: !!R, flood: !!F, storm: !!W };
  const buttons = { rain: els.rainBtn, flood: els.floodBtn, storm: els.stormBtn };
  for (const k of Object.keys(buttons)) {
    const available = active[k];
    buttons[k].setAttribute("aria-pressed", String(available));
    buttons[k].disabled = !available;
  }

  // rain radar
  let rainLayer = null, frameIdx = R ? lastPast(R.frames) : 0;
  const showRain = (on) => {
    if (on && R && !rainLayer) rainLayer = L.tileLayer(rainTileUrl(R.host, R.frames[frameIdx].path),
      { opacity: 0.65, maxNativeZoom: 7, maxZoom: 10, attribution: RAIN_ATTR }).addTo(map);
    if (!on && rainLayer) { rainLayer.remove(); rainLayer = null; }
  };
  const setFrame = (i) => {
    if (!R) return;
    frameIdx = Math.min(Math.max(0, i), R.frames.length - 1);
    const f = R.frames[frameIdx];
    els.frameInput.max = String(R.frames.length - 1);
    els.frameInput.value = String(frameIdx);
    els.frameOut.textContent = t(f.kind === "past" ? "mp_frame_past" : "mp_frame_nowcast", { time: clock(f.time * 1000, lang) });
    els.frameRow.hidden = !(active.rain && els.rainBtn.getAttribute("aria-pressed") === "true");
    if (rainLayer) { rainLayer.remove(); rainLayer = null; showRain(true); }
  };
  if (R) setFrame(frameIdx);

  // river gauges and warning areas: one group each, so a toggle adds or removes the whole group
  const floodGroup = L.layerGroup(), stormGroup = L.layerGroup();
  if (F) for (const s of F.stations) {
    const m = L.circleMarker([s.lat, s.lon], { radius: 7, color: "#ffffff", weight: 2, fillColor: COLORS[s.status], fillOpacity: 0.92,
      className: "rl-wmap-dot rl-wmap-dot--" + s.status.toLowerCase() });
    m.bindPopup(floodPopup(s, lang), { maxWidth: 260 });
    m.on("mouseover", () => m.openPopup());
    floodGroup.addLayer(m);
  }
  if (pins) for (const p of pins) {
    const m = L.circleMarker([p.lat, p.lon], { radius: 9, color: "#ffffff", weight: 2, fillColor: COLORS.storm, fillOpacity: 0.92, className: "rl-wmap-dot rl-wmap-dot--storm" });
    m.bindPopup(stormPopup(p, lang), { maxWidth: 260 });
    m.on("mouseover", () => m.openPopup());
    stormGroup.addLayer(m);
  }

  const groups = { flood: floodGroup, storm: stormGroup };
  for (const k of ["flood", "storm"]) if (active[k] && buttons[k].getAttribute("aria-pressed") === "true") groups[k].addTo(map);
  if (active.rain) showRain(true);

  // toggles (wired here, after the map exists)
  const ctl = { toggle: null, frame: setFrame };
  ctl.toggle = (key, btn) => {
    const on = btn.getAttribute("aria-pressed") !== "true";
    btn.setAttribute("aria-pressed", String(on));
    if (key === "rain") { showRain(on); els.frameRow.hidden = !on || !R; }
    else if (on) groups[key].addTo(map); else groups[key].remove();
  };
  els.ctl.toggle = ctl.toggle;
  els.ctl.frame = ctl.frame;
  if (R) els.frameRow.hidden = false;

}

function lastPast(frames) {
  let idx = 0;
  frames.forEach((f, i) => { if (f.kind === "past") idx = i; });
  return idx;
}

function floodPopup(s, lang) {
  const parts = [h("p", {}, h("strong", {}, s.name)), h("p", { class: "rl-stat__plain" }, s.river + ", " + s.district + ", " + s.state)];
  parts.push(h("p", {}, h("span", { class: "rl-wmap__dot rl-wmap__dot--" + s.status.toLowerCase() }), " ", h("strong", {}, t("gl_lvl_" + s.status.toLowerCase()))));
  if (s.level != null && s.danger != null) parts.push(h("p", { class: "rl-stat__plain" }, t("mp_level", { level: s.level.toFixed(2), danger: s.danger.toFixed(2) })));
  if (s.readingMs) parts.push(h("p", { class: "rl-stat__source" }, t("mp_updated", { time: clock(s.readingMs, lang) })));
  return h("div", { class: "rl-wmap__pop" }, ...parts);
}

function stormPopup(p, lang) {
  return h("div", { class: "rl-wmap__pop" }, h("p", {}, h("strong", {}, p.name)),
    ...p.rows.map((r) => h("p", { class: "rl-stat__plain" }, r.title + " · " + t("gl_warn_until", { until: clock(r.untilMs, lang) }))));
}
