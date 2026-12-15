/* Pure rules behind the "Today" parts of Home: official warnings, river gauges, haze, grocery movers, long weekends,
 * and which cards go first. No network, no DOM, no clock of their own (the time is always passed in), so every rule can
 * be tested. Sentences are never built from free text here: a rule returns an i18n key and its values, and the screen
 * writes the words. A rule that lacks the data returns null, and the screen then says nothing rather than guess. */
import { parseDay } from "./format.js";
import { stateById } from "./areas.js";

const finite = (n) => typeof n === "number" && Number.isFinite(n);
const round1 = (n) => Math.round(n * 10) / 10;
const round2 = (n) => Math.round(n * 100) / 100;
const MIN = 60000;

/* ---------- Which words in a feed name a state ---------- */

const STATE_WORDS = {
  "wp-kuala-lumpur": ["kuala lumpur"],
  "wp-putrajaya": ["putrajaya"],
  "wp-labuan": ["labuan"],
  "pulau-pinang": ["pulau pinang", "penang"],
};
const wordsFor = (st) => STATE_WORDS[st.id] || [st.name.toLowerCase()];
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/* "Selangor" == "SELANGOR" == "W.P. Selangor"-style spellings: one comparable key per state name a feed might use. */
export function stateKey(name) {
  let s = String(name || "").toLowerCase().replace(/\./g, "").replace(/\bwilayah persekutuan\b/g, "wp").replace(/\s+/g, " ").trim();
  if (s === "penang") s = "pulau pinang";
  if (s === "kuala lumpur" || s === "wp kuala lumpur") return "wp-kuala-lumpur";
  if (s === "putrajaya" || s === "wp putrajaya") return "wp-putrajaya";
  if (s === "labuan" || s === "wp labuan") return "wp-labuan";
  return s.replace(/ /g, "-");
}

/* ---------- Official weather warnings (MetMalaysia, via data.gov.my) ---------- */

/* Marine, cyclone and "no advisory" notices are not about land: they are left out of the Heads-up. */
const NOT_LAND = /rough seas|marine|cyclone|tsunami|no advisory/i;

export function warningKind(w) {
  const s = (w.title_en + " " + w.heading_en).toLowerCase();
  if (/thunder|rain|flood|storm/.test(s)) return "rain";
  if (/wind/.test(s)) return "wind";
  if (/heat|hot weather/.test(s)) return "heat";
  return "other";
}

const myt = (s) => {
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})(?::(\d{2}))?$/.exec(String(s || ""));
  if (!m) return null;
  const t = Date.parse(`${m[1]}T${m[2]}:${m[3] || "00"}+08:00`);
  return Number.isFinite(t) ? t : null;
};

/* api.data.gov.my/weather/warning -> the warnings that are in force at `nowMs`, on land, and (with a state chosen)
 * whose own text names that state. The feed has no state field, only free text, so this is "mentions", not "covers". */
export function deriveWarnings(rows, stateId, nowMs) {
  if (!Array.isArray(rows)) return null;
  const st = stateById(stateId);
  const re = st ? new RegExp("\\b(" + wordsFor(st).map(escapeRe).join("|") + ")\\b", "i") : null;
  const seen = new Set(), items = [];
  for (const r of rows) {
    if (!r || typeof r !== "object" || !r.warning_issue) continue;
    const from = myt(r.valid_from), to = myt(r.valid_to);
    const w = {
      title_en: String(r.warning_issue.title_en || r.heading_en || ""), title_bm: String(r.warning_issue.title_bm || r.heading_bm || ""),
      heading_en: String(r.heading_en || ""), text_en: String(r.text_en || ""), text_bm: String(r.text_bm || ""),
    };
    if (from == null || to == null || nowMs < from || nowMs > to || !w.title_en || NOT_LAND.test(w.title_en + " " + w.heading_en)) continue;
    if (re && !re.test(w.text_en + " " + w.text_bm)) continue;
    const key = w.title_en + "|" + r.valid_to + "|" + w.text_en.slice(0, 80);
    if (seen.has(key)) continue;
    seen.add(key);
    items.push({ ...w, kind: warningKind(w), untilMs: to, until: String(r.valid_to) });
  }
  items.sort((a, b) => a.untilMs - b.untilMs);
  return { items, scope: st ? "state" : "national" };
}

/* ---------- Locations named in a warning's own text ----------
 * "over the states of Kelantan (Pasir Puteh, Bachok) • Sarawak: Kapit (Song), Sibu (Kanowit)" ->
 * [{ state: "Kelantan", places: ["Pasir Puteh", "Bachok"] }, { state: "Sarawak", places: ["Kapit (Song)", "Sibu (Kanowit)"] }].
 * Returns [] when the text names no places; the full text is still shown then. Bahasa Melayu text says "negeri". */

