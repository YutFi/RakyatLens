/* Answers for the Ask box. Takes what ask.js understood and builds an answer ONLY from the data layer:
 *   { intent, kind, status, headline, lines: [{ text, src? }], sources: [{ r, period, coverage }], notes: [], actions: [{ icon, label, hash }],
 *     share: { text, hash } | null, unavailable: { titleKey, reason } | null, suggest: bool, corrections }
 * kind: "data" (a published figure), "estimate" (we worked it out: shown with the Estimate chip), "summary", "limit" (we say what the data
 * can not do and show what it can), "help", "nomatch", "unavailable", "needs_area".
 * Nothing is invented: a missing or too-old source makes an "unavailable" answer, never a number. Text is built here with the language
 * that is on screen; money, dates and percentages are formatted for it.
 * No DOM and no network of its own, so tests can drive it with a fake data layer. */
import { t, getLang } from "./i18n.js";
import { fmtDate, fmtMonth, fmtNum, fmtDayMonth, fmtWeekdayDate, todayMY } from "./format.js";
import { stateById } from "./areas.js";
import { SOURCES } from "./meta.js";
import { fuelFill } from "./calc.js";
import { deriveHouseholdPower, basketChange } from "./derive-living.js";
import { explainStates } from "./discover.js";
import { describeCode } from "./weather.js";
import { buildHash } from "./router.js";
import { fuelHistory, inflationHistory } from "./ask-history.js";
import { didYouMean, relatedTopics } from "./ask.js";

export const MAX_LITRES = 500;

/* ---------------------------------------------------------------- small helpers */

const lang = () => getLang();
const rm = (n, d = 2) => "RM " + fmtNum(n, d, lang());
const num = (n, d = 1) => fmtNum(n, d, lang());
const plain = (n) => fmtNum(n, Number.isInteger(n) ? 0 : Math.round(n * 10) === n * 10 ? 1 : 2, lang());
const people = (k) => (k >= 1000 ? fmtNum(k / 1000, k >= 10000 ? 1 : 2, lang()) + " " + t("dc_million") : fmtNum(Math.round(k * 1000), 0, lang()));
const ok = (r) => !!r && r.status !== "unavailable";
const ln = (text, src) => ({ text, src: src || null });
const srcName = (id) => (SOURCES[id].sourceKey ? t(SOURCES[id].sourceKey) : SOURCES[id].source);
const srcOf = (r, period) => srcName(r.id) + (period ? " · " + period : "");
const shortSrc = (r, period) => srcName(r.id) + (period ? ", " + period : "");

/* The chip that goes with an answer: the weakest status of the figures it used. */
function statusOf(rs) {
  const list = rs.filter(ok);
  if (!list.length) return null;
  if (list.some((r) => r.status === "historical")) return "historical";
  if (list.every((r) => r.status === "live")) return "live";
  return "latest";
}

/* The address that asks the same question again. A state the answer took from My Area is written into it, so the link shows the
 * same state to whoever opens it; a state typed in the question is already in the words. */
const askHash = (p, usedState) => buildHash("home", { ask: p.input, st: p.linkState || usedState || null });
const link = (iconName, labelKey, route, params) => ({ icon: iconName, label: t(labelKey), hash: buildHash(route, params) });
const shareText = (headline, ...srcs) => {
  const src = srcs.filter(Boolean).join("; ");
  return src ? t("aq_share_fmt", { headline, src }) : t("aq_share_plain", { headline });
};

function answer(intent, kind, f) {
  return { intent, kind, status: null, headline: "", lines: [], sources: [], notes: [], actions: [], share: null, unavailable: null, suggest: false, ...f };
}
function unavailable(intent, titleKey, r, actions = []) {
  return answer(intent, "unavailable", { headline: t(titleKey), unavailable: { titleKey, reason: r ? r.reason : "bad_data" }, actions });
}

/* The state(s) an answer is about: the ones named in the question, else the saved My Area state, else none. */
function whichStates(p, area, max) {
  if (p.states.length) return { ids: p.states.slice(0, max), fromArea: false };
  if (area && stateById(area.state)) return { ids: [area.state], fromArea: true };
  return { ids: [], fromArea: false };
}
const areaNote = (ids, p) => t(p && p.linkState ? "aq_used_link" : "aq_used_area", { place: stateById(ids[0]).name });
const stateName = (id) => stateById(id).name;

/* ---------------------------------------------------------------- fuel */

function fuelActions(litres) {
  return [link("fuel", "aq_open_fuel", "home"), link("calculator", "aq_open_calc", "calculations", { calc: "fuel", ...(litres ? { m: "fill", src: "market", l: litres } : {}) })];
}

