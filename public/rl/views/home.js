/* Home: greeting and area, the question box, one hero card (petrol, both prices), weather, the economy in brief,
 * and quick tools. Cards load on their own, so a slow or failed source never blocks the others. */
import { t, getLang } from "../i18n.js";
import { h, icon, chip, sourceLine, explain, unavailableBox, skeleton } from "../ui.js";
import { fmtDate, fmtMonth, fmtDayMonth, fmtWeekdayDate, fmtRM, fmtNum, hourMY, todayMY } from "../format.js";
import { stateById } from "../areas.js";
import { describeCode } from "../weather.js";
import { buildHash } from "../router.js";
import { createAsk } from "../ask-view.js";
import { shareBar, absoluteLink } from "../share-ui.js";
import { fuelInsightText } from "../ask-answer.js";
import { orderCards, placeLabel, validArea } from "../area-priority.js";

function greetingKey(hour) {
  if (hour >= 5 && hour < 12) return "greet_morning";
  if (hour >= 12 && hour < 15) return "greet_noon";
  if (hour >= 15 && hour < 19) return "greet_afternoon";
  return "greet_night";
}

/* A card whose body is filled in later. `build()` returns a promise of the finished element. */
function slot(ctx, placeholder, build, retryable = true) {
  const host = h("div", { class: "rl-slot" }, placeholder);
  const run = () => {
    host.replaceChildren(placeholder);
    build(() => { ctx.data.forget(); run(); }).then((el) => {
      if (ctx.alive() && el) host.replaceChildren(el);
    }).catch(() => {
      if (ctx.alive()) host.replaceChildren(unavailableBox("err_generic", "bad_data", retryable ? () => { ctx.data.forget(); run(); } : null));
    });
  };
  run();
  return host;
}

/* `reserve` keeps the space the finished card will take, so the first screen does not jump when it arrives (app.css). */
function loadingCard(titleKey, iconName, reserve) {
  return h("section", { class: "rl-card rl-card--loading" + (reserve ? " rl-card--reserve-" + reserve : ""), "aria-busy": "true" },
    h("h2", { class: "rl-card__title" }, icon(iconName), t(titleKey)),
    skeleton("rl-skeleton--lg"), skeleton("rl-skeleton--md"), skeleton("rl-skeleton--sm"));
}

