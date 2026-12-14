/* Home: the things that matter most today. The Heads-up strip (government flood and weather warnings, river gauges, air
 * quality), the weather for the saved state's capital, the next public holiday, and "Since your last visit" when there is
 * an earlier visit to compare with. Petrol is here too, with its weekly line. The rest of the economy figures (prices, jobs, inflation, income, your area) are on Living.
 * Cards load on their own, so a slow or failed source never blocks the others. */
import { t, getLang } from "../i18n.js";
import { h, icon, chip, sourceLine, explain, unavailableBox, skeleton, packRows, divider, sparkline } from "../ui.js";
import { section, signed, rm, sentence, explain3, TANK_LITRES } from "./kit.js";
import { compareFuel } from "../derive-living.js";
import { fuelInsightText } from "../ask-answer.js";
import { shareBar as insightShare, absoluteLink } from "../share-ui.js";
import { fmtDayMonth, fmtClock, hourMY, fmtDate, fmtNum } from "../format.js";
import { stateById } from "../areas.js";
import { describeCode } from "../weather.js";
import { buildHash } from "../router.js";
import { createAsk } from "../ask-view.js";
import { headsUpCard, weatherExtras, weatherAlert } from "./home-glance.js";
import { longWeekend } from "../glance.js";
import { baselineFor } from "../recap.js";
import { recapCard, rememberFigures } from "./home-recap.js";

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

/* ---- Weather for the state's capital ---- */
async function weatherCard(ctx, retry) {
  const area = ctx.store.getArea(), st = area && stateById(area.state), lang = getLang();
  if (!st) {
    return h("section", { class: "rl-card" },
      h("h2", { class: "rl-card__title" }, icon("cloud-sun"), t("wx_title")),
      h("p", {}, t("wx_choose")),
      h("a", { class: "rl-btn rl-btn--secondary rl-btn--small", href: buildHash("settings") }, icon("map-pin"), t("choose_state")));
  }
  const [r, w] = await Promise.all([ctx.data.weather(st.id), ctx.data.warnings(st.id)]);
  if (r.status === "unavailable") {
    return h("section", { class: "rl-card" },
      h("h2", { class: "rl-card__title" }, icon("cloud-sun"), t("wx_title")), unavailableBox("wx_unavailable", r.reason, retry));
  }
  const v = r.value, d = describeCode(v.code);
  const alert = weatherAlert(v, w);
  const extra = [];
  if (v.high != null && v.low != null) extra.push(t("wx_range", { high: Math.round(v.high), low: Math.round(v.low) }));
  if (v.rainChance != null) extra.push(t("wx_rain", { pct: Math.round(v.rainChance) }));
  return h("section", { class: "rl-card rl-rise rl-delay-1 rl-wxcard" + (alert.level ? " rl-wxcard--" + alert.level : ""), id: "wx-card" },
    h("div", { class: "rl-card__head" },
      h("h2", { class: "rl-card__title" }, icon("cloud-sun"), t("wx_title")), chip(r.status)),
    alert.banner,
    h("div", { class: "rl-wx" },
      icon(d.icon, "rl-icon--xl"),
      h("div", {},
        h("p", { class: "rl-wx__temp" }, v.temp + "°C"),
        h("p", { class: "rl-wx__text" }, t(d.key)))),
    extra.length ? h("p", { class: "rl-stat__plain" }, extra.join(" · ")) : null,
    weatherExtras(v, lang),
    alert.notes,
    sourceLine(r, { period: t("wx_period"), coverage: t("wx_coverage", { capital: st.capital, state: st.name }) }),
    explain([t("wx_explain")], r));
}

/* The last weeks of market RON95, oldest first, as a small line with its lowest and highest price written out in words. */
function sparkBlock(v, lang) {
  const weeks = (v.recent || []).slice().reverse().map((x) => x.ron95);
  const line = sparkline(weeks, t("sp_label", { n: weeks.length }));
  if (!line) return null;
  const low = Math.min(...weeks), high = Math.max(...weeks);
  return h("figure", { class: "rl-sparkfig" }, line,
    h("figcaption", { class: "rl-stat__plain" }, t("rc_spark", { n: weeks.length, low: fmtNum(low, 2, lang), high: fmtNum(high, 2, lang) })));
}

