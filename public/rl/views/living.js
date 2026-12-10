/* Living: fuel prices, inflation, household income, purchasing power, grocery prices, and three calculators.
 *
 * Honesty rules this screen follows (they are tested in tests/rl_living*.test.mjs and tests/e2e):
 *  - Three kinds of figure are never mixed up: a published statistic (tag "Official figure"), something the person typed
 *    (tag "You entered"), and something we worked out from those (chip "Estimate").
 *  - Every statistic shows source, period, coverage and last updated, and has a short "Explain this" written from fixed rules.
 *  - Petrol shows BOTH the market RON95 price and the BUDI95 price, dated. Nothing here says who qualifies for BUDI95.
 *  - Grocery data has no date per shop and no date per price: only the month and the "data up to" date of the whole set.
 *    So nothing says "cheapest today", and a shop list is called "lowest basket price level in the data", with its date.
 *  - There is no cost-of-living level by state in the data, so none is shown. State inflation is a rate over time only.
 *  - A figure that is missing or too old shows the honest "not available" box, never a number. */
import { t, getLang } from "../i18n.js";
import { h, icon, chip, sourceLine, unavailableBox, skeleton, licenceText, packRows } from "../ui.js";
import { fmtDate, fmtMonth, fmtNum } from "../format.js";
import { stateById } from "../areas.js";
import { buildHash } from "../router.js";
import {
  compareFuel, compareCpi, compareIncome, deriveHouseholdPower, basketChange, itemTrend, districtEnough, districtGap, districtLevel,
  lowestShops, GROUP_KEYS, MIN_DISTRICT_ITEMS, MIN_DISTRICT_PREMISES,
} from "../derive-living.js";
import { parseAmount, fuelFill, fuelTrip, priceGap, payVsPrices } from "../calc.js";
import { shareResult } from "../share.js";
import { shareBar as insightShare, absoluteLink } from "../share-ui.js";
import { fuelInsightText, cpiInsightText } from "../ask-answer.js";
import { orderCards, placeLabel, validArea } from "../area-priority.js";
import { openSheet, closeSheet } from "../sheet.js";
import { groceryPicture } from "../grocery-icons.js";

/* This screen's own stylesheet, loaded the first time the screen opens (app.js waits for `ready`). */
export const ready = new Promise((resolve) => {
  if (typeof document === "undefined" || document.querySelector('link[data-rl="living"]')) return resolve();
  const l = document.createElement("link");
  l.rel = "stylesheet"; l.href = "/rl/living.css"; l.dataset.rl = "living";
  l.onload = l.onerror = () => resolve();
  document.head.append(l);
  setTimeout(resolve, 2000);
});

/* Links from Home, the question box and shared results name a topic or a calculator. Petrol, inflation and income stay on the
 * screen, so a link scrolls to them. The calculators, pay-versus-prices and groceries are hero cards that open as a pop-up, so
 * a link opens that pop-up. */
const TOPIC_TARGET = { fuel: "lv-fuel", inflation: "lv-inflation", income: "lv-income" };
const TOPIC_SHEET = { groceries: "groceries" };
const CALC_SHEET = { fuel: "fuelcalc", pay: "pay" };
const TANK_LITRES = 50;

/* ---------- small helpers ---------- */
const rm = (n, digits = 2) => "RM " + fmtNum(n, digits, getLang());
const plain = (n) => fmtNum(n, Number.isInteger(n) ? 0 : (Math.round(n * 10) === n * 10 ? 1 : 2), getLang());   // 50, 7.5, 7.25
const sign = (n) => (n > 0 ? "+" : n < 0 ? "−" : "");
const signed = (n, digits = 1) => sign(n) + fmtNum(Math.abs(n), digits, getLang());

/* Values for a rule-based sentence: dates, money and percentages are formatted here, in the language shown. */
function fillParams(params) {
  const lang = getLang(), out = {};
  for (const [k, v] of Object.entries(params || {})) {
    if (k === "date") out[k] = fmtDate(v, lang);
    else if (["amount", "price"].includes(k)) out[k] = rm(v, 2);
    else if (k === "median") out[k] = rm(v, 0);
    else if (["pct", "avg"].includes(k)) out[k] = fmtNum(v, 1, lang);
    else out[k] = v;
  }
  return out;
}
const sentence = (entry) => t(entry.key, fillParams(entry.params));

