/* Pure derivations for the price and household figures (Home, Discover, Grocery and Calculations): they turn collector JSON into the few figures the screen shows, and pick the
 * rule-based comparison sentences ("how does this compare?"). No network, no DOM, no clock of their own, so they are
 * easy to test. A comparison is returned as { key, params } (an i18n key and its values); a sentence is never built
 * from free text, so nothing can be claimed that the rules do not allow. */
import { parseDay } from "./format.js";
import { deriveFuel } from "./derive.js";

const finite = (n) => typeof n === "number" && Number.isFinite(n);
const round1 = (n) => Math.round(n * 10) / 10;
const round2 = (n) => Math.round(n * 100) / 100;
const DAY = 86400000;
const isDay = (s) => /^\d{4}-\d{2}-\d{2}/.test(String(s || ""));
const ym = (d) => String(d).slice(0, 7);

export function addDays(iso, n) {
  const t = parseDay(iso);
  return t == null ? null : new Date(t + n * DAY).toISOString().slice(0, 10);
}

/* ---------- Fuel ---------- */

/* slow.json -> fuel summary (as on Home) plus the last weekly market prices and the price about a year earlier.
 * The weekly history only has the market RON95 price: the BUDI95 price exists only for the latest two rows. */
export function deriveFuelDetail(slow, limit = 8) {
  const base = deriveFuel(slow);
  if (!base) return null;
  const f = slow.fuel, byDate = new Map();
  for (const r of Array.isArray(f.rows) ? f.rows : []) if (Array.isArray(r) && isDay(r[0]) && finite(r[1])) byDate.set(String(r[0]).slice(0, 10), r[1]);
  byDate.set(base.date, base.ron95);
  if (base.prevDate && f.prev && finite(f.prev.ron95)) byDate.set(base.prevDate, f.prev.ron95);
  const rows = [...byDate].map(([date, ron95]) => ({ date, ron95 })).filter((r) => r.date <= base.date).sort((a, b) => (a.date < b.date ? -1 : 1));
  const recent = rows.slice(-limit).reverse().map((r, i, arr) => ({ ...r, change: arr[i + 1] ? round2(r.ron95 - arr[i + 1].ron95) : null }));
  // the weekly row closest to one year earlier, accepted only if it is within a week of that date
  const target = addDays(base.date, -364);
  let yearAgo = null, best = 8;
  for (const r of rows) {
    const gap = Math.abs((parseDay(r.date) - parseDay(target)) / DAY);
    if (gap < best) { best = gap; yearAgo = r; }
  }
  // the last 52 weeks, oldest first, for the Historical price chart on Home
  const history = rows.slice(-52).map((r) => ({ date: r.date, ron95: r.ron95 }));
  return { ...base, recent, history, yearAgo: yearAgo && yearAgo.date !== base.date ? yearAgo : null };
}

/* How the petrol prices compare, from fixed rules. */
export function compareFuel(v, tankLitres = 50) {
  const out = [];
  if (v.change != null && v.prevDate) {
    const amount = Math.abs(v.change);
    out.push(v.change === 0 ? { key: "lv_fuel_cmp_week_same", params: { date: v.prevDate } }
      : { key: v.change < 0 ? "lv_fuel_cmp_week_down" : "lv_fuel_cmp_week_up", params: { amount, date: v.prevDate } });
    if (v.change !== 0) out.push({ key: v.change < 0 ? "lv_fuel_cmp_tank_down" : "lv_fuel_cmp_tank_up", params: { litres: tankLitres, amount: round2(amount * tankLitres) } });
  }
  if (v.yearAgo) {
    const pct = round1((v.ron95 / v.yearAgo.ron95 - 1) * 100);
    out.push(Math.abs(pct) < 0.5 ? { key: "lv_fuel_cmp_year_same", params: { date: v.yearAgo.date, price: v.yearAgo.ron95 } }
      : { key: pct > 0 ? "lv_fuel_cmp_year_up" : "lv_fuel_cmp_year_down", params: { pct: Math.abs(pct), date: v.yearAgo.date, price: v.yearAgo.ron95 } });
  }
  if (v.budi95 != null) out.push({ key: "lv_fuel_cmp_gap", params: { amount: round2(Math.abs(v.ron95 - v.budi95)) } });
  return out;
}

