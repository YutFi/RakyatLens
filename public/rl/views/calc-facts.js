/* Malaysia in numbers, on the Living screen (it moved here from Calculations). Each topic is one card: its title, one key
 * figure, a short caption and an interactive chart. Hover a point on a laptop, or tap it on a phone, to see the exact value
 * and what it measures. "See details" opens the rest: a plain sentence, the source line (source, period, coverage, last
 * updated), what it means, why it matters, how it compares, the licence, and Share. Cards load on their own, so a slow or
 * failed source never blocks the others, and a missing figure says so instead of showing a number. A link such as
 * #/living?topic=gdp scrolls to that card. */
import { t, getLang } from "../i18n.js";
import { h, icon, chip, sourceLine, unavailableBox, skeleton, licenceText, packRows } from "../ui.js";
import { fmtMonth, fmtNum } from "../format.js";
import { STATES, stateById } from "../areas.js";
import { buildHash } from "../router.js";
import {
  explainPopulation, explainGdp, explainLabour, explainTourism, explainVehicles, explainStates, explainDistricts,
  MAX_COMPARE, parseStates, topicFrom, shareOrCopy,
} from "../discover.js";
import { loadChartJs, drawChart, recolor } from "../discover-chart.js";
import { orderCards, placeLabel, validArea } from "../area-priority.js";

let liveCharts = [];      // Chart objects on this screen; destroyed when the screen is built again
let wanted = null;        // the topic a link asked for (scrolled to once its card is in place)

export const destroyCharts = () => { liveCharts.forEach((c) => { try { c.destroy(); } catch { /* already gone */ } }); liveCharts = []; };
export function dropChart(node) {
  const canvas = node && node.querySelector ? node.querySelector("canvas") : null;
  if (!canvas || !canvas.__chart) return;
  try { canvas.__chart.destroy(); } catch { /* already gone */ }
  liveCharts = liveCharts.filter((c) => c !== canvas.__chart);
  canvas.__chart = null;
}

/* ---------------------------------------------------------------- words and numbers for the reader's language */

/* A head count in thousands as a number and a unit ("34.1" + "million"). */
export function peopleParts(thousands, lang) {
  if (thousands >= 1000) return { num: fmtNum(thousands / 1000, thousands >= 10000 ? 1 : 2, lang), unit: t("dc_million") };
  return { num: fmtNum(Math.round(thousands * 1000), 0, lang), unit: "" };
}
export function people(thousands, lang) {
  const p = peopleParts(thousands, lang);
  return p.unit ? p.num + " " + p.unit : p.num;
}
export const formatter = (lang) => ({ n: (x, d = 1) => fmtNum(x, d, lang), month: (iso) => fmtMonth(iso, lang), people: (k) => people(k, lang) });
export const signed = (x, lang) => (Math.abs(x) < 0.05 ? "0.0" : (x > 0 ? "+" : "−") + fmtNum(Math.abs(x), 1, lang)) + "%";
export const say = (item) => t(item.key, item.params);

/* ---------------------------------------------------------------- charts: visible on the card, exact value on hover or tap */

function dataTable(caption, heads, rows) {
  return h("table", { class: "rl-table" },
    h("caption", {}, caption),
    h("thead", {}, h("tr", {}, heads.map((x) => h("th", { scope: "col" }, x)))),
    h("tbody", {}, rows.map((r) => h("tr", {}, r.map((c, i) => (i === 0 ? h("th", { scope: "row" }, c) : h("td", {}, c)))))));
}

/* c = { alt, spec: () => chartSpec, caption, heads, rows, tall? }. The chart draws once it is on the page. Its tooltip shows the
 * series name, the exact value and the unit for the point under the pointer (or the finger on a phone). If Chart.js cannot
 * load, the numbers are shown in a table instead. */
