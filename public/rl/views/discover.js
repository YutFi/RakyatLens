/* Discover: explore Malaysia in plain numbers. One short card per topic (population, the economy, jobs, states,
 * districts, tourism, new vehicles). Each card leads with a plain sentence, then its source line (source, period,
 * coverage, last updated). "Explain this" gives written, rule-based text (what it means, why it may matter, how it
 * compares) that only restates what the dataset holds. "See the chart" loads Chart.js on demand. Cards load on their
 * own, so a slow or failed source never blocks the others, and a missing figure says so instead of showing a number. */
import { t, getLang } from "../i18n.js";
import { h, icon, chip, sourceLine, unavailableBox, skeleton, licenceText } from "../ui.js";
import { fmtMonth, fmtNum } from "../format.js";
import { STATES, stateById } from "../areas.js";
import { buildHash } from "../router.js";
import {
  explainPopulation, explainGdp, explainLabour, explainTourism, explainVehicles, explainStates, explainDistricts,
  MAX_COMPARE, parseStates, topicFrom, shareOrCopy,
} from "../discover.js";
import { loadChartJs, drawChart, recolor } from "../discover-chart.js";
import { orderCards, placeLabel, validArea } from "../area-priority.js";

let liveCharts = [];          // charts on the screen now; destroyed when the screen is built again
let scrolledHash = null;      // a deep link scrolls to its card once, not again when the language changes

/* ---------------------------------------------------------------- words and numbers for the reader's language */

function people(thousands, lang) {
  if (thousands >= 1000) return fmtNum(thousands / 1000, thousands >= 10000 ? 1 : 2, lang) + " " + t("dc_million");
  return fmtNum(Math.round(thousands * 1000), 0, lang);
}
const formatter = (lang) => ({ n: (x, d = 1) => fmtNum(x, d, lang), month: (iso) => fmtMonth(iso, lang), people: (k) => people(k, lang) });
const signed = (x, lang) => (Math.abs(x) < 0.05 ? "0.0" : (x > 0 ? "+" : "−") + fmtNum(Math.abs(x), 1, lang)) + "%";
const say = (item) => t(item.key, item.params);

/* ---------------------------------------------------------------- shared pieces */

function slot(ctx, topic, placeholder, build, wanted) {
  const host = h("div", { class: "rl-slot", id: "dc-" + topic }, placeholder);
  const run = () => {
    host.replaceChildren(placeholder);
    build(() => { ctx.data.forget(); run(); }).then((el) => {
      if (!ctx.alive() || !el) return;
      host.replaceChildren(el);
      if (wanted === topic && scrolledHash !== location.hash) {
        scrolledHash = location.hash;
        host.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
      }
    }).catch(() => {
      if (ctx.alive()) host.replaceChildren(unavailableBox("err_generic", "bad_data", () => { ctx.data.forget(); run(); }));
    });
  };
  run();
  return host;
}

function loadingCard(titleKey, iconName, reserve) {
  return h("section", { class: "rl-card rl-card--loading" + (reserve ? " rl-card--reserve-" + reserve : ""), "aria-busy": "true" },
    h("h2", { class: "rl-card__title" }, icon(iconName), t(titleKey)),
    skeleton("rl-skeleton--lg"), skeleton("rl-skeleton--md"), skeleton("rl-skeleton--sm"));
}

function cardHead(iconName, titleKey, r) {
  return h("div", { class: "rl-card__head" },
    h("h2", { class: "rl-card__title" }, icon(iconName), t(titleKey)),
    r && r.status !== "latest" ? chip(r.status) : null);
}

function unavailableCard(iconName, titleKey, unavailKey, r, retry) {
  return h("section", { class: "rl-card" },
    h("h2", { class: "rl-card__title" }, icon(iconName), t(titleKey)), unavailableBox(unavailKey, r.reason, retry));
}