async function fuelCard(ctx, retry) {
  const r = await ctx.data.fuelDetail(), lang = getLang();
  if (r.status === "unavailable") return section("lv-fuel", "lv_fuel_title", "fuel", null, unavailableBox("fuel_unavailable", r.reason, retry));
  const v = r.value;
  const fig = (labelKey, value, hintKey) => h("div", { class: "rl-fig" },
    h("span", { class: "rl-fig__label" }, t(labelKey)),
    value == null ? h("span", { class: "rl-fig__none" }, t("fuel_budi_missing")) : h("span", { class: "rl-stat__value" }, fmtNum(value, 2, lang)),
    value == null ? null : h("span", { class: "rl-fig__unit" }, t("fuel_unit")),
    value == null ? null : h("span", { class: "rl-fig__hint" }, t(hintKey)));
  const changeText = (c) => (c == null ? "" : c === 0 ? t("lv_same") : signed(c, 2));
  return section("lv-fuel", "lv_fuel_title", "fuel", r.status,
    h("div", { class: "rl-figs" }, fig("fuel_market", v.ron95, "fuel_market_hint"), fig("fuel_budi", v.budi95, "fuel_budi_hint")),
    h("p", { class: "rl-stat__plain" }, t("lv_fuel_note")),
    sparkBlock(v, lang),
    sourceLine(r, { period: t("fuel_effective", { date: fmtDate(v.date, lang) }), coverage: t("cov_national") }),
    h("details", { class: "rl-more" },
      h("summary", { class: "rl-more__sum" }, h("span", {}, t("lv_fuel_history")), icon("chevron-down")),
      h("div", { class: "rl-more__body" },
        h("p", { class: "rl-stat__source" }, t("lv_fuel_history_note")),
        h("ul", { class: "rl-hist" }, v.recent.map((row) => h("li", {},
          h("span", {}, fmtDate(row.date, lang)), h("span", { class: "rl-hist__price" }, rm(row.ron95)), h("span", { class: "rl-hist__chg" }, changeText(row.change))))))),
    explain3({ means: [t("fuel_explain_1"), t("fuel_explain_2")], why: [t("lv_fuel_why")], compare: compareFuel(v, TANK_LITRES).map(sentence) }, [r]),
    insightShare(() => ({ title: t("aq_share_title"), text: fuelInsightText(r), url: absoluteLink(buildHash("home")) }), { labelKey: "aq_share_figure" }));
}

/* ---- Public holidays: the next one, for the saved state (national when no state is saved). ---- */
async function holidayCard(ctx, retry) {
  const lang = getLang(), area = ctx.store.getArea(), st = area && stateById(area.state);
  const hol = await ctx.data.holiday(area ? area.state : null);
  const head = h("h2", { class: "rl-card__title" }, icon("calendar"), t("hol_title"));
  if (hol.status === "unavailable") {
    return h("section", { class: "rl-card" }, head, unavailableBox("hol_unavailable", hol.reason, retry));
  }
  const v = hol.value, n = v.inDays;
  const when = n === 0 ? t("when_today") : n === 1 ? t("when_tomorrow") : t("when_days", { n });
  const lw = longWeekend(v.date, area ? area.state : null);
  return h("section", { class: "rl-card rl-rise rl-delay-2" },
    h("div", { class: "rl-card__head" }, head, hol.status === "latest" ? null : chip(hol.status)),
    h("p", { class: "rl-brief__text" }, t("holiday_next", { name: v.name, date: fmtDayMonth(v.date, lang), when })),
    lw ? h("p", { class: "rl-stat__plain" }, t(lw.scope === "most" ? "gl_hol_long_most" : "gl_hol_long", { start: fmtDayMonth(lw.start, lang), end: fmtDayMonth(lw.end, lang) })) : null,
    sourceLine(hol, { period: null, coverage: st ? t("hol_scope_state", { state: st.name }) : t("hol_scope_national") }));
}

/* A clock in Malaysia time, ticking each second. Only the time changes, so screen readers are not told every second
 * (no live region). It stops when the page leaves Home. */