export function liveChart(ctx, c) {
  const lang = getLang();
  const canvas = h("canvas", { role: "img", "aria-label": c.alt });
  const frame = h("div", { class: "rl-dc__chart" + (c.tall ? " rl-dc__chart--tall" : "") }, canvas);
  const note = h("p", { class: "rl-stat__source", role: "status" });
  const tableWrap = h("div", { class: "rl-sr-only" }, h("p", {}, t("dc_chart_table")), dataTable(c.caption, c.heads, c.rows));
  const wrap = h("div", { class: "rl-fchart" }, frame, h("p", { class: "rl-stat__source" }, t("dc_chart_hint")), note, tableWrap);
  const draw = async (tries) => {
    if (!ctx.alive()) return;
    if (!canvas.isConnected) { if (tries < 60) setTimeout(() => draw(tries + 1), 50); return; }
    try {
      const Chart = await loadChartJs();
      if (!ctx.alive() || !canvas.isConnected) return;
      const chart = drawChart(Chart, canvas, c.spec(), lang);
      canvas.__chart = chart;
      liveCharts.push(chart);
    } catch {
      frame.hidden = true;
      note.textContent = t("dc_chart_fail");
      tableWrap.classList.remove("rl-sr-only");
    }
  };
  setTimeout(() => draw(0), 0);
  return wrap;
}

/* ---------------------------------------------------------------- the card */

/* The short card: title, one figure, one caption, the chart, then "See details" (the rest, closed until asked).
 * o = { topic, icon, titleKey, chip?, figure?, caption, chart?, details[], off? }. figure and caption may be text or nodes. */
function card(o) {
  const headId = "dc-h-" + o.topic;
  return h("article", { class: "rl-card rl-fcard" + (o.off ? " rl-fcard--off" : ""), "aria-labelledby": headId },
    h("div", { class: "rl-card__head" },
      h("h3", { class: "rl-card__title", id: headId, tabindex: "-1" }, icon(o.icon), t(o.titleKey)),
      o.chip ? chip(o.chip) : null),
    h("div", { class: "rl-fcard__sec" },
      o.figure ? h("p", { class: "rl-big" }, o.figure) : null,
      h("p", { class: "rl-stat__plain" }, o.caption)),
    o.chart ? h("div", { class: "rl-fcard__sec" }, o.chart) : null,
    h("div", { class: "rl-fcard__sec" },
      h("details", { class: "rl-more" },
        h("summary", { class: "rl-more__sum" }, h("span", {}, t("dc_hc_open")), icon("chevron-down")),
        h("div", { class: "rl-more__body rl-fcard__more" }, o.details))));
}

const figureNode = (f) => h("span", {}, h("span", { class: "rl-stat__value" }, f.num), f.unit ? [" ", h("span", { class: "rl-fig__unit" }, f.unit)] : null);

/* "Explain this" in plain words, from the fixed rules in discover.js. */
export function explainBlock(ex, r) {
  const m = r && r.meta;
  return h("div", { class: "rl-dc__explain" },
    h("h3", {}, t("dc_means")), h("p", {}, say(ex.means)),
    h("h3", {}, t("dc_why")), h("p", {}, say(ex.why)),
    ex.compare.length ? [h("h3", {}, t("dc_compare")), h("ul", { class: "rl-bullets" }, ex.compare.map((c) => h("li", {}, say(c))))] : null,
    m ? h("p", { class: "rl-stat__source" }, t("licence_line", { licence: licenceText(m.licence) }), " ",
      h("a", { href: m.url, rel: "noopener noreferrer", target: "_blank" }, t("publisher_link"))) : null);
}

/* Native share sheet, else copy the link, else show the link to copy by hand. The link opens this card on the Living screen. */
function shareControl(topic, headline, extra) {
  const status = h("p", { class: "rl-stat__source rl-dc__status", role: "status" });
  const btn = h("button", { class: "rl-btn rl-btn--secondary rl-btn--small", type: "button", onclick: async () => {
    const url = location.origin + location.pathname + buildHash("living", { topic, ...(extra ? extra() : {}) });
    const res = await shareOrCopy(navigator, { title: t("tab_living") + " | RakyatLens", text: t("dc_share_text", { headline: headline() }), url });
    status.textContent = res === "shared" ? t("dc_shared") : res === "copied" ? t("dc_copied") : res === "manual" ? t("dc_manual") + " " + url : "";
  } }, icon("share-2"), t("dc_share"));
  return h("div", { class: "rl-dc__share" }, btn, status);
}