/* "Explain this": what it means, why you may care, how it compares, then licence and the publisher. */
function explainBox(ex, r) {
  const m = r && r.meta;
  return h("details", { class: "rl-more" },
    h("summary", { class: "rl-more__sum" }, h("span", {}, t("dc_explain")), icon("chevron-down")),
    h("div", { class: "rl-more__body rl-dc__explain" },
      h("h3", {}, t("dc_means")), h("p", {}, say(ex.means)),
      h("h3", {}, t("dc_why")), h("p", {}, say(ex.why)),
      ex.compare.length ? [h("h3", {}, t("dc_compare")), h("ul", { class: "rl-bullets" }, ex.compare.map((c) => h("li", {}, say(c))))] : null,
      m ? h("p", { class: "rl-stat__source" }, t("licence_line", { licence: licenceText(m.licence) }), " ",
        h("a", { href: m.url, rel: "noopener noreferrer", target: "_blank" }, t("publisher_link"))) : null));
}

function dataTable(caption, heads, rows) {
  return h("table", { class: "rl-table" },
    h("caption", {}, caption),
    h("thead", {}, h("tr", {}, heads.map((x) => h("th", { scope: "col" }, x)))),
    h("tbody", {}, rows.map((r) => h("tr", {}, r.map((c, i) => (i === 0 ? h("th", { scope: "row" }, c) : h("td", {}, c)))))));
}

/* "See the chart": Chart.js is fetched only when this opens. If it cannot load, the table below it is shown instead.
 * c = { alt, spec: () => chartSpec, caption, heads, rows, tall? }; opts = { open, onToggle } keep it open across redraws. */
function chartBox(ctx, c, opts = {}) {
  const lang = getLang();
  const canvas = h("canvas", { role: "img", "aria-label": c.alt });
  const frame = h("div", { class: "rl-dc__chart" + (c.tall ? " rl-dc__chart--tall" : "") }, canvas);
  const note = h("p", { class: "rl-stat__source", role: "status" });
  const tableWrap = h("div", { class: "rl-sr-only" }, h("p", {}, t("dc_chart_table")), dataTable(c.caption, c.heads, c.rows));
  let drawn = false;
  async function draw() {
    if (drawn) return;
    drawn = true;
    try {
      const Chart = await loadChartJs();
      if (!ctx.alive()) return;
      liveCharts.push(drawChart(Chart, canvas, c.spec(), lang));
    } catch {
      frame.hidden = true;
      note.textContent = t("dc_chart_fail");
      tableWrap.classList.remove("rl-sr-only");
    }
  }
  const det = h("details", { class: "rl-more", open: opts.open, ontoggle: () => { if (opts.onToggle) opts.onToggle(det.open); if (det.open) draw(); } },
    h("summary", { class: "rl-more__sum" }, h("span", {}, t("dc_chart")), icon("chevron-down")),
    h("div", { class: "rl-more__body" }, frame, note, tableWrap));
  if (opts.open) setTimeout(draw, 30);
  return det;
}

/* Native share sheet, else copy the link, else show the link to copy by hand. */
function shareControl(topic, headline, extra) {
  const status = h("p", { class: "rl-stat__source rl-dc__status", role: "status" });
  const btn = h("button", { class: "rl-btn rl-btn--secondary rl-btn--small", type: "button", onclick: async () => {
    const url = location.origin + location.pathname + buildHash("discover", { topic, ...(extra ? extra() : {}) });
    const res = await shareOrCopy(navigator, { title: t("tab_discover") + " | RakyatLens", text: t("dc_share_text", { headline: headline() }), url });
    status.textContent = res === "shared" ? t("dc_shared") : res === "copied" ? t("dc_copied") : res === "manual" ? t("dc_manual") + " " + url : "";
  } }, icon("share-2"), t("dc_share"));
  return h("div", { class: "rl-dc__share" }, btn, status);
}

