/* Living: inflation and household income, as plain cards with their figures, source, period and "Explain this", then
 * "Malaysia in numbers" (population, states, districts, the economy, jobs, tourism, new vehicles; calc-facts.js).
 * Petrol cost and pay vs prices are on the Calculations screen; grocery prices are on the Grocery screen.
 *
 * Honesty rules this screen follows (they are tested in tests/rl_living*.test.mjs and tests/e2e):
 *  - Three kinds of figure are never mixed up: a published statistic (tag "Official figure"), something the person typed
 *    (tag "You entered"), and something we worked out from those (chip "Estimate").
 *  - Every statistic shows source, period, coverage and last updated, and has a short "Explain this" written from fixed rules.
 *  - Petrol shows BOTH the market RON95 price and the BUDI95 price, dated. Nothing here says who qualifies for BUDI95.
 *  - There is no cost-of-living level by state in the data, so none is shown. State inflation is a rate over time only.
 *  - A figure that is missing or too old shows the honest "not available" box, never a number. */
import { t, getLang } from "../i18n.js";
import { h, icon, chip, sourceLine, unavailableBox, packRows } from "../ui.js";
import { fmtDate, fmtMonth, fmtNum } from "../format.js";
import { stateById } from "../areas.js";
import { buildHash } from "../router.js";
import { compareFuel, compareCpi, compareIncome } from "../derive-living.js";
import { orderCards, placeLabel, validArea } from "../area-priority.js";
import { shareBar as insightShare, absoluteLink } from "../share-ui.js";
import { fuelInsightText, cpiInsightText } from "../ask-answer.js";
import { currentSheet, closeSheet } from "../sheet.js";
import { rm, signed, sentence, section, explain3, loading, TANK_LITRES, makeHeroes, kindTag } from "./kit.js";
import { factsSection } from "./calc-facts.js";
import { CALC_SHEETS } from "./calc-cards.js";
export { ready } from "./kit.js";

/* Links from elsewhere name a topic; the card scrolls into view once the cards have their real height. */
const TOPIC_TARGET = { inflation: "lv-inflation", income: "lv-income", toolkit: "lv-toolkit" };

/* A toolkit card that opens another screen (not a pop-up): same shape as a hero card, the whole card is the link. */
function linkHero(id, iconName, titleKey, leadKey, route) {
  return h("section", { class: "rl-card rl-rise rl-lvhero", id },
    h("div", { class: "rl-card__head" }, h("h2", { class: "rl-card__title" }, icon(iconName), t(titleKey))),
    h("p", { class: "rl-lvhero__lead" }, t(leadKey)),
    h("a", { class: "rl-lvhero__btn", href: buildHash(route) }, h("span", {}, t("lv_open")), icon("chevron-right")));
}