/* A card for a topic with one series of figures. s = { icon, titleKey, r, figure, caption, lead, plain, facts, period, coverage, explain, chart } */
function topicCard(ctx, topic, s) {
  return card({
    topic, icon: s.icon, titleKey: s.titleKey, chip: s.r.status !== "latest" ? s.r.status : null,
    figure: figureNode(s.figure), caption: s.caption,
    chart: s.chart ? liveChart(ctx, s.chart) : null,
    details: [
      s.plain ? h("p", { class: "rl-stat__plain" }, s.plain) : null,
      s.facts ? h("ul", { class: "rl-bullets" }, s.facts.map((x) => h("li", {}, x))) : null,
      sourceLine(s.r, { period: s.period, coverage: s.coverage }),
      explainBlock(s.explain, s.r),
      shareControl(topic, () => s.lead),
    ],
  });
}

/* A card whose figure is missing: it says so (never a number), and its details say why and offer Try again. */
function unavailCard(topic, meta, unavailKey, r, retry) {
  return card({ topic, icon: meta.icon, titleKey: meta.titleKey, chip: "unavailable", off: true, caption: t("dc_hc_off"),
    details: [unavailableBox(unavailKey, r.reason, retry)] });
}

const META = {
  population: { icon: "users", titleKey: "dc_pop_title" },
  gdp: { icon: "landmark", titleKey: "dc_gdp_title" },
  jobs: { icon: "briefcase", titleKey: "dc_jobs_title" },
  states: { icon: "map-pin", titleKey: "dc_states_title" },
  districts: { icon: "compass", titleKey: "dc_dist_title" },
  tourism: { icon: "plane", titleKey: "dc_tour_title" },
  transport: { icon: "car-front", titleKey: "dc_veh_title" },
};

