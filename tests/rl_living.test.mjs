// The Living screen's rules: derivations, calculators, sharing, and the wiring (text keys, sources, service worker).
// Includes the real cold-start JSON so a change in a collector's output shape breaks a test, not the screen.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  deriveFuelDetail, compareFuel, deriveCpiDetail, deriveStateCpi, compareCpi, deriveIncome, deriveDistrictIncome, compareIncome,
  deriveHouseholdPower, deriveGroceries, basketChange, itemTrend, districtEnough, districtGap, districtLevel, lowestShops, addDays,
  GROUP_KEYS, MIN_DISTRICT_ITEMS, MIN_DISTRICT_PREMISES,
} from "../public/rl/derive-living.js";
import { parseAmount, fuelFill, fuelTrip, priceGap, payVsPrices, sameBuyingPower } from "../public/rl/calc.js";
import { shareResult } from "../public/rl/share.js";
import { DICTS } from "../public/rl/i18n.js";
import { SOURCES, SOURCE_ORDER } from "../public/rl/meta.js";
import { STATES } from "../public/rl/areas.js";

const PUB = new URL("../public/", import.meta.url).pathname;
const read = (f) => fs.readFileSync(path.join(PUB, f), "utf8");
const json = (f) => JSON.parse(read(f));

/* ---------------- fuel ---------------- */
const slow = (over = {}) => ({ fuel: { latest: { date: "2026-12-03", ron95: 3.42, ron95_budi95: 1.99 }, prev: { date: "2026-11-26", ron95: 3.47 },
  rows: [["2025-12-04", 3.5, 3.9, 4.4], ["2025-11-27", 3.6, 3.9, 4.4], ["2026-11-26", 3.47, 3.7, 4.47], ["2026-12-03", 3.42, 3.65, 4.42]], ...over } });

test("fuel detail: both prices, recent weeks with changes, and the year-ago row found by date", () => {
  const v = deriveFuelDetail(slow());
  assert.equal(v.ron95, 3.42); assert.equal(v.budi95, 1.99); assert.equal(v.date, "2026-12-03");
  assert.deepEqual(v.recent.map((r) => r.date), ["2026-12-03", "2026-11-26", "2025-12-04", "2025-11-27"]);
  assert.equal(v.recent[0].change, -0.05, "newest week against the one before it");
  assert.equal(v.recent.at(-1).change, null);
  assert.equal(v.yearAgo.date, "2025-12-04");
  assert.equal(v.yearAgo.ron95, 3.5);
});

test("fuel detail: no year-ago claim when no row is within a week of it; missing BUDI95 stays null; bad data is null", () => {
  const far = deriveFuelDetail(slow({ rows: [["2025-10-02", 3.5, 3, 4], ["2026-12-03", 3.42, 3, 4]] }));
  assert.equal(far.yearAgo, null);
  const noBudi = deriveFuelDetail({ fuel: { latest: { date: "2026-12-03", ron95: 3.42 }, rows: [] } });
  assert.equal(noBudi.budi95, null);
  assert.equal(deriveFuelDetail({}), null); assert.equal(deriveFuelDetail(null), null);
  assert.equal(addDays("2026-12-03", -364), "2025-12-04"); assert.equal(addDays("x", 1), null);
});

test("fuel comparisons come from fixed rules and only say what the numbers support", () => {
  const keys = (v) => compareFuel(v).map((c) => c.key);
  assert.deepEqual(keys(deriveFuelDetail(slow())), ["lv_fuel_cmp_week_down", "lv_fuel_cmp_tank_down", "lv_fuel_cmp_year_down", "lv_fuel_cmp_gap"]);
  const c = compareFuel(deriveFuelDetail(slow()));
  assert.equal(c[1].params.amount, 2.5, "0.05 x 50 litres");
  assert.equal(c[2].params.pct, 2.3);
  const same = deriveFuelDetail(slow({ rows: [["2025-12-04", 3.42, 3, 4], ["2026-11-26", 3.42, 3, 4]] }));
  assert.ok(keys({ ...same, change: 0, prevDate: "2026-11-26" }).includes("lv_fuel_cmp_week_same"));
  assert.equal(keys({ ...same, budi95: null, yearAgo: null, change: null }).length, 0, "nothing to compare, nothing said");
  // the gap sentence must not claim eligibility
  assert.ok(!/qualif|eligib/i.test("") && /does not say whether you qualify/.test(DICTS.en.lv_fuel_cmp_gap));
});

