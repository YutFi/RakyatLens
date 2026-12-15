/* Discover: Malaysia's numbers in five categories (Economy, living costs and jobs; Population and society; Transport and vehicles;
 * Environment; State comparisons). The inflation and household income cards came from the old Living screen. Each card leads with the insight in one sentence, then a few compact figures, then the
 * source line (source, period, coverage, status), then a chart where it helps (hover on a laptop, tap on a phone, for the exact
 * value), then "See details": the plain explanation, what it means, why it matters, how it compares, the licence, and Share.
 *
 * Old links still land here: #/discover?topic=gdp scrolls to that card, #/discover?topic=states&states=selangor,johor opens the
 * comparison with those states, and #/discover?topic=districts&dstate=johor opens that state's districts. Cards load on their
 * own, so a slow or failed source never blocks the others, and a missing figure says so instead of showing a number. */
import { t, getLang } from "../i18n.js";
import { h, icon, chip, sourceLine, unavailableBox, skeleton, packRows } from "../ui.js";
import { fmtMonth, fmtDate, fmtNum } from "../format.js";
import { STATES, stateById } from "../areas.js";
import { buildHash } from "../router.js";
import {
  explainPopulation, explainGdp, explainLabour, explainVehicles, explainStates, explainDistricts, explainAir,
  MAX_COMPARE, parseStates, topicFrom, shareOrCopy,
} from "../discover.js";
import {
  liveChart, explainBlock, dropChart, destroyCharts, followTheme, people, peopleParts, formatter, signed, say,
} from "./calc-facts.js";
import { validArea } from "../area-priority.js";
import { compareCpi, compareIncome } from "../derive-living.js";
import { rm } from "./kit.js";

let wanted = null;   // the card a link asked for (scrolled to once it is in place)

const META = {
  gdp: { icon: "landmark", titleKey: "dc_gdp_title" },
  jobs: { icon: "briefcase", titleKey: "dc_jobs_title" },
  population: { icon: "users", titleKey: "dc_pop_title" },
  districts: { icon: "compass", titleKey: "dc_dist_title" },
  transport: { icon: "car-front", titleKey: "dc_veh_title" },
  inflation: { icon: "trending-up", titleKey: "lv_cpi_title" },
  income: { icon: "wallet", titleKey: "lv_inc_title" },
  air: { icon: "wind", titleKey: "dc_air_title" },
  states: { icon: "map-pin", titleKey: "dc_states_title" },
};

/* The six categories, in order. Each card has an id (its anchor and deep link) and a loader in BUILD below. */
const CATEGORIES = [
  { id: "economy", icon: "landmark", titleKey: "dcat_econ_title", blurbKey: "dcat_econ_blurb", cards: ["gdp", "jobs", "inflation", "income"] },
  { id: "population", icon: "users", titleKey: "dcat_pop_title", blurbKey: "dcat_pop_blurb", cards: ["population", "districts"] },
  { id: "transport", icon: "car-front", titleKey: "dcat_transport_title", blurbKey: "dcat_transport_blurb", cards: ["transport"] },
  { id: "environment", icon: "wind", titleKey: "dcat_env_title", blurbKey: "dcat_env_blurb", cards: ["air"] },
  { id: "states", icon: "map-pin", titleKey: "dcat_states_title", blurbKey: "dcat_states_blurb", cards: ["states"] },
];

/* ---------------------------------------------------------------- building blocks */

const lead = (text) => h("p", { class: "rl-dc__lead" }, text);
const statRow = () => h("dl", { class: "rl-dc__stats" });
const stat = (label, value, unit) => h("div", { class: "rl-dc__stat" },
  h("dt", { class: "rl-dc__stat-label" }, label),
  h("dd", { class: "rl-dc__stat-val" }, h("span", { class: "rl-stat__value" }, value), unit ? [" ", h("span", { class: "rl-fig__unit" }, unit)] : null));
const chipFor = (r) => (r.status !== "latest" ? r.status : null);
const pctText = (x, lang) => (x == null ? "–" : signed(x, lang));   // signed() already adds the % sign

/* One card. o = { insight, stats, source, chart, details, chip, off }: every part is a node (or null). The order is the
 * point of the design: the insight first, then the figures, the source, the chart, and the details last, each after a thin line. */