async function fuel(p, c) {
  const r = await c.data.fuelDetail();
  if (!ok(r)) return unavailable("fuel", "fuel_unavailable", r, fuelActions());
  const v = r.value, date = fmtDate(v.date, lang()), period = t("fuel_effective", { date });
  const lines = [];
  if (v.budi95 != null) lines.push(ln(t("aq_fuel_budi", { price: rm(v.budi95) })));
  if (v.change != null && v.prevDate) {
    const when = fmtDate(v.prevDate, lang());
    lines.push(ln(v.change === 0 ? t("fuel_same", { date: when }) : t(v.change < 0 ? "fuel_down" : "fuel_up", { amount: rm(Math.abs(v.change)), date: when })));
  }
  const headline = t("aq_fuel_head", { price: rm(v.ron95), date });
  const notes = [];
  if (p.states.length || p.cmp) notes.push(t("aq_fuel_national"));
  return answer("fuel", "data", {
    status: statusOf([r]), headline, lines, notes, sources: [{ r, period, coverage: t("cov_national") }], actions: fuelActions(),
    share: { text: shareText(headline + (v.budi95 != null ? " " + t("aq_fuel_budi_short", { price: rm(v.budi95) }) : ""), shortSrc(r, period)), hash: buildHash("home") },
  });
}

async function fuelFillAnswer(p, c) {
  const L = p.litres;
  if (!(L > 0) || L > MAX_LITRES) return answer("fuel_fill", "limit", { headline: t("aq_fill_range", { max: MAX_LITRES }), actions: fuelActions(), suggest: true });
  const r = await c.data.fuelDetail();
  if (!ok(r)) return answer("fuel_fill", "unavailable", { headline: t("fuel_unavailable"), unavailable: { titleKey: "fuel_unavailable", reason: r ? r.reason : "bad_data" },
    notes: [t("aq_fill_own_price")], actions: [link("calculator", "aq_open_calc_own", "calculations", { calc: "fuel", m: "fill", src: "own", l: L })] });
  const v = r.value, date = fmtDate(v.date, lang()), period = t("fuel_effective", { date });
  const market = fuelFill(L, v.ron95);
  const lines = [ln(t("aq_fill_calc", { litres: plain(L), price: rm(v.ron95), total: rm(market.total) }))];
  if (v.budi95 != null) lines.push(ln(t("aq_fill_budi", { price: rm(v.budi95), total: rm(fuelFill(L, v.budi95).total) })));
  if (p.assumedLitres) lines.push(ln(t("aq_fill_assumed", { litres: plain(L) })));
  const headline = t("aq_fill_head", { litres: plain(L), price: rm(v.ron95), total: rm(market.total) });
  return answer("fuel_fill", "estimate", {
    status: "estimate", headline, lines, notes: [t("aq_calc_note")], sources: [{ r, period, coverage: t("cov_national") }],
    actions: [link("calculator", "aq_open_calc", "calculations", { calc: "fuel", m: "fill", src: "market", l: L }), link("fuel", "aq_open_fuel", "home")],
    share: { text: shareText(t("aq_share_fill", { litres: plain(L), price: rm(v.ron95), total: rm(market.total) }), shortSrc(r, period)), hash: buildHash("calculations", { calc: "fuel", m: "fill", src: "market", l: L }) },
  });
}

/* ---------------------------------------------------------------- inflation and what a state's figure means */

async function stateCpis(c, ids) {
  const rs = await Promise.all(ids.map((id) => c.data.stateCpi(id)));
  return ids.map((id, i) => ({ id, r: rs[i], name: stateName(id) }));
}
function stateCpiLine(s) {
  if (!ok(s.r)) return ln(t("lv_cpi_state_missing", { state: s.name }));
  const pct = s.r.value.pct;
  return ln(t(pct > 0 ? "lv_cpi_state_up" : pct < 0 ? "lv_cpi_state_down" : "lv_cpi_state_flat", { state: s.name, pct: num(Math.abs(pct)) }),
    srcOf(s.r, fmtMonth(s.r.value.month, lang())));
}
function vsLine(a, b) {
  if (!ok(a.r) || !ok(b.r)) return null;
  const diff = Math.round((a.r.value.pct - b.r.value.pct) * 10) / 10;
  if (Math.abs(diff) < 0.05) return ln(t("aq_cpi_vs_same", { a: a.name, b: b.name }));
  return ln(t(diff > 0 ? "aq_cpi_vs_higher" : "aq_cpi_vs_lower", { a: a.name, b: b.name, diff: num(Math.abs(diff)) }));
}

/* The yearly rate of the month before the newest one, from the month -> index map (null if either month is missing). */
function prevRate(v) {
  const [y, m] = v.month.slice(0, 7).split("-").map(Number);
  const key = (yy, mm) => `${yy + Math.floor((mm - 1) / 12)}-${String(((mm - 1) % 12 + 12) % 12 + 1).padStart(2, "0")}`;
  const prevKey = key(y, m - 1), yearAgoKey = key(y - 1, m - 1);
  const now = v.idx[prevKey], before = v.idx[yearAgoKey];
  if (!(now > 0) || !(before > 0)) return null;
  return { month: prevKey + "-01", pct: Math.round((now / before - 1) * 1000) / 10 };
}

