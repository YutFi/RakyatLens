/* The two price calculators, on the Calculations screen (they used to sit on the Living screen, now removed). The code is unchanged apart from the address a
 * result links to: petrol cost (a fill-up or a trip, at the market, BUDI95 or your own price) and pay against prices
 * (your pay against the published CPI). Every result is an estimate worked out from numbers the person typed and a
 * published figure, and the screen says so. */
import { t, getLang } from "../i18n.js";
import { h, icon, chip, sourceLine, unavailableBox } from "../ui.js";
import { fmtDate, fmtMonth, fmtNum } from "../format.js";
import { deriveHouseholdPower } from "../derive-living.js";
import { parseAmount, fuelFill, fuelTrip, priceGap, payVsPrices } from "../calc.js";
import { rm, plain, sign, signed, fact, section, explain3, field, shareBar, linkTo, TANK_LITRES } from "./kit.js";
export { ready } from "./kit.js";

/* The pop-up cards on the Calculations screen, and the address (?calc=) that opens each one. */
/* The how-to on a calculator card: two numbered steps, then one worked example as a figure. */
export function calcGuide({ steps, label, figure, caption }) {
  return h("div", { class: "rl-howto" },
    h("ol", { class: "rl-howto__steps" }, steps.map((s, i) => h("li", {}, h("span", { class: "rl-howto__num", "aria-hidden": "true" }, String(i + 1)), h("span", {}, s)))),
    h("div", { class: "rl-howto__example" },
      h("span", { class: "rl-howto__label" }, label),
      h("span", { class: "rl-howto__figure" }, figure),
      h("span", { class: "rl-howto__caption" }, caption)));
}
export const CALC_SHEETS = {
  fuelcalc: { titleKey: "lv_fuelcalc_title", icon: "calculator", ctaKey: "calc_open", build: fuelCalcCard,
    guide: () => calcGuide({ steps: [t("calc_step_fuel_1"), t("calc_step_fuel_2")], label: t("calc_example"), figure: "RM 92.25", caption: t("calc_ex_fuel") }) },
  pay: { titleKey: "lv_pay_title", icon: "percent", ctaKey: "calc_open", build: payCard,
    guide: () => calcGuide({ steps: [t("calc_step_pay_1"), t("calc_step_pay_2")], label: t("calc_example"), figure: "+1.9%", caption: t("calc_ex_pay") }) },
};
export const CALC_SHEET = { fuel: "fuelcalc", pay: "pay" };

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
    const url = linkTo("calculations", { calc: "fuel", m: st.mode, src: st.src, l: st.mode === "fill" ? st.litres : null, km: st.mode === "trip" ? st.km : null,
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
        shareBar(() => ({ title: t("lv_share_title"), text, url: linkTo("calculations", { calc: "pay" }) })));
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