/* ============================== Inflation ============================== */
async function inflationCard(ctx, retry) {
  const area = ctx.store.getArea(), st = area && stateById(area.state), lang = getLang();
  const [r, rs] = await Promise.all([ctx.data.cpiDetail(), st ? ctx.data.stateCpi(st.id) : Promise.resolve(null)]);
  if (r.status === "unavailable") return section("lv-inflation", "lv_cpi_title", "trending-up", null, unavailableBox("cpi_unavailable", r.reason, retry));
  const v = r.value;
  const dirKey = v.pct > 0 ? "cpi_up" : v.pct < 0 ? "cpi_down" : "cpi_flat";
  let stateBlock = null, stateVal = null;
  if (st && rs) {
    if (rs.status === "unavailable") stateBlock = h("p", { class: "rl-stat__source" }, t("lv_cpi_state_missing", { state: st.name }));
    else {
      stateVal = rs.value;
      const k = rs.value.pct > 0 ? "lv_cpi_state_up" : rs.value.pct < 0 ? "lv_cpi_state_down" : "lv_cpi_state_flat";
      stateBlock = h("div", { class: "rl-sub" }, h("p", { class: "rl-stat__plain" }, t(k, { state: st.name, pct: fmtNum(Math.abs(rs.value.pct), 1, lang) }), rs.status === "latest" ? null : [" ", chip(rs.status)]),
        sourceLine(rs, { period: fmtMonth(rs.value.month, lang), coverage: t("lv_cov_state", { state: st.name }) }));
    }
  }
  return section("lv-inflation", "lv_cpi_title", "trending-up", r.status,
    h("p", { class: "rl-big" }, h("span", { class: "rl-stat__value" }, signed(v.pct, 1) + "%")),
    h("p", { class: "rl-stat__plain" }, t(dirKey, { pct: fmtNum(Math.abs(v.pct), 1, lang) })),
    sourceLine(r, { period: fmtMonth(v.month, lang), coverage: t("cov_national") }),
    stateBlock,
    explain3({ means: [t("cpi_explain"), t("lv_cpi_means")], why: [t("lv_cpi_why")], compare: compareCpi(v, stateVal).map(sentence) }, [r]),
    insightShare(() => ({ title: t("aq_share_title"), text: cpiInsightText(r), url: absoluteLink(buildHash("living", { topic: "inflation" })) }), { labelKey: "aq_share_figure" }));
}

/* ============================== Household income ============================== */
async function incomeCard(ctx, retry) {
  const area = ctx.store.getArea(), st = area && stateById(area.state), lang = getLang();
  const [r, rd] = await Promise.all([ctx.data.income(), st && area.district ? ctx.data.districtIncome(st.id, area.district) : Promise.resolve(null)]);
  if (r.status === "unavailable") return section("lv-income", "lv_inc_title", "wallet", null, unavailableBox("lv_inc_unavailable", r.reason, retry));
  const v = r.value;
  const fig = (labelKey, value) => h("div", { class: "rl-fig" }, h("span", { class: "rl-fig__label" }, t(labelKey)),
    h("span", { class: "rl-stat__value" }, fmtNum(value, 0, lang)), h("span", { class: "rl-fig__unit" }, t("lv_inc_unit")));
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
  return section("lv-income", "lv_inc_title", "wallet", r.status,
    h("div", { class: "rl-figs" }, fig("lv_inc_median", v.median), fig("lv_inc_mean", v.mean)),
    h("p", { class: "rl-stat__plain" }, t("lv_inc_plain", { year: v.date.slice(0, 4) })),
    sourceLine(r, { period: t("lv_period_survey", { year: v.date.slice(0, 4) }), coverage: t("lv_cov_households") }),
    districtBlock,
    explain3({ means: [t("lv_inc_means")], why: [t("lv_inc_why")], compare: compareIncome(v, districtVal).map(sentence) }, [r]));
}