function shell(topic, o) {
  const m = META[topic], headId = "dc-h-" + topic;
  return h("article", { class: "rl-card rl-fcard rl-dcard" + (o.off ? " rl-fcard--off" : ""), "aria-labelledby": headId },
    h("div", { class: "rl-card__head" },
      h("h3", { class: "rl-card__title", id: headId, tabindex: "-1" }, icon(m.icon), t(m.titleKey)),
      o.chip ? chip(o.chip) : null),
    h("div", { class: "rl-fcard__sec" }, o.insight || null, o.stats || null, o.source || null),
    o.chart ? h("div", { class: "rl-fcard__sec" }, o.chart) : null,
    h("div", { class: "rl-fcard__sec" },
      h("details", { class: "rl-more" },
        h("summary", { class: "rl-more__sum" }, h("span", {}, t("dc_hc_open")), icon("chevron-down")),
        h("div", { class: "rl-more__body rl-fcard__more" }, o.details || null))));
}

/* A card whose figure is missing: it says so (never a number), and its details say why and offer Try again. */
function unavail(topic, titleKey, reason, retry) {
  return shell(topic, { off: true, chip: "unavailable", insight: h("p", { class: "rl-stat__plain" }, t("dc_hc_off")),
    details: unavailableBox(titleKey, reason, retry) });
}

/* Share: the phone's own sheet, else copy the link, else show it to copy by hand. The link opens this card on Discover. */
function shareControl(topic, headline, extra) {
  const status = h("p", { class: "rl-stat__source rl-dc__status", role: "status" });
  const btn = h("button", { class: "rl-btn rl-btn--secondary rl-btn--small", type: "button", onclick: async () => {
    const url = location.origin + location.pathname + buildHash("discover", { topic, ...(extra ? extra() : {}) });
    const res = await shareOrCopy(navigator, { title: t("tab_discover") + " | RakyatLens", text: t("dc_share_text", { headline: headline() }), url });
    status.textContent = res === "shared" ? t("dc_shared") : res === "copied" ? t("dc_copied") : res === "manual" ? t("dc_manual") + " " + url : "";
  } }, icon("share-2"), t("dc_share"));
  return h("div", { class: "rl-dc__share" }, btn, status);
}

/* Each card is a slot that loads its own data: a skeleton first, then the card. A failure shows its own box. */
function slot(ctx, topic, build) {
  const m = META[topic];
  const loading = () => h("article", { class: "rl-card rl-fcard rl-card--loading", "aria-busy": "true" },
    h("div", { class: "rl-card__head" }, h("h3", { class: "rl-card__title" }, icon(m.icon), t(m.titleKey))),
    skeleton("rl-skeleton--lg"), skeleton("rl-skeleton--sm"));
  const host = h("div", { class: "rl-slot", id: "dc-" + topic }, loading());
  const run = () => {
    host.replaceChildren(loading());
    build(() => { ctx.data.forget(); run(); }).then((el) => {
      if (!ctx.alive() || !el) return;
      host.replaceChildren(el);
      if (topic === wanted) focusCard(host);
    }).catch((e) => {
      console.error(e);
      if (ctx.alive()) host.replaceChildren(unavail(topic, "err_generic", "bad_data", () => { ctx.data.forget(); run(); }));
    });
  };
  run();
  return host;
}

/* A link to one card: bring it to the top, clear of the sticky header, and focus its heading. */
function focusCard(host) {
  host.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  const hd = host.querySelector("h3"); if (hd) hd.focus({ preventScroll: true });
}

const qLabel = (d) => `Q${Math.floor((Number(d.slice(5, 7)) - 1) / 3) + 1} ${d.slice(0, 4)}`;

/* ---------------------------------------------------------------- Economy and jobs */