/* ---------- Inflation (CPI) ---------- */

/* Year-on-year change of the newest point in a [date, index] list: the earlier month is found by date, not position. */
export function yoyOfPoints(pts) {
  const ok = (Array.isArray(pts) ? pts : []).filter((p) => Array.isArray(p) && finite(p[1]) && typeof p[0] === "string" && isDay(p[0]));
  if (!ok.length) return null;
  const [d, v] = ok[ok.length - 1];
  const m = /^(\d{4})-(\d{2})/.exec(d);
  const before = ok.find((p) => p[0].slice(0, 7) === `${Number(m[1]) - 1}-${m[2]}`);
  if (!before || before[1] <= 0) return null;
  return { month: d.slice(0, 10), pct: round1((v / before[1] - 1) * 100), index: v };
}

/* series.json -> headline CPI: this month's index and year-on-year rate, a month -> index map for the last 15 years
 * (used by the pay calculator), calendar-year averages, and the average yearly rate over the last 10 years. */
export function deriveCpiDetail(series) {
  const list = series && series.economy && series.economy.cpi;
  const head = Array.isArray(list) ? list.find((c) => c && c.name === "headline") : null;
  const pts = (head && Array.isArray(head.pts) ? head.pts : []).filter((p) => Array.isArray(p) && finite(p[1]) && p[1] > 0 && typeof p[0] === "string" && isDay(p[0]))
    .sort((a, b) => (a[0] < b[0] ? -1 : 1));
  const y = yoyOfPoints(pts);
  if (!y) return null;
  const index = {};
  for (const p of pts.slice(-181)) index[ym(p[0])] = p[1];
  const months = Object.keys(index).sort();
  // calendar-year averages, only for years with all twelve months
  const byYear = {};
  for (const p of pts) (byYear[p[0].slice(0, 4)] = byYear[p[0].slice(0, 4)] || []).push(p[1]);
  const annual = {};
  for (const [yr, v] of Object.entries(byYear)) if (v.length === 12 && Number(yr) >= Number(y.month.slice(0, 4)) - 15) annual[yr] = v.reduce((a, b) => a + b, 0) / 12;
  // average of the yearly rate over the last 120 months (needs at least 60 usable months)
  const rates = [];
  for (const m of months.slice(-120)) {
    const prev = `${Number(m.slice(0, 4)) - 1}${m.slice(4)}`;
    if (index[prev]) rates.push(index[m] / index[prev] - 1);
  }
  const avg10 = rates.length >= 60 ? round1((rates.reduce((a, b) => a + b, 0) / rates.length) * 100) : null;
  return { month: y.month, pct: y.pct, index: y.index, idx: index, months, annual, avg10 };
}

/* series.json -> year-on-year change of one state's overall CPI index (a rate over time; it says nothing about the cost level). */
export function deriveStateCpi(series, geoName) {
  const rows = series && series.economy && series.economy.states;
  const row = Array.isArray(rows) ? rows.find((s) => s && s.name === geoName) : null;
  const y = row ? yoyOfPoints(row.pts) : null;
  return y ? { month: y.month, pct: y.pct } : null;
}

export function compareCpi(v, state) {
  const out = [];
  out.push({ key: "lv_cpi_cmp_basket", params: { amount: round2(100 + v.pct) } });
  if (v.avg10 != null) {
    const diff = round1(v.pct - v.avg10);
    out.push({ key: Math.abs(diff) < 0.3 ? "lv_cpi_cmp_avg_near" : diff > 0 ? "lv_cpi_cmp_avg_above" : "lv_cpi_cmp_avg_below", params: { avg: v.avg10, pct: v.pct } });
  }
  if (state) {
    const diff = round1(state.pct - v.pct);
    out.push({ key: Math.abs(diff) < 0.3 ? "lv_cpi_cmp_state_near" : diff > 0 ? "lv_cpi_cmp_state_above" : "lv_cpi_cmp_state_below", params: { state: state.name, pct: state.pct } });
  }
  return out;
}

/* ---------- Household income ---------- */