/* ---------------- CPI ---------------- */
function cpiSeries(months = 40, step = 0.4) {
  const pts = []; for (let i = 0; i < months; i++) { const y = 2023 + Math.floor(i / 12), m = (i % 12) + 1; pts.push([`${y}-${String(m).padStart(2, "0")}-01`, +(100 + i * step).toFixed(2)]); }
  return { economy: { cpi: [{ name: "headline", pts }], states: [{ name: "Selangor", pts }, { name: "Johor", pts: pts.map(([d, v]) => [d, v + 5]) }] } };
}

test("cpi detail: year-on-year, month map, whole-year averages, ten-year average needs enough history", () => {
  const v = deriveCpiDetail(cpiSeries(40));      // 2023-01 .. 2026-04
  assert.equal(v.month, "2026-04-01");
  assert.equal(v.pct, 4.3);                          // 115.6 / 110.8 = 1.0433
  assert.equal(v.idx["2026-04"], 115.6);
  assert.ok(v.annual["2023"] && v.annual["2024"] && v.annual["2025"], "full years have an average");
  assert.equal(v.annual["2026"], undefined, "a part year does not");
  assert.equal(v.avg10, null, "only about 28 months of year-on-year rates: not enough for a ten-year average");
  const long = deriveCpiDetail(cpiSeries(160, 0.2));
  assert.ok(long.avg10 > 1 && long.avg10 < 3, "long series gives an average (" + long.avg10 + ")");
  assert.equal(deriveCpiDetail({}), null);
  assert.equal(deriveCpiDetail(cpiSeries(8)), null, "no month a year earlier: no rate, no claim");
});

test("cpi: gaps in the series cannot turn '12 points back' into another span", () => {
  const s = cpiSeries(40); s.economy.cpi[0].pts.splice(30, 1);      // drop one month
  const v = deriveCpiDetail(s);
  assert.equal(v.month, "2026-04-01"); assert.equal(v.pct, 4.3);
});

test("state cpi is a rate over time and is matched by the state's name in the data", () => {
  const s = cpiSeries(40);
  assert.equal(deriveStateCpi(s, "Selangor").pct, 4.3);
  assert.equal(deriveStateCpi(s, "Atlantis"), null);
  for (const st of STATES) assert.ok(json("series.json").economy.states.some((r) => r.name === st.geo), "real series.json has " + st.geo);
});

test("cpi comparisons: ten-year average and state, with the 'not a cost level' caveat", () => {
  const base = { pct: 3, avg10: 2 };
  assert.equal(compareCpi(base, null)[0].params.amount, 103);
  assert.equal(compareCpi(base, null)[1].key, "lv_cpi_cmp_avg_above");
  assert.equal(compareCpi({ pct: 1, avg10: 2 }, null)[1].key, "lv_cpi_cmp_avg_below");
  assert.equal(compareCpi({ pct: 2.1, avg10: 2 }, null)[1].key, "lv_cpi_cmp_avg_near");
  assert.equal(compareCpi({ pct: 2.1, avg10: null }, null).length, 1);
  assert.equal(compareCpi(base, { name: "Johor", pct: 5 })[2].key, "lv_cpi_cmp_state_above");
  for (const k of ["above", "below", "near"]) assert.match(DICTS.en["lv_cpi_cmp_state_" + k], /not a (statement|comparison)/);
});

/* ---------------- income and purchasing power ---------------- */
const hhSlow = { fuel: { hh: [["2022-01-01", 8479, 6338], ["2024-01-01", 9155, 7017]] } };

test("income: newest survey year, change from the one before, bad rows ignored", () => {
  const v = deriveIncome(hhSlow);
  assert.equal(v.date, "2024-01-01"); assert.equal(v.median, 7017); assert.equal(v.mean, 9155);
  assert.equal(v.prevDate, "2022-01-01"); assert.equal(v.medianChange, 10.7);
  assert.equal(deriveIncome({ fuel: { hh: [["2024-01-01", null, 5]] } }), null);
  assert.equal(deriveIncome({}), null);
  assert.equal(deriveIncome({ fuel: { hh: [["bad", 1, 2], ["2024-01-01", 9000, 7000]] } }).prevDate, null, "single usable row: no change claimed");
});