/* Split on commas and on "and" / "dan" outside brackets, so "Kapit (Song), Sibu (Kanowit)" keeps each place whole. */
function splitPlaces(s) {
  const out = [];
  let depth = 0, cur = "";
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (depth === 0 && c === ",") { out.push(cur); cur = ""; continue; }
    if (depth === 0) {
      const sep = /^ (?:and|dan) /i.exec(s.slice(i, i + 6));
      if (sep) { out.push(cur); cur = ""; i += sep[0].length - 1; continue; }
    }
    if (c === "(") depth++;
    else if (c === ")") depth = Math.max(0, depth - 1);
    cur += c;
  }
  out.push(cur);
  return out.map((x) => x.trim()).filter(Boolean);
}

/* Where the location list sits in a warning's text: from after "states of" (or "negeri") to the time ("until") or ";". */
function locationSpan(src) {
  const m = /\b(?:states?\s+of|negeri(?:-negeri)?)\s+/i.exec(src);
  if (!m) return null;
  const from = m.index + m[0].length;
  const rest = src.slice(from);
  const cut = rest.search(/;|\s(?:until|sehingga)\s/i);
  const part = (cut >= 0 ? rest.slice(0, cut) : rest).replace(/\.\s*$/, "");
  return { start: m.index, end: from + part.length, list: part.trim() };
}

export function parseLocations(text) {
  const span = locationSpan(String(text || ""));
  if (!span) return [];
  const groups = [];
  for (const seg of span.list.split(/\s*[•·]\s*/)) {
    const colon = seg.indexOf(":"), paren = seg.indexOf("(");
    let state, tail;
    if (colon >= 0 && (paren < 0 || colon < paren)) { state = seg.slice(0, colon); tail = seg.slice(colon + 1); }
    else if (paren > 0) { state = seg.slice(0, paren); tail = seg.slice(paren); }
    else { state = seg; tail = ""; }
    state = state.trim();
    let body = tail.trim();
    if (body.startsWith("(") && body.endsWith(")")) body = body.slice(1, -1);
    const places = splitPlaces(body);
    if (state && state.length <= 40 && !/\d/.test(state) && places.length) groups.push({ state, places });
  }
  return groups;
}

/* The same warning text with the location list taken out, so the list is not repeated below it:
 * "... expected over the states of Kelantan (...) until 12:00 PM" -> "... expected over the areas listed above until 12:00 PM". */
export function withoutLocations(text, area) {
  const src = String(text || "");
  const span = locationSpan(src);
  if (!span) return src;
  return src.slice(0, span.start) + area + src.slice(span.end);
}

/* ---------- River gauges (JPS, via /api/flood) ---------- */

const LEVEL_ORDER = { Danger: 0, Warning: 1, Alert: 2 };

/* The Worker's slim flood payload -> gauges at Alert, Warning or Danger in the state (counts and the worst two).
 * With no state chosen, only the states that have a gauge at Danger are listed. A gauge reading is not a flood forecast. */
export function deriveFlood(j, stateId) {
  if (!j || !Array.isArray(j.stations)) return null;
  const updatedMs = Date.parse(j.updated);
  if (!Number.isFinite(updatedMs)) return null;
  const st = stateById(stateId);
  const rows = j.stations.filter((s) => s && LEVEL_ORDER[s.status] !== undefined);
  if (st) {
    const mine = rows.filter((s) => stateKey(s.state) === st.id || stateKey(s.state) === stateKey(st.geo));
    const count = (lvl) => mine.filter((s) => s.status === lvl).length;
    const worst = mine.slice().sort((a, b) => LEVEL_ORDER[a.status] - LEVEL_ORDER[b.status] || (a.margin ?? 0) - (b.margin ?? 0))
      .slice(0, 2).map((s) => ({ status: s.status, river: String(s.river || ""), station: String(s.name || ""), district: String(s.district || "") }));
    return { scope: "state", stateId: st.id, danger: count("Danger"), warning: count("Warning"), alert: count("Alert"), worst, updatedMs };
  }
  // Gauges at Danger, grouped by state, then by district (the areas listed under each state on the card).
  const by = new Map();
  for (const s of rows) {
    if (s.status !== "Danger") continue;
    const state = String(s.state || ""), district = String(s.district || "");
    if (!by.has(state)) by.set(state, { state, count: 0, districts: new Map() });
    const e = by.get(state);
    e.count++;
    e.districts.set(district, (e.districts.get(district) || 0) + 1);
  }
  const dangerStates = [...by.values()].map((e) => ({
    state: e.state, count: e.count,
    districts: [...e.districts].map(([district, count]) => ({ district, count })).sort((a, b) => b.count - a.count || a.district.localeCompare(b.district)),
  })).sort((a, b) => b.count - a.count);
  return { scope: "national", dangerStates, updatedMs };
}

