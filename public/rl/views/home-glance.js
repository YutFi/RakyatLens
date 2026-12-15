/* Home, the "Today" parts: the Heads-up strip (official warnings, river gauges, air quality), the three-day rain strip,
 * the groceries card, and the order the cards go in. Each builder returns a promise of a finished element (or null), the
 * same way the other Home cards do, so a slow or failed source never blocks the others. */
import { t, getLang } from "../i18n.js";
import { h, icon, chip, sourceLine, explain, unavailableBox } from "../ui.js";
import { fmtMonth, fmtNum, fmtRM, fmtTime, fmtUpdated, fmtDate, todayMY, daysBetween } from "../format.js";
import { stateById } from "../areas.js";
import { describeCode } from "../weather.js";
import { buildHash } from "../router.js";
import { validArea, placeLabel } from "../area-priority.js";
import { basketChange } from "../derive-living.js";
import { aqiAlert, groceryMovers, rm100, rainAdvice, homeScores, parseLocations, withoutLocations } from "../glance.js";
import { groceryPicture } from "../grocery-icons.js";

const KIND_ICON = { rain: "cloud-lightning", wind: "wind", heat: "thermometer", other: "triangle-alert" };

/* "SABAH" -> "Sabah", "W.P. KUALA LUMPUR" -> "W.P. Kuala Lumpur" (the feed sends state names in capitals). */
const titleCase = (s) => String(s || "").toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());

/* One row: icon, the fact, what it means, where it comes from. */
function alertRow({ iconName, text, list, so, result, period, coverage, status, official, extra }) {
  return h("li", { class: "rl-brief" },
    h("span", { class: "rl-brief__icon" }, icon(iconName)),
    h("div", { class: "rl-brief__body" },
      h("p", { class: "rl-brief__text" }, text, " ", official ? [chip("warning", t("gl_src_official")), " "] : null, chip(status || result.status)),
      so ? h("p", { class: "rl-stat__plain" }, so) : null,
      list ? h("ul", { class: "rl-flood-list" }, list.map((x) => h("li", {}, x))) : null,
      extra || null,
      sourceLine(result, { period, coverage })));
}

function warningRows(w, place, lang) {
  const items = w.value.items, shown = items.slice(0, 2);
  const rows = shown.map((it) => {
    const title = lang === "ms" ? (it.title_bm || it.title_en) : it.title_en;
    const full = lang === "ms" ? (it.text_bm || it.text_en) : it.text_en;
    const named = parseLocations(full), groups = named.map((g) => h("div", { class: "rl-locs" },
      h("p", { class: "rl-stat__plain" }, h("strong", {}, g.state)),
      h("ul", { class: "rl-flood-list" }, g.places.map((p) => h("li", {}, p)))));
    const detail = h("details", { class: "rl-more" },
      h("summary", { class: "rl-more__sum" }, h("span", {}, t("gl_warn_full")), icon("chevron-down")),
      h("div", { class: "rl-more__body" },
        h("p", {}, named.length ? withoutLocations(full, t("gl_warn_areas")) : full),
        groups.length ? [h("p", { class: "rl-stat__plain" }, t("gl_warn_locations")), groups] : null));
    return alertRow({
      iconName: KIND_ICON[it.kind], text: title, so: t("gl_warn_" + it.kind), result: w, status: "warning",
      period: t("gl_warn_until", { until: fmtUpdated(it.until, lang) }),
      coverage: place ? t("gl_warn_names", { place }) : t("cov_national"), extra: detail,
    });
  });
  if (items.length > shown.length) rows.push(h("li", { class: "rl-stat__source" }, t("gl_warn_more", { n: items.length - shown.length })));
  return rows;
}