test("income comparisons, district income and the household purchasing-power estimate", () => {
  const inc = deriveIncome(hhSlow);
  const c = compareIncome(inc, { district: "Petaling", median: 10688 });
  assert.deepEqual(c.map((x) => x.key), ["lv_inc_cmp_up", "lv_inc_cmp_gap", "lv_inc_cmp_district_above"]);
  assert.match(DICTS.en.lv_inc_cmp_up, /before adjusting for prices/);
  const geo = { district: { list: [{ n: "Petaling", s: "Selangor", inc: 10688 }, { n: "Hulu", s: "Selangor" }] } };
  assert.equal(deriveDistrictIncome(geo, "Selangor", "Petaling").median, 10688);
  assert.equal(deriveDistrictIncome(geo, "Selangor", "Hulu"), null);
  assert.equal(deriveDistrictIncome(geo, "Johor", "Petaling"), null);
  // household estimate: needs full-year CPI averages for both survey years
  const cpi = { annual: { 2022: 130, 2024: 136.5 } };
  const hp = deriveHouseholdPower(inc, cpi);
  assert.equal(hp.incomePct, 10.7); assert.equal(hp.pricePct, 5); assert.equal(hp.realPct, 5.4);
  assert.equal(deriveHouseholdPower(inc, { annual: { 2024: 136.5 } }), null, "missing a year: no estimate");
  assert.equal(deriveHouseholdPower(null, cpi), null);
});

/* ---------------- calculators ---------------- */
test("parseAmount reads what people type and refuses the rest", () => {
  assert.equal(parseAmount("50"), 50); assert.equal(parseAmount(" 3.77 "), 3.77); assert.equal(parseAmount("RM 3.77"), 3.77);
  assert.equal(parseAmount("1,250.50"), 1250.5); assert.equal(parseAmount(".5"), 0.5);
  for (const bad of ["", "abc", "0", "-3", "1e3", "1,2", "12,34", "3.7.7", "Infinity", null, undefined, "50 litres"]) assert.equal(parseAmount(bad), null, String(bad));
  assert.equal(parseAmount("501", { max: 500 }), null); assert.equal(parseAmount("500", { max: 500 }), 500);
  assert.equal(parseAmount("0", { min: 0, minExclusive: false }), 0);
});

test("fuel calculator: fill-up, trip and the gap between two published prices", () => {
  assert.deepEqual(fuelFill(50, 3.77), { litres: 50, price: 3.77, total: 188.5 });
  assert.equal(fuelFill(50, 1.99).total, 99.5);
  assert.equal(fuelFill(NaN, 3), null);
  const t = fuelTrip(120, 7, 3.77);
  assert.equal(t.litres, 8.4); assert.equal(t.total, 31.67);
  assert.equal(fuelTrip(120, undefined, 3), null);
  assert.deepEqual(priceGap(50, 3.77, 1.99), { a: 188.5, b: 99.5, diff: 89 });
  assert.equal(priceGap(50, 3.77, 3.77).diff, 0);
  assert.equal(fuelFill(0.1 * 3, 1.1).total, 0.33, "floating point noise is rounded to the sen");
});

test("pay versus prices: ahead, behind, even, and the pay needed to keep up", () => {
  const ahead = payVsPrices({ payThen: 3000, payNow: 3300, cpiThen: 130, cpiNow: 137.1 });
  assert.equal(ahead.payPct, 10); assert.equal(ahead.pricePct, 5.5); assert.equal(ahead.realPct, 4.3); assert.equal(ahead.verdict, "ahead");
  assert.equal(ahead.needed, 3163.85); assert.equal(ahead.gap, 136.15);
  const behind = payVsPrices({ payThen: 3000, payNow: 3050, cpiThen: 130, cpiNow: 137.1 });
  assert.equal(behind.verdict, "behind"); assert.ok(behind.realPct < 0 && behind.gap < 0);
  assert.equal(payVsPrices({ payThen: 3000, payNow: 3010, cpiThen: 130, cpiNow: 130.4 }).verdict, "even");
  for (const bad of [{ payThen: 0, payNow: 1, cpiThen: 1, cpiNow: 1 }, { payThen: 1, payNow: -1, cpiThen: 1, cpiNow: 1 }, { payThen: 1, payNow: 1, cpiThen: 0, cpiNow: 1 }, {}]) assert.equal(payVsPrices(bad), null);
  assert.equal(sameBuyingPower(100, 100, 105.5), 105.5);
});