/* slow.json -> national household income (monthly, RM): mean and median of the newest survey year and the one before. */
export function deriveIncome(slow) {
  const rows = slow && slow.fuel && slow.fuel.hh;
  if (!Array.isArray(rows)) return null;
  const ok = rows.filter((r) => Array.isArray(r) && isDay(r[0]) && finite(r[1]) && finite(r[2]) && r[1] > 0 && r[2] > 0).sort((a, b) => (a[0] < b[0] ? -1 : 1));
  if (!ok.length) return null;
  const [date, mean, median] = ok[ok.length - 1];
  const prev = ok.length > 1 ? ok[ok.length - 2] : null;
  return {
    date: date.slice(0, 10), mean, median,
    prevDate: prev ? prev[0].slice(0, 10) : null, prevMean: prev ? prev[1] : null, prevMedian: prev ? prev[2] : null,
    medianChange: prev ? round1((median / prev[2] - 1) * 100) : null,
    meanChange: prev ? round1((mean / prev[1] - 1) * 100) : null,
    gapPct: round1((mean / median - 1) * 100),
  };
}

/* geo.json -> median household income of one district. The data holds the survey wave but not its year. */
export function deriveDistrictIncome(geo, geoStateName, district) {
  const list = geo && geo.district && Array.isArray(geo.district.list) ? geo.district.list : [];
  const d = list.find((x) => x && x.s === geoStateName && x.n === district);
  if (!d || !finite(d.inc) || d.inc <= 0) return null;
  return { district: d.n, state: d.s, median: d.inc };
}

export function compareIncome(v, district) {
  const out = [];
  if (v.medianChange != null) out.push({ key: v.medianChange === 0 ? "lv_inc_cmp_same" : v.medianChange > 0 ? "lv_inc_cmp_up" : "lv_inc_cmp_down", params: { pct: Math.abs(v.medianChange), year: v.prevDate.slice(0, 4), median: v.prevMedian } });
  if (v.gapPct > 0) out.push({ key: "lv_inc_cmp_gap", params: { pct: v.gapPct } });
  if (district) {
    const pct = round1((district.median / v.median - 1) * 100);
    out.push({ key: Math.abs(pct) < 1 ? "lv_inc_cmp_district_near" : pct > 0 ? "lv_inc_cmp_district_above" : "lv_inc_cmp_district_below", params: { district: district.district, pct: Math.abs(pct) } });
  }
  return out;
}

/* Household income against prices between the last two survey years: the estimate from official figures only.
 * Prices are the average of the twelve monthly headline CPI values of each year. Returns null unless every input exists. */
export function deriveHouseholdPower(income, cpi) {
  if (!income || !income.prevDate || !cpi) return null;
  const a = cpi.annual[income.prevDate.slice(0, 4)], b = cpi.annual[income.date.slice(0, 4)];
  if (!finite(a) || !finite(b) || a <= 0) return null;
  const incomePct = round1((income.median / income.prevMedian - 1) * 100), pricePct = round1((b / a - 1) * 100);
  const realPct = round1(((1 + incomePct / 100) / (1 + pricePct / 100) - 1) * 100);
  return { fromYear: income.prevDate.slice(0, 4), toYear: income.date.slice(0, 4), incomePct, pricePct, realPct };
}

/* ---------- Groceries (PriceCatcher) ---------- */
export const MIN_DISTRICT_ITEMS = 100;     // basket items a district needs before we compare it
export const MIN_DISTRICT_PREMISES = 3;    // shops sampled in a district before we compare it