async function gdpCard(ctx, retry) {
  const r = await ctx.data.gdp(), lang = getLang();
  if (r.status === "unavailable") return unavail("gdp", "dc_gdp_unavailable", r.reason, retry);
  const v = r.value, ex = explainGdp(v, formatter(lang)), q = { q: v.q, year: v.year };
  const headline = v.yoyPct == null ? t("dc_gdp_headline_none", { ...q, level: fmtNum(v.level / 1000, 1, lang) })
    : t(v.yoyPct > 0.05 ? "dc_gdp_headline_up" : v.yoyPct < -0.05 ? "dc_gdp_headline_down" : "dc_gdp_headline_same", { ...q, pct: fmtNum(Math.abs(v.yoyPct), 1, lang) });
  const stats = statRow();
  stats.append(stat(t("dc_stat_growth"), pctText(v.yoyPct, lang)), stat(t("dc_stat_level"), fmtNum(v.level / 1000, 1, lang), "RM " + t("dc_billion")));
  const details = [];
  if (ex.compare[1]) details.push(h("p", { class: "rl-stat__plain" }, say(ex.compare[1])));
  details.push(explainBlock(ex, r), shareControl("gdp", () => headline));
  return shell("gdp", {
    chip: chipFor(r), insight: lead(headline), stats,
    source: sourceLine(r, { period: t("dc_period_quarter", q), coverage: t("cov_national") }),
    chart: v.growth.length ? liveChart(ctx, {
      alt: t("dc_gdp_chart_alt", { n: v.growth.length }),
      spec: () => ({ type: "bar", labels: v.growth.map((g) => qLabel(g[0])), series: [{ label: t("dc_gdp_chart_label"), data: v.growth.map((g) => g[1]) }], unit: "%", digits: 1 }),
      caption: t("dc_gdp_chart_label"), heads: [t("dc_col_period"), t("dc_gdp_chart_label")],
      rows: v.growth.map((g) => [qLabel(g[0]), signed(g[1], lang)]),
    }) : null,
    details,
  });
}

async function jobsCard(ctx, retry) {
  const r = await ctx.data.labour(), lang = getLang();
  if (r.status === "unavailable") return unavail("jobs", "dc_jobs_unavailable", r.reason, retry);
  const v = r.value, ex = explainLabour(v, formatter(lang)), month = fmtMonth(v.month, lang);
  const headline = t("dc_jobs_headline", { rate: fmtNum(v.unemployment, 1, lang), month });
  const stats = statRow();
  stats.append(stat(t("dc_stat_unemp"), fmtNum(v.unemployment, 1, lang), "%"),
    stat(t("dc_stat_part"), fmtNum(v.participation, 1, lang), "%"),
    stat(t("dc_stat_emp"), people(v.employed, lang)));
  return shell("jobs", {
    chip: chipFor(r), insight: lead(headline), stats,
    source: sourceLine(r, { period: month, coverage: t("cov_national") }),
    chart: liveChart(ctx, {
      alt: t("dc_jobs_chart_alt", { n: v.series.length }),
      spec: () => ({ type: "line", labels: v.series.map((p) => fmtMonth(p[0], lang)), series: [{ label: t("dc_jobs_chart_label"), data: v.series.map((p) => p[1]) }], unit: "%", digits: 1 }),
      caption: t("dc_jobs_chart_label"), heads: [t("dc_col_period"), t("dc_jobs_chart_label")],
      rows: v.series.slice(-12).map((p) => [fmtMonth(p[0], lang), fmtNum(p[1], 1, lang) + "%"]),
    }),
    details: [ex.compare[0] ? h("p", { class: "rl-stat__plain" }, say(ex.compare[0])) : null, explainBlock(ex, r), shareControl("jobs", () => headline)],
  });
}

/* ---------------------------------------------------------------- Population and society */

async function populationCard(ctx, retry) {
  const r = await ctx.data.population(), lang = getLang();
  if (r.status === "unavailable") return unavail("population", "dc_pop_unavailable", r.reason, retry);
  const v = r.value, ex = explainPopulation(v, formatter(lang)), pp = peopleParts(v.thousands, lang);
  const headline = t("dc_pop_headline", { people: people(v.thousands, lang) });
  const stats = statRow();
  stats.append(stat(t("dc_col_people"), pp.num, pp.unit), stat(t("dc_col_change"), pctText(v.yearChangePct, lang)));
  return shell("population", {
    chip: chipFor(r), insight: lead(headline), stats,
    source: sourceLine(r, { period: t("dc_period_year", { year: v.year }), coverage: t("cov_national") }),
    chart: liveChart(ctx, {
      alt: t("dc_pop_chart_alt", { from: v.series[0][0], to: v.series[v.series.length - 1][0] }),
      spec: () => ({ type: "line", labels: v.series.map((p) => String(p[0])), series: [{ label: t("dc_pop_chart_label"), data: v.series.map((p) => p[1] / 1000) }], digits: 1 }),
      caption: t("dc_pop_chart_label"), heads: [t("dc_col_year"), t("dc_pop_chart_label")],
      rows: v.series.slice(-10).map((p) => [String(p[0]), fmtNum(p[1] / 1000, 2, lang)]),
    }),
    details: [ex.compare[0] ? h("p", { class: "rl-stat__plain" }, say(ex.compare[0])) : null, explainBlock(ex, r), shareControl("population", () => headline)],
  });
}