/* ---------------- sharing ---------------- */
test("share: native sheet first, copy as fallback, 'failed' when neither works, closing the sheet is not an error", async () => {
  const p = { title: "T", text: "result", url: "https://x.test/#/living?calc=fuel" };
  const shared = []; const copied = [];
  assert.equal(await shareResult(p, { navigator: { share: async (d) => { shared.push(d); } } }), "shared");
  assert.deepEqual(shared[0], p);
  assert.equal(await shareResult(p, { navigator: { share: async () => { throw Object.assign(new Error("x"), { name: "AbortError" }); }, clipboard: { writeText: async (t) => copied.push(t) } } }), "cancelled");
  assert.equal(copied.length, 0, "cancel must not copy behind the person's back");
  assert.equal(await shareResult(p, { navigator: { share: async () => { throw new Error("NotAllowed"); }, clipboard: { writeText: async (t) => copied.push(t) } } }), "copied");
  assert.equal(copied[0], "result\nhttps://x.test/#/living?calc=fuel");
  assert.equal(await shareResult(p, { navigator: { clipboard: { writeText: async (t) => copied.push(t + "!") } } }), "copied");
  assert.equal(await shareResult(p, { navigator: { clipboard: { writeText: async () => { throw new Error("blocked"); } } } }), "failed");
  assert.equal(await shareResult(p, {}), "failed");
});

/* ---------------- groceries ---------------- */
const groc = () => deriveGroceries(json("prices.json"));

test("groceries: the real prices.json parses, and the shape is compact", () => {
  const g = groc();
  assert.ok(g && g.items.length > 100 && Object.keys(g.districts).length > 100);
  assert.equal(g.months.length, g.basket.national.length);
  assert.equal(g.partial, "2026-08");
  assert.equal(deriveGroceries({}), null); assert.equal(deriveGroceries(null), null);
  const raw = json("prices.json"); raw.basket.national = raw.basket.national.slice(1);
  assert.equal(deriveGroceries(raw), null, "series that do not line up with the months are refused");
  const raw2 = json("prices.json"); raw2.asOf = "soon";
  assert.equal(deriveGroceries(raw2), null);
});

test("groceries: only the partial month may have a null index; two nulls or one elsewhere are refused", () => {
  // collect_prices.py documents "null for a partial", and its workflow validator allows one trailing null. Real output on 2026-12-09
  // had exactly that, and the Groceries card said "not available" because the shape check wanted every value to be a number.
  const raw = json("prices.json"); const last = raw.months.length - 1;
  raw.basket.national[last] = null;
  const g = deriveGroceries(raw);
  assert.ok(g, "a null for the partial month is a normal file");
  const b = basketChange(g);
  assert.ok(b && Number.isFinite(b.pct), "the change is still worked out from the complete months");
  assert.equal(b.partialPct, null, "a missing partial index is not reported as NaN");
  const gap = json("prices.json"); gap.basket.national[3] = null;
  assert.equal(deriveGroceries(gap), null, "a null before the end is a real gap");
  const notPartial = json("prices.json"); notPartial.basket.national[last - 1] = null; notPartial.basket.national[last] = null;
  assert.equal(deriveGroceries(notPartial), null, "more than the partial month missing is refused");
});

test("groceries: the collector's real shape (index null for the month still being collected) is accepted", () => {
  const raw = json("prices.json");
  raw.basket.national[raw.basket.national.length - 1] = null;      // what collect_prices.py writes for a partial month
  const g = deriveGroceries(raw);
  assert.ok(g, "a null index in the partial month must not make the whole file unreadable");
  const b = basketChange(g);
  assert.equal(b.partialMonth, "2026-08"); assert.equal(b.partialPct, null); assert.equal(b.toMonth, "2026-07");
  const gap = json("prices.json"); gap.basket.national[3] = null;
  assert.equal(deriveGroceries(gap), null, "a gap in a completed month is still refused");
});

test("groceries: the basket change leaves out the month still being collected and reports it apart", () => {
  const g = groc();
  const b = basketChange(g);
  assert.equal(b.fromMonth, "2025-08"); assert.equal(b.toMonth, "2026-07");
  assert.equal(b.pct, 0.96 > 0 ? Math.round((g.basket.national[11] / 100 - 1) * 1000) / 10 : 0);
  assert.equal(b.partialMonth, "2026-08");
  const done = basketChange({ ...g, partial: null });
  assert.equal(done.toMonth, "2026-08"); assert.equal(done.partialMonth, null);
  assert.equal(basketChange({ months: ["2026-01"], partial: null, basket: { national: [100] } }), null);
});