async function inflation(p, c) {
  const { ids, fromArea } = whichStates(p, c.area, 2);
  const [r, states] = await Promise.all([c.data.cpiDetail(), stateCpis(c, ids)]);
  const actions = [link("trending-up", "aq_open_cpi", "discover", { topic: "inflation" })];
  if (!ok(r)) return unavailable("inflation", "cpi_unavailable", r, actions);
  const v = r.value, month = fmtMonth(v.month, lang());
  const headline = t(v.pct > 0 ? "cpi_up" : v.pct < 0 ? "cpi_down" : "cpi_flat", { pct: num(Math.abs(v.pct)) });
  const lines = [];
  const prev = prevRate(v);       // "is it going up?": this month's yearly rate against last month's
  if (prev) {
    const d = Math.round((v.pct - prev.pct) * 10) / 10;
    lines.push(ln(t(d > 0 ? "aq_cpi_trend_up" : d < 0 ? "aq_cpi_trend_down" : "aq_cpi_trend_same", { prev: num(prev.pct), month: fmtMonth(prev.month, lang()), diff: num(Math.abs(d)) })));
  }
  if (v.avg10 != null) {
    const diff = Math.round((v.pct - v.avg10) * 10) / 10;
    lines.push(ln(t(Math.abs(diff) < 0.3 ? "lv_cpi_cmp_avg_near" : diff > 0 ? "lv_cpi_cmp_avg_above" : "lv_cpi_cmp_avg_below", { pct: num(v.pct), avg: num(v.avg10) })));
  }
  for (const s of states) lines.push(stateCpiLine(s));
  if (states.length === 2) { const x = vsLine(states[0], states[1]); if (x) lines.push(x); }
  const notes = [];
  if (states.length) notes.push(t("aq_cpi_rate_note"));
  if (fromArea) notes.push(areaNote(ids, p));
  const sources = [{ r, period: month, coverage: t("cov_national") }];
  for (const s of states) if (ok(s.r)) sources.push({ r: s.r, period: fmtMonth(s.r.value.month, lang()), coverage: t("lv_cov_state", { state: s.name }) });
  return answer("inflation", "data", {
    status: statusOf([r, ...states.map((s) => s.r)]), headline, lines, notes, sources, actions,
    share: { text: shareText(headline, shortSrc(r, month)), hash: buildHash("discover", { topic: "inflation" }) },
  });
}

/* ---------------------------------------------------------------- "which state is cheaper": what the data can and cannot say */

async function cheaperState(p, c) {
  const { ids, fromArea } = whichStates(p, c.area, 2);
  const [fuelR, states] = await Promise.all([c.data.fuelDetail(), stateCpis(c, ids)]);
  const lines = [];
  if (ok(fuelR)) lines.push(ln(t("aq_cs_fuel", { price: rm(fuelR.value.ron95) }), srcOf(fuelR, t("fuel_effective", { date: fmtDate(fuelR.value.date, lang()) }))));
  for (const s of states) lines.push(stateCpiLine(s));
  if (states.length === 2) { const x = vsLine(states[0], states[1]); if (x) lines.push(x); }
  lines.push(ln(t("aq_cs_groceries")), ln(t("aq_cs_states")));
  const sources = states.filter((s) => ok(s.r)).map((s) => ({ r: s.r, period: fmtMonth(s.r.value.month, lang()), coverage: t("lv_cov_state", { state: s.name }) }));
  const notes = states.length ? [t("aq_cpi_rate_note")] : [];
  if (fromArea) notes.push(areaNote(ids, p));
  const compareIds = (p.states.length ? p.states : ids).slice(0, 4);
  const headline = t("aq_cs_head");
  return answer("cheaper_state", "limit", {
    status: statusOf(states.map((s) => s.r)), headline, lines, sources, notes,
    actions: [link("shopping-basket", "aq_open_groceries", "grocery"),
      link("map-pin", "aq_open_states", "discover", { topic: "states", ...(compareIds.length ? { states: compareIds.join(",") } : {}) })],
    share: { text: shareText(headline), hash: askHash(p, fromArea ? ids[0] : null) },
  });
}

/* ---------------------------------------------------------------- states side by side (population, growth, age: what Discover holds) */

const formatter = () => ({ n: (x, d = 1) => num(x, d), month: (iso) => fmtMonth(iso, lang()), people });