/* The districts of one state, the person picks the state. Its figures and chart update in place. */
async function districtsCard(ctx) {
  const lang = getLang(), f = formatter(lang), area = validArea(ctx.store.getArea());
  let current = stateById(ctx.params.dstate || "") ? ctx.params.dstate : (area ? area.state : "");
  let showAll = false, token = 0;
  const insight = lead(t("dc_dist_pick")), stats = statRow(), source = h("div"), chartHost = h("div");
  const listHost = h("div", { class: "rl-dc__results", "aria-live": "polite" }), explainHost = h("div");
  const select = h("select", { class: "rl-select", id: "dc-dist-state", onchange: () => { current = select.value; showAll = false; load(); } },
    h("option", { value: "" }, t("dc_dist_choose")),
    STATES.map((s) => h("option", { value: s.id, selected: s.id === current }, s.name)));

  async function load() {
    const mine = ++token;
    dropChart(chartHost); chartHost.replaceChildren(); source.replaceChildren(); explainHost.replaceChildren(); stats.replaceChildren();
    const st = stateById(current);
    if (!st) { insight.textContent = t("dc_dist_pick"); listHost.replaceChildren(); return; }
    listHost.replaceChildren(skeleton("rl-skeleton--md"));
    const r = await ctx.data.districtPopulation(current).catch(() => null);
    if (mine !== token || !ctx.alive()) return;
    if (!r || r.status === "unavailable") {
      insight.textContent = t("dc_dist_unavailable");
      listHost.replaceChildren(unavailableBox("dc_dist_unavailable", r ? r.reason : "bad_data", () => { ctx.data.forget(); load(); }));
      return;
    }
    const d = r.value;
    if (!d.rows.length) {
      insight.textContent = t("dc_dist_none", { state: st.name });
      listHost.replaceChildren();
      source.replaceChildren(sourceLine(r, { period: t("dc_period_year", { year: d.year }), coverage: t("dc_dist_cov", { state: st.name }) }));
      return;
    }
    const big = d.rows[0], total = d.rows.reduce((a, x) => a + x.pop, 0);
    const ex = explainDistricts(d, f);
    insight.textContent = t("dc_dist_cmp_big", { name: big.name, pct: f.n(big.pop / total * 100, 0) });
    stats.append(stat(t("dc_stat_biggest"), big.name), stat(t("dc_col_people"), people(big.pop, lang)), stat(t("dc_stat_listed"), String(d.rows.length)));
    source.replaceChildren(sourceLine(r, { period: t("dc_period_year", { year: d.year }), coverage: t("dc_dist_cov", { state: st.name }) }));
    const shown = showAll ? d.rows : d.rows.slice(0, 8);
    listHost.replaceChildren(h("div", { class: "rl-fgroup" },
      h("p", { class: "rl-fgroup__name" }, st.name),
      h("ul", { class: "rl-bullets" }, shown.map((x) => h("li", {},
        x.name + ": " + people(x.pop, lang) + (x.yearChangePct == null ? "" : " · " + t("dc_dist_change", { pct: signed(x.yearChangePct, lang) }))))),
      d.rows.length > 8 ? h("button", { class: "rl-btn rl-btn--secondary rl-btn--small rl-btn--gap", type: "button", onclick: () => { showAll = !showAll; load(); } },
        showAll ? t("dc_dist_less") : t("dc_dist_more", { n: d.rows.length })) : null));
    const top10 = d.rows.slice(0, 10);
    chartHost.replaceChildren(liveChart(ctx, {
      alt: t("dc_dist_chart_alt", { n: top10.length, state: st.name }), tall: true,
      spec: () => ({ type: "bar", horizontal: true, labels: top10.map((x) => x.name), series: [{ label: t("dc_dist_chart_label"), data: top10.map((x) => x.pop) }], digits: 0 }),
      caption: t("dc_dist_chart_label"), heads: [t("dc_col_district"), t("dc_dist_chart_label")],
      rows: top10.map((x) => [x.name, fmtNum(x.pop, 1, lang)]),
    }));
    explainHost.replaceChildren(explainBlock(ex, r));
  }

  const card = shell("districts", {
    insight, stats, source, chart: chartHost,
    details: [h("label", { class: "rl-label", for: "dc-dist-state" }, t("dc_dist_state")), select, listHost, explainHost,
      shareControl("districts", () => t("dc_dist_title") + ": " + ((stateById(current) || {}).name || "") + ".", () => ({ dstate: current }))],
  });
  await load();
  return card;
}