/* The common card: lead sentence, one comparison line, optional facts, source line, then the three actions. */
function topicCard(ctx, s) {
  return h("section", { class: "rl-card rl-rise" },
    cardHead(s.icon, s.titleKey, s.r),
    h("p", { class: "rl-dc__lead" }, s.lead),
    s.plain ? h("p", { class: "rl-stat__plain" }, s.plain) : null,
    s.facts ? h("ul", { class: "rl-dc__facts" }, s.facts.map((x) => h("li", {}, x))) : null,
    sourceLine(s.r, { period: s.period, coverage: s.coverage }),
    explainBox(s.explain, s.r),
    s.chart ? chartBox(ctx, s.chart) : null,
    shareControl(s.topic, () => s.lead));
}

/* ---------------------------------------------------------------- topic cards */

async function populationCard(ctx, retry) {
  const r = await ctx.data.population(), lang = getLang();
  if (r.status === "unavailable") return unavailableCard("users", "dc_pop_title", "dc_pop_unavailable", r, retry);
  const v = r.value, f = formatter(lang), ex = explainPopulation(v, f);
  const last10 = v.series.slice(-10);
  return topicCard(ctx, {
    topic: "population", icon: "users", titleKey: "dc_pop_title", r,
    lead: t("dc_pop_headline", { people: people(v.thousands, lang) }),
    plain: ex.compare.length ? say(ex.compare[0]) : null,
    period: t("dc_period_year", { year: v.year }), coverage: t("cov_national"), explain: ex,
    chart: {
      alt: t("dc_pop_chart_alt", { from: v.series[0][0], to: v.series[v.series.length - 1][0] }),
      spec: () => ({ type: "line", labels: v.series.map((p) => String(p[0])), series: [{ label: t("dc_pop_chart_label"), data: v.series.map((p) => p[1] / 1000) }], digits: 1 }),
      caption: t("dc_pop_chart_label"), heads: [t("dc_col_year"), t("dc_pop_chart_label")],
      rows: last10.map((p) => [String(p[0]), fmtNum(p[1] / 1000, 2, lang)]),
    },
  });
}

async function gdpCard(ctx, retry) {
  const r = await ctx.data.gdp(), lang = getLang();
  if (r.status === "unavailable") return unavailableCard("landmark", "dc_gdp_title", "dc_gdp_unavailable", r, retry);
  const v = r.value, f = formatter(lang), ex = explainGdp(v, f), q = { q: v.q, year: v.year };
  const lead = v.yoyPct == null ? t("dc_gdp_headline_none", { ...q, level: fmtNum(v.level / 1000, 1, lang) })
    : t(v.yoyPct > 0.05 ? "dc_gdp_headline_up" : v.yoyPct < -0.05 ? "dc_gdp_headline_down" : "dc_gdp_headline_same", { ...q, pct: fmtNum(Math.abs(v.yoyPct), 1, lang) });
  const qLabel = (d) => `Q${Math.floor((Number(d.slice(5, 7)) - 1) / 3) + 1} ${d.slice(0, 4)}`;
  return topicCard(ctx, {
    topic: "gdp", icon: "landmark", titleKey: "dc_gdp_title", r, lead,
    plain: ex.compare[1] ? say(ex.compare[1]) : null,
    facts: [t("dc_gdp_level_label") + ": " + t("dc_gdp_level", { level: fmtNum(v.level / 1000, 1, lang) })],
    period: t("dc_period_quarter", q), coverage: t("cov_national"), explain: ex,
    chart: v.growth.length ? {
      alt: t("dc_gdp_chart_alt", { n: v.growth.length }),
      spec: () => ({ type: "bar", labels: v.growth.map((g) => qLabel(g[0])), series: [{ label: t("dc_gdp_chart_label"), data: v.growth.map((g) => g[1]) }], unit: "%", digits: 1 }),
      caption: t("dc_gdp_chart_label"), heads: [t("dc_col_period"), t("dc_gdp_chart_label")],
      rows: v.growth.map((g) => [qLabel(g[0]), signed(g[1], lang)]),
    } : null,
  });
}