async function compareStates(p, c) {
  const ids = p.states.length ? p.states.slice(0, 4) : (c.area ? [c.area.state] : []);
  const actions = [link("map-pin", "aq_open_states", "discover", { topic: "states", ...(ids.length ? { states: ids.join(",") } : {}) })];
  if (!ids.length) return answer("compare_states", "needs_area", { headline: t("aq_cmp_pick"), actions, suggest: true });
  const r = await c.data.states();
  if (!ok(r)) return unavailable("compare_states", "dc_states_unavailable", r, actions);
  const d = r.value, rows = ids.map((id) => d.rows.find((x) => x.id === id)).filter(Boolean);
  if (!rows.length) return unavailable("compare_states", "dc_states_unavailable", { reason: "no_data" }, actions);
  const ex = explainStates(d, rows.map((x) => x.id), formatter());
  const lines = rows.map((x) => ln(t("aq_cmp_row", { state: x.name, people: people(x.pop), growth: x.yearChangePct == null ? "–" : (x.yearChangePct > 0 ? "+" : x.yearChangePct < 0 ? "−" : "") + num(Math.abs(x.yearChangePct)) + "%" })));
  for (const item of ex.compare) lines.push(ln(t(item.key, item.params)));
  const headline = t(rows.length > 1 ? "aq_cmp_head" : "aq_cmp_head_one", { names: rows.map((x) => x.name).join(", "), year: d.year });
  const period = t("dc_period_year", { year: d.year });
  return answer("compare_states", "data", {
    status: statusOf([r]), headline, lines, notes: [t("aq_cmp_note")], sources: [{ r, period, coverage: t("dc_cov_chosen") }], actions,
    share: { text: shareText(headline + " " + rows.map((x) => x.name + ": " + people(x.pop)).join("; ") + ".", shortSrc(r, period)), hash: buildHash("discover", { topic: "states", states: rows.map((x) => x.id).join(",") }) },
  });
}

/* ---------------------------------------------------------------- Discover topics */

async function population(p, c) {
  const ids = p.states.slice(0, 4);
  if (ids.length) return compareStates({ ...p, states: ids }, c);
  const [r, rs] = await Promise.all([c.data.population(), c.area ? c.data.states() : Promise.resolve(null)]);
  const actions = [link("users", "aq_open_pop", "discover", { topic: "population" })];
  if (!ok(r)) return unavailable("population", "dc_pop_unavailable", r, actions);
  const v = r.value, headline = t("dc_pop_headline", { people: people(v.thousands) }), period = t("dc_period_year", { year: v.year });
  const lines = [];
  if (v.yearChangePct != null) lines.push(ln(t(v.yearChangePct > 0.05 ? "dc_pop_cmp_year_up" : v.yearChangePct < -0.05 ? "dc_pop_cmp_year_down" : "dc_pop_cmp_year_same", { pct: num(Math.abs(v.yearChangePct)), year: v.prevYear })));
  const notes = [];
  if (c.area && ok(rs)) {
    const row = rs.value.rows.find((x) => x.id === c.area.state);
    if (row) { lines.push(ln(t("aq_pop_yours", { state: row.name, people: people(row.pop), year: rs.value.year }), srcOf(rs, t("dc_period_year", { year: rs.value.year })))); notes.push(areaNote([c.area.state], p)); }
  }
  return answer("population", "data", { status: statusOf([r]), headline, lines, notes, sources: [{ r, period, coverage: t("cov_national") }], actions,
    share: { text: shareText(headline, shortSrc(r, period)), hash: buildHash("discover", { topic: "population" }) } });
}

async function gdp(p, c) {
  const r = await c.data.gdp();
  const actions = [link("landmark", "aq_open_gdp", "discover", { topic: "gdp" })];
  if (!ok(r)) return unavailable("gdp", "dc_gdp_unavailable", r, actions);
  const v = r.value, q = { q: v.q, year: v.year };
  const headline = v.yoyPct == null ? t("dc_gdp_headline_none", { ...q, level: num(v.level / 1000) })
    : t(v.yoyPct > 0.05 ? "dc_gdp_headline_up" : v.yoyPct < -0.05 ? "dc_gdp_headline_down" : "dc_gdp_headline_same", { ...q, pct: num(Math.abs(v.yoyPct)) });
  const lines = [];
  if (v.yoyPct != null && v.prevQuarter && v.prevQuarter.yoyPct != null) {
    const diff = Math.round((v.yoyPct - v.prevQuarter.yoyPct) * 10) / 10;
    lines.push(ln(t(diff > 0 ? "dc_gdp_cmp_prev_faster" : diff < 0 ? "dc_gdp_cmp_prev_slower" : "dc_gdp_cmp_prev_same", { q: v.prevQuarter.q, year: v.prevQuarter.year, pct: num(v.prevQuarter.yoyPct) })));
  }
  const period = `Q${v.q} ${v.year}`;
  return answer("gdp", "data", { status: statusOf([r]), headline, lines, sources: [{ r, period, coverage: t("cov_national") }], actions,
    notes: p.states.length ? [t("aq_national_only")] : [],
    share: { text: shareText(headline, shortSrc(r, period)), hash: buildHash("discover", { topic: "gdp" }) } });
}