/* Each card sits in a slot that loads its own data. build(retry) resolves to the card. */
function slot(ctx, topic, build) {
  const meta = META[topic];
  const loading = () => h("article", { class: "rl-card rl-fcard rl-card--loading", "aria-busy": "true" },
    h("div", { class: "rl-card__head" }, h("h3", { class: "rl-card__title" }, icon(meta.icon), t(meta.titleKey))),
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
      if (!ctx.alive()) return;
      host.replaceChildren(unavailCard(topic, meta, "err_generic", { reason: "bad_data" }, () => { ctx.data.forget(); run(); }));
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

/* ---------------------------------------------------------------- topic cards */

async function populationCard(ctx, retry) {
  const r = await ctx.data.population(), lang = getLang();
  if (r.status === "unavailable") return unavailCard("population", META.population, "dc_pop_unavailable", r, retry);
  const v = r.value, f = formatter(lang), ex = explainPopulation(v, f);
  const last10 = v.series.slice(-10);
  const pp = peopleParts(v.thousands, lang);
  return topicCard(ctx, "population", {
    icon: "users", titleKey: "dc_pop_title", r,
    figure: pp, caption: t("dc_hc_pop", { year: v.year }),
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
  if (r.status === "unavailable") return unavailCard("gdp", META.gdp, "dc_gdp_unavailable", r, retry);
  const v = r.value, f = formatter(lang), ex = explainGdp(v, f), q = { q: v.q, year: v.year };
  const lead = v.yoyPct == null ? t("dc_gdp_headline_none", { ...q, level: fmtNum(v.level / 1000, 1, lang) })
    : t(v.yoyPct > 0.05 ? "dc_gdp_headline_up" : v.yoyPct < -0.05 ? "dc_gdp_headline_down" : "dc_gdp_headline_same", { ...q, pct: fmtNum(Math.abs(v.yoyPct), 1, lang) });
  const qLabel = (d) => `Q${Math.floor((Number(d.slice(5, 7)) - 1) / 3) + 1} ${d.slice(0, 4)}`;
  return topicCard(ctx, "gdp", {
    icon: "landmark", titleKey: "dc_gdp_title", r, lead,
    figure: v.yoyPct == null ? { num: fmtNum(v.level / 1000, 1, lang), unit: "RM " + t("dc_billion") } : { num: signed(v.yoyPct, lang) },
    caption: v.yoyPct == null ? t("dc_hc_gdp_level", q) : t("dc_hc_gdp", q),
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
  if (r.status === "unavailable") return unavailCard("jobs", META.jobs, "dc_jobs_unavailable", r, retry);
  const v = r.value, f = formatter(lang), ex = explainLabour(v, f);
  return topicCard(ctx, "jobs", {
    icon: "briefcase", titleKey: "dc_jobs_title", r,
    figure: { num: fmtNum(v.unemployment, 1, lang) + "%" }, caption: t("dc_hc_jobs", { month: fmtMonth(v.month, lang) }),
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
  if (r.status === "unavailable") return unavailCard("tourism", META.tourism, "dc_tour_unavailable", r, retry);
  const v = r.value, f = formatter(lang), ex = explainTourism(v, f), month = fmtMonth(v.month, lang);
  return topicCard(ctx, "tourism", {
    icon: "plane", titleKey: "dc_tour_title", r,
    figure: peopleParts(v.arrivals / 1000, lang), caption: t("dc_hc_tour", { month }),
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
  if (r.status === "unavailable") return unavailCard("transport", META.transport, "dc_veh_unavailable", r, retry);
  const v = r.value, f = formatter(lang), ex = explainVehicles(v, f), month = fmtMonth(v.month, lang);
  const total = fmtNum(v.total, 0, lang);
  return topicCard(ctx, "transport", {
    icon: "car-front", titleKey: "dc_veh_title", r,
    figure: { num: total }, caption: t("dc_hc_veh", { month }),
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

/* ---------------------------------------------------------------- compare states (the person picks up to four) */

async function statesCard(ctx, retry) {
  const r = await ctx.data.states(), lang = getLang(), f = formatter(lang);
  if (r.status === "unavailable") return unavailCard("states", META.states, "dc_states_unavailable", r, retry);
  const data = r.value, have = new Set(data.rows.map((x) => x.id));
  const area = validArea(ctx.store.getArea());
  let sel = (ctx.params.states !== undefined ? parseStates(ctx.params.states) : area ? [area.state] : [])
    .filter((id) => have.has(id)).slice(0, MAX_COMPARE);

  const capText = h("span", {}, t("dc_hc_states"));
  const chartHost = h("div");
  const note = h("p", { class: "rl-stat__source", role: "status" });
  const listHost = h("div", { class: "rl-dc__results" });
  const sourceHost = h("div");
  const explainHost = h("div");
  const picks = h("div", { class: "rl-dc__picks", role: "group", "aria-label": t("dc_states_group") },
    STATES.filter((s) => have.has(s.id)).map((s) => h("button", { class: "rl-pick", type: "button", "aria-pressed": "false", "data-state": s.id,
      onclick: () => toggle(s.id) }, s.name)));

  function toggle(id) {
    if (sel.includes(id)) sel = sel.filter((x) => x !== id);
    else if (sel.length >= MAX_COMPARE) { note.textContent = t("dc_states_max", { n: MAX_COMPARE }); return; }
    else sel = [...sel, id];
    note.textContent = "";
    paint();
  }

  function paint() {
    const names = sel.map((id) => (stateById(id) || {}).name).filter(Boolean);
    capText.textContent = names.length ? names.join(", ") : t("dc_hc_states");
    picks.querySelectorAll(".rl-pick").forEach((b) => b.setAttribute("aria-pressed", String(sel.includes(b.dataset.state))));
    const rows = sel.map((id) => data.rows.find((x) => x.id === id)).filter(Boolean).sort((a, b) => b.pop - a.pop);
    dropChart(chartHost);
    if (!rows.length) {
      chartHost.replaceChildren(h("p", { class: "rl-stat__source" }, t("dc_states_none")));
      listHost.replaceChildren(); sourceHost.replaceChildren(); explainHost.replaceChildren();
      return;
    }
    const years = [];
    for (let y = 2000; y <= data.year; y++) years.push(y);
    const lineFor = (id) => { const m = new Map(data.trend[id] || []); return years.map((y) => (m.has(y) ? m.get(y) / 1000 : null)); };
    chartHost.replaceChildren(liveChart(ctx, {
      alt: t("dc_states_chart_alt", { from: years[0], to: years[years.length - 1] }),
      spec: () => ({ type: "line", labels: years.map(String), series: rows.map((x) => ({ label: x.name, data: lineFor(x.id) })), digits: 2 }),
      caption: t("dc_states_chart_label"), heads: [t("dc_col_state"), t("dc_col_people")],
      rows: rows.map((x) => [x.name, fmtNum(x.pop / 1000, 2, lang)]),
    }));
    // The figures, grouped by state: the state as a heading, then its figures as bullets.
    listHost.replaceChildren(...rows.map((x) => h("div", { class: "rl-fgroup" },
      h("p", { class: "rl-fgroup__name" }, x.name),
      h("ul", { class: "rl-bullets" },
        h("li", {}, t("dc_col_people") + ": " + people(x.pop, lang)),
        h("li", {}, t("dc_col_change") + ": " + (x.yearChangePct == null ? "–" : signed(x.yearChangePct, lang))),
        h("li", {}, t("dc_col_old") + ": " + (x.over65 == null ? "–" : fmtNum(x.over65, 1, lang) + "%"))))))
    sourceHost.replaceChildren(sourceLine(r, { period: t("dc_period_year", { year: data.year }), coverage: t("dc_cov_chosen") }));
    explainHost.replaceChildren(explainBlock(explainStates(data, sel, f), r));
  }

  paint();
  return card({
    topic: "states", icon: "map-pin", titleKey: "dc_states_title",
    figure: h("span", { class: "rl-stat__value" }, t("dc_hc_states_fig", { n: MAX_COMPARE })),
    caption: capText,
    chart: chartHost,
    details: [
      h("p", {}, t("dc_states_pick", { n: MAX_COMPARE })), picks, note,
      listHost, sourceHost, explainHost,
      shareControl("states", () => t("dc_states_title") + ": " + sel.map((id) => (stateById(id) || {}).name).filter(Boolean).join(", ") + ".", () => ({ states: sel.join(",") })),
    ],
  });
}

/* ---------------------------------------------------------------- districts of one state (the person picks the state) */

async function districtsCard(ctx) {
  const lang = getLang(), f = formatter(lang), area = validArea(ctx.store.getArea());
  let current = stateById(ctx.params.dstate || "") ? ctx.params.dstate : (area ? area.state : "");
  let showAll = false, token = 0;
  const st0 = stateById(current);
  const figText = h("span", { class: "rl-stat__value" }, st0 ? st0.name : t("dc_hc_dist_fig"));
  const capText = h("span", {}, st0 ? t("dc_hc_dist_area", { state: st0.name }) : t("dc_hc_dist"));
  const chartHost = h("div");
  const listHost = h("div", { class: "rl-dc__results", "aria-live": "polite" });
  const extraHost = h("div");
  const select = h("select", { class: "rl-select", id: "dc-dist-state", onchange: () => { current = select.value; showAll = false; load(); } },
    h("option", { value: "" }, t("dc_dist_choose")),
    STATES.map((s) => h("option", { value: s.id, selected: s.id === current }, s.name)));

  async function load() {
    const mine = ++token;
    dropChart(chartHost); chartHost.replaceChildren();
    const st = stateById(current);
    figText.textContent = st ? st.name : t("dc_hc_dist_fig");
    capText.textContent = st ? t("dc_hc_dist_area", { state: st.name }) : t("dc_hc_dist");
    if (!st) { chartHost.replaceChildren(h("p", { class: "rl-stat__source" }, t("dc_dist_pick"))); listHost.replaceChildren(); extraHost.replaceChildren(); return; }
    listHost.replaceChildren(skeleton("rl-skeleton--md"));
    extraHost.replaceChildren();
    const r = await ctx.data.districtPopulation(current).catch(() => null);
    if (mine !== token || !ctx.alive()) return;
    if (!r || r.status === "unavailable") {
      chartHost.replaceChildren(unavailableBox("dc_dist_unavailable", r ? r.reason : "bad_data", () => { ctx.data.forget(); load(); }));
      listHost.replaceChildren(); return;
    }
    const d = r.value;
    if (!d.rows.length) {
      chartHost.replaceChildren(); listHost.replaceChildren(h("p", { class: "rl-stat__plain" }, t("dc_dist_none", { state: st.name })));
      extraHost.replaceChildren(sourceLine(r, { period: t("dc_period_year", { year: d.year }), coverage: t("dc_dist_cov", { state: st.name }) }));
      return;
    }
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
    extraHost.replaceChildren(sourceLine(r, { period: t("dc_period_year", { year: d.year }), coverage: t("dc_dist_cov", { state: st.name }) }),
      explainBlock(explainDistricts(d, f), r),
      shareControl("districts", () => t("dc_dist_title") + ": " + st.name + ".", () => ({ dstate: current })));
  }

  const card_ = card({
    topic: "districts", icon: "compass", titleKey: "dc_dist_title",
    figure: figText, caption: capText, chart: chartHost,
    details: [h("label", { class: "rl-label", for: "dc-dist-state" }, t("dc_dist_state")), select, listHost, extraHost],
  });
  await load();
  return card_;
}

/* The Discover screen (views/discover.js) uses the same charts and sources. This keeps the charts on its page in step with the theme. */
export function followTheme(ctx) {
  const retheme = () => {
    if (!ctx.alive()) { observer.disconnect(); mq.removeEventListener("change", retheme); destroyCharts(); return; }
    liveCharts.forEach((c) => { try { recolor(c); } catch { /* chart gone */ } });
  };
  const observer = new MutationObserver(retheme);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  const mq = matchMedia("(prefers-color-scheme: dark)");
  mq.addEventListener("change", retheme);
}

/* ---------------------------------------------------------------- the section */

/* The "Malaysia in numbers" section for the Living screen. Cards that use the saved area come first (area-priority.js). */
export function factsSection(ctx) {
  destroyCharts();
  // Charts follow a theme change (the switch in Settings, or the system theme when set to Auto).
  const retheme = () => {
    if (!ctx.alive()) { observer.disconnect(); mq.removeEventListener("change", retheme); destroyCharts(); return; }
    liveCharts.forEach((c) => { try { recolor(c); } catch { /* chart gone */ } });
  };
  const observer = new MutationObserver(retheme);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  const mq = matchMedia("(prefers-color-scheme: dark)");
  mq.addEventListener("change", retheme);

  wanted = topicFrom(ctx.params.topic) || null;
  const area = ctx.store.getArea();
  const CARDS = {
    population: () => slot(ctx, "population", (retry) => populationCard(ctx, retry)),
    gdp: () => slot(ctx, "gdp", (retry) => gdpCard(ctx, retry)),
    jobs: () => slot(ctx, "jobs", (retry) => jobsCard(ctx, retry)),
    states: () => slot(ctx, "states", (retry) => statesCard(ctx, retry)),
    districts: () => slot(ctx, "districts", () => districtsCard(ctx)),
    tourism: () => slot(ctx, "tourism", (retry) => tourismCard(ctx, retry)),
    transport: () => slot(ctx, "transport", (retry) => vehiclesCard(ctx, retry)),
  };
  // With a saved area, "Compare states" and "Districts" (both start from that state) come right after the national population card.
  const order = orderCards("calculations", Object.keys(CARDS), area);
  const grid = h("div", { class: "rl-dc__grid" }, order.map((k) => {
    try { return CARDS[k](); } catch (e) { console.error(e); return h("section", { class: "rl-card" }, unavailableBox("err_generic", "bad_data")); }
  }));
  // Two across on a laptop, one on a phone (rules in discover.css; packRows in ui.js).
  packRows(grid, () => (matchMedia("(min-width: 64rem)").matches ? 2 : 1));

  return h("section", { class: "rl-calc-facts", id: "malaysia-numbers" },
    h("h2", { class: "rl-calc-facts__title", tabindex: "-1" }, t("calc_facts_title")),
    h("p", { class: "rl-dc__intro" }, t("calc_facts_intro")),
    h("p", { class: "rl-stat__source", id: "dc-area-note" }, validArea(area) ? t("ar_first", { place: placeLabel(area) }) : t("ar_choose"), " ", h("a", { href: buildHash("settings") }, t("ar_change"))),
    grid,
    h("section", { class: "rl-card rl-dc__not" },
      h("h2", { class: "rl-card__title" }, icon("info"), t("dc_not_title")),
      h("p", {}, t("dc_not_body")),
      h("a", { class: "rl-btn rl-btn--secondary rl-btn--small", href: "/explorer" }, icon("compass"), t("about_explorer")),
      h("p", { class: "rl-stat__source" }, t("dc_explorer"))));
}