/* ---------------------------------------------------------------- Transport and vehicles */

async function vehiclesCard(ctx, retry) {
  const r = await ctx.data.vehicles(), lang = getLang();
  if (r.status === "unavailable") return unavail("transport", "dc_veh_unavailable", r.reason, retry);
  const v = r.value, ex = explainVehicles(v, formatter(lang)), month = fmtMonth(v.month, lang), total = fmtNum(v.total, 0, lang);
  const headline = v.evShare == null ? t("dc_veh_headline_no_ev", { total, month }) : t("dc_veh_headline", { total, month, share: fmtNum(v.evShare, 1, lang) });
  const stats = statRow();
  stats.append(stat(t("dc_stat_total"), total), stat(t("dc_stat_ev"), v.evShare == null ? "–" : fmtNum(v.evShare, 1, lang), v.evShare == null ? null : "%"));
  return shell("transport", {
    chip: chipFor(r), insight: lead(headline), stats,
    source: sourceLine(r, { period: month, coverage: t("cov_national") }),
    chart: v.series.length > 1 ? liveChart(ctx, {
      alt: t("dc_veh_chart_alt", { n: v.series.length }),
      spec: () => ({ type: "line", labels: v.series.map((p) => fmtMonth(p[0], lang)), series: [{ label: t("dc_veh_chart_label"), data: v.series.map((p) => p[1]) }], unit: "%", digits: 1 }),
      caption: t("dc_veh_chart_label"), heads: [t("dc_col_period"), t("dc_veh_chart_label")],
      rows: v.series.slice(-12).map((p) => [fmtMonth(p[0], lang), fmtNum(p[1], 1, lang) + "%"]),
    }) : null,
    details: [ex.compare[0] ? h("p", { class: "rl-stat__plain" }, say(ex.compare[0])) : null, explainBlock(ex, r), shareControl("transport", () => headline)],
  });
}

/* ---------------------------------------------------------------- Environment: air quality by state (a model estimate) */

async function airCard(ctx, retry) {
  const r = await ctx.data.airStates(), lang = getLang();
  if (r.status === "unavailable") return unavail("air", "dc_air_unavailable", r.reason, retry);
  const v = r.value, f = formatter(lang), ex = explainAir(v, f), worst = v.rows[0];
  const level = t("dc_air_lvl_" + (worst.level || "good"));
  const headline = t("dc_air_headline", { state: worst.name, aqi: fmtNum(worst.aqi, 0, lang), level });
  const stats = statRow();
  stats.append(stat(t("dc_stat_worst"), fmtNum(worst.aqi, 0, lang), "AQI"), stat(t("dc_stat_cities"), String(v.rows.length)));
  const when = fmtDate(new Date(v.updatedMs).toISOString().slice(0, 10), lang);
  return shell("air", {
    chip: chipFor(r), insight: lead(headline), stats,
    source: sourceLine(r, { period: when, coverage: t("dc_air_cov") }),
    chart: liveChart(ctx, {
      alt: t("dc_air_chart_alt", { n: v.rows.length }), tall: true,
      spec: () => ({ type: "bar", horizontal: true, labels: v.rows.map((x) => x.name), series: [{ label: t("dc_air_chart_label"), data: v.rows.map((x) => x.aqi) }], digits: 0 }),
      caption: t("dc_air_chart_label"), heads: [t("dc_col_state"), t("dc_air_chart_label")],
      rows: v.rows.map((x) => [x.name, fmtNum(x.aqi, 0, lang)]),
    }),
    details: [h("p", { class: "rl-stat__plain" }, t("dc_air_note")), ex.compare[0] ? h("p", { class: "rl-stat__plain" }, say(ex.compare[0])) : null,
      explainBlock(ex, r), shareControl("air", () => headline)],
  });
}