/* prices.json -> only what the screen uses, or null if the file is not in the shape we know. */
export function deriveGroceries(p) {
  if (!p || !isDay(p.asOf) || !Array.isArray(p.months) || !p.months.length) return null;
  const b = p.basket;
  /* The collector builds the index over completed months only, so the month still being collected is null in
   * basket.national (kept so the series lines up with `months`). Any other gap means the file is not what we know. */
  const partial = typeof p.partial === "string" ? p.partial : null;
  if (!b || !Array.isArray(b.national) || b.national.length !== p.months.length
      || !b.national.every((v, i) => finite(v) || (v == null && p.months[i] === partial))
      || b.national.filter(finite).length < 2) return null;
  const items = (Array.isArray(p.items) ? p.items : [])
    .filter((i) => i && typeof i.n === "string" && i.n && Array.isArray(i.p) && i.p.length === p.months.length && i.p.every((x) => x == null || finite(x)) && i.p.some(finite))
    .map((i) => ({ n: i.n, c: i.c == null ? "" : String(i.c), u: String(i.u || ""), g: String(i.g || ""), k: String(i.k || ""), p: i.p }));
  const districts = {};
  for (const [name, d] of Object.entries(p.districts && typeof p.districts === "object" ? p.districts : {})) {
    if (d && finite(d.idx) && d.idx > 0 && finite(d.ni) && finite(d.np) && typeof d.s === "string") districts[name] = { s: d.s, idx: d.idx, ni: d.ni, np: d.np };
  }
  if (!items.length) return null;
  /* Each state's basket index over the same months (the level is only loosely comparable between states: see the collector). */
  const states = {};
  for (const [name, s] of Object.entries(b.states && typeof b.states === "object" ? b.states : {})) {
    if (s && Array.isArray(s.idx) && s.idx.length === p.months.length && s.idx.every((v, i) => finite(v) || (v == null && p.months[i] === partial))
        && s.idx.filter(finite).length >= 2) states[name] = { idx: s.idx, n: finite(s.n) ? s.n : null };
  }
  return {
    asOf: String(p.asOf).slice(0, 10), months: p.months, partial,
    basket: { n: finite(b.nIndex) ? b.nIndex : (finite(b.n) ? b.n : null), national: b.national, states },
    items, districts, cheapest: p.cheapest && typeof p.cheapest === "object" ? p.cheapest : {},
    itemGeo: p.itemGeo && typeof p.itemGeo === "object" ? p.itemGeo : {},
  };
}

/* Months whose figures are complete: every month except the one still being collected. */
const fullIndexes = (g) => g.months.map((m, i) => i).filter((i) => g.months[i] !== g.partial);

/* Change in the fixed basket between the first month and the last COMPLETE month; the partial month is reported apart. */
export function basketChange(g) {
  const full = fullIndexes(g);
  if (full.length < 2) return null;
  const a = full[0], z = full[full.length - 1];
  const out = { fromMonth: g.months[a], toMonth: g.months[z], pct: round1((g.basket.national[z] / g.basket.national[a] - 1) * 100), partialMonth: null, partialPct: null };
  const pi = g.months.indexOf(g.partial);
  if (pi > z) {
    out.partialMonth = g.partial;
    /* The collector leaves the index null for a month still being collected, so there may be no figure to report. */
    if (finite(g.basket.national[pi])) out.partialPct = round1((g.basket.national[pi] / g.basket.national[a] - 1) * 100);
  }
  return out;
}

/* One item's national price now (the newest month with a price, flagged if that month is still being collected),
 * the change from the month before and from the first month of the window, and its last few monthly prices. */
export function itemTrend(g, item, recent = 6) {
  const pts = g.months.map((m, i) => ({ month: m, price: item.p[i], partial: m === g.partial })).filter((x) => x.price != null);
  if (!pts.length) return null;
  const last = pts[pts.length - 1];
  const full = pts.filter((x) => !x.partial);
  const lastFull = full.length ? full[full.length - 1] : null;
  const first = pts[0];
  const prevPoint = pts.length > 1 ? pts[pts.length - 2] : null;
  return {
    price: last.price, month: last.month, partial: last.partial,
    mom: prevPoint ? round1((last.price / prevPoint.price - 1) * 100) : null, momFrom: prevPoint ? prevPoint.month : null,
    sinceStart: first !== last ? round1((last.price / first.price - 1) * 100) : null, startMonth: first.month, startPrice: first.price,
    lastFull: lastFull ? lastFull.month : null,
    recent: pts.slice(-recent).reverse(),
  };
}

/* The biggest rises and falls between the last two complete months, for the Grocery dashboard. Items that moved less than
 * minPct are left out of the lists; `up` and `down` count every item that rose or fell at all. Each row keeps its item, so a
 * tap can open that item. Same-name items are not merged here (PriceCatcher names are unique within the basket). */
export function moversBoard(g, { minPct = 5, top = 5 } = {}) {
  const full = fullIndexes(g);
  if (full.length < 2) return null;
  const a = full[full.length - 2], z = full[full.length - 1];
  let compared = 0, up = 0, down = 0;
  const all = [];
  for (const it of g.items) {
    const pa = it.p[a], pz = it.p[z];
    if (!finite(pa) || !finite(pz) || pa <= 0) continue;
    compared++;
    const pct = round1((pz / pa - 1) * 100);
    if (pct > 0) up++; else if (pct < 0) down++;
    if (Math.abs(pct) >= minPct) all.push({ item: it, pct, from: round2(pa), to: round2(pz) });
  }
  return {
    fromMonth: g.months[a], toMonth: g.months[z], compared, up, down,
    risers: all.filter((x) => x.pct > 0).sort((x, y) => y.pct - x.pct).slice(0, top),
    fallers: all.filter((x) => x.pct < 0).sort((x, y) => x.pct - y.pct).slice(0, top),
  };
}