function floodRows(f, st, lang) {
  const v = f.value;
  if (v.scope === "state") {
    const parts = [];
    if (v.danger) parts.push(t("gl_flood_p_danger", { n: v.danger }));
    if (v.warning) parts.push(t("gl_flood_p_warning", { n: v.warning }));
    if (v.alert) parts.push(t("gl_flood_p_alert", { n: v.alert }));
    if (!parts.length) return [];
    const worst = v.worst[0];
    const lvl = (s) => t("gl_lvl_" + s.toLowerCase());
    return [alertRow({
      iconName: "waves", text: t("gl_flood_head", { place: st.name, parts: parts.join(", ") }),
      so: (worst ? t("gl_flood_worst", { station: worst.station, river: worst.river, district: worst.district, level: lvl(worst.status) }) + " " : "") + t(v.danger ? "gl_flood_so_danger" : "gl_flood_so_other"),
      result: f, official: true, period: null, coverage: t("lv_cov_state", { state: st.name }),
    })];
  }
  if (!v.dangerStates.length) return [];
  // Like the warnings: each state in bold, then a bullet list of its districts with the gauges at Danger there.
  const states = [...v.dangerStates].sort((a, b) => titleCase(a.state).localeCompare(titleCase(b.state)));
  const groups = states.map((x) => h("div", { class: "rl-locs" },
    h("p", { class: "rl-stat__plain" }, h("strong", {}, titleCase(x.state))),
    h("ul", { class: "rl-flood-list" }, x.districts.map((d) => h("li", {}, t("gl_flood_district", { district: titleCase(d.district), n: d.count }))))));
  return [alertRow({
    iconName: "waves", text: t("gl_flood_head_national"),
    extra: groups,
    so: t("gl_flood_so_danger"), result: f, official: true, period: null, coverage: t("cov_national"),
  })];
}

function airRows(a, lang) {
  const v = a.value;
  if (!aqiAlert(v)) return [];
  return [alertRow({
    iconName: "cloud-fog", text: t("gl_air_head", { city: v.city, level: t("gl_aqi_" + v.level), aqi: Math.round(v.aqi) }),
    so: t(v.level === "sensitive" ? "gl_air_so_sensitive" : v.level === "unhealthy" ? "gl_air_so_unhealthy" : "gl_air_so_very"),
    result: a, status: a.status, period: null, coverage: v.scope === "state" ? t("lv_cov_state", { state: stateById(v.stateId).name }) : t("cov_national"),
  })];
}

/* The Heads-up strip. When a feed cannot be read the strip says so, and a missing feed is never turned into an "all clear". */
export async function headsUpCard(ctx) {
  const lang = getLang(), area = validArea(ctx.store.getArea()), st = area && stateById(area.state);
  const [w, f, a, wx] = await Promise.all([ctx.data.warnings(st ? st.id : null), ctx.data.flood(st ? st.id : null), ctx.data.air(st ? st.id : null),
    st ? ctx.data.weather(st.id).catch(() => null) : null]);
  const wOk = w.status !== "unavailable", fOk = f.status !== "unavailable", aOk = a.status !== "unavailable";
  // The same colour rule as the weather card (red = rain falling or very likely, yellow = a warning or rain possible), plus a
  // river at Danger. Only the readings above decide it; a feed that could not be read adds nothing.
  const wxLevel = wx && wx.status !== "unavailable" && wx.value ? weatherAlert(wx.value, wOk ? w : null).level : null;
  const danger = fOk && !!(f.value.danger || (Array.isArray(f.value.dangerStates) && f.value.dangerStates.length));
  const level = danger || wxLevel === "red" ? "red" : "yellow";
  const floods = fOk ? floodRows(f, st, lang) : [];
  const rows = [...(wOk ? warningRows(w, st ? st.name : null, lang) : []), ...floods, ...(aOk ? airRows(a, lang) : [])];
  // An issue glows: a red card, an official warning in force, or a river gauge at Alert or above.
  const glow = level === "red" || (wOk && w.value.items.length > 0) || floods.length > 0;
  const place = st ? placeLabel(area) : null;
  const primary = (wOk && w.value.items.length) ? w : (fOk ? f : (aOk ? a : w));
  const notes = [wOk ? t("gl_warn_scope") : null, fOk ? t("gl_flood_note") : null, aOk ? t("gl_air_note") : null].filter(Boolean);
  const title = h("h2", { class: "rl-card__title" }, icon("triangle-alert"), st ? t("gl_hu_title", { place }) : t("gl_hu_title_national"));

  if (rows.length) {
    return h("section", { class: "rl-card rl-wide rl-headsup rl-headsup--" + level + " rl-rise" + (glow ? " rl-headsup--glow" : ""), id: "headsup" }, title,
      h("ul", { class: "rl-brieflist" }, rows), explain(notes, primary));
  }
  const time = fmtTime(new Date(), lang);
  let calm = null;
  if (!wOk && !fOk && !aOk) {                        // nothing could be read: say so, never look like an all-clear
    return h("section", { class: "rl-card rl-wide rl-headsup rl-headsup--calm rl-rise", id: "headsup" }, title,
      h("p", { class: "rl-brief__text" }, icon("circle-dashed", "rl-icon--inline"), " ", t("gl_hu_unavailable")));
  }
  if (st && wOk && fOk) calm = t("gl_hu_calm_both", { place: st.name, time });
  else if (st && wOk) calm = t("gl_hu_calm_warn", { place: st.name, time });
  else if (st && fOk) calm = t("gl_hu_calm_flood", { place: st.name, time });
  else if (!st && wOk && fOk) calm = t("gl_hu_calm_national", { time });
  if (!calm) {                                        // some feeds read, but not enough for an all-clear (e.g. only air quality)
    return h("section", { class: "rl-card rl-wide rl-headsup rl-headsup--calm rl-rise", id: "headsup" }, title,
      h("p", { class: "rl-brief__text" }, icon("circle-dashed", "rl-icon--inline"), " ", t("gl_hu_partial")));
  }
  return h("section", { class: "rl-card rl-wide rl-headsup rl-headsup--calm rl-rise", id: "headsup" }, title,
    h("p", { class: "rl-brief__text" }, icon("check", "rl-icon--inline"), " ", calm),
    explain([t("gl_hu_calm_note"), ...notes], primary));
}