/* ---- Petrol: the hero card. Market RON95 and BUDI95 side by side, dated, never assuming eligibility. ---- */
async function fuelCard(ctx, retry) {
  const r = await ctx.data.fuel();
  const lang = getLang();
  if (r.status === "unavailable") {
    return h("section", { class: "rl-card" },
      h("h2", { class: "rl-card__title" }, icon("fuel"), t("fuel_title")), unavailableBox("fuel_unavailable", r.reason, retry));
  }
  const v = r.value;
  const fig = (labelKey, value, hintKey) => h("div", { class: "rl-fig" },
    h("span", { class: "rl-fig__label" }, t(labelKey)),
    value == null
      ? h("span", { class: "rl-fig__none" }, t("fuel_budi_missing"))
      : h("span", { class: "rl-stat__value" }, fmtNum(value, 2, lang)),
    value == null ? null : h("span", { class: "rl-fig__unit" }, t("fuel_unit")),
    value == null ? null : h("span", { class: "rl-fig__hint" }, t(hintKey)));
  let plain = null;
  if (v.change != null) {
    const amt = fmtRM(Math.abs(v.change)), when = fmtDate(v.prevDate, lang);
    plain = v.change === 0 ? t("fuel_same", { date: when })
      : t(v.change < 0 ? "fuel_down" : "fuel_up", { amount: amt, date: when });
  }
  return h("section", { class: "rl-hero rl-rise", "aria-labelledby": "hero-title" },
    h("div", { class: "rl-card__head" },
      h("h2", { class: "rl-card__title", id: "hero-title" }, icon("fuel"), t("fuel_title")),
      chip(r.status)),
    h("div", { class: "rl-figs" }, fig("fuel_market", v.ron95, "fuel_market_hint"), fig("fuel_budi", v.budi95, "fuel_budi_hint")),
    plain ? h("p", { class: "rl-stat__plain" }, plain) : null,
    sourceLine(r, { period: t("fuel_effective", { date: fmtDate(v.date, lang) }), coverage: t("cov_national") }),
    explain([t("fuel_explain_1"), t("fuel_explain_2")], r),
    shareBar(() => ({ title: t("aq_share_title"), text: fuelInsightText(r), url: absoluteLink(buildHash("living", { topic: "fuel" })) }), { labelKey: "aq_share_figure" }));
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

/* ---- Weather for the state's capital ---- */
async function weatherCard(ctx, retry) {
  const area = ctx.store.getArea(), st = area && stateById(area.state), lang = getLang();
  if (!st) {
    return h("section", { class: "rl-card" },
      h("h2", { class: "rl-card__title" }, icon("cloud-sun"), t("wx_title")),
      h("p", {}, t("wx_choose")),
      h("a", { class: "rl-btn rl-btn--secondary rl-btn--small", href: buildHash("settings") }, icon("map-pin"), t("choose_state")));
  }
  const r = await ctx.data.weather(st.id);
  if (r.status === "unavailable") {
    return h("section", { class: "rl-card" },
      h("h2", { class: "rl-card__title" }, icon("cloud-sun"), t("wx_title")), unavailableBox("wx_unavailable", r.reason, retry));
  }
  const v = r.value, d = describeCode(v.code);
  const extra = [];
  if (v.high != null && v.low != null) extra.push(t("wx_range", { high: Math.round(v.high), low: Math.round(v.low) }));
  if (v.rainChance != null) extra.push(t("wx_rain", { pct: Math.round(v.rainChance) }));
  return h("section", { class: "rl-card rl-rise rl-delay-1" },
    h("div", { class: "rl-card__head" },
      h("h2", { class: "rl-card__title" }, icon("cloud-sun"), t("wx_title")), chip(r.status)),
    h("div", { class: "rl-wx" },
      icon(d.icon, "rl-icon--xl"),
      h("div", {},
        h("p", { class: "rl-wx__temp" }, v.temp + "°C"),
        h("p", { class: "rl-wx__text" }, t(d.key)))),
    extra.length ? h("p", { class: "rl-stat__plain" }, extra.join(" · ")) : null,
    sourceLine(r, { period: t("wx_period"), coverage: t("wx_coverage", { capital: st.capital, state: st.name }) }),
    explain([t("wx_explain")], r));
}

/* ---- The economy in brief: inflation, jobs, next holiday. Each line is judged and sourced on its own. ---- */
async function briefCard(ctx, retry) {
  const lang = getLang(), area = ctx.store.getArea();
  const [cpi, jobs, hol] = await Promise.all([ctx.data.cpi(), ctx.data.jobs(), ctx.data.holiday(area ? area.state : null)]);
  const row = (iconName, text, r, period, coverage = t("cov_national")) => h("li", { class: "rl-brief" },
    h("span", { class: "rl-brief__icon" }, icon(iconName)),
    h("div", { class: "rl-brief__body" },
      h("p", { class: "rl-brief__text" }, text, r.status === "latest" ? null : [" ", chip(r.status)]),
      sourceLine(r, { period, coverage })));
  const missing = (iconName, key, r) => h("li", { class: "rl-brief" },
    h("span", { class: "rl-brief__icon" }, icon(iconName)),
    h("div", { class: "rl-brief__body" },
      h("p", { class: "rl-brief__text" }, t(key), " ", chip("unavailable")),
      h("p", { class: "rl-stat__source" }, t("why_" + (["network", "no_data_yet", "kv_error", "too_old", "no_data", "bad_data"].includes(r.reason) ? r.reason : "other")))));

  const rows = [];
  if (cpi.status === "unavailable") rows.push(missing("trending-up", "cpi_unavailable", cpi));
  else {
    const p = cpi.value.pct;
    const key = p > 0 ? "cpi_up" : p < 0 ? "cpi_down" : "cpi_flat";
    rows.push(row(p < 0 ? "trending-down" : "trending-up", t(key, { pct: fmtNum(Math.abs(p), 1, lang) }), cpi, fmtMonth(cpi.value.month, lang)));
  }
  if (jobs.status === "unavailable") rows.push(missing("users", "jobs_unavailable", jobs));
  else rows.push(row("users", t("jobs_rate", { rate: fmtNum(jobs.value.rate, 1, lang) }), jobs, fmtMonth(jobs.value.month, lang)));
  if (hol.status !== "unavailable") {
    const n = hol.value.inDays;
    const when = n === 0 ? t("when_today") : n === 1 ? t("when_tomorrow") : t("when_days", { n });
    rows.push(row("calendar", t("holiday_next", { name: hol.value.name, date: fmtDayMonth(hol.value.date, lang), when }), hol, null,
      area ? t("hol_scope_state", { state: stateById(area.state).name }) : t("hol_scope_national")));
  }
  const bothDown = cpi.status === "unavailable" && jobs.status === "unavailable";
  const head = [h("h2", { class: "rl-card__title" }, icon("landmark"), t("brief_title")),
    h("p", { class: "rl-stat__source rl-brief__date" }, fmtWeekdayDate(todayMY(), lang))];
  if (bothDown && hol.status === "unavailable") {      // one calm message instead of three empty rows
    return h("section", { class: "rl-card" }, head, unavailableBox("brief_unavailable", cpi.reason, retry));
  }
  const failed = cpi.status === "unavailable" || jobs.status === "unavailable";
  const canRetry = ["network", "no_data_yet", "kv_error"].includes(failed ? (cpi.status === "unavailable" ? cpi.reason : jobs.reason) : "");
  return h("section", { class: "rl-card rl-rise rl-delay-2" }, head,
    h("ul", { class: "rl-brieflist" }, rows),
    canRetry ? h("button", { class: "rl-btn rl-btn--secondary rl-btn--small rl-btn--gap", type: "button", onclick: retry }, icon("refresh-cw"), t("try_again")) : null,
    bothDown ? null : explain([t("cpi_explain"), t("jobs_explain")], cpi.status !== "unavailable" ? cpi : jobs));
}

function toolsCard() {
  const link = (iconName, key, topic) => h("a", { class: "rl-link", href: buildHash("living", { calc: topic }) },
    h("span", { class: "rl-brief__icon" }, icon(iconName)),
    h("span", { class: "rl-link__text" }, t(key)),
    icon("chevron-right"));
  return h("section", { class: "rl-card rl-rise rl-delay-3" },
    h("h2", { class: "rl-card__title" }, icon("calculator"), t("tools_title")),
    link("fuel", "tool_fuel", "fuel"), link("wallet", "tool_pay", "pay"));
}

export function mount(ctx) {
  const lang = getLang(), area = ctx.store.getArea(), st = area && stateById(area.state);

  const greeting = h("div", { class: "rl-greet" },
    h("h1", { tabindex: "-1" }, t(greetingKey(hourMY()))),
    st
      ? h("p", { class: "rl-greet__sub" }, icon("map-pin"), t("showing_state", { state: st.name }), " ",
          h("a", { href: buildHash("settings") }, t("change")))
      : h("p", { class: "rl-greet__sub" }, t("tagline"), " ",
          h("a", { href: buildHash("settings") }, t("choose_state"))));

  /* Ask box: reads the question with fixed rules and answers from the data layer, under the box (see ask-view.js). */
  const ask = createAsk(ctx);

  const cards = {
    fuel: slot(ctx, loadingCard("fuel_title", "fuel", "a"), (retry) => fuelCard(ctx, retry)),
    weather: h("div", { id: "wx-anchor" }, slot(ctx, loadingCard("wx_title", "cloud-sun", "s"), (retry) => weatherCard(ctx, retry))),
    brief: slot(ctx, loadingCard("brief_title", "landmark"), (retry) => briefCard(ctx, retry)),
    tools: toolsCard(),
  };
  // With a saved area, the cards that use it come first: the weather and a card of figures for the area. Without one, the weather
  // card (only an invitation to choose a state) moves below the economy.
  const hasArea = !!validArea(ctx.store.getArea());
  if (hasArea) cards.area = slot(ctx, loadingCard("ar_title", "map-pin"), (retry) => areaCard(ctx, retry));
  const order = orderCards("home", Object.keys(cards), ctx.store.getArea());

  return h("div", { class: "rl-view rl-view-enter" },
    greeting, ask.form, ask.answer,
    h("div", { class: "rl-stack" }, order.map((id) => cards[id])),
    h("p", { class: "rl-stat__source rl-foot" }, t("foot_independent")));
}