async function jobsCard(ctx, retry) {
  const r = await ctx.data.labour(), lang = getLang();
  if (r.status === "unavailable") return unavailableCard("briefcase", "dc_jobs_title", "dc_jobs_unavailable", r, retry);
  const v = r.value, f = formatter(lang), ex = explainLabour(v, f);
  return topicCard(ctx, {
    topic: "jobs", icon: "briefcase", titleKey: "dc_jobs_title", r,
    lead: t("dc_jobs_headline", { rate: fmtNum(v.unemployment, 1, lang), month: fmtMonth(v.month, lang) }),
    plain: ex.compare.length ? say(ex.compare[0]) : null,
    facts: [t("dc_jobs_part", { rate: fmtNum(v.participation, 1, lang) }), t("dc_jobs_emp", { people: people(v.employed, lang) })],
    period: fmtMonth(v.month, lang), coverage: t("cov_national"), explain: ex,
    chart: {
      alt: t("dc_jobs_chart_alt", { n: v.series.length }),
      spec: () => ({ type: "line", labels: v.series.map((p) => fmtMonth(p[0], lang)), series: [{ label: t("dc_jobs_chart_label"), data: v.series.map((p) => p[1]) }], unit: "%", digits: 1 }),
      caption: t("dc_jobs_chart_label"), heads: [t("dc_col_period"), t("dc_jobs_chart_label")],
      rows: v.series.slice(-12).map((p) => [fmtMonth(p[0], lang), fmtNum(p[1], 1, lang) + "%"]),
    },
  });
}

async function tourismCard(ctx, retry) {
  const r = await ctx.data.tourism(), lang = getLang();
  if (r.status === "unavailable") return unavailableCard("plane", "dc_tour_title", "dc_tour_unavailable", r, retry);
  const v = r.value, f = formatter(lang), ex = explainTourism(v, f), month = fmtMonth(v.month, lang);
  return topicCard(ctx, {
    topic: "tourism", icon: "plane", titleKey: "dc_tour_title", r,
    lead: t("dc_tour_headline", { people: people(v.arrivals / 1000, lang), month }),
    plain: ex.compare.length ? say(ex.compare[0]) : null,
    period: month, coverage: t("cov_national"), explain: ex,
    chart: v.top.length ? {
      alt: t("dc_tour_chart_alt", { month }), tall: true,
      spec: () => ({ type: "bar", horizontal: true, labels: v.top.map((x) => x.country), series: [{ label: t("dc_tour_chart_label"), data: v.top.map((x) => x.arrivals / 1000) }], digits: 0 }),
      caption: t("dc_tour_chart_label"), heads: [t("dc_col_country"), t("dc_tour_chart_label")],
      rows: v.top.map((x) => [x.country, fmtNum(x.arrivals / 1000, 0, lang)]),
    } : null,
  });
}

async function vehiclesCard(ctx, retry) {
  const r = await ctx.data.vehicles(), lang = getLang();
  if (r.status === "unavailable") return unavailableCard("car-front", "dc_veh_title", "dc_veh_unavailable", r, retry);
  const v = r.value, f = formatter(lang), ex = explainVehicles(v, f), month = fmtMonth(v.month, lang);
  const total = fmtNum(v.total, 0, lang);
  return topicCard(ctx, {
    topic: "transport", icon: "car-front", titleKey: "dc_veh_title", r,
    lead: v.evShare == null ? t("dc_veh_headline_no_ev", { total, month }) : t("dc_veh_headline", { total, month, share: fmtNum(v.evShare, 1, lang) }),
    plain: ex.compare.length ? say(ex.compare[0]) : null,
    period: month, coverage: t("cov_national"), explain: ex,
    chart: v.series.length > 1 ? {
      alt: t("dc_veh_chart_alt", { n: v.series.length }),
      spec: () => ({ type: "line", labels: v.series.map((p) => fmtMonth(p[0], lang)), series: [{ label: t("dc_veh_chart_label"), data: v.series.map((p) => p[1]) }], unit: "%", digits: 1 }),
      caption: t("dc_veh_chart_label"), heads: [t("dc_col_period"), t("dc_veh_chart_label")],
      rows: v.series.slice(-12).map((p) => [fmtMonth(p[0], lang), fmtNum(p[1], 1, lang) + "%"]),
    } : null,
  });
}