async function jobs(p, c) {
  const r = await c.data.labour();
  const actions = [link("briefcase", "aq_open_jobs", "discover", { topic: "jobs" })];
  if (!ok(r)) return unavailable("jobs", "dc_jobs_unavailable", r, actions);
  const v = r.value, month = fmtMonth(v.month, lang());
  const headline = t("dc_jobs_headline", { rate: num(v.unemployment), month });
  const lines = [];
  if (v.unemploymentYearAgo != null) {
    const diff = Math.round((v.unemployment - v.unemploymentYearAgo) * 10) / 10;
    lines.push(ln(t(diff > 0 ? "dc_jobs_cmp_year_up" : diff < 0 ? "dc_jobs_cmp_year_down" : "dc_jobs_cmp_year_same", { rate: num(v.unemploymentYearAgo) })));
  }
  return answer("jobs", "data", { status: statusOf([r]), headline, lines, sources: [{ r, period: month, coverage: t("cov_national") }], actions,
    notes: p.states.length ? [t("aq_national_only")] : [],
    share: { text: shareText(headline, shortSrc(r, month)), hash: buildHash("discover", { topic: "jobs" }) } });
}

async function transport(p, c) {
  const r = await c.data.vehicles();
  const actions = [link("car-front", "aq_open_vehicles", "discover", { topic: "transport" })];
  if (!ok(r)) return unavailable("transport", "dc_veh_unavailable", r, actions);
  const v = r.value, month = fmtMonth(v.month, lang());
  const headline = v.evShare != null ? t("dc_veh_headline", { total: fmtNum(v.total, 0, lang()), month, share: num(v.evShare) }) : t("dc_veh_headline_no_ev", { total: fmtNum(v.total, 0, lang()), month });
  return answer("transport", "data", { status: statusOf([r]), headline, sources: [{ r, period: month, coverage: t("cov_national") }], actions,
    share: { text: shareText(headline, shortSrc(r, month)), hash: buildHash("discover", { topic: "transport" }) } });
}

/* ---------------------------------------------------------------- Living topics */

async function income(p, c) {
  const { ids, fromArea } = whichStates(p, c.area, 1);
  const district = ids.length && !p.states.length && c.area && c.area.district ? c.area.district : null;
  const [r, rd] = await Promise.all([c.data.income(), district ? c.data.districtIncome(ids[0], district) : Promise.resolve(null)]);
  const actions = [link("wallet", "aq_open_income", "discover", { topic: "income" })];
  if (!ok(r)) return unavailable("income", "lv_inc_unavailable", r, actions);
  const v = r.value, year = v.date.slice(0, 4), period = t("lv_period_survey", { year });
  const headline = t("aq_inc_head", { median: rm(v.median, 0), year });
  const lines = [ln(t("aq_inc_mean", { mean: rm(v.mean, 0) }))];
  const sources = [{ r, period, coverage: t("lv_cov_households") }];
  if (district && ok(rd)) {
    lines.push(ln(t("lv_inc_district", { district: rd.value.district, state: stateName(ids[0]), amount: rm(rd.value.median, 0) })));
    sources.push({ r: rd, period: t("lv_period_wave"), coverage: t("lv_cov_district", { district: rd.value.district }) });
  } else if (district) lines.push(ln(t("lv_inc_district_missing", { district })));
  return answer("income", "data", { status: statusOf([r, rd]), headline, lines, sources, actions,
    notes: p.states.length ? [t("aq_inc_national")] : fromArea && district ? [areaNote(ids, p)] : [],
    share: { text: shareText(headline, shortSrc(r, period)), hash: buildHash("discover", { topic: "income" }) } });
}

/* "Is my pay keeping up?": the official comparison of household income and prices, plus the calculator for the person's own pay. */
async function payCheck(p, c) {
  const [inc, cpi] = await Promise.all([c.data.income(), c.data.cpiDetail()]);
  const actions = [link("calculator", "aq_open_pay", "calculations", { calc: "pay" })];
  if (!ok(inc) || !ok(cpi)) return unavailable("pay_check", "cpi_unavailable", ok(inc) ? cpi : inc, actions);
  const hp = deriveHouseholdPower(inc.value, cpi.value);
  if (!hp) return answer("pay_check", "limit", { headline: t("aq_pay_none"), actions, notes: [t("aq_pay_own")] });
  const headline = t(hp.realPct > 0.5 ? "lv_hp_more" : hp.realPct < -0.5 ? "lv_hp_less" : "lv_hp_even", { from: hp.fromYear, to: hp.toYear, pct: num(Math.abs(hp.realPct)) });
  const sg = (n) => (n > 0 ? "+" : n < 0 ? "−" : "") + num(Math.abs(n)) + "%";
  return answer("pay_check", "estimate", {
    status: "estimate", headline,
    lines: [ln(t("aq_pay_income", { from: hp.fromYear, to: hp.toYear, pct: sg(hp.incomePct) }), srcOf(inc, t("lv_period_survey", { year: hp.toYear }))),
      ln(t("aq_pay_prices", { from: hp.fromYear, to: hp.toYear, pct: sg(hp.pricePct) }), srcOf(cpi, fmtMonth(cpi.value.month, lang())))],
    notes: [t("aq_pay_own"), t("aq_calc_note")],
    sources: [{ r: inc, period: t("lv_period_survey", { year: hp.toYear }), coverage: t("lv_cov_households") }, { r: cpi, period: fmtMonth(cpi.value.month, lang()), coverage: t("cov_national") }],
    actions, share: { text: shareText(headline, shortSrc(inc), shortSrc(cpi, fmtMonth(cpi.value.month, lang()))), hash: buildHash("calculations", { calc: "pay" }) } });
}

