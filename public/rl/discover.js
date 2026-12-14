/* Discover: pure functions that turn collector JSON into the figures the Discover screen shows, and the written rules
 * behind each "Explain this" box. No network, no DOM, no clock: easy to test, and nothing here can invent a number.
 *
 * Every derive*() returns null when the data cannot support a figure (the data layer then says "unavailable").
 * Percent changes are always computed from the dates the data actually carries (the same month a year earlier is found
 * by its date, never by counting rows back), so a gap in a series can not silently turn "a year ago" into another span.
 *
 * Explain rules return { means, why, compare } where each part is { key, params } (an i18n key and its values) and
 * `compare` is a list. They only restate what the dataset holds. `f` is a formatter ({ n(x, digits), month(iso),
 * people(thousands) }) supplied by the screen so numbers are written for the reader's language. */
import { STATES } from "./areas.js";

const finite = (n) => typeof n === "number" && Number.isFinite(n);
const round = (n, d = 1) => { const k = 10 ** d; return Math.round(n * k) / k; };
const pct = (now, before) => (finite(now) && finite(before) && before > 0 ? round((now / before - 1) * 100, 1) : null);
const isoDate = (s) => (/^\d{4}-\d{2}-\d{2}/.test(String(s || "")) ? String(s).slice(0, 10) : null);
/* "2026-03-01" -> "2025-03-01" */
export const yearBefore = (iso) => (isoDate(iso) ? `${Number(iso.slice(0, 4)) - 1}${iso.slice(4, 10)}` : null);
const sign = (x) => (x > 0 ? "up" : x < 0 ? "down" : "same");
/* Percentages are shown to one decimal, so a move that rounds to 0.0 is "about the same". */
const dir = (x) => (x == null ? null : Math.abs(x) < 0.05 ? "same" : sign(x));

/* ---------------------------------------------------------------- Population (national) */

/* slow.json population.trend: [["1970-01-01", thousands], ...] */
export function derivePopulation(slow) {
  const rows = slow && slow.population && Array.isArray(slow.population.trend) ? slow.population.trend : [];
  const pts = rows.filter((r) => Array.isArray(r) && isoDate(r[0]) && finite(r[1]) && r[1] > 0).map((r) => [isoDate(r[0]), r[1]]);
  if (!pts.length) return null;
  const byDate = new Map(pts);
  const [date, thousands] = pts[pts.length - 1];
  const prevDate = yearBefore(date), tenDate = `${Number(date.slice(0, 4)) - 10}${date.slice(4)}`;
  return {
    date, year: Number(date.slice(0, 4)), thousands,
    prevYear: Number(date.slice(0, 4)) - 1,
    yearChangePct: pct(thousands, byDate.get(prevDate)),
    tenYearPct: pct(thousands, byDate.get(tenDate)),
    tenYear: Number(date.slice(0, 4)) - 10,
    series: pts.map(([d, v]) => [Number(d.slice(0, 4)), v]),
  };
}

/* ---------------------------------------------------------------- States and districts */

const bandStart = (b) => (b === "85+" ? 85 : Number(String(b).split("-")[0]));

/* geo.json state block -> one row per state or territory. Population is in thousands.
 * Territories that have no early history keep null where the data has none. */