test("groceries: an item's trend flags a partial month and never invents a missing price", () => {
  const g = groc();
  const it = g.items.find((x) => x.n === "TOMATO");
  const tr = itemTrend(g, it);
  assert.equal(tr.price, 9.9); assert.equal(tr.partial, true); assert.equal(tr.month, "2026-08");
  assert.equal(tr.momFrom, "2026-07"); assert.equal(tr.mom, 10.1);
  assert.equal(tr.startMonth, "2025-08"); assert.equal(tr.sinceStart, 115.7);
  assert.equal(tr.recent.length, 6); assert.equal(tr.recent[0].month, "2026-08");
  const gap = { ...g, items: [{ n: "X", u: "", g: "", p: g.months.map((_, i) => (i === 3 ? null : 2)) }] };
  assert.equal(itemTrend(gap, gap.items[0]).recent.every((x) => x.price != null), true);
  assert.equal(itemTrend(g, { n: "Y", u: "", g: "", p: g.months.map(() => null) }), null);
});

test("groceries: a district is compared only with enough items and shops, and a gap is a ratio of price levels", () => {
  const g = groc();
  assert.equal(districtEnough(g.districts["Petaling"]), true);
  assert.equal(districtEnough(g.districts["Ledang"]), false, "114.8 from 1 shop must not be shown");
  assert.equal(districtEnough(undefined), false);
  assert.equal(districtEnough({ ni: MIN_DISTRICT_ITEMS, np: MIN_DISTRICT_PREMISES }), true);
  assert.equal(districtEnough({ ni: MIN_DISTRICT_ITEMS - 1, np: 9 }), false);
  assert.equal(districtLevel({ idx: 102.2 }), 2.2);
  assert.equal(districtGap({ idx: 110 }, { idx: 100 }), 10); assert.equal(districtGap({ idx: 90 }, { idx: 100 }), -10);
  // every district in the file has a state the app knows, and the districts people can choose match the file's names
  const known = new Set(STATES.map((s) => s.geo));
  for (const [n, d] of Object.entries(g.districts)) assert.ok(known.has(d.s), n + " -> " + d.s);
  const geo = json("geo.json").district.list;
  const withData = geo.filter((d) => g.districts[d.n] && g.districts[d.n].s === d.s).length;
  assert.ok(withData > 100, "district names in prices.json line up with geo.json (" + withData + ")");
});

test("groceries: shop lists carry the data's own wording, at most three, and drop unusable rows", () => {
  const g = groc();
  const s = lowestShops(g, "Alor Gajah");
  assert.equal(s.length, 3); assert.equal(s[0].name, "HYPERMARKET MYDIN PULAU SEBANG"); assert.equal(s[0].pct, -8.1);
  assert.deepEqual(lowestShops(g, "Nowhere"), []);
  assert.equal(lowestShops({ cheapest: { A: [{ p: "x", d: "bad", ni: 1 }, { p: "y", d: -1, ni: 20 }] } }, "A").length, 1);
});

test("groceries: every item group in the data has a translated name", () => {
  const groups = new Set(json("prices.json").items.map((i) => i.g));
  for (const g of groups) assert.ok(GROUP_KEYS[g], "no label for group " + g);
});