function titleCase(s) { return String(s).toLowerCase().replace(/(^|[\s(/-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase()); }

const kindTag = (kind) => h("span", { class: "rl-tag rl-tag--" + kind }, t("lv_kind_" + kind));
const kindMark = (kind) => (kind === "estimate" ? chip("estimate") : kindTag(kind));

/* One line of a result: what it is, which kind of figure it is, and its value. */
function fact(kind, label, value) {
  return h("li", { class: "rl-fact" }, h("span", { class: "rl-fact__label" }, label, " ", kindMark(kind)), h("span", { class: "rl-fact__value" }, value));
}

function section(id, titleKey, iconName, status, ...kids) {
  return h("section", { class: "rl-card", id },
    h("div", { class: "rl-card__head" },
      h("h2", { class: "rl-card__title", tabindex: "-1" }, icon(iconName), t(titleKey)), status ? chip(status) : null),
    kids);
}

function loading(titleKey, iconName, reserve) {
  return h("section", { class: "rl-card rl-card--loading" + (reserve ? " rl-card--reserve-" + reserve : ""), "aria-busy": "true" },
    h("h2", { class: "rl-card__title" }, icon(iconName), t(titleKey)),
    skeleton("rl-skeleton--lg"), skeleton("rl-skeleton--md"), skeleton("rl-skeleton--sm"));
}

/* "Explain this": what it means, why you might care, how it compares. Text comes from fixed rules in the dictionaries.
 * `results` are the data results the figures came from (for the licence line and publisher link). */
function explain3({ means, why, compare }, results = []) {
  const para = (labelKey, texts) => (texts.length ? h("div", { class: "rl-explain__part" },
    h("p", { class: "rl-explain__head" }, t(labelKey)), texts.map((x) => h("p", {}, x))) : null);
  return h("details", { class: "rl-more" },
    h("summary", { class: "rl-more__sum" }, h("span", {}, t("lv_explain")), icon("chevron-down")),
    h("div", { class: "rl-more__body rl-explain" },
      para("lv_what", means), para("lv_why", why), para("lv_compare", compare),
      results.filter(Boolean).map((r) => h("p", { class: "rl-stat__source" }, t("licence_line", { licence: licenceText(r.meta.licence) }), " ",
        h("a", { href: r.meta.url, rel: "noopener noreferrer", target: "_blank" }, t("publisher_link"))))));
}

/* A field with a label above it and an optional unit after the box. */
let fieldN = 0;
function field(labelText, attrs, unit) {
  const id = "lv-in-" + (++fieldN);
  const input = h("input", { id, type: "text", inputmode: "decimal", autocomplete: "off", autocapitalize: "off", spellcheck: "false", maxlength: "12", ...attrs });
  return { input, el: h("div", { class: "rl-fieldrow" }, h("label", { class: "rl-label", for: id }, labelText),
    h("div", { class: "rl-field" }, input, unit ? h("span", { class: "rl-field__unit" }, unit) : null)) };
}

/* Share button + the message under it. If neither sharing nor copying works, the text is shown to copy by hand. */
function shareBar(getPayload) {
  const msg = h("p", { class: "rl-stat__source rl-share__msg", role: "status" });
  const manual = h("textarea", { class: "rl-share__text", readonly: true, rows: "3", "aria-label": t("lv_share_manual"), hidden: true });
  const btn = h("button", { class: "rl-btn rl-btn--secondary rl-btn--small", type: "button", onclick: async () => {
    const p = getPayload();
    const res = await shareResult(p);
    manual.hidden = true;
    if (res === "copied") msg.textContent = t("lv_share_copied");
    else if (res === "shared") msg.textContent = t("lv_share_shared");
    else if (res === "failed") { msg.textContent = t("lv_share_failed"); manual.value = p.text + "\n" + p.url; manual.hidden = false; manual.focus(); manual.select(); }
    else msg.textContent = "";
  } }, icon("share-2"), t("lv_share"));
  return h("div", { class: "rl-share" }, btn, msg, manual);
}
const linkTo = (params) => location.origin + location.pathname + buildHash("living", params);

/* ============================== Fuel prices ============================== */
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
    sourceLine(r, { period: t("fuel_effective", { date: fmtDate(v.date, lang) }), coverage: t("cov_national") }),
    h("details", { class: "rl-more" },
      h("summary", { class: "rl-more__sum" }, h("span", {}, t("lv_fuel_history")), icon("chevron-down")),
      h("div", { class: "rl-more__body" },
        h("p", { class: "rl-stat__source" }, t("lv_fuel_history_note")),
        h("ul", { class: "rl-hist" }, v.recent.map((row) => h("li", {},
          h("span", {}, fmtDate(row.date, lang)), h("span", { class: "rl-hist__price" }, rm(row.ron95)), h("span", { class: "rl-hist__chg" }, changeText(row.change))))))),
    explain3({ means: [t("fuel_explain_1"), t("fuel_explain_2")], why: [t("lv_fuel_why")], compare: compareFuel(v, TANK_LITRES).map(sentence) }, [r]),
    insightShare(() => ({ title: t("aq_share_title"), text: fuelInsightText(r), url: absoluteLink(buildHash("living", { topic: "fuel" })) }), { labelKey: "aq_share_figure" }));
}

/* ============================== Fuel cost calculator ============================== */
async function fuelCalcCard(ctx, retry) {
  const r = await ctx.data.fuelDetail(), lang = getLang();
  const v = r.status === "unavailable" ? null : r.value;
  const p = ctx.params;
  const st = {
    mode: p.m === "trip" ? "trip" : "fill",
    litres: parseAmount(p.l, { max: 500 }) != null ? String(p.l) : String(TANK_LITRES),
    km: parseAmount(p.km, { max: 100000 }) != null ? String(p.km) : "",
    per100: parseAmount(p.c, { max: 100 }) != null ? String(p.c) : "",
    own: parseAmount(p.own, { max: 50 }) != null ? String(p.own) : "",
    src: ["market", "budi", "own"].includes(p.src) ? p.src : "market",
  };
  if (!v || (st.src === "budi" && v.budi95 == null)) st.src = v && st.src !== "own" ? "market" : "own";

  const litres = field(t("lv_litres"), { value: st.litres, "aria-describedby": "lv-litres-hint" }, t("lv_unit_litres"));
  const km = field(t("lv_km"), { value: st.km, placeholder: t("lv_ph_km") }, t("lv_unit_km"));
  const per100 = field(t("lv_per100"), { value: st.per100, placeholder: t("lv_ph_per100") }, t("lv_unit_per100"));
  const own = field(t("lv_own_price"), { value: st.own, placeholder: t("lv_ph_price") }, t("lv_unit_price"));
  const result = h("div", { class: "rl-calc__result", role: "status", "aria-live": "polite" });
  const fillBox = h("div", {}, litres.el, h("p", { class: "rl-stat__source", id: "lv-litres-hint" }, t("lv_litres_hint", { litres: TANK_LITRES })));
  const tripBox = h("div", {}, km.el, per100.el);
  const ownBox = h("div", {}, own.el);

  const modeBtn = (m, key) => h("button", { class: "rl-seg__btn", type: "button", "aria-pressed": String(st.mode === m), "data-mode": m, onclick: () => { st.mode = m; sync(); } }, t(key));
  const modes = h("div", { class: "rl-seg rl-seg--tall", role: "group", "aria-label": t("lv_mode") }, modeBtn("fill", "lv_mode_fill"), modeBtn("trip", "lv_mode_trip"));

  const radios = [];
  const option = (value, label, hint, disabled) => {
    const input = h("input", { type: "radio", name: "lv-src", value, disabled: disabled || null, onchange: () => { st.src = value; sync(); } });
    input.checked = st.src === value;
    radios.push(input);
    return h("label", { class: "rl-choice" + (disabled ? " rl-choice--off" : "") }, input,
      h("span", { class: "rl-choice__text" }, h("span", { class: "rl-choice__label" }, label), hint ? h("span", { class: "rl-choice__hint" }, hint) : null));
  };
  const date = v ? fmtDate(v.date, lang) : "";
  const choices = h("fieldset", { class: "rl-choices" }, h("legend", { class: "rl-label" }, t("lv_price_to_use")),
    option("market", v ? t("lv_opt_market", { price: rm(v.ron95), date }) : t("lv_opt_market_na"), t("lv_opt_market_hint"), !v),
    option("budi", v && v.budi95 != null ? t("lv_opt_budi", { price: rm(v.budi95), date }) : t("lv_opt_budi_na"), t("lv_opt_budi_hint"), !v || v.budi95 == null),
    option("own", t("lv_opt_own"), t("lv_opt_own_hint"), false));

  function price() {
    if (st.src === "market") return v ? v.ron95 : null;
    if (st.src === "budi") return v ? v.budi95 : null;
    return parseAmount(st.own, { max: 50 });
  }
  const priceLabel = () => (st.src === "market" ? t("lv_label_market") : st.src === "budi" ? t("lv_label_budi") : t("lv_label_own"));

  function calc() {
    const pr = price();
    if (st.mode === "fill") { const l = parseAmount(st.litres, { max: 500 }); const c = l != null && pr != null ? fuelFill(l, pr) : null; return c && { ...c, kind: "fill" }; }
    const k = parseAmount(st.km, { max: 100000 }), c100 = parseAmount(st.per100, { max: 100 });
    const c = k != null && c100 != null && pr != null ? fuelTrip(k, c100, pr) : null;
    return c && { ...c, kind: "trip" };
  }

  function sync() {
    modes.querySelectorAll("[data-mode]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.mode === st.mode)));
    fillBox.hidden = st.mode !== "fill"; tripBox.hidden = st.mode !== "trip"; ownBox.hidden = st.src !== "own";
    radios.forEach((x) => { x.checked = x.value === st.src; });
    const c = calc();
    if (!c) { result.replaceChildren(h("p", { class: "rl-stat__source" }, t("lv_enter_numbers"))); return; }
    const official = st.src !== "own";
    const facts = [fact(official ? "official" : "user", priceLabel(), rm(c.price) + " " + t("lv_per_litre"))];
    if (c.kind === "trip") {
      facts.unshift(fact("user", t("lv_trip_inputs"), t("lv_trip_inputs_value", { km: plain(c.km), c: plain(c.litresPer100) })));
      facts.push(fact("estimate", t("lv_litres_needed"), t("lv_litres_value", { litres: plain(c.litres) })));
    } else facts.unshift(fact("user", t("lv_litres"), t("lv_litres_value", { litres: plain(c.litres) })));
    const other = v && st.src !== "own" ? (st.src === "market" ? v.budi95 : v.ron95) : null;
    const gap = other != null ? priceGap(c.litres, c.price, other) : null;
    const text = c.kind === "fill"
      ? t("lv_share_fuel", { litres: plain(c.litres), price: rm(c.price), label: priceLabel(), total: rm(c.total) })
      : t("lv_share_trip", { km: plain(c.km), litres: plain(c.litres), price: rm(c.price), label: priceLabel(), total: rm(c.total) });
    const url = linkTo({ calc: "fuel", m: st.mode, src: st.src, l: st.mode === "fill" ? st.litres : null, km: st.mode === "trip" ? st.km : null,
      c: st.mode === "trip" ? st.per100 : null, own: st.src === "own" ? st.own : null });
    result.replaceChildren(
      h("p", { class: "rl-calc__total" }, rm(c.total), " ", chip("estimate")),
      h("p", { class: "rl-stat__plain" }, c.kind === "fill" ? t("lv_fuel_result", { litres: plain(c.litres), price: rm(c.price), total: rm(c.total) })
        : t("lv_trip_result", { km: plain(c.km), litres: plain(c.litres), total: rm(c.total) })),
      h("ul", { class: "rl-facts" }, facts),
      official ? sourceLine(r, { period: t("fuel_effective", { date }), coverage: t("cov_national") }) : null,
      gap && gap.diff > 0 ? h("p", { class: "rl-stat__source" }, t("lv_fuel_other", { label: st.src === "market" ? t("lv_label_budi") : t("lv_label_market"), total: rm(gap.b), diff: rm(gap.diff) })) : null,
      h("p", { class: "rl-stat__source" }, t("lv_fuel_calc_note")),
      shareBar(() => ({ title: t("lv_share_title"), text, url })));
  }

  for (const [f, key] of [[litres, "litres"], [km, "km"], [per100, "per100"], [own, "own"]]) {
    f.input.addEventListener("input", () => { st[key] = f.input.value; sync(); });
  }
  const card = section("lv-fuelcalc", "lv_fuelcalc_title", "calculator", null,
    h("p", { class: "rl-stat__plain" }, t("lv_fuelcalc_intro")),
    v ? null : unavailableBox("fuel_unavailable", r.reason, retry), v ? null : h("p", { class: "rl-stat__source" }, t("lv_fuel_own_only")),
    modes, fillBox, tripBox, choices, ownBox, result,
    explain3({ means: [t("lv_fuelcalc_means")], why: [t("lv_fuelcalc_why")], compare: [t("lv_fuelcalc_compare")] }, v ? [r] : []));
  sync();
  return card;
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

/* ============================== Purchasing power ============================== */
async function payCard(ctx, retry) {
  const [cpi, inc] = await Promise.all([ctx.data.cpiDetail(), ctx.data.income()]);
  const lang = getLang();
  const kids = [h("p", { class: "rl-stat__plain" }, t("lv_pay_intro"))];

  // Official figures only: household income against prices between the last two survey years.
  const hp = cpi.status !== "unavailable" && inc.status !== "unavailable" ? deriveHouseholdPower(inc.value, cpi.value) : null;
  if (hp) {
    kids.push(h("div", { class: "rl-sub" },
      h("h3", { class: "rl-sub__title" }, t("lv_hp_title"), " ", chip("estimate")),
      h("p", { class: "rl-stat__plain" }, t(hp.realPct > 0.5 ? "lv_hp_more" : hp.realPct < -0.5 ? "lv_hp_less" : "lv_hp_even", { from: hp.fromYear, to: hp.toYear, pct: fmtNum(Math.abs(hp.realPct), 1, lang) })),
      h("ul", { class: "rl-facts" },
        fact("official", t("lv_hp_income", { from: hp.fromYear, to: hp.toYear }), signed(hp.incomePct, 1) + "%"),
        fact("official", t("lv_hp_prices", { from: hp.fromYear, to: hp.toYear }), signed(hp.pricePct, 1) + "%"),
        fact("estimate", t("lv_hp_real"), signed(hp.realPct, 1) + "%")),
      h("p", { class: "rl-stat__source" }, t("lv_hp_note"))));
  }

  // The personal calculator needs the published CPI.
  if (cpi.status === "unavailable") {
    kids.push(unavailableBox("cpi_unavailable", cpi.reason, retry));
  } else {
    const v = cpi.value;
    const months = v.months.slice(0, -1).slice(-120).reverse();      // newest first, the newest CPI month is "now"
    const st = { since: months.length > 24 ? months[23] : months[months.length - 1] };
    const sel = h("select", { class: "rl-select", id: "lv-since", "aria-describedby": "lv-since-hint" },
      months.map((m) => { const o = h("option", { value: m }, fmtMonth(m + "-01", lang)); if (m === st.since) o.selected = true; return o; }));
    const then = field(t("lv_pay_then"), {}, t("lv_unit_rm_month"));
    const now = field(t("lv_pay_now"), {}, t("lv_unit_rm_month"));
    const result = h("div", { class: "rl-calc__result", role: "status", "aria-live": "polite" });

    const run = () => {
      const a = parseAmount(then.input.value, { max: 1e7 }), b = parseAmount(now.input.value, { max: 1e7 });
      const c = a != null && b != null ? payVsPrices({ payThen: a, payNow: b, cpiThen: v.idx[st.since], cpiNow: v.index }) : null;
      if (!c) { result.replaceChildren(h("p", { class: "rl-stat__source" }, t("lv_enter_numbers"))); return; }
      const since = fmtMonth(st.since + "-01", lang), latest = fmtMonth(v.month, lang);
      const word = c.verdict === "ahead" ? t("lv_pay_ahead") : c.verdict === "behind" ? t("lv_pay_behind") : t("lv_pay_even");
      const text = t("lv_share_pay", { since, prices: signed(c.pricePct, 1), pay: signed(c.payPct, 1), real: signed(c.realPct, 1), verdict: word });
      result.replaceChildren(
        h("p", { class: "rl-calc__total" }, signed(c.realPct, 1) + "%", " ", chip("estimate")),
        h("p", { class: "rl-stat__plain" }, t("lv_pay_" + c.verdict + "_sentence", { pct: fmtNum(Math.abs(c.realPct), 1, lang), since })),
        h("ul", { class: "rl-facts" },
          fact("official", t("lv_pay_prices", { since, latest }), signed(c.pricePct, 1) + "%"),
          fact("user", t("lv_pay_yours"), signed(c.payPct, 1) + "%"),
          fact("estimate", t("lv_pay_needed", { since }), rm(c.needed)),
          fact("estimate", t("lv_pay_gap"), (c.gap === 0 ? "" : sign(c.gap)) + rm(Math.abs(c.gap)))),
        sourceLine(cpi, { period: t("lv_period_range", { since, latest }), coverage: t("cov_national") }),
        h("p", { class: "rl-stat__source" }, t("lv_pay_note")),
        shareBar(() => ({ title: t("lv_share_title"), text, url: linkTo({ calc: "pay" }) })));
    };
    sel.addEventListener("change", () => { st.since = sel.value; run(); });
    then.input.addEventListener("input", run); now.input.addEventListener("input", run);
    kids.push(h("div", { class: "rl-sub" }, h("h3", { class: "rl-sub__title" }, t("lv_paycalc_title")),
      h("div", { class: "rl-fieldrow" }, h("label", { class: "rl-label", for: "lv-since" }, t("lv_pay_since")), sel,
        h("p", { class: "rl-stat__source", id: "lv-since-hint" }, t("lv_pay_since_hint", { latest: fmtMonth(v.month, lang) }))),
      then.el, now.el, result));
    run();
  }
  kids.push(explain3({ means: [t("lv_pay_means")], why: [t("lv_pay_why")], compare: [t("lv_pay_compare")] }, [cpi.status !== "unavailable" ? cpi : null, hp ? inc : null]));
  return section("lv-pay", "lv_pay_title", "percent", null, kids);
}

/* ============================== Grocery prices ============================== */
/* The unit is added only when the published name does not already contain it ("... (1kg)"). */
const itemLabel = (it) => titleCase(it.n) + (it.u && !it.n.toLowerCase().includes(it.u.toLowerCase()) ? " (" + it.u + ")" : "");
function groupLabel(g) { return GROUP_KEYS[g] ? t(GROUP_KEYS[g]) : titleCase(g); }

async function groceryCard(ctx, retry) {
  const r = await ctx.data.groceries(), lang = getLang();
  if (r.status === "unavailable") return section("lv-groceries", "lv_gro_title", "shopping-basket", null, unavailableBox("lv_gro_unavailable", r.reason, retry));
  const g = r.value;
  const when = fmtDate(g.asOf, lang);
  const monthLabel = (m) => fmtMonth(m + "-01", lang);
  const bc = basketChange(g);
  const kids = [h("p", { class: "rl-stat__plain" }, t("lv_gro_scope", { date: when }))];

  // 1. The fixed basket over time.
  if (bc) {
    kids.push(h("div", { class: "rl-sub" },
      h("h3", { class: "rl-sub__title" }, t("lv_gro_basket_title"), " ", chip("estimate")),
      h("p", { class: "rl-stat__plain" }, t(bc.pct > 0 ? "lv_gro_basket_up" : bc.pct < 0 ? "lv_gro_basket_down" : "lv_gro_basket_flat",
        { pct: fmtNum(Math.abs(bc.pct), 1, lang), from: monthLabel(bc.fromMonth), to: monthLabel(bc.toMonth), n: g.basket.n || g.items.length })),
      bc.partialMonth ? h("p", { class: "rl-stat__source" }, t("lv_gro_partial", { month: monthLabel(bc.partialMonth), date: when })) : null));
  }

  // 2. One item.
  const sorted = [...g.items].sort((a, b) => a.n.localeCompare(b.n, "en"));
  const filter = h("input", { class: "rl-select rl-select--input", id: "lv-item-filter", type: "search", autocomplete: "off", spellcheck: "false", maxlength: "40", placeholder: t("lv_gro_filter_ph") });
  const itemSel = h("select", { class: "rl-select", id: "lv-item", "aria-describedby": "lv-item-result" });
  const itemOut = h("div", { class: "rl-calc__result", id: "lv-item-result", role: "status", "aria-live": "polite" });
  function fillItems() {
    const q = filter.value.trim().toLowerCase(), keep = itemSel.value;
    const matches = sorted.filter((i) => !q || i.n.toLowerCase().includes(q) || titleCase(i.n).toLowerCase().includes(q));
    const groups = new Map();
    for (const it of matches) { const k = it.g || ""; (groups.get(k) || groups.set(k, []).get(k)).push(it); }
    const opts = [];
    for (const [k, arr] of groups) opts.push(h("optgroup", { label: k ? groupLabel(k) : t("lv_gro_other") },
      arr.map((it) => h("option", { value: String(sorted.indexOf(it)) }, itemLabel(it)))));
    if (!matches.length) opts.push(h("option", { value: "", disabled: true }, t("lv_gro_nomatch")));
    itemSel.replaceChildren(...opts);
    if (keep && itemSel.querySelector('option[value="' + keep + '"]')) itemSel.value = keep;
    showItem();
  }
  function showItem() {
    const it = itemSel.value === "" ? null : sorted[Number(itemSel.value)];
    const tr = it ? itemTrend(g, it) : null;
    if (!tr) { itemOut.replaceChildren(h("p", { class: "rl-stat__source" }, t("lv_gro_nomatch"))); return; }
    const mom = tr.mom == null ? null : t(tr.mom > 0 ? "lv_gro_mom_up" : tr.mom < 0 ? "lv_gro_mom_down" : "lv_gro_mom_same", { pct: fmtNum(Math.abs(tr.mom), 1, lang), month: monthLabel(tr.momFrom) });
    const start = tr.sinceStart == null ? null : t(tr.sinceStart > 0 ? "lv_gro_start_up" : tr.sinceStart < 0 ? "lv_gro_start_down" : "lv_gro_start_same", { pct: fmtNum(Math.abs(tr.sinceStart), 1, lang), month: monthLabel(tr.startMonth), price: rm(tr.startPrice) });
    itemOut.replaceChildren(
      h("p", { class: "rl-calc__total rl-gro__item" }, groceryPicture(it.g),
        h("span", {}, rm(tr.price), " ", h("span", { class: "rl-fig__unit" }, it.u ? t("lv_gro_per", { unit: it.u }) : ""))),
      h("p", { class: "rl-stat__plain" }, t("lv_gro_item_line", { month: monthLabel(tr.month), date: when }), tr.partial ? " " + t("lv_gro_item_partial") : ""),
      h("ul", { class: "rl-facts" }, [mom && h("li", { class: "rl-fact" }, mom), start && h("li", { class: "rl-fact" }, start)].filter(Boolean)),
      h("details", { class: "rl-more" }, h("summary", { class: "rl-more__sum" }, h("span", {}, t("lv_gro_recent")), icon("chevron-down")),
        h("div", { class: "rl-more__body" }, h("ul", { class: "rl-hist" }, tr.recent.map((x) => h("li", {},
          h("span", {}, monthLabel(x.month)), h("span", { class: "rl-hist__price" }, rm(x.price)), h("span", { class: "rl-hist__chg" }, x.partial ? t("lv_gro_so_far") : "")))))));
  }
  filter.addEventListener("input", fillItems); itemSel.addEventListener("change", showItem);
  kids.push(h("div", { class: "rl-sub" }, h("h3", { class: "rl-sub__title" }, t("lv_gro_item_title")),
    h("label", { class: "rl-label", for: "lv-item-filter" }, t("lv_gro_filter")), filter,
    h("label", { class: "rl-label", for: "lv-item" }, t("lv_gro_pick_item")), itemSel, itemOut));
  fillItems();

  // 3. Places: only districts with enough shops and items. Never a ranking of states or a cost-of-living score.
  const area = ctx.store.getArea();
  const ok = Object.entries(g.districts).filter(([, d]) => districtEnough(d));
  const tooThin = Object.keys(g.districts).length - ok.length;
  const byState = new Map();
  for (const [name, d] of ok) (byState.get(d.s) || byState.set(d.s, []).get(d.s)).push(name);
  const placeSel = (id, withNone) => {
    const s = h("select", { class: "rl-select", id }, withNone ? h("option", { value: "" }, t("lv_gro_none")) : h("option", { value: "" }, t("lv_gro_choose")),
      [...byState].sort((a, b) => a[0].localeCompare(b[0], "en")).map(([state, names]) => h("optgroup", { label: state },
        names.sort((a, b) => a.localeCompare(b, "en")).map((n) => h("option", { value: n }, n)))));
    return s;
  };
  const selA = placeSel("lv-place-a", false), selB = placeSel("lv-place-b", true);
  const placeOut = h("div", { class: "rl-calc__result", role: "status", "aria-live": "polite" });
  const st = area && stateById(area.state);
  let preface = null;
  if (st && area.district && g.districts[area.district]) {
    if (districtEnough(g.districts[area.district])) selA.value = area.district;
    else preface = h("p", { class: "rl-stat__source" }, t("lv_gro_thin_mine", { district: area.district, items: MIN_DISTRICT_ITEMS, shops: MIN_DISTRICT_PREMISES }));
  }
  const placeLine = (name) => { const d = g.districts[name]; const lv = districtLevel(d);
    return h("li", { class: "rl-fact" }, h("span", { class: "rl-fact__label" }, name + ", " + d.s),
      h("span", { class: "rl-fact__value" }, t(lv > 0 ? "lv_gro_level_above" : lv < 0 ? "lv_gro_level_below" : "lv_gro_level_same", { pct: fmtNum(Math.abs(lv), 1, lang) }),
        " ", h("span", { class: "rl-stat__source" }, t("lv_gro_cover", { items: d.ni, shops: d.np })))); };
  function showPlaces() {
    const a = selA.value, b = selB.value;
    if (!a) { placeOut.replaceChildren(h("p", { class: "rl-stat__source" }, t("lv_gro_choose_hint"))); return; }
    const parts = [h("ul", { class: "rl-facts" }, placeLine(a), b && b !== a ? placeLine(b) : null)];
    if (b && b !== a) {
      const gap = districtGap(g.districts[a], g.districts[b]);
      parts.unshift(h("p", { class: "rl-stat__plain" }, t(gap > 0 ? "lv_gro_gap_up" : gap < 0 ? "lv_gro_gap_down" : "lv_gro_gap_same", { a, b, pct: fmtNum(Math.abs(gap), 1, lang) }), " ", chip("estimate")));
    } else parts.unshift(h("p", { class: "rl-stat__plain" }, chip("estimate"), " ", t("lv_gro_place_line", { a })));
    const shops = lowestShops(g, a);
    parts.push(h("div", { class: "rl-sub" }, h("h4", { class: "rl-sub__title" }, t("lv_gro_shops_title", { a })),
      shops.length ? [h("p", { class: "rl-stat__source" }, t("lv_gro_shops_note", { month: monthLabel(g.months[g.months.length - 1]), date: when })),
        h("ul", { class: "rl-shops" }, shops.map((s) => h("li", {}, h("span", { class: "rl-shops__name" }, s.name),
          h("span", { class: "rl-stat__source" }, [s.type, t("lv_gro_shop_line", { pct: fmtNum(Math.abs(s.pct), 1, lang), dir: t(s.pct <= 0 ? "lv_gro_below" : "lv_gro_above"), items: s.items })].filter(Boolean).join(" · ")))))]
        : h("p", { class: "rl-stat__source" }, t("lv_gro_shops_none"))));
    placeOut.replaceChildren(...parts);
  }
  selA.addEventListener("change", showPlaces); selB.addEventListener("change", showPlaces);
  kids.push(h("div", { class: "rl-sub" }, h("h3", { class: "rl-sub__title" }, t("lv_gro_place_title")),
    h("p", { class: "rl-stat__source" }, t("lv_gro_place_note")), preface,
    h("label", { class: "rl-label", for: "lv-place-a" }, t("lv_gro_place_a")), selA,
    h("label", { class: "rl-label", for: "lv-place-b" }, t("lv_gro_place_b")), selB, placeOut,
    tooThin > 0 ? h("p", { class: "rl-stat__source" }, t("lv_gro_thin_count", { n: tooThin, items: MIN_DISTRICT_ITEMS, shops: MIN_DISTRICT_PREMISES })) : null));
  showPlaces();

  kids.splice(1, 0, sourceLine(r, { period: t("lv_gro_period", { from: monthLabel(g.months[0]), to: monthLabel(g.months[g.months.length - 1]) }), coverage: t("lv_gro_coverage") }));
  kids.push(explain3({ means: [t("lv_gro_means_1"), t("lv_gro_means_2")], why: [t("lv_gro_why")],
    compare: [t("lv_gro_compare_1"), t("lv_gro_compare_2")] }, [r]));
  return section("lv-groceries", "lv_gro_title", "shopping-basket", r.status, kids);
}

/* ============================== The screen ============================== */
/* The three heavy cards (petrol cost calculator, pay versus prices, grocery prices) are short hero cards on the screen: a title,
 * one prompt or key figure, and an "Open" button. The whole card is the tap target. Opening shows the full card, unchanged
 * (same figures, source lines, Explain this, share links, unavailable states), in the shared pop-up (sheet.js). */
const SHEETS = {
  fuelcalc: { titleKey: "lv_fuelcalc_title", icon: "calculator", jump: "lv_j_fuelcalc", leadKey: "lv_hero_fuelcalc", build: fuelCalcCard },
  pay: { titleKey: "lv_pay_title", icon: "percent", jump: "lv_j_pay", leadKey: "lv_hero_pay", build: payCard },
  groceries: { titleKey: "lv_gro_title", icon: "shopping-basket", jump: "lv_j_groceries", leadKey: "lv_hero_gro", build: groceryCard, data: true },
};

/* The key figure on the grocery hero: the fixed-basket change, as an estimate, with a short source line. Never invented:
 * if the data is missing the hero says so, and if there is no basket figure it falls back to the prompt. */
async function groceryHeroBody(ctx) {
  const r = await ctx.data.groceries(), lang = getLang();
  if (r.status === "unavailable") return { status: null, lead: [h("p", { class: "rl-lvhero__lead" }, chip("unavailable"), " ", t("lv_gro_unavailable"))] };
  const g = r.value, bc = basketChange(g), when = fmtDate(g.asOf, lang);
  const src = sourceLine(r, { period: t("lv_hero_gro_upto", { date: when }) });
  if (!bc) return { status: r.status, lead: [h("p", { class: "rl-lvhero__lead" }, t("lv_hero_gro")), src] };
  const month = (m) => fmtMonth(m + "-01", lang);
  return { status: r.status, lead: [
    h("p", { class: "rl-lvhero__fig" }, h("span", { class: "rl-stat__value" }, signed(bc.pct, 1) + "%"), " ", chip("estimate")),
    h("p", { class: "rl-lvhero__lead" }, t("lv_hero_gro_basket", { n: g.basket.n || g.items.length, from: month(bc.fromMonth), to: month(bc.toMonth) })),
    src] };
}

/* One card that fails to build shows its own "could not be checked" box; the rest of the screen still shows. */
function safeCard(build) {
  try { return build(); } catch (e) {
    console.error(e);
    return h("section", { class: "rl-card" }, unavailableBox("err_generic", "bad_data"));
  }
}

export function mount(ctx) {
  closeSheet({ immediate: true });   // a new render of this screen starts without a pop-up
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

  /* ---- hero cards and their pop-ups ---- */
  const built = new Map();     // key -> the card's DOM, kept while this screen is shown so typed numbers survive closing and reopening
  const heroBtn = (key) => document.querySelector("#lv-hero-" + key + " .rl-lvhero__btn");

  /* The full card, without its own heading (the pop-up's title is the heading); its status chip stays at the top. */
  async function cardBody(key, retry) {
    if (built.has(key)) return built.get(key);
    const el = await SHEETS[key].build(ctx, retry);
    const head = el.querySelector(".rl-card__head"), title = head && head.querySelector(".rl-card__title");
    if (title) title.remove();
    if (head && !head.children.length) head.remove();
    el.classList.add("rl-card--in-sheet");
    if (!el.querySelector(".rl-empty")) built.set(key, el);   // an unavailable card is rebuilt each time, so "Try again" and reopening see fresh data
    return el;
  }

  function openCard(key) {
    const def = SHEETS[key];
    if (!def) return;
    const heroes = heroRefresh.get(key);
    const handle = openSheet({ id: key, title: () => t(def.titleKey), icon: def.icon, returnFocusTo: () => heroBtn(key),
      body: () => cardBody(key, () => { ctx.data.forget(); built.delete(key); handle.refresh(); if (heroes) heroes(); }) });
  }
  const heroRefresh = new Map();

  function heroCard(key) {
    const def = SHEETS[key], host = h("div", { class: "rl-slot" });
    const titleId = "lv-hero-t-" + key, btnId = "lv-hero-b-" + key;
    const frame = (status, lead) => h("section", { class: "rl-card rl-lvhero" + (def.data ? " rl-lvhero--data" : ""), id: "lv-hero-" + key },
      h("div", { class: "rl-card__head" }, h("h2", { class: "rl-card__title", id: titleId }, icon(def.icon), t(def.titleKey)), status ? chip(status) : null),
      lead,
      h("button", { class: "rl-lvhero__btn", type: "button", "aria-haspopup": "dialog", "aria-labelledby": btnId + " " + titleId, onclick: () => openCard(key) },
        h("span", { id: btnId }, t("lv_open")), icon("chevron-right")));
    const run = () => {
      if (!def.data) { host.replaceChildren(frame(null, h("p", { class: "rl-lvhero__lead" }, t(def.leadKey)))); return; }
      host.replaceChildren(h("section", { class: "rl-card rl-lvhero rl-lvhero--data rl-lvhero--loading", "aria-busy": "true" },
        h("h2", { class: "rl-card__title" }, icon(def.icon), t(def.titleKey)), skeleton("rl-skeleton--lg"), skeleton("rl-skeleton--sm")));
      const p = groceryHeroBody(ctx).then((b) => { if (ctx.alive()) host.replaceChildren(frame(b.status, b.lead)); })
        .catch((e) => { console.error(e); if (ctx.alive()) host.replaceChildren(frame(null, h("p", { class: "rl-lvhero__lead" }, chip("unavailable"), " ", t("lv_gro_unavailable")))); });
      pending.push(p);
    };
    heroRefresh.set(key, run);
    run();
    return host;
  }

  const jump = (id, key, sheetKey) => h("button", { class: "rl-btn rl-btn--secondary rl-btn--small", type: "button", "aria-haspopup": sheetKey ? "dialog" : null,
    onclick: () => (sheetKey ? openCard(sheetKey) : scrollTo(id)) }, t(key));
  function scrollTo(id) {
    const el = document.getElementById(id);
    if (!el) return;
    el.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    const head = el.querySelector("h2"); if (head) head.focus({ preventScroll: true });
  }

  // The cards that use the saved area (state inflation, district income, district groceries) come right after petrol prices.
  const CARDS = {
    fuel: { id: "lv-fuel", jump: "lv_j_fuel", build: () => slot("lv_fuel_title", "fuel", (retry) => fuelCard(ctx, retry), "b") },
    fuelcalc: { id: "lv-hero-fuelcalc", jump: "lv_j_fuelcalc", sheet: "fuelcalc", build: () => heroCard("fuelcalc") },
    inflation: { id: "lv-inflation", jump: "lv_j_inflation", build: () => slot("lv_cpi_title", "trending-up", (retry) => inflationCard(ctx, retry)) },
    income: { id: "lv-income", jump: "lv_j_income", build: () => slot("lv_inc_title", "wallet", (retry) => incomeCard(ctx, retry)) },
    pay: { id: "lv-hero-pay", jump: "lv_j_pay", sheet: "pay", build: () => heroCard("pay") },
    groceries: { id: "lv-hero-groceries", jump: "lv_j_groceries", sheet: "groceries", build: () => heroCard("groceries") },
  };
  const area = validArea(ctx.store.getArea());
  const order = orderCards("living", Object.keys(CARDS), area);

  const q = ctx.params.q;
  // The cards, two to a row on a laptop with no gaps (rules in app.css; packRows in ui.js), one column on a phone.
  const stackEl = h("div", { class: "rl-stack" }, order.map((k) => safeCard(() => CARDS[k].build())));
  packRows(stackEl, () => (matchMedia("(min-width: 64rem)").matches ? 2 : 1));
  const view = h("div", { class: "rl-view rl-view-enter" },
    h("h1", { tabindex: "-1" }, t("tab_living")),
    h("p", { class: "rl-greet__sub" }, t("lv_intro")),
    h("p", { class: "rl-stat__source", id: "lv-area-note" }, area ? t("ar_first", { place: placeLabel(area) }) : t("ar_choose"), " ", h("a", { href: buildHash("settings") }, t("ar_change"))),
    q ? h("p", { class: "rl-stat__source" }, t("lv_asked", { q })) : null,
    h("nav", { class: "rl-jump", "aria-label": t("lv_jump") }, order.map((k) => jump(CARDS[k].id, CARDS[k].jump, CARDS[k].sheet))),
    stackEl,
    h("p", { class: "rl-stat__source rl-foot" }, t("lv_limits")),
    h("p", { class: "rl-stat__source rl-foot" }, t("foot_independent")));

  // A link names a calculator or topic. Pop-up cards open at once (after the screen is on the page); the others scroll into view
  // once the cards have their real height.
  const sheetKey = CALC_SHEET[ctx.params.calc] || TOPIC_SHEET[ctx.params.topic];
  if (sheetKey) Promise.resolve().then(() => { if (ctx.alive()) openCard(sheetKey); });
  else {
    const target = TOPIC_TARGET[ctx.params.topic];
    if (target) Promise.allSettled(pending).then(() => { if (ctx.alive()) scrollTo(target); });
  }
  return view;
}