export function deriveStates(geo) {
  const st = geo && geo.state;
  if (!st || !Array.isArray(st.years) || !st.trend || !finite(st.latest)) return null;
  const idx = st.years.indexOf(st.latest);
  if (idx < 0) return null;
  const at = (arr, year) => { const i = st.years.indexOf(year); return i >= 0 && finite(arr[i]) ? arr[i] : null; };
  const rows = [], trend = {};
  for (const s of STATES) {
    const arr = st.trend[s.geo];
    if (!Array.isArray(arr)) continue;
    const pop = at(arr, st.latest);
    if (pop == null) continue;
    const bands = st.age && st.age[s.geo];
    let under15 = null, over65 = null;
    if (bands) {
      const keys = Object.keys(bands).filter((k) => finite(bands[k]));
      const total = keys.reduce((a, k) => a + bands[k], 0);
      if (total > 0) {
        under15 = round(keys.filter((k) => bandStart(k) < 15).reduce((a, k) => a + bands[k], 0) / total * 100, 1);
        over65 = round(keys.filter((k) => bandStart(k) >= 65).reduce((a, k) => a + bands[k], 0) / total * 100, 1);
      }
    }
    rows.push({
      id: s.id, name: s.name, pop,
      yearChangePct: pct(pop, at(arr, st.latest - 1)),
      fiveYearPct: pct(pop, at(arr, st.latest - 5)),
      under15, over65,
    });
    trend[s.id] = st.years.map((y, i) => [y, finite(arr[i]) ? arr[i] : null]).filter((p) => p[1] != null);
  }
  if (!rows.length) return null;
  const total = rows.reduce((a, r) => a + r.pop, 0);
  rows.forEach((r) => { r.sharePct = round(r.pop / total * 100, 1); });
  return { year: st.latest, rows, trend, fiveYear: st.latest - 5, prevYear: st.latest - 1 };
}

/* geo.json district block -> the districts of one state, biggest first. Empty for federal territories, as in Settings. */
export function deriveDistrictRows(geo, stateId) {
  const st = STATES.find((s) => s.id === stateId);
  const d = geo && geo.district;
  if (!st || !d || !Array.isArray(d.list) || !finite(d.year)) return null;
  // A federal territory is one place in this data (its "district" is itself), so it has no districts to list.
  const rows = st.territory ? [] : d.list.filter((x) => x && x.s === st.geo && typeof x.n === "string" && finite(x.p) && x.p > 0).map((x) => ({
    name: x.n, pop: x.p,
    yearChangePct: finite(x.g) ? x.g : null,
    under15: x.age && finite(x.age.young) ? x.age.young : null,
    over65: x.age && finite(x.age.old) ? x.age.old : null,
  })).sort((a, b) => b.pop - a.pop);
  return { year: d.year, stateId, rows };
}

/* ---------------------------------------------------------------- GDP (real, quarterly) */

export const quarterOf = (iso) => ({ year: Number(iso.slice(0, 4)), q: Math.floor((Number(iso.slice(5, 7)) - 1) / 3) + 1 });

/* series.json economy.gdp: [["2026-01-01", RM million at constant prices], ...] dated on the quarter's first day. */
export function deriveGdp(series) {
  const rows = series && series.economy && Array.isArray(series.economy.gdp) ? series.economy.gdp : [];
  const pts = rows.filter((r) => Array.isArray(r) && isoDate(r[0]) && finite(r[1]) && r[1] > 0)
    .map((r) => [isoDate(r[0]), r[1]]).sort((a, b) => (a[0] < b[0] ? -1 : 1));
  if (!pts.length) return null;
  const byDate = new Map(pts);
  const growth = pts.map(([d, v]) => [d, pct(v, byDate.get(yearBefore(d)))]).filter((p) => p[1] != null);
  const [date, level] = pts[pts.length - 1];
  const last = growth.find((g) => g[0] === date);
  // The quarter before the latest one (three months earlier), for "faster or slower than last quarter".
  const prevQ = growth.length >= 2 && last ? growth[growth.length - 2] : null;
  const prevQuarterDate = prevQ && last && growth[growth.length - 1][0] === date ? prevQ[0] : null;
  return {
    date, ...quarterOf(date), level,
    yoyPct: last ? last[1] : null,
    prevQuarter: prevQuarterDate ? { ...quarterOf(prevQuarterDate), yoyPct: prevQ[1] } : null,
    growth: growth.slice(-12),                    // [date, % vs the same quarter a year earlier], for the chart
  };
}

/* ---------------------------------------------------------------- Jobs (labour force) */