/* ---------- Air quality (Open-Meteo model, via /api/aqi) ---------- */

/* The cities the feed covers, by state. A state with no city here (Perlis, Labuan) has no reading at all. */
export const AQI_CITIES = {
  "Kuala Lumpur": "wp-kuala-lumpur", "Petaling Jaya": "selangor", "Shah Alam": "selangor", "Putrajaya": "wp-putrajaya",
  "Penang": "pulau-pinang", "Johor Bahru": "johor", "Ipoh": "perak", "Kuching": "sarawak", "Kota Kinabalu": "sabah",
  "Melaka": "melaka", "Kuantan": "pahang", "Seremban": "negeri-sembilan", "Alor Setar": "kedah", "Kota Bharu": "kelantan",
  "Kuala Terengganu": "terengganu", "Miri": "sarawak", "Bintulu": "sarawak", "Langkawi": "kedah",
};

/* US AQI bands. Only readings above 100 are shown on Home, as a heads-up. */
export function aqiLevel(aqi) {
  if (!finite(aqi) || aqi < 0) return null;
  if (aqi <= 50) return "good";
  if (aqi <= 100) return "moderate";
  if (aqi <= 150) return "sensitive";
  if (aqi <= 200) return "unhealthy";
  if (aqi <= 300) return "very";
  return "hazardous";
}

export function deriveAir(j, stateId) {
  if (!j || !Array.isArray(j.stations)) return null;
  const updatedMs = Date.parse(j.updated);
  if (!Number.isFinite(updatedMs)) return null;
  const rows = j.stations.filter((s) => s && typeof s.name === "string" && finite(s.aqi) && AQI_CITIES[s.name]);
  const st = stateById(stateId);
  if (st) {
    const mine = rows.filter((s) => AQI_CITIES[s.name] === st.id).sort((a, b) => b.aqi - a.aqi);
    if (!mine.length) return { scope: "state", stateId: st.id, city: null, aqi: null, level: null, cities: 0, updatedMs };
    const w = mine[0];
    return { scope: "state", stateId: st.id, city: w.name, aqi: w.aqi, level: aqiLevel(w.aqi), cities: mine.length, updatedMs };
  }
  const w = rows.slice().sort((a, b) => b.aqi - a.aqi)[0];
  return w ? { scope: "national", city: w.name, aqi: w.aqi, level: aqiLevel(w.aqi), cities: rows.length, updatedMs } : null;
}

/* Discover's environment card: the worst station of each state (AQI_CITIES places a station in its state), worst first.
 * Returns null when no station can be placed. Same feed and rules as deriveAir (Home). */
export function deriveAirStates(j) {
  if (!j || !Array.isArray(j.stations)) return null;
  const updatedMs = Date.parse(j.updated);
  if (!Number.isFinite(updatedMs)) return null;
  const worst = new Map();
  for (const s of j.stations) {
    if (!s || typeof s.name !== "string" || !finite(s.aqi)) continue;
    const id = AQI_CITIES[s.name];
    if (!id || !stateById(id)) continue;
    const cur = worst.get(id);
    if (!cur || s.aqi > cur.aqi) worst.set(id, { id, name: stateById(id).name, city: s.name, aqi: s.aqi, level: aqiLevel(s.aqi) });
  }
  if (!worst.size) return null;
  return { updatedMs, rows: [...worst.values()].sort((a, b) => b.aqi - a.aqi) };
}

/* Is a reading high enough to be a heads-up? (unhealthy for sensitive groups and worse) */
export const aqiAlert = (air) => !!air && air.level !== null && ["sensitive", "unhealthy", "very", "hazardous"].includes(air.level);

/* ---------- Weather: how to say the rain ---------- */

/* Today's rain chance and weather code -> which "so what" line, if any. Thresholds are fixed and printed in the tests. */
export function rainAdvice(w) {
  if (!w) return null;
  if (finite(w.code) && w.code >= 95) return { key: "gl_wx_storm", level: "high" };
  if (finite(w.rainChance) && w.rainChance >= 60) return { key: "gl_wx_rain_high", level: "high" };
  if (finite(w.rainChance) && w.rainChance >= 30) return { key: "gl_wx_rain_some", level: "some" };
  return null;
}

/* ---------- Groceries: what moved most between the last two complete months ---------- */