function liveClock(ctx) {
  const lang = getLang();
  const time = h("time", { class: "rl-clock__time" });
  const box = h("p", { class: "rl-clock" }, h("span", { class: "rl-livedot", "aria-hidden": "true" }), time, h("span", { class: "rl-clock__place" }, t("clock_place")));
  let timer = null;
  const tick = () => {
    if (!ctx.alive()) { clearInterval(timer); return; }
    const now = new Date();
    time.textContent = fmtClock(now, lang);
    time.setAttribute("datetime", now.toISOString());
  };
  tick();
  timer = setInterval(tick, 1000);
  return box;
}

export function mount(ctx) {
  const area = ctx.store.getArea(), st = area && stateById(area.state);

  const greeting = h("div", { class: "rl-greet" },
    h("h1", { tabindex: "-1" }, t(greetingKey(hourMY()))),
    liveClock(ctx),
    st
      ? h("p", { class: "rl-greet__sub" }, icon("map-pin"), t("showing_state", { state: st.name }), " ",
          h("a", { href: buildHash("settings") }, t("change")))
      : h("p", { class: "rl-greet__sub" }, t("tagline"), " ",
          h("a", { href: buildHash("settings") }, t("choose_state"))));

  /* Ask box: reads the question with fixed rules and answers from the data layer, under the box (see ask-view.js). */
  const ask = createAsk(ctx);

  const cards = {
    weather: Object.assign(slot(ctx, loadingCard("wx_title", "cloud-sun", "s"), (retry) => weatherCard(ctx, retry)), { id: "wx-anchor" }),
    holidays: slot(ctx, loadingCard("hol_title", "calendar"), (retry) => holidayCard(ctx, retry)),
  };
  // "Since your last visit" appears only when this browser has an earlier visit to compare with (first visit: nothing to say yet).
  const prevVisit = baselineFor(ctx.store);
  if (prevVisit) cards.recap = slot(ctx, loadingCard("rc_title", "history"), (retry) => recapCard(ctx, prevVisit, retry));
  else rememberFigures(ctx, null).catch(() => { /* first visit: only remember the figures for next time */ });
  // Petrol (the market price, the BUDI95 price and the weekly sparkline) is a laptop-wide card at the top of the economy block.
  cards.fuel = slot(ctx, loadingCard("fuel_title", "fuel", "a"), (retry) => fuelCard(ctx, retry));
  cards.fuel.classList.add("rl-wide");
  const usual = [...(cards.recap ? ["recap"] : []), "fuel", "weather", "holidays"];

  // First screen: loading placeholders in the usual order. The Heads-up strip is settled once it is ready or after 1.5 s at
  // most, and everything is swapped in at one time so nothing shuffles as cards arrive.
  const stack = h("div", { class: "rl-stack" }, usual.map((id) => loadingCard(TITLES[id][0], TITLES[id][1])));
  // On a laptop the cards sit two to a row with no gaps (app.css, ui.js packRows); a phone keeps one column.
  const place = packRows(stack, () => (matchMedia("(min-width: 64rem)").matches ? 2 : 1));
  const headsUp = headsUpCard(ctx).catch(() => null);
  const wait = (p, ms) => Promise.race([p, new Promise((res) => setTimeout(() => res(undefined), ms))]);
  wait(headsUp, 1500).then((hu) => {
    if (!ctx.alive()) return;
    const items = usual.map((id) => cards[id]);
    stack.replaceChildren(...withDividers(hu ? [hu, ...items] : items));
    place();
    // a Heads-up that was slow (more than 1.5 s) is added at the top when it arrives
    if (hu === undefined) headsUp.then((el) => { if (el && ctx.alive()) { stack.prepend(el, divider()); place(); } });
  });

  return h("div", { class: "rl-view rl-view-enter" },
    greeting, ask.form, ask.answer, stack,
    h("p", { class: "rl-stat__source rl-foot" }, t("foot_independent")));
}

/* The cards with a divider between each pair. */
function withDividers(items) {
  return items.flatMap((el, i) => (i ? [divider(), el] : [el]));
}

const TITLES = { recap: ["rc_title", "history"], fuel: ["fuel_title", "fuel"], weather: ["wx_title", "cloud-sun"], holidays: ["hol_title", "calendar"] };