/* series.json economy.lfs: [["2026-05-01", unemployment %, participation %, employed in thousands], ...] */
export function deriveLabour(series) {
  const rows = series && series.economy && Array.isArray(series.economy.lfs) ? series.economy.lfs : [];
  const pts = rows.filter((r) => Array.isArray(r) && isoDate(r[0]) && finite(r[1]) && finite(r[2]) && finite(r[3]))
    .map((r) => ({ date: isoDate(r[0]), u: r[1], p: r[2], e: r[3] })).sort((a, b) => (a.date < b.date ? -1 : 1));
  if (!pts.length) return null;
  const by = new Map(pts.map((p) => [p.date, p]));
  const cur = pts[pts.length - 1], ago = by.get(yearBefore(cur.date)) || null;
  const peak = pts.reduce((m, p) => (p.u > m.u ? p : m), pts[0]);
  return {
    month: cur.date, unemployment: cur.u, participation: cur.p, employed: cur.e,
    unemploymentYearAgo: ago ? ago.u : null,
    employedChangePct: ago ? pct(cur.e, ago.e) : null,
    peak: { rate: peak.u, month: peak.date },
    since: pts[0].date,
    series: pts.slice(-36).map((p) => [p.date, p.u]),
  };
}

/* ---------------------------------------------------------------- Tourism arrivals */

/* tourism.json: monthly visitor arrivals with the publisher's own growth figures. */
export function deriveTourism(t) {
  const tot = t && t.totals, as = t && t.asOf;
  if (!tot || !as || !finite(tot.cur) || tot.cur <= 0 || !finite(as.year) || !finite(as.month) || as.month < 1 || as.month > 12) return null;
  const month = `${as.year}-${String(as.month).padStart(2, "0")}-01`;
  const top = (Array.isArray(t.visitor) ? t.visitor : []).filter((v) => v && typeof v.country === "string" && finite(v.cur) && v.cur > 0)
    .sort((a, b) => b.cur - a.cur).slice(0, 5).map((v) => ({ country: v.country, arrivals: v.cur, sharePct: round(v.cur / tot.cur * 100, 1) }));
  return {
    month, arrivals: tot.cur,
    yoyPct: finite(tot.g_yoy) ? tot.g_yoy : null,
    vs2019Pct: finite(tot.g_2019) ? tot.g_2019 : null,
    ytd: finite(tot.ytd26) ? tot.ytd26 : null,
    ytdYoyPct: finite(tot.gy_yoy) ? tot.gy_yoy : null,
    top,
  };
}

/* ---------------------------------------------------------------- Transport: new vehicle registrations */

/* series.json mobility: monthly new registrations (all vehicle types), and how many were electric. */
export function deriveVehicles(series) {
  const m = series && series.mobility;
  if (!m || !Array.isArray(m.months) || !Array.isArray(m.total)) return null;
  const ev = m.byFuel && Array.isArray(m.byFuel.electric) ? m.byFuel.electric : [];
  const hy = m.byFuel && Array.isArray(m.byFuel.hybrid) ? m.byFuel.hybrid : [];
  const rows = [];
  m.months.forEach((d, i) => { if (isoDate(d) && finite(m.total[i]) && m.total[i] > 0) rows.push({ date: isoDate(d), total: m.total[i], ev: finite(ev[i]) ? ev[i] : null, hybrid: finite(hy[i]) ? hy[i] : null }); });
  if (!rows.length) return null;
  const by = new Map(rows.map((r) => [r.date, r]));
  const cur = rows[rows.length - 1], ago = by.get(yearBefore(cur.date)) || null;
  const share = (r) => (r && r.ev != null ? round(r.ev / r.total * 100, 1) : null);
  return {
    month: cur.date, total: cur.total,
    totalChangePct: ago ? pct(cur.total, ago.total) : null,
    evShare: share(cur), evShareYearAgo: share(ago),
    hybridShare: cur.hybrid != null ? round(cur.hybrid / cur.total * 100, 1) : null,
    series: rows.slice(-36).map((r) => [r.date, share(r)]).filter((p) => p[1] != null),
  };
}

/* ---------------------------------------------------------------- Explain this: written rules */

const part = (key, params) => ({ key, params: params || {} });

export function explainPopulation(v, f) {
  const out = { means: part("dc_pop_means", { year: v.year }), why: part("dc_pop_why"), compare: [] };
  if (v.yearChangePct != null) {
    const d = dir(v.yearChangePct);
    out.compare.push(part("dc_pop_cmp_year_" + d, { pct: f.n(Math.abs(v.yearChangePct), 1), year: v.prevYear }));
  }
  if (v.tenYearPct != null) out.compare.push(part("dc_pop_cmp_ten_" + (v.tenYearPct < 0 ? "down" : "up"), { pct: f.n(Math.abs(v.tenYearPct), 1), year: v.tenYear }));
  return out;
}