/* ---------- Weather: the so-what line and the three-day rain strip (added to the existing weather card) ---------- */

export function weatherExtras(v, lang) {
  const out = [];   // the rain sentence is in the alert banner (weatherAlert), so it is not repeated here
  const days = Array.isArray(v.days) ? v.days : [];
  if (days.length >= 2) {
    const today = todayMY();
    const label = (d) => {
      const n = daysBetween(today, d.date);
      return n === 0 ? t("gl_today") : n === 1 ? t("gl_tomorrow") : fmtDate(d.date, lang, { weekday: "short" });
    };
    out.push(h("div", { class: "rl-rainstrip" },
      h("p", { class: "rl-stat__source" }, t("gl_wx3_title")),
      h("ul", { class: "rl-rainstrip__list" }, days.map((d) => h("li", { class: "rl-rainstrip__day", title: t("gl_wx3_item", { day: label(d), pct: Math.round(d.rainChance) }) },
        h("span", { class: "rl-rainstrip__name" }, label(d)),
        icon(describeCode(d.code == null ? -1 : d.code).icon),
        h("span", { class: "rl-rainstrip__pct" }, Math.round(d.rainChance) + "%"))))));
  }
  return out;
}

/* ---------- Weather alert: red when rain is falling or very likely, yellow when rain is possible or a warning is in force.
 * It uses only the readings it is given. A warnings feed that could not be read is said so, never turned into an all-clear. ---------- */

const RAIN_NOW = ["wx_drizzle", "wx_rain_word", "wx_storm"];

export function weatherAlert(v, w) {
  const rain = rainAdvice(v);
  const rainNow = RAIN_NOW.includes(describeCode(v.code).key);
  const wOk = !!w && w.status !== "unavailable";
  const warnings = wOk && w.value && Array.isArray(w.value.items) ? w.value.items : [];
  let level = null, text = null, titleKey = null;
  if (rainNow || (rain && rain.level === "high")) {
    level = "red"; titleKey = "wx_alert_red";
    text = t(rain && rain.key === "gl_wx_storm" ? "gl_wx_storm" : rainNow ? "gl_wx_now_rain" : "gl_wx_rain_high");
  } else if ((rain && rain.level === "some") || warnings.length) {
    level = "yellow"; titleKey = "wx_alert_yellow";
    text = t(warnings.length && !(rain && rain.level === "some") ? "gl_wx_warn_active" : "gl_wx_rain_some");
    if (warnings.length && rain && rain.level === "some") text = t("gl_wx_rain_some") + " " + t("gl_wx_warn_active");
  }
  const banner = level ? h("div", { class: "rl-wxalert rl-wxalert--" + level },
    h("span", { class: "rl-wxalert__icon" }, icon(level === "red" ? "triangle-alert" : "cloud-rain")),
    h("div", {}, h("p", { class: "rl-wxalert__title" }, t(titleKey)), h("p", { class: "rl-wxalert__text" }, text))) : null;
  const notes = [];
  if (!wOk) notes.push(h("p", { class: "rl-stat__plain rl-wx-unchecked" }, icon("circle-dashed", "rl-icon--inline"), " ", t("wx_warn_unchecked")));
  return { level, banner, notes };
}

/* ---------- Groceries ---------- */

/* The collector gives months as "YYYY-MM"; the formatter needs a full date. */
const monthName = (m, lang) => fmtMonth(m + "-01", lang);