/* ---------------------------------------------------------------- State comparisons (the person picks up to four) */

async function statesCard(ctx, retry) {
  const r = await ctx.data.states(), lang = getLang(), f = formatter(lang);
  if (r.status === "unavailable") return unavail("states", "dc_states_unavailable", r.reason, retry);
  const data = r.value, have = new Set(data.rows.map((x) => x.id));
  const area = validArea(ctx.store.getArea());
  let sel = (ctx.params.states !== undefined ? parseStates(ctx.params.states) : area ? [area.state] : [])
    .filter((id) => have.has(id)).slice(0, MAX_COMPARE);

  const insight = lead(t("dc_states_pick", { n: MAX_COMPARE })), stats = statRow(), source = h("div"), explainHost = h("div");
  const chartHost = h("div"), note = h("p", { class: "rl-stat__source", role: "status" }), listHost = h("div", { class: "rl-dc__results" });
  const picks = h("div", { class: "rl-dc__picks", role: "group", "aria-label": t("dc_states_group") },
    STATES.filter((s) => have.has(s.id)).map((s) => h("button", { class: "rl-pick", type: "button", "aria-pressed": "false", "data-state": s.id,
      onclick: () => toggle(s.id) }, s.name)));
  const namesOf = () => sel.map((id) => (stateById(id) || {}).name).filter(Boolean);

  function toggle(id) {
    if (sel.includes(id)) sel = sel.filter((x) => x !== id);
    else if (sel.length >= MAX_COMPARE) { note.textContent = t("dc_states_max", { n: MAX_COMPARE }); return; }
    else sel = [...sel, id];
    note.textContent = "";
    paint();
  }

  function paint() {
    picks.querySelectorAll(".rl-pick").forEach((b) => b.setAttribute("aria-pressed", String(sel.includes(b.dataset.state))));
    const rows = sel.map((id) => data.rows.find((x) => x.id === id)).filter(Boolean).sort((a, b) => b.pop - a.pop);
    dropChart(chartHost);
    if (!rows.length) {
      insight.textContent = t("dc_states_none");
      stats.replaceChildren(); chartHost.replaceChildren(); listHost.replaceChildren(); source.replaceChildren(); explainHost.replaceChildren();
      return;
    }
    const ex = explainStates(data, sel, f), big = rows[0];
    insight.textContent = ex.compare[0] ? say(ex.compare[0]) : t("dc_states_pick", { n: MAX_COMPARE });
    const fast = rows.filter((x) => x.yearChangePct != null).sort((a, b) => b.yearChangePct - a.yearChangePct)[0];
    stats.replaceChildren(...[stat(t("dc_stat_picked"), String(rows.length)), stat(t("dc_stat_largest"), big.name),
      fast ? stat(t("dc_stat_fast"), fast.name, signed(fast.yearChangePct, lang)) : null].filter(Boolean));
    const years = [];
    for (let y = 2000; y <= data.year; y++) years.push(y);
    const lineFor = (id) => { const m = new Map(data.trend[id] || []); return years.map((y) => (m.has(y) ? m.get(y) / 1000 : null)); };
    chartHost.replaceChildren(liveChart(ctx, {
      alt: t("dc_states_chart_alt", { from: years[0], to: years[years.length - 1] }),
      spec: () => ({ type: "line", labels: years.map(String), series: rows.map((x) => ({ label: x.name, data: lineFor(x.id) })), digits: 2 }),
      caption: t("dc_states_chart_label"), heads: [t("dc_col_state"), t("dc_col_people")],
      rows: rows.map((x) => [x.name, fmtNum(x.pop / 1000, 2, lang)]),
    }));
    // The figures, grouped by state: the state as a heading, then its figures as bullets (the same rule as every list).
    listHost.replaceChildren(...rows.map((x) => h("div", { class: "rl-fgroup" },
      h("p", { class: "rl-fgroup__name" }, x.name),
      h("ul", { class: "rl-bullets" },
        h("li", {}, t("dc_col_people") + ": " + people(x.pop, lang)),
        h("li", {}, t("dc_col_change") + ": " + pctText(x.yearChangePct, lang)),
        h("li", {}, t("dc_col_old") + ": " + (x.over65 == null ? "–" : fmtNum(x.over65, 1, lang) + "%"))))));
    source.replaceChildren(sourceLine(r, { period: t("dc_period_year", { year: data.year }), coverage: t("dc_cov_chosen") }));
    explainHost.replaceChildren(explainBlock(ex, r));
  }

  paint();
  return shell("states", {
    insight, stats, source, chart: chartHost,
    details: [picks, note, listHost, explainHost,
      shareControl("states", () => t("dc_states_title") + ": " + namesOf().join(", ") + ".", () => ({ states: sel.join(",") }))],
  });
}