export function explainGdp(v, f) {
  const out = { means: part("dc_gdp_means"), why: part("dc_gdp_why"), compare: [] };
  if (v.yoyPct != null) out.compare.push(part("dc_gdp_cmp_year_" + dir(v.yoyPct), { pct: f.n(Math.abs(v.yoyPct), 1) }));
  if (v.yoyPct != null && v.prevQuarter && v.prevQuarter.yoyPct != null) {
    const diff = round(v.yoyPct - v.prevQuarter.yoyPct, 1);
    out.compare.push(part("dc_gdp_cmp_prev_" + (diff > 0 ? "faster" : diff < 0 ? "slower" : "same"), { q: v.prevQuarter.q, year: v.prevQuarter.year, pct: f.n(v.prevQuarter.yoyPct, 1) }));
  }
  return out;
}

export function explainLabour(v, f) {
  const out = { means: part("dc_jobs_means"), why: part("dc_jobs_why"), compare: [] };
  if (v.unemploymentYearAgo != null) {
    const diff = round(v.unemployment - v.unemploymentYearAgo, 1);
    out.compare.push(part("dc_jobs_cmp_year_" + (diff > 0 ? "up" : diff < 0 ? "down" : "same"), { rate: f.n(v.unemploymentYearAgo, 1) }));
  }
  out.compare.push(v.unemployment >= v.peak.rate
    ? part("dc_jobs_cmp_peak_now", { month: f.month(v.since) })
    : part("dc_jobs_cmp_peak", { rate: f.n(v.peak.rate, 1), month: f.month(v.peak.month), since: f.month(v.since) }));
  if (v.employedChangePct != null) out.compare.push(part("dc_jobs_cmp_employed_" + dir(v.employedChangePct), { pct: f.n(Math.abs(v.employedChangePct), 1) }));
  return out;
}

export function explainTourism(v, f) {
  const out = { means: part("dc_tour_means"), why: part("dc_tour_why"), compare: [] };
  if (v.yoyPct != null) out.compare.push(part("dc_tour_cmp_year_" + dir(v.yoyPct), { pct: f.n(Math.abs(v.yoyPct), 1) }));
  if (v.vs2019Pct != null) out.compare.push(part("dc_tour_cmp_2019_" + dir(v.vs2019Pct), { pct: f.n(Math.abs(v.vs2019Pct), 1) }));
  if (v.top.length) out.compare.push(part("dc_tour_cmp_top", { country: v.top[0].country, pct: f.n(v.top[0].sharePct, 0) }));
  return out;
}

export function explainVehicles(v, f) {
  const out = { means: part("dc_veh_means"), why: part("dc_veh_why"), compare: [] };
  if (v.totalChangePct != null) out.compare.push(part("dc_veh_cmp_total_" + dir(v.totalChangePct), { pct: f.n(Math.abs(v.totalChangePct), 1) }));
  if (v.evShare != null && v.evShareYearAgo != null) out.compare.push(part("dc_veh_cmp_ev_" + dir(round(v.evShare - v.evShareYearAgo, 1)), { share: f.n(v.evShareYearAgo, 1) }));
  return out;
}

/* Air quality by state (glance.js deriveAirStates): rows are worst first. It is a model estimate, not a monitoring-station figure. */
export function explainAir(v, f) {
  const out = { means: part("dc_air_means"), why: part("dc_air_why"), compare: [] };
  if (!v.rows.length) return out;
  const worst = v.rows[0], best = v.rows[v.rows.length - 1];
  out.compare.push(part("dc_air_cmp_worst", { state: worst.name, aqi: f.n(worst.aqi, 0) }));
  if (v.rows.length > 1 && best.id !== worst.id) out.compare.push(part("dc_air_cmp_best", { state: best.name, aqi: f.n(best.aqi, 0) }));
  return out;
}