async function groceries(p, c) {
  const r = await c.data.groceries();
  const actions = [link("shopping-basket", "aq_open_groceries", "grocery")];
  if (!ok(r)) return unavailable("groceries", "lv_gro_unavailable", r, actions);
  const g = r.value, bc = basketChange(g), when = fmtDate(g.asOf, lang());
  if (!bc) return answer("groceries", "limit", { headline: t("aq_gro_none"), actions, notes: [t("lv_gro_scope", { date: when })] });
  const mo = (m) => fmtMonth(m + "-01", lang());
  const headline = t(bc.pct > 0 ? "lv_gro_basket_up" : bc.pct < 0 ? "lv_gro_basket_down" : "lv_gro_basket_flat", { pct: num(Math.abs(bc.pct)), from: mo(bc.fromMonth), to: mo(bc.toMonth), n: g.basket.n || g.items.length });
  const notes = [t("lv_gro_scope", { date: when }), t("aq_gro_estimate")];
  if (p.cmp || p.states.length) notes.push(t("aq_gro_places"));
  const period = t("lv_gro_period", { from: mo(g.months[0]), to: mo(g.months[g.months.length - 1]) });
  return answer("groceries", "estimate", { status: "estimate", headline, notes, sources: [{ r, period, coverage: t("lv_gro_coverage") }], actions,
    share: { text: shareText(headline, shortSrc(r, t("aq_data_up_to", { date: when }))), hash: buildHash("grocery") } });
}

/* ---------------------------------------------------------------- weather */

async function weather(p, c) {
  const id = p.states[0] || (c.area && c.area.state) || null;
  const settings = link("map-pin", "choose_state", "settings");
  if (!id) return answer("weather", "needs_area", { headline: t("wx_choose"), actions: [settings] });
  const st = stateById(id), r = await c.data.weather(id);
  if (!ok(r)) return unavailable("weather", "wx_unavailable", r, []);
  const v = r.value, d = describeCode(v.code);
  const headline = t("aq_wx_head", { cond: t(d.key), temp: v.temp, capital: st.capital, state: st.name });
  const bits = [];
  if (v.high != null && v.low != null) bits.push(t("wx_range", { high: Math.round(v.high), low: Math.round(v.low) }));
  if (v.rainChance != null) bits.push(t("wx_rain", { pct: Math.round(v.rainChance) }));
  const notes = [t("wx_explain")];
  if (!p.states.length) notes.push(areaNote([id], p));
  return answer("weather", "data", { status: statusOf([r]), headline, lines: bits.length ? [ln(bits.join(" · "))] : [],
    sources: [{ r, period: t("wx_period"), coverage: t("wx_coverage", { capital: st.capital, state: st.name }) }], notes,
    actions: [], share: { text: shareText(headline, shortSrc(r, fmtDate(v.time.slice(0, 10), lang()))), hash: askHash(p, p.states.length ? null : id) } });
}

/* ---------------------------------------------------------------- "what is happening today": a short summary of the Home cards */

async function today(p, c) {
  const area = c.area && stateById(c.area.state) ? c.area : null;
  const [f, cpi, jobsR, hol, wx] = await Promise.all([c.data.fuel(), c.data.cpi(), c.data.jobs(), c.data.holiday(area ? area.state : null), area ? c.data.weather(area.state) : Promise.resolve(null)]);
  const lines = [], missing = [], rs = [];
  if (ok(f)) {
    const date = fmtDate(f.value.date, lang());
    lines.push(ln(t("aq_fuel_head", { price: rm(f.value.ron95), date }) + (f.value.budi95 != null ? " " + t("aq_fuel_budi_short", { price: rm(f.value.budi95) }) : ""), srcOf(f, t("fuel_effective", { date }))));
    rs.push(f);
  } else missing.push(t("aq_n_fuel"));
  if (ok(cpi)) {
    const pc = cpi.value.pct;
    lines.push(ln(t(pc > 0 ? "cpi_up" : pc < 0 ? "cpi_down" : "cpi_flat", { pct: num(Math.abs(pc)) }), srcOf(cpi, fmtMonth(cpi.value.month, lang()))));
    rs.push(cpi);
  } else missing.push(t("aq_n_cpi"));
  if (ok(jobsR)) { lines.push(ln(t("jobs_rate", { rate: num(jobsR.value.rate) }), srcOf(jobsR, fmtMonth(jobsR.value.month, lang())))); rs.push(jobsR); } else missing.push(t("aq_n_jobs"));
  if (ok(hol)) {
    const n = hol.value.inDays, when = n === 0 ? t("when_today") : n === 1 ? t("when_tomorrow") : t("when_days", { n });
    lines.push(ln(t("holiday_next", { name: hol.value.name, date: fmtDayMonth(hol.value.date, lang()), when }), srcOf(hol, (area ? t("hol_scope_state", { state: stateById(area.state).name }) : t("hol_scope_national")))));
    rs.push(hol);
  }
  if (area) {
    if (ok(wx)) {
      const st = stateById(area.state), d = describeCode(wx.value.code);
      lines.push(ln(t("aq_wx_head", { cond: t(d.key), temp: wx.value.temp, capital: st.capital, state: st.name }), srcOf(wx, fmtDate(wx.value.time.slice(0, 10), lang()))));
      rs.push(wx);
    } else missing.push(t("aq_n_weather"));
  }
  if (!lines.length) return unavailable("today", "brief_unavailable", f || { reason: "bad_data" }, [link("house", "aq_open_home", "home")]);
  const notes = missing.length ? [t("aq_today_missing", { items: missing.join(", ") })] : [];
  const headline = t("aq_today_head", { date: fmtWeekdayDate(todayMY(c.now()), lang()) });
  return answer("today", "summary", { status: statusOf(rs), headline, lines, notes,
    actions: [link("fuel", "aq_open_fuel", "home"), link("briefcase", "aq_open_jobs", "discover", { topic: "jobs" })],
    share: { text: shareText(headline + " " + lines.slice(0, 3).map((x) => x.text).join(" ")), hash: askHash(p, area ? area.state : null) } });
}