/* ---------------------------------------------------------------- compare states (the person chooses which) */

async function statesCard(ctx, retry, initial) {
  const r = await ctx.data.states(), lang = getLang();
  if (r.status === "unavailable") return unavailableCard("map-pin", "dc_states_title", "dc_states_unavailable", r, retry);
  const data = r.value, f = formatter(lang), have = new Set(data.rows.map((x) => x.id));
  let sel = initial.filter((id) => have.has(id));
  let chartOpen = false;

  const results = h("div", { class: "rl-dc__results" });
  const note = h("p", { class: "rl-stat__source", role: "status" });
  const picks = h("div", { class: "rl-dc__picks", role: "group", "aria-label": t("dc_states_group") },
    STATES.filter((s) => have.has(s.id)).map((s) => h("button", { class: "rl-pick", type: "button", "aria-pressed": "false", "data-state": s.id,
      onclick: () => toggle(s.id) }, s.name)));

  function toggle(id) {
    if (sel.includes(id)) sel = sel.filter((x) => x !== id);
    else if (sel.length >= MAX_COMPARE) { note.textContent = t("dc_states_max", { n: MAX_COMPARE }); return; }
    else sel = [...sel, id];
    note.textContent = "";
    try { history.replaceState(null, "", buildHash("discover", { topic: "states", states: sel.join(",") })); } catch { /* address bar not writable: fine */ }
    paint();
  }

  function paint() {
    picks.querySelectorAll(".rl-pick").forEach((b) => {
      const on = sel.includes(b.dataset.state);
      b.setAttribute("aria-pressed", String(on));
    });
    if (!sel.length) { results.replaceChildren(h("p", { class: "rl-stat__plain" }, t("dc_states_none"))); return; }
    const rows = sel.map((id) => data.rows.find((x) => x.id === id)).filter(Boolean).sort((a, b) => b.pop - a.pop);
    const ex = explainStates(data, sel, f);
    const table = dataTable(t("dc_states_caption", { year: data.year }),
      [t("dc_col_state"), t("dc_col_people"), t("dc_col_change"), t("dc_col_old")],
      rows.map((x) => [x.name, people(x.pop, lang), x.yearChangePct == null ? "–" : signed(x.yearChangePct, lang), x.over65 == null ? "–" : fmtNum(x.over65, 1, lang) + "%"]));
    const years = [];
    for (let y = 2000; y <= data.year; y++) years.push(y);
    const lineFor = (id) => { const m = new Map(data.trend[id] || []); return years.map((y) => (m.has(y) ? m.get(y) / 1000 : null)); };
    const chart = {
      alt: t("dc_states_chart_alt", { from: years[0], to: years[years.length - 1] }),
      spec: () => ({ type: "line", labels: years.map(String), series: rows.map((x) => ({ label: x.name, data: lineFor(x.id) })), digits: 2 }),
      caption: t("dc_states_chart_label"), heads: [t("dc_col_state"), t("dc_col_people")],
      rows: rows.map((x) => [x.name, fmtNum(x.pop / 1000, 2, lang)]),
    };
    results.replaceChildren(
      h("div", { class: "rl-dc__scroll" }, table),
      sourceLine(r, { period: t("dc_period_year", { year: data.year }), coverage: t("dc_cov_chosen") }),
      explainBox(ex, r),
      chartBox(ctx, chart, { open: chartOpen, onToggle: (o) => { chartOpen = o; } }),
      shareControl("states", () => t("dc_states_title") + ": " + rows.map((x) => x.name).join(", ") + ".", () => ({ states: sel.join(",") })));
  }

  const card = h("section", { class: "rl-card rl-rise" },
    cardHead("map-pin", "dc_states_title", r),
    h("p", {}, t("dc_states_pick", { n: MAX_COMPARE })), picks, note, results);
  paint();
  return card;
}