/* States the person picked, compared with each other. One state is placed among all of them. */
export function explainStates(data, ids, f) {
  const out = { means: part("dc_states_means", { year: data.year }), why: part("dc_states_why"), compare: [] };
  const rows = ids.map((id) => data.rows.find((r) => r.id === id)).filter(Boolean);
  if (!rows.length) return out;
  const rank = (key, r, list) => 1 + list.filter((x) => x[key] != null && x[key] > r[key]).length;
  const all = data.rows;
  if (rows.length === 1) {
    const r = rows[0];
    out.compare.push(part("dc_states_cmp_rank", { state: r.name, n: rank("pop", r, all), of: all.length }));
    if (r.yearChangePct != null) out.compare.push(part("dc_states_cmp_growth_rank", { state: r.name, n: rank("yearChangePct", r, all), of: all.filter((x) => x.yearChangePct != null).length }));
    return out;
  }
  const best = (key, hi) => rows.filter((r) => r[key] != null).sort((a, b) => (hi ? b[key] - a[key] : a[key] - b[key]))[0];
  const big = best("pop", true), small = best("pop", false);
  if (big && small && big.id !== small.id) out.compare.push(part("dc_states_cmp_size", { big: big.name, small: small.name, times: f.n(big.pop / small.pop, 1) }));
  const fast = best("yearChangePct", true);
  if (fast && rows.filter((r) => r.yearChangePct != null).length > 1) out.compare.push(part("dc_states_cmp_fast", { state: fast.name, pct: f.n(fast.yearChangePct, 1) }));
  const old = best("over65", true);
  if (old && rows.filter((r) => r.over65 != null).length > 1) out.compare.push(part("dc_states_cmp_old", { state: old.name, pct: f.n(old.over65, 1) }));
  return out;
}

/* Topic ids the address can ask for (#/discover?topic=gdp), and the words the Ask box sends. */
export const TOPICS = ["population", "states", "districts", "gdp", "jobs", "tourism", "transport"];
export const TOPIC_ALIASES = { economy: "gdp", unemployment: "jobs", labour: "jobs", vehicles: "transport", visitors: "tourism", compare: "states" };
export function topicFrom(raw) {
  const k = String(raw || "").toLowerCase();
  return TOPICS.includes(k) ? k : TOPIC_ALIASES[k] || null;
}

/* ?states=selangor,johor -> valid unique state ids, at most 4. */
export const MAX_COMPARE = 4;
export function parseStates(raw) {
  const ids = [];
  for (const id of String(raw || "").split(",")) if (STATES.some((s) => s.id === id) && !ids.includes(id)) ids.push(id);
  return ids.slice(0, MAX_COMPARE);
}

/* Districts of one state, biggest first (see deriveDistrictRows). */
export function explainDistricts(data, f) {
  const out = { means: part("dc_dist_means", { year: data.year }), why: part("dc_dist_why"), compare: [] };
  const rows = data.rows;
  if (!rows.length) return out;
  const total = rows.reduce((a, r) => a + r.pop, 0);
  out.compare.push(part("dc_dist_cmp_big", { name: rows[0].name, pct: f.n(rows[0].pop / total * 100, 0) }));
  const grow = rows.filter((r) => r.yearChangePct != null).sort((a, b) => b.yearChangePct - a.yearChangePct);
  if (grow.length > 1) out.compare.push(part("dc_dist_cmp_fast", { name: grow[0].name, pct: f.n(grow[0].yearChangePct, 1) }));
  return out;
}

/* Share a link: the phone's own share sheet when there is one, else copy the link, else ask the person to copy it.
 * Returns "shared" | "copied" | "cancelled" | "manual". Never throws. */
export async function shareOrCopy(nav, { title, text, url }) {
  if (nav && typeof nav.share === "function") {
    try { await nav.share({ title, text, url }); return "shared"; }
    catch (e) { if (e && e.name === "AbortError") return "cancelled"; /* any other failure: try copying */ }
  }
  if (nav && nav.clipboard && typeof nav.clipboard.writeText === "function") {
    try { await nav.clipboard.writeText(url); return "copied"; } catch { /* blocked: fall through */ }
  }
  return "manual";
}