/* ---------------------------------------------------------------- history: how a figure moved over a period (ask-history.js does the sums) */

const PERIOD_KEYS = { day: ["aq_p_day1", "aq_p_days"], week: ["aq_p_week1", "aq_p_weeks"], month: ["aq_p_month1", "aq_p_months"], year: ["aq_p_year1", "aq_p_years"] };
const periodPhrase = (n, unit) => { const [one, many] = PERIOD_KEYS[unit]; return n === 1 ? t(one) : t(many, { n }); };

async function fuelHistoryAnswer(p, c) {
  const h = p.history, phrase = periodPhrase(h.n, h.unit);
  const actions = [link("fuel", "aq_open_fuel", "home")];
  const r = await c.data.fuelDetail();
  if (!ok(r)) return unavailable("fuel_history", "fuel_unavailable", r, actions);
  const v = r.value, period = t("fuel_effective", { date: fmtDate(v.date, lang()) });
  const cmp = fuelHistory(v.history, Math.min(h.days, 364), v.date);
  const notes = [t("aq_hist_not_forecast")];
  if (h.assumed) notes.unshift(t("aq_hist_assumed", { period: phrase }));
  if (cmp && cmp.clipped) notes.push(t("aq_hist_clipped", { date: fmtDate(cmp.from.date, lang()) }));
  const sources = [{ r, period, coverage: t("cov_national") }];
  if (!cmp) return answer("fuel_history", "limit", { headline: t("aq_hist_fuel_none", { period: phrase }), notes: [t("aq_hist_kept_52")], sources, actions });
  const headline = cmp.change === 0 ? t("aq_hist_fuel_same", { period: phrase })
    : t(cmp.change > 0 ? "aq_hist_fuel_up" : "aq_hist_fuel_down", { amount: rm(Math.abs(cmp.change)), pct: num(Math.abs(cmp.pct)), period: phrase });
  const lines = [
    ln(t("aq_hist_fuel_then", { from: fmtDate(cmp.from.date, lang()), then: rm(cmp.from.ron95), to: fmtDate(cmp.to.date, lang()), now: rm(cmp.to.ron95) }), srcOf(r, period)),
    ln(t("aq_hist_fuel_steps", { steps: cmp.steps, up: cmp.up, down: cmp.down, same: cmp.same })),
    ln(t("aq_hist_fuel_range", { max: rm(cmp.max.ron95), maxDate: fmtDate(cmp.max.date, lang()), min: rm(cmp.min.ron95), minDate: fmtDate(cmp.min.date, lang()) })),
    ln(t("aq_hist_trend_" + cmp.trend)),
  ];
  return answer("fuel_history", "estimate", { status: "estimate", headline, lines, notes, sources, actions,
    share: { text: shareText(headline, shortSrc(r, period)), hash: askHash(p, null) } });
}