/* ---- Your area: only what the data supports for the saved state and district ---- */
async function areaCard(ctx, retry) {
  const area = validArea(ctx.store.getArea()), st = area && stateById(area.state), lang = getLang();
  if (!st) return null;
  const [cpi, states, dist] = await Promise.all([ctx.data.stateCpi(st.id), ctx.data.states(), area.district ? ctx.data.districtPopulation(st.id) : Promise.resolve(null)]);
  const rows = [], notes = [];
  const people = (k) => (k >= 1000 ? fmtNum(k / 1000, k >= 10000 ? 1 : 2, lang) + " " + t("dc_million") : fmtNum(Math.round(k * 1000), 0, lang));
  const row = (iconName, text, r, period, coverage) => rows.push(h("li", { class: "rl-brief" },
    h("span", { class: "rl-brief__icon" }, icon(iconName)),
    h("div", { class: "rl-brief__body" }, h("p", { class: "rl-brief__text" }, text, r.status === "latest" ? null : [" ", chip(r.status)]), sourceLine(r, { period, coverage }))));
  if (cpi.status !== "unavailable") {
    const p = cpi.value.pct;
    row(p < 0 ? "trending-down" : "trending-up", t(p > 0 ? "lv_cpi_state_up" : p < 0 ? "lv_cpi_state_down" : "lv_cpi_state_flat", { state: st.name, pct: fmtNum(Math.abs(p), 1, lang) }),
      cpi, fmtMonth(cpi.value.month, lang), t("lv_cov_state", { state: st.name }));
  }
  const sRow = states.status !== "unavailable" ? states.value.rows.find((x) => x.id === st.id) : null;
  if (sRow) row("users", t("ar_pop_state", { people: people(sRow.pop), state: st.name }), states, t("dc_period_year", { year: states.value.year }), t("lv_cov_state", { state: st.name }));
  if (area.district && dist) {
    if (dist.status === "unavailable") { /* district figures not available: say nothing about the district rather than guess */ }
    else if (!dist.value.rows.length) notes.push(t("ar_no_districts", { state: st.name }));
    else {
      const d = dist.value.rows.find((x) => x.name === area.district);
      if (!d) notes.push(t("ar_district_missing", { district: area.district }));
      else {
        const growth = d.yearChangePct == null ? null : (d.yearChangePct > 0 ? "+" : d.yearChangePct < 0 ? "−" : "") + fmtNum(Math.abs(d.yearChangePct), 1, lang) + "%";
        row("map-pin", growth ? t("ar_pop_district_change", { district: d.name, people: people(d.pop), growth }) : t("ar_pop_district", { district: d.name, people: people(d.pop) }),
          dist, t("dc_period_year", { year: dist.value.year }), t("lv_cov_district", { district: d.name }));
      }
    }
  }
  if (!rows.length && cpi.status === "unavailable" && states.status === "unavailable") {
    return h("section", { class: "rl-card" }, h("h2", { class: "rl-card__title" }, icon("map-pin"), t("ar_title")), unavailableBox("ar_unavailable", cpi.reason, retry));
  }
  return h("section", { class: "rl-card rl-rise rl-delay-1", id: "area-card" },
    h("div", { class: "rl-card__head" }, h("h2", { class: "rl-card__title" }, icon("map-pin"), t("ar_title"), ": ", placeLabel(area))),
    rows.length ? h("ul", { class: "rl-arealist" }, rows) : null,
    notes.map((n) => h("p", { class: "rl-stat__source" }, n)),
    h("p", { class: "rl-stat__source" }, t("ar_nocost")));
}

/* One card that fails to build shows its own "could not be checked" box; the rest of the screen still shows. */
function safeCard(build) {
  try { return build(); } catch (e) {
    console.error(e);
    return h("section", { class: "rl-card" }, unavailableBox("err_generic", "bad_data"));
  }
}