const BUILD = { gdp: gdpCard, jobs: jobsCard, inflation: inflationCard, income: incomeCard, population: populationCard,
  districts: districtsCard, transport: vehiclesCard, air: airCard, states: statesCard };

/* ---------------------------------------------------------------- Living costs and household income (from the old Living screen) */

/* Inflation: the national rate for the latest month, and the state's rate when an area is saved. A rate over time, never a
 * cost-of-living level: the data has no such level by state. */
async function inflationCard(ctx, retry) {
  const area = ctx.store.getArea(), st = area && stateById(area.state), lang = getLang();
  const [r, rs] = await Promise.all([ctx.data.cpiDetail(), st ? ctx.data.stateCpi(st.id) : Promise.resolve(null)]);
  if (r.status === "unavailable") return unavail("inflation", "cpi_unavailable", r.reason, retry);
  const v = r.value, month = fmtMonth(v.month, lang), stateVal = rs && rs.status !== "unavailable" ? rs.value : null;
  const dirKey = v.pct > 0 ? "cpi_up" : v.pct < 0 ? "cpi_down" : "cpi_flat";
  const headline = t(dirKey, { pct: fmtNum(Math.abs(v.pct), 1, lang) });
  const stats = statRow();
  stats.append(stat(t("dc_stat_growth"), pctText(v.pct, lang)));
  let stateBlock = null;
  if (st && rs) {
    if (rs.status === "unavailable") stateBlock = h("p", { class: "rl-stat__source" }, t("lv_cpi_state_missing", { state: st.name }));
    else {
      const k = rs.value.pct > 0 ? "lv_cpi_state_up" : rs.value.pct < 0 ? "lv_cpi_state_down" : "lv_cpi_state_flat";
      stateBlock = h("div", { class: "rl-sub" }, h("p", { class: "rl-stat__plain" }, t(k, { state: st.name, pct: fmtNum(Math.abs(rs.value.pct), 1, lang) }),
        rs.status === "latest" ? null : [" ", chip(rs.status)]),
      sourceLine(rs, { period: fmtMonth(rs.value.month, lang), coverage: t("lv_cov_state", { state: st.name }) }));
    }
  }
  const ex = { means: { key: "lv_cpi_means" }, why: { key: "lv_cpi_why" }, compare: compareCpi(v, stateVal) };
  return shell("inflation", {
    chip: chipFor(r), insight: lead(headline), stats,
    source: sourceLine(r, { period: month, coverage: t("cov_national") }),
    details: [ex.compare[0] ? h("p", { class: "rl-stat__plain" }, say(ex.compare[0])) : null, stateBlock, explainBlock(ex, r), shareControl("inflation", () => headline)],
  });
}

/* Household income: the national median and mean from the latest household survey, and the district median when a
 * district is saved. Only what the survey holds: no ranking of districts. */