/* A small table of items: the name, the price then and now, and the change. Numbers line up on the right. */
function moverTable(titleText, items, lang) {
  const sign = (p) => (p > 0 ? "+" : "−");
  return h("div", { class: "rl-gro__block" },
    h("p", { class: "rl-gro__block-title" }, titleText),
    h("table", { class: "rl-table rl-gro__table" },
      h("thead", {}, h("tr", {}, h("th", { scope: "col" }, t("gl_gro_th_item")), h("th", { scope: "col" }, t("gl_gro_th_was")),
        h("th", { scope: "col" }, t("gl_gro_th_now")), h("th", { scope: "col" }, t("gl_gro_th_change")))),
      h("tbody", {}, items.map((x) => h("tr", {},
        h("th", { scope: "row" }, h("span", { class: "rl-gro__item" }, groceryPicture(x.group, x.item), h("span", {}, x.name))),
        h("td", { class: "rl-gro__nowrap" }, "RM " + fmtNum(x.from, 2, lang)),
        h("td", { class: "rl-gro__nowrap" }, "RM " + fmtNum(x.to, 2, lang)),
        h("td", { class: "rl-gro__nowrap" }, sign(x.pct) + fmtNum(Math.abs(x.pct), 1, lang) + "%"))))));
}

export async function groceriesCard(ctx, retry) {
  const lang = getLang();
  const r = await ctx.data.groceries();
  if (r.status === "unavailable") {
    return h("section", { class: "rl-card" }, h("h2", { class: "rl-card__title" }, icon("shopping-basket"), t("gl_gro_title")), unavailableBox("gl_gro_unavailable", r.reason, retry));
  }
  const g = r.value, bc = basketChange(g), mv = groceryMovers(g);
  const top = [];
  if (bc) {
    const abs = Math.abs(bc.pct), flat = abs < 0.5;
    if (!flat) top.push(h("p", { class: "rl-gro__fig" }, h("span", { class: "rl-stat__value" }, (bc.pct > 0 ? "+" : "−") + fmtNum(abs, 1, lang) + "%")));
    top.push(h("p", { class: "rl-gro__lead" }, t(flat ? "gl_gro_basket_flat" : bc.pct > 0 ? "gl_gro_basket_up" : "gl_gro_basket_down",
      { n: g.basket.n == null ? "" : g.basket.n, pct: fmtNum(abs, 1, lang), from: monthName(bc.fromMonth, lang), amount: fmtNum(rm100(bc.pct), 2, lang) }).replace("  ", " ")));
  }
  const body = [h("div", { class: "rl-gro__top" }, top)];
  if (mv) {
    const from = monthName(mv.fromMonth, lang), to = monthName(mv.toMonth, lang);
    if (!mv.risers.length && !mv.fallers.length) body.push(h("p", { class: "rl-stat__plain" }, t("gl_gro_none", { min: 5, from, to })));
    else {
      if (mv.risers.length) body.push(moverTable(t("gl_gro_risers", { from, to }), mv.risers, lang));
      if (mv.fallers.length) body.push(moverTable(t("gl_gro_fallers"), mv.fallers, lang));
    }
    body.push(h("p", { class: "rl-gro__note" }, t("gl_gro_sowhat")));
  }
  return h("section", { class: "rl-card rl-rise rl-delay-1 rl-gro", id: "gro-card" },
    h("div", { class: "rl-card__head" }, h("h2", { class: "rl-card__title" }, icon("shopping-basket"), t("gl_gro_title")), chip(r.status)),
    body,
    sourceLine(r, { period: mv ? monthName(mv.fromMonth, lang) + " → " + monthName(mv.toMonth, lang) : null, coverage: t("cov_national") }),
    explain([t("gl_gro_scope")], r),
    h("a", { class: "rl-btn rl-btn--secondary rl-btn--small rl-btn--gap", href: buildHash("grocery") }, t("gl_gro_more"), icon("chevron-right")));
}

/* ---------- The order of the cards ---------- */

const SETTLE_MS = 2500;
const settle = (p) => Promise.race([Promise.resolve(p).catch(() => null), new Promise((res) => setTimeout(() => res(null), SETTLE_MS))]);

/* The score of each movable card, from what the data says today. A source that is slow (more than 2.5 s) or missing
 * simply scores as "nothing special", so the screen never waits on it. */
export async function scoreHome(ctx) {
  const area = validArea(ctx.store.getArea());
  const [wx, gro, hol] = await Promise.all([
    area ? settle(ctx.data.weather(area.state)) : null, settle(ctx.data.groceries()), settle(ctx.data.holiday(area ? area.state : null)),
  ]);
  return homeScores({
    weather: wx && wx.value ? wx.value : null,
    movers: gro && gro.value ? groceryMovers(gro.value) : null,
    holidayDays: hol && hol.value ? hol.value.inDays : null,
    hasArea: !!area,
  });
}