/* One item's price in the last complete month (the month still being collected is not used), with the change from the month
 * before and from the first month it was priced. Used by the item table, so every row shows the same month. */
export function itemRow(g, item) {
  const full = fullIndexes(g).filter((i) => finite(item.p[i]));
  if (!full.length) return null;
  const a = full[0], z = full[full.length - 1], prev = full.length > 1 ? full[full.length - 2] : null;
  return {
    price: item.p[z], month: g.months[z],
    mom: prev != null ? round1((item.p[z] / item.p[prev] - 1) * 100) : null, momMonth: prev != null ? g.months[prev] : null,
    since: a !== z ? round1((item.p[z] / item.p[a] - 1) * 100) : null, startMonth: g.months[a], startPrice: item.p[a],
  };
}

/* The item's price over the complete months, for its history chart (the partial month is left out). */
export function itemHistory(g, item) {
  return fullIndexes(g).filter((i) => finite(item.p[i])).map((i) => ({ month: g.months[i], price: item.p[i] }));
}

/* Area prices for one item, from the collector's itemGeo (the cheapest and dearest areas, each as a percentage of the national
 * middle price for that item). Areas are grouped by state (state from districts[]), in alphabetical order. Null if the data
 * for this item is not in the file. */
export function itemSpread(g, item) {
  const geo = item.c && g.itemGeo ? g.itemGeo[item.c] : null;
  if (!geo || !Array.isArray(geo.lo) || !Array.isArray(geo.hi)) return null;
  const group = (rows) => {
    const byState = new Map();
    for (const r of rows) {
      if (!Array.isArray(r) || typeof r[0] !== "string" || !finite(r[1])) continue;
      const state = g.districts[r[0]] ? g.districts[r[0]].s : "";
      (byState.get(state) || byState.set(state, []).get(state)).push({ area: r[0], pct: r[1] });
    }
    return [...byState].map(([state, areas]) => ({ state, areas })).sort((x, y) => x.state.localeCompare(y.state, "en"));
  };
  const lo = geo.lo.filter((r) => Array.isArray(r) && finite(r[1])), hi = geo.hi.filter((r) => Array.isArray(r) && finite(r[1]));
  if (!lo.length || !hi.length) return null;
  return { low: group(lo), high: group(hi), gap: round1(hi[0][1] - lo[0][1]), lowest: lo[0], highest: hi[0], areas: geo.nd };
}

/* Is a district sampled well enough to compare? */
export function districtEnough(d) { return !!d && d.ni >= MIN_DISTRICT_ITEMS && d.np >= MIN_DISTRICT_PREMISES; }

/* Basket price level of one district against the national average (100 = national). */
export function districtLevel(d) { return round1(d.idx - 100); }
/* Place A against place B, in percent of B. */
export function districtGap(a, b) { return round1((a.idx / b.idx - 1) * 100); }

/* Up to three shops with the lowest basket level in the latest data window. Names and types are shown as published. */
export function lowestShops(g, district) {
  const list = g.cheapest[district];
  return (Array.isArray(list) ? list : []).filter((s) => s && typeof s.p === "string" && finite(s.d) && finite(s.ni)).slice(0, 3)
    .map((s) => ({ name: s.p, type: typeof s.t === "string" ? s.t : "", pct: s.d, items: s.ni }));
}

/* Groups of the PriceCatcher item list, in both languages. Unknown groups are shown as published. */
export const GROUP_KEYS = {
  "BARANGAN SEGAR": "lv_grp_fresh", "BARANGAN BERBUNGKUS": "lv_grp_packaged", "PRODUK KEBERSIHAN": "lv_grp_cleaning",
  "MINUMAN": "lv_grp_drinks", "BARANGAN KERING": "lv_grp_dry", "SUSU DAN BARANGAN BAYI": "lv_grp_baby",
};