async function incomeCard(ctx, retry) {
  const area = ctx.store.getArea(), st = area && stateById(area.state), lang = getLang();
  const [r, rd] = await Promise.all([ctx.data.income(), st && area.district ? ctx.data.districtIncome(st.id, area.district) : Promise.resolve(null)]);
  if (r.status === "unavailable") return unavail("income", "lv_inc_unavailable", r.reason, retry);
  const v = r.value, year = v.date.slice(0, 4), headline = t("lv_inc_plain", { year });
  const stats = statRow();
  stats.append(stat(t("lv_inc_median"), fmtNum(v.median, 0, lang), t("lv_inc_unit")), stat(t("lv_inc_mean"), fmtNum(v.mean, 0, lang), t("lv_inc_unit")));
  let districtBlock = null, districtVal = null;
  if (st && area.district && rd) {
    if (rd.status === "unavailable") districtBlock = h("p", { class: "rl-stat__source" }, t("lv_inc_district_missing", { district: area.district }));
    else {
      districtVal = rd.value;
      districtBlock = h("div", { class: "rl-sub" },
        h("p", { class: "rl-stat__plain" }, t("lv_inc_district", { district: rd.value.district, state: st.name, amount: rm(rd.value.median, 0) }), rd.status === "latest" ? null : [" ", chip(rd.status)]),
        sourceLine(rd, { period: t("lv_period_wave"), coverage: t("lv_cov_district", { district: rd.value.district }) }));
    }
  } else if (st && !area.district) {
    districtBlock = h("p", { class: "rl-stat__source" }, t("lv_inc_pick_district"), " ", h("a", { href: buildHash("settings") }, t("change")));
  }
  const ex = { means: { key: "lv_inc_means" }, why: { key: "lv_inc_why" }, compare: compareIncome(v, districtVal) };
  return shell("income", {
    insight: lead(headline), stats,
    source: sourceLine(r, { period: t("lv_period_survey", { year }), coverage: t("lv_cov_households") }),
    details: [ex.compare[0] ? h("p", { class: "rl-stat__plain" }, say(ex.compare[0])) : null, districtBlock, explainBlock(ex, r), shareControl("income", () => headline)],
  });
}

/* ---------------------------------------------------------------- the screen */

function categorySection(ctx, cat, n) {
  const grid = h("div", { class: "rl-dc__grid" }, cat.cards.map((topic) => slot(ctx, topic, (retry) => BUILD[topic](ctx, retry))));
  // Two across on a laptop, one on a phone; a card alone at the end of a row takes the full row (packRows in ui.js).
  packRows(grid, () => (matchMedia("(min-width: 64rem)").matches ? 2 : 1));
  return h("section", { class: "rl-dcat", id: "cat-" + cat.id, "aria-labelledby": "cat-h-" + cat.id },
    h("header", { class: "rl-dcat__head" },
      h("span", { class: "rl-dcat__num", "aria-hidden": "true" }, String(n).padStart(2, "0")),
      h("div", { class: "rl-dcat__text" },
        h("h2", { class: "rl-dcat__title", id: "cat-h-" + cat.id, tabindex: "-1" }, icon(cat.icon), t(cat.titleKey)),
        h("p", { class: "rl-dcat__blurb" }, t(cat.blurbKey)))),
    grid);
}

/* Old links: #/discover?topic=… names a card (the topic words, or "air" for the environment card). */
const wantedTopic = (raw) => (raw === "air" ? "air" : topicFrom(raw));

export function mount(ctx) {
  destroyCharts();
  followTheme(ctx);
  wanted = wantedTopic(ctx.params.topic);
  const scrollToCat = (id) => {
    const el = document.getElementById("cat-" + id);
    if (!el) return;
    el.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    const hd = el.querySelector("h2"); if (hd) hd.focus({ preventScroll: true });
  };
  return h("div", { class: "rl-view rl-view-enter" },
    h("h1", { tabindex: "-1" }, t("tab_discover")),
    h("p", { class: "rl-greet__sub" }, t("dc_cat_intro")),
    h("a", { class: "rl-link rl-news__entry", href: buildHash("news") }, icon("newspaper"), h("span", { class: "rl-link__text" }, t("nw_tool")), icon("chevron-right")),
    h("nav", { class: "rl-dc__jump", "aria-label": t("dc_cat_jump") },
      CATEGORIES.map((c) => h("button", { class: "rl-btn rl-btn--secondary rl-btn--small", type: "button", onclick: () => scrollToCat(c.id) }, t(c.titleKey)))),
    CATEGORIES.map((c, i) => categorySection(ctx, c, i + 1)),
    h("section", { class: "rl-card rl-dc__not" },
      h("h2", { class: "rl-card__title" }, icon("info"), t("dc_not_title")),
      h("p", {}, t("dc_not_body")),
      h("a", { class: "rl-btn rl-btn--secondary rl-btn--small", href: "/explorer" }, icon("compass"), t("about_explorer")),
      h("p", { class: "rl-stat__source" }, t("dc_explorer"))),
    h("p", { class: "rl-stat__source rl-foot" }, t("foot_independent")));
}