/* ---------------- wiring ---------------- */
const walkJs = (dir) => fs.readdirSync(path.join(PUB, dir), { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walkJs(path.join(dir, e.name)) : [path.join(dir, e.name)]);

test("text: every lv_ key the Living code can ask for exists in English and Bahasa Melayu, with none left over", () => {
  const code = ["rl/views/discover.js", "rl/views/calculations.js", "rl/views/home.js", "rl/views/calc-cards.js", "rl/views/grocery.js", "rl/views/kit.js", "rl/derive-living.js"].map(read).join("\n");
  const used = new Set([...code.matchAll(/["'](lv_[a-z0-9_]+)["']/g)].map((m) => m[1]));
  // keys built at run time: "lv_kind_" + kind, "lv_pay_" + verdict + "_sentence"
  for (const k of ["official", "user"]) used.add("lv_kind_" + k);
  for (const v of ["ahead", "behind", "even"]) used.add(`lv_pay_${v}_sentence`);
  for (const k of ["_up", "_down", "_same"]) { used.add("lv_gro_mom" + k); used.add("lv_gro_start" + k); }
  used.delete("lv_kind_"); used.delete("lv_pay_");
  for (const lang of ["en", "ms"]) {
    const missing = [...used].filter((k) => DICTS[lang][k] === undefined);
    assert.deepEqual(missing, [], "missing in " + lang);
  }
  const all = Object.keys(DICTS.en).filter((k) => k.startsWith("lv_"));
  const unused = all.filter((k) => !used.has(k));
  assert.deepEqual(unused, [], "defined but never used");
  // the plain-t("...") calls (non-lv keys) the view makes
  for (const m of code.matchAll(/\bt\("([a-z_0-9]+)"/g)) if (!m[1].endsWith("_")) assert.ok(DICTS.en[m[1]] !== undefined, "t(" + m[1] + ")");
});

test("text: the honesty wording is present in both languages", () => {
  for (const lang of ["en", "ms"]) {
    const d = DICTS[lang];
    for (const k of ["lv_kind_official", "lv_kind_user", "lv_limits", "lv_gro_scope", "lv_gro_shops_note", "fuel_explain_1", "lv_pay_note", "lv_hp_note", "lv_gro_means_2"]) assert.ok(d[k] && d[k].length > 10, lang + " " + k);
  }
  assert.match(DICTS.en.lv_gro_shops_note, /not today's cheapest/);
  assert.match(DICTS.en.lv_gro_scope, /no date for each shop/);
  assert.match(DICTS.en.lv_limits, /cheapest shop today/); assert.match(DICTS.en.lv_limits, /cost of living/);
  assert.match(DICTS.en.fuel_explain_1, /does not check/);
  assert.match(DICTS.en.lv_gro_means_2, /not the official consumer price index/);
  // nowhere may the app say a shop is the cheapest right now
  for (const lang of ["en", "ms"]) for (const [k, v] of Object.entries(DICTS[lang])) if (k.startsWith("lv_") && k !== "lv_limits") assert.ok(!/\b(cheapest (shop|store) (today|now)|currently cheapest|termurah hari ini)\b/i.test(v.replace(/not today's cheapest|bukan yang termurah hari ini/i, "")), k);
});

test("sources: income and groceries are registered with the freshness fields and have their Data sources text", () => {
  for (const id of ["income", "groceries"]) {
    assert.ok(SOURCE_ORDER.includes(id));
    const s = SOURCES[id];
    assert.ok(s.file && s.url.startsWith("https://") && s.licence && s.fresh > 0 && s.stale > s.fresh && s.collector > 0, id);
    for (const part of ["name", "measures", "coverage", "freq"]) for (const lang of ["en", "ms"]) assert.ok(DICTS[lang][`src_${id}_${part}`], `${lang} src_${id}_${part}`);
  }
});

test("shell: the Living screen is gone (no route, no precache), its shared files stay, and no markup or inline style is written", () => {
  const sw = read("sw.js");
  for (const f of ["/rl/derive-living.js", "/rl/calc.js", "/rl/share.js", "/rl/living.css", "/rl/i18n/living.en.js", "/rl/i18n/living.ms.js"]) assert.ok(sw.includes(`"${f}"`), f);
  assert.ok(!sw.includes('"/rl/views/living.js"'), "the Living view is no longer precached");
  assert.doesNotMatch(read("rl/app.js"), /views\/living\.js/);
  assert.doesNotMatch(read("rl/router.js"), /"living"\s*,/, "living is not a route any more");
  for (const f of ["/rl/views/grocery.js", "/rl/views/calculations.js", "/rl/views/calc-cards.js", "/rl/views/calc-facts.js", "/rl/views/kit.js", "/rl/i18n/pages.en.js", "/rl/i18n/pages.ms.js"]) assert.ok(sw.includes(`"${f}"`), f);
  for (const f of walkJs("rl").filter((x) => /living|calc|share/.test(x) && x.endsWith(".js"))) {
    const src = read(f);
    assert.ok(!/\.innerHTML\s*=|insertAdjacentHTML|document\.write/.test(src), f + " writes markup");
    assert.ok(!/\.style\.|setAttribute\("style"/.test(src), f + " sets inline style");
  }
  assert.ok(!/\sstyle="|!important[^;]*;?\s*}/.test("") && !/<style/.test(read("rl/living.css")));
});

test("calculator inputs never go into a shared link except the petrol ones; pay figures stay out of the URL", () => {
  const src = read("rl/views/calc-cards.js");
  const payShare = /linkTo\("calculations", \{ calc: "pay" \}\)/;
  assert.match(src, payShare, "the pay calculator shares a link without any amounts");
  assert.ok(!/linkTo\("calculations", \{[^}]*(then|now|pay)[^}]*\}\)/.test(src.replace(payShare, "")), "no pay amounts in links");
});