/* ---------------------------------------------------------------- districts of one state */

function districtsCard(ctx, initialState) {
  const lang = getLang(), f = formatter(lang);
  let current = stateById(initialState) ? initialState : "";
  let showAll = false, chartOpen = false;

  const select = h("select", { class: "rl-select", id: "dc-dist-state", onchange: () => { current = select.value; showAll = false; chartOpen = false; keepInAddress(); load(); } },
    h("option", { value: "" }, t("dc_dist_choose")),
    STATES.map((s) => h("option", { value: s.id, selected: s.id === current }, s.name)));
  const body = h("div", { class: "rl-dc__results", "aria-live": "polite" });
  let token = 0;
  const keepInAddress = () => { try { history.replaceState(null, "", buildHash("discover", { topic: "districts", dstate: current })); } catch { /* address bar not writable: fine */ } };

  async function load() {
    const mine = ++token;
    if (!current) { body.replaceChildren(h("p", { class: "rl-stat__plain" }, t("dc_dist_pick"))); return; }
    body.replaceChildren(skeleton("rl-skeleton--lg"), skeleton("rl-skeleton--md"));
    const r = await ctx.data.districtPopulation(current).catch(() => null);
    if (mine !== token || !ctx.alive()) return;
    const st = stateById(current);
    if (!r || r.status === "unavailable") {
      body.replaceChildren(unavailableBox("dc_dist_unavailable", r ? r.reason : "bad_data", () => { ctx.data.forget(); load(); }));
      return;
    }
    const d = r.value;
    if (!d.rows.length) { body.replaceChildren(h("p", { class: "rl-stat__plain" }, t("dc_dist_none", { state: st.name })), sourceLine(r, { period: t("dc_period_year", { year: d.year }), coverage: t("dc_dist_cov", { state: st.name }) })); return; }
    const ex = explainDistricts(d, f);
    const shown = showAll ? d.rows : d.rows.slice(0, 8);
    const list = h("ol", { class: "rl-dc__list" }, shown.map((x) => h("li", { class: "rl-dc__row" },
      h("span", { class: "rl-dc__name" }, x.name),
      h("span", { class: "rl-dc__val" }, people(x.pop, lang)),
      h("span", { class: "rl-dc__sub" }, x.yearChangePct == null ? "" : t("dc_dist_change", { pct: signed(x.yearChangePct, lang) })))));
    const top10 = d.rows.slice(0, 10);
    const chart = {
      alt: t("dc_dist_chart_alt", { n: top10.length, state: st.name }), tall: true,
      spec: () => ({ type: "bar", horizontal: true, labels: top10.map((x) => x.name), series: [{ label: t("dc_dist_chart_label"), data: top10.map((x) => x.pop) }], digits: 0 }),
      caption: t("dc_dist_chart_label"), heads: [t("dc_col_district"), t("dc_dist_chart_label")],
      rows: top10.map((x) => [x.name, fmtNum(x.pop, 1, lang)]),
    };
    body.replaceChildren(list,
      d.rows.length > 8 ? h("button", { class: "rl-btn rl-btn--secondary rl-btn--small rl-btn--gap", type: "button", onclick: () => { showAll = !showAll; load(); } },
        showAll ? t("dc_dist_less") : t("dc_dist_more", { n: d.rows.length })) : null,
      sourceLine(r, { period: t("dc_period_year", { year: d.year }), coverage: t("dc_dist_cov", { state: st.name }) }),
      explainBox(ex, r),
      chartBox(ctx, chart, { open: chartOpen, onToggle: (o) => { chartOpen = o; } }),
      shareControl("districts", () => t("dc_dist_title") + ": " + st.name + ".", () => ({ dstate: current })));
  }

  const card = h("section", { class: "rl-card rl-rise" },
    h("h2", { class: "rl-card__title" }, icon("compass"), t("dc_dist_title")),
    h("label", { class: "rl-label", for: "dc-dist-state" }, t("dc_dist_state")), select, body);
  load();
  return h("div", { class: "rl-slot", id: "dc-districts" }, card);
}