export function mount(ctx) {
  if (currentSheet()) closeSheet({ immediate: true });
  const pending = [];
  /* A card whose body is filled in later; a failure inside one card never blocks the others. */
  function slot(titleKey, iconName, build, reserve) {
    const host = h("div", { class: "rl-slot" });
    const run = () => {
      host.replaceChildren(loading(titleKey, iconName, reserve));
      const p = build(() => { ctx.data.forget(); run(); }).then((el) => { if (ctx.alive() && el) host.replaceChildren(el); })
        .catch((e) => { console.error(e); if (ctx.alive()) host.replaceChildren(unavailableBox("err_generic", "bad_data", () => { ctx.data.forget(); run(); })); });
      pending.push(p);
    };
    run();
    return host;
  }

  function scrollTo(id) {
    const el = document.getElementById(id);
    if (!el) return;
    el.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    const head = el.querySelector("h2"); if (head) head.focus({ preventScroll: true });
  }

  // Everyday toolkit: the two price calculators (opened in the pop-up, as on Calculations) and links to the petrol
  // prices (Home) and grocery prices (Grocery). The tags name the kind of figure each result is.
  const heroes = makeHeroes(ctx, CALC_SHEETS, { idPrefix: "lv-hero-", failKey: "lv_gro_unavailable" });
  const toolkitGrid = h("div", { class: "rl-stack rl-toolkit__grid" }, [
    heroes.hero("fuelcalc"),
    heroes.hero("pay"),
    linkHero("lv-hero-petrol", "fuel", "lv_tk_petrol_title", "lv_tk_petrol_lead", "home"),
    linkHero("lv-hero-grocery", "shopping-basket", "lv_tk_grocery_title", "lv_tk_grocery_lead", "grocery"),
  ]);
  packRows(toolkitGrid, () => (matchMedia("(min-width: 64rem)").matches ? 2 : 1));
  const toolkit = h("section", { class: "rl-toolkit", id: "lv-toolkit" },
    h("h2", { class: "rl-toolkit__title", tabindex: "-1" }, t("lv_tk_title")),
    h("p", { class: "rl-stat__plain" }, t("lv_tk_intro")),
    h("p", { class: "rl-stat__source rl-toolkit__legend" }, t("lv_tk_legend"), " ", kindTag("official"), " ", kindTag("user"), " ", chip("estimate")),
    toolkitGrid,
    h("hr", { class: "rl-divider" }));

  // Inflation and income: the figures for the saved area come from their own cards (My area is on Home).
  // Jobs is in "Malaysia in numbers" below, so it is not repeated here.
  const CARDS = {
    area: { id: "area-card", jump: "lv_j_area", build: () => slot("ar_title", "map-pin", (retry) => areaCard(ctx, retry), "e") },
    inflation: { id: "lv-inflation", jump: "lv_j_inflation", build: () => slot("lv_cpi_title", "trending-up", (retry) => inflationCard(ctx, retry), "c") },
    income: { id: "lv-income", jump: "lv_j_income", build: () => slot("lv_inc_title", "wallet", (retry) => incomeCard(ctx, retry), "d") },
    jobs: { id: "lv-jobs", jump: "lv_j_jobs", build: () => slot("lv_jobs_title", "users", (retry) => jobsCard(ctx, retry)) },
  };
  const area = validArea(ctx.store.getArea());
  if (!area) delete CARDS.area;   // the area card is only shown for a saved area
  const order = orderCards("living", Object.keys(CARDS), area);

  const q = ctx.params.q;
  // The cards, two to a row on a laptop with no gaps (rules in app.css; packRows in ui.js), one column on a phone.
  const stackEl = h("div", { class: "rl-stack" }, order.map((k) => safeCard(() => CARDS[k].build())));
  packRows(stackEl, () => (matchMedia("(min-width: 64rem)").matches ? 2 : 1));
  const view = h("div", { class: "rl-view rl-view-enter" },
    h("h1", { tabindex: "-1" }, t("tab_living")),
    h("p", { class: "rl-greet__sub" }, t("lv_intro")),
    q ? h("p", { class: "rl-stat__source" }, t("lv_asked", { q })) : null,
    h("nav", { class: "rl-jump", "aria-label": t("lv_jump") },
      h("button", { class: "rl-btn rl-btn--secondary rl-btn--small", type: "button", onclick: () => scrollTo("lv-toolkit") }, t("lv_j_toolkit")),
      order.map((k) => h("button", { class: "rl-btn rl-btn--secondary rl-btn--small", type: "button", onclick: () => scrollTo(CARDS[k].id) }, t(CARDS[k].jump))),
      h("button", { class: "rl-btn rl-btn--secondary rl-btn--small", type: "button", onclick: () => scrollTo("malaysia-numbers") }, t("calc_facts_title"))),
    toolkit,
    stackEl,
    factsSection(ctx),
    h("p", { class: "rl-stat__source rl-foot" }, t("lv_limits")),
    h("p", { class: "rl-stat__source rl-foot" }, t("foot_independent")));

  const target = TOPIC_TARGET[ctx.params.topic];
  if (target) Promise.allSettled(pending).then(() => { if (ctx.alive()) scrollTo(target); });
  return view;
}