const titleCase = (s) => String(s).toLowerCase().replace(/(^|[\s(/-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase());
export const itemName = (it) => titleCase(it.n) + (it.u && !it.n.toLowerCase().includes(it.u.toLowerCase()) ? " (" + it.u + ")" : "");

/* g: deriveGroceries() output. The month still being collected is never used, so a half month cannot look like a price move.
 * Items with the same name and unit are listed once (the larger move). Only moves of `minPct` percent or more count. */
export function groceryMovers(g, { minPct = 5, top = 3 } = {}) {
  if (!g || !Array.isArray(g.months)) return null;
  const full = g.months.map((m, i) => i).filter((i) => g.months[i] !== g.partial);
  if (full.length < 2) return null;
  const a = full[full.length - 2], z = full[full.length - 1];
  const byName = new Map();
  let compared = 0;
  for (const it of g.items) {
    const pa = it.p[a], pz = it.p[z];
    if (!finite(pa) || !finite(pz) || pa <= 0) continue;
    compared++;
    const pct = round1((pz / pa - 1) * 100);
    if (Math.abs(pct) < minPct) continue;
    const name = itemName(it), prev = byName.get(name);
    if (!prev || Math.abs(pct) > Math.abs(prev.pct)) byName.set(name, { name, pct, from: round2(pa), to: round2(pz), group: it.k || "", item: it.n });
  }
  const all = [...byName.values()];
  return {
    fromMonth: g.months[a], toMonth: g.months[z], compared,
    risers: all.filter((x) => x.pct > 0).sort((x, y) => y.pct - x.pct).slice(0, top),
    fallers: all.filter((x) => x.pct < 0).sort((x, y) => x.pct - y.pct).slice(0, 2),
  };
}

/* What RM 100 of the basket in the first month costs in the last complete month (from a basketChange() percentage). */
export const rm100 = (pct) => (finite(pct) ? round2(100 * (1 + pct / 100)) : null);

/* ---------- Holidays: does it make a long weekend? ---------- */

/* Kedah, Kelantan and Terengganu are not judged: their rest days may differ and we do not guess. For everyone else the
 * rest days are Saturday and Sunday, so a holiday on a Friday or a Monday gives three days off in a row. No state chosen
 * means "most states". Returns null when it is not a long weekend (or we cannot say). */
const OTHER_WEEKEND = new Set(["kedah", "kelantan", "terengganu"]);
export function longWeekend(dateIso, stateId) {
  const t = parseDay(dateIso);
  if (t == null || OTHER_WEEKEND.has(stateId)) return null;
  const dow = new Date(t).getUTCDay();          // 0 Sunday .. 6 Saturday
  if (dow === 5) return { scope: stateId ? "state" : "most", start: dateIso.slice(0, 10), end: new Date(t + 2 * 86400000).toISOString().slice(0, 10) };
  if (dow === 1) return { scope: stateId ? "state" : "most", start: new Date(t - 2 * 86400000).toISOString().slice(0, 10), end: dateIso.slice(0, 10) };
  return null;
}

/* ---------- Which cards go first on Home ---------- */

/* Petrol is the hero and stays first, the quick tools stay last. The cards between are ordered by a fixed score: what is
 * happening today (rain, a big grocery move, a holiday this week) lifts a card; otherwise a steady base order applies. */
export function homeScores({ weather = null, movers = null, holidayDays = null, hasArea = false } = {}) {
  const rain = rainAdvice(weather);
  const bigMove = movers && movers.risers && movers.risers[0] && movers.risers[0].pct >= 10;
  return {
    weather: !hasArea ? 20 : rain && rain.level === "high" ? 80 : rain ? 50 : 35,   // without a state the weather card is only an invitation to choose one
    groceries: bigMove ? 70 : 40,
    area: hasArea ? 55 : 0,
    brief: holidayDays != null && holidayDays <= 7 ? 60 : 30,
  };
}

/* ids: the card ids in their usual order; returns them with `first` pinned to the top, `last` pinned to the bottom, and
 * the rest by score (highest first; equal scores keep their usual order). */
export function orderByScore(ids, scores, { first = ["fuel"], last = ["tools"] } = {}) {
  const middle = ids.filter((i) => !first.includes(i) && !last.includes(i));
  const ranked = middle.map((id, n) => ({ id, n, s: scores[id] ?? 0 })).sort((a, b) => b.s - a.s || a.n - b.n).map((x) => x.id);
  return [...ids.filter((i) => first.includes(i)), ...ranked, ...ids.filter((i) => last.includes(i))];
}

/* Minutes since a time in ms, never negative. */
export const ageMinutes = (thenMs, nowMs) => Math.max(0, Math.round((nowMs - thenMs) / MIN));