/* ---------------------------------------------------------------- the screen */

export function mount(ctx) {
  liveCharts.forEach((c) => { try { c.destroy(); } catch { /* already gone */ } });
  liveCharts = [];
  // Charts follow a theme change (the switch in Settings, or the system theme when set to Auto).
  const retheme = () => {
    if (!ctx.alive()) { observer.disconnect(); mq.removeEventListener("change", retheme); return; }
    liveCharts.forEach((c) => { try { recolor(c); } catch { /* chart gone */ } });
  };
  const observer = new MutationObserver(retheme);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  const mq = matchMedia("(prefers-color-scheme: dark)");
  mq.addEventListener("change", retheme);

  const wanted = topicFrom(ctx.params.topic);
  const area = ctx.store.getArea();
  const statesInit = ctx.params.states !== undefined ? parseStates(ctx.params.states) : area ? [area.state] : [];
  const distInit = ctx.params.dstate || (area ? area.state : "");

  // With a saved area, "Compare states" and "Districts" (both start from that state) come right after the national population card.
  const CARDS = {
    population: () => slot(ctx, "population", loadingCard("dc_pop_title", "users", "c"), (retry) => populationCard(ctx, retry), wanted),
    gdp: () => slot(ctx, "gdp", loadingCard("dc_gdp_title", "landmark"), (retry) => gdpCard(ctx, retry), wanted),
    jobs: () => slot(ctx, "jobs", loadingCard("dc_jobs_title", "briefcase"), (retry) => jobsCard(ctx, retry), wanted),
    states: () => slot(ctx, "states", loadingCard("dc_states_title", "map-pin"), (retry) => statesCard(ctx, retry, statesInit), wanted),
    districts: () => districtsCard(ctx, distInit),
    tourism: () => slot(ctx, "tourism", loadingCard("dc_tour_title", "plane"), (retry) => tourismCard(ctx, retry), wanted),
    transport: () => slot(ctx, "transport", loadingCard("dc_veh_title", "car-front"), (retry) => vehiclesCard(ctx, retry), wanted),
  };
  const order = orderCards("discover", Object.keys(CARDS), area);
  const stack = h("div", { class: "rl-stack" },
    order.map((k) => CARDS[k]()),
    h("section", { class: "rl-card" },
      h("h2", { class: "rl-card__title" }, icon("info"), t("dc_not_title")),
      h("p", {}, t("dc_not_body")),
      h("a", { class: "rl-btn rl-btn--secondary rl-btn--small", href: "/explorer" }, icon("compass"), t("about_explorer")),
      h("p", { class: "rl-stat__source" }, t("dc_explorer"))));

  if (wanted === "districts") {
    const el = stack.querySelector("#dc-districts");
    if (el && scrolledHash !== location.hash) { scrolledHash = location.hash; setTimeout(() => el.scrollIntoView({ block: "start" }), 0); }
  }

  return h("div", { class: "rl-view rl-view-enter" },
    h("h1", { tabindex: "-1" }, t("tab_discover")),
    h("p", { class: "rl-dc__intro" }, t("dc_intro")),
    h("p", { class: "rl-stat__source", id: "dc-area-note" }, validArea(area) ? t("ar_first", { place: placeLabel(area) }) : t("ar_choose"), " ", h("a", { href: buildHash("settings") }, t("ar_change"))),
    ctx.params.q ? h("p", { class: "rl-stat__source" }, t("dc_asked", { q: ctx.params.q })) : null,
    stack,
    h("p", { class: "rl-stat__source rl-foot" }, t("foot_independent")));
}