async function inflationHistoryAnswer(p, c) {
  const h = p.history, phrase = periodPhrase(h.n, h.unit);
  const actions = [link("trending-up", "aq_open_cpi", "discover", { topic: "inflation" })];
  const r = await c.data.cpiDetail();
  if (!ok(r)) return unavailable("inflation_history", "cpi_unavailable", r, actions);
  const v = r.value, month = fmtMonth(v.month, lang());
  const months = Math.min(Math.max(1, Math.round(h.days / 30)), 120);
  const cmp = inflationHistory(v.idx, v.month.slice(0, 7), months);
  const notes = [t("aq_hist_not_forecast"), t("aq_hist_monthly")];
  const sources = [{ r, period: month, coverage: t("cov_national") }];
  if (!cmp) return answer("inflation_history", "limit", { headline: t("aq_hist_cpi_none", { period: phrase }), notes, sources, actions });
  const fromM = fmtMonth(cmp.from + "-01", lang()), toM = fmtMonth(cmp.to + "-01", lang());
  const key = cmp.change > 0 ? "aq_hist_cpi_up" : cmp.change < 0 ? "aq_hist_cpi_down" : "aq_hist_cpi_same";
  const headline = t(key, { period: phrase, from: num(cmp.fromRate), fromM, to: num(cmp.toRate), toM });
  const lines = [ln(t("aq_hist_cpi_steps", { up: cmp.up, down: cmp.down, same: cmp.same })), ln(t("aq_hist_trend_" + cmp.trend))];
  return answer("inflation_history", "estimate", { status: "estimate", headline, lines, notes, sources, actions,
    share: { text: shareText(headline, shortSrc(r, month)), hash: askHash(p, null) } });
}

/* ---------------------------------------------------------------- the rest */

const settingsAnswer = (p) => answer("settings", "data", { headline: t("aq_settings"), actions: [link("settings", "aq_open_settings", "settings")] });
const helpAnswer = () => answer("help", "help", { headline: t("aq_help_head"), lines: [ln(t("aq_help_1")), ln(t("aq_help_2")), ln(t("aq_help_3"))], suggest: true });
const unsupportedAnswer = (p) => answer("unsupported", "limit", { headline: t("aq_unsupported", { topic: p.unsupported }), notes: [t("aq_unsupported_note")], suggest: true });
/* Where to look when the words are near a topic: the page that holds it, as links (no guessing: only topics we have). */
const RELATED = {
  fuel: () => link("fuel", "aq_open_fuel", "home"),
  inflation: () => link("trending-up", "aq_open_cpi", "discover", { topic: "inflation" }),
  groceries: () => link("shopping-basket", "aq_open_groceries", "grocery"),
  weather: () => link("house", "aq_open_weather", "home"),
  population: () => link("users", "aq_open_pop", "discover", { topic: "population" }),
  gdp: () => link("landmark", "aq_open_gdp", "discover", { topic: "gdp" }),
  jobs: () => link("briefcase", "aq_open_jobs", "discover", { topic: "jobs" }),
  income: () => link("wallet", "aq_open_income", "discover", { topic: "income" }),
  transport: () => link("car-front", "aq_open_vehicles", "discover", { topic: "transport" }),
};
/* When nothing matched: the closest fix to the words ("Did you mean"), the related pages, and the popular questions below. */
const nomatchAnswer = (p) => {
  const fix = didYouMean(p.input);
  const related = relatedTopics(p.input).map((k) => RELATED[k] && RELATED[k]()).filter(Boolean);
  const notes = [t("aq_nomatch_note")];
  if (related.length) notes.push(t("aq_related_note"));
  return answer(null, "nomatch", { headline: t("aq_nomatch"), notes, actions: related, suggest: true, didYouMean: fix ? { text: fix } : null });
};

const BUILDERS = {
  fuel, fuel_fill: fuelFillAnswer, inflation, cheaper_state: cheaperState, compare_states: compareStates, population, gdp, jobs, transport,
  income, pay_check: payCheck, groceries, weather, today, settings: settingsAnswer, help: helpAnswer, unsupported: unsupportedAnswer,
  fuel_history: fuelHistoryAnswer, inflation_history: inflationHistoryAnswer,
};

/* parsed: the result of parseQuestion(). deps: { data, area, now }. Never throws. */
export async function buildAnswer(parsed, { data, area = null, now = () => new Date() }) {
  const build = parsed && parsed.intent && BUILDERS[parsed.intent];
  if (!build) return { ...nomatchAnswer(parsed || { input: "" }), corrections: [] };
  try {
    const a = await build(parsed, { data, area, now });
    return { ...a, corrections: parsed.corrections || [] };
  } catch {
    return { ...unavailable(parsed.intent, "err_generic", { reason: "bad_data" }), corrections: [] };
  }
}

/* Share text for a card that is not an answer (the Home petrol card, the Living inflation card): the same wording as the answers. */
export function fuelInsightText(r) {
  if (!ok(r)) return null;
  const v = r.value, date = fmtDate(v.date, lang()), period = t("fuel_effective", { date });
  return shareText(t("aq_fuel_head", { price: rm(v.ron95), date }) + (v.budi95 != null ? " " + t("aq_fuel_budi_short", { price: rm(v.budi95) }) : ""), shortSrc(r, period));
}
export function cpiInsightText(r) {
  if (!ok(r)) return null;
  const v = r.value, month = fmtMonth(v.month, lang());
  return shareText(t(v.pct > 0 ? "cpi_up" : v.pct < 0 ? "cpi_down" : "cpi_flat", { pct: num(Math.abs(v.pct)) }), shortSrc(r, month));
}
