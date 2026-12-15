/* Grocery: everyday food prices (PriceCatcher, published monthly, middle shop prices), on one page. Four hero cards open the
 * full card in the pop-up: the basket index (a fixed basket over time), the biggest rises and falls, the price of one item
 * (with its picture), and district price levels (only districts with enough items and shops). Every figure shows its source,
 * period and coverage, and anything worked out from them is marked as an estimate. Links: #/grocery?topic=basket, movers,
 * items or places open one card straight away; old #/living?topic=groceries links land here too (router.js). */
import { t, getLang } from "../i18n.js";
import { h, icon, chip, sourceLine, unavailableBox, packRows } from "../ui.js";
import { fmtDate, fmtMonth, fmtNum } from "../format.js";
import { stateById } from "../areas.js";
import { buildHash } from "../router.js";
import { basketChange, itemTrend, districtEnough, districtGap, districtLevel, lowestShops, GROUP_KEYS, MIN_DISTRICT_ITEMS, MIN_DISTRICT_PREMISES } from "../derive-living.js";
import { groceryMovers } from "../glance.js";
import { groceryPicture } from "../grocery-icons.js";
import { orderCards, placeLabel, validArea } from "../area-priority.js";
import { currentSheet, closeSheet } from "../sheet.js";
import { makeHeroes, rm, signed, section, explain3, titleCase } from "./kit.js";
export { ready } from "./kit.js";

const monthLabelOf = (lang) => (m) => fmtMonth(m + "-01", lang);

/* The unit is added only when the published name does not already contain it ("... (1kg)"). */
const itemLabel = (it) => titleCase(it.n) + (it.u && !it.n.toLowerCase().includes(it.u.toLowerCase()) ? " (" + it.u + ")" : "");
function groupLabel(g) { return GROUP_KEYS[g] ? t(GROUP_KEYS[g]) : titleCase(g); }

/* The basket index as the hero figure: the fixed-basket change, as the latest published figure, with a short source line. Never invented:
 * if the data is missing the hero says so, and if there is no basket figure it falls back to the prompt. */
async function basketLead(ctx) {
  const r = await ctx.data.groceries(), lang = getLang();
  if (r.status === "unavailable") return { status: null, lead: [h("p", { class: "rl-lvhero__lead" }, chip("unavailable"), " ", t("lv_gro_unavailable"))] };
  const g = r.value, bc = basketChange(g), when = fmtDate(g.asOf, lang);
  const src = sourceLine(r, { period: t("lv_hero_gro_upto", { date: when }) });
  if (!bc) return { status: r.status, lead: [h("p", { class: "rl-lvhero__lead" }, t("gro_basket_lead")), src] };
  const month = monthLabelOf(lang);
  return { status: r.status, lead: [
    h("p", { class: "rl-lvhero__fig" }, h("span", { class: "rl-stat__value" }, signed(bc.pct, 1) + "%"), " ", chip("latest")),
    h("p", { class: "rl-lvhero__lead" }, t("lv_hero_gro_basket", { n: g.basket.n || g.items.length, from: month(bc.fromMonth), to: month(bc.toMonth) })),
    src] };
}

async function basketCard(ctx, retry) {
  const r = await ctx.data.groceries(), lang = getLang();
  if (r.status === "unavailable") return section("lv-gro-basket", "gro_basket_title", "chart-column", null, unavailableBox("lv_gro_unavailable", r.reason, retry));
  const g = r.value, when = fmtDate(g.asOf, lang), month = monthLabelOf(lang), bc = basketChange(g);
  const kids = [h("p", { class: "rl-stat__plain" }, t("lv_gro_scope", { date: when })),
    sourceLine(r, { period: t("lv_gro_period", { from: month(g.months[0]), to: month(g.months[g.months.length - 1]) }), coverage: t("lv_gro_coverage") })];
  if (bc) kids.push(h("div", { class: "rl-sub" },
    h("h3", { class: "rl-sub__title" }, t("lv_gro_basket_title"), " ", chip("latest")),
    h("p", { class: "rl-stat__plain" }, t(bc.pct > 0 ? "lv_gro_basket_up" : bc.pct < 0 ? "lv_gro_basket_down" : "lv_gro_basket_flat",
      { pct: fmtNum(Math.abs(bc.pct), 1, lang), from: month(bc.fromMonth), to: month(bc.toMonth), n: g.basket.n || g.items.length })),
    bc.partialMonth ? h("p", { class: "rl-stat__source" }, t("lv_gro_partial", { month: month(bc.partialMonth), date: when })) : null));
  kids.push(explain3({ means: [t("lv_gro_means_1"), t("lv_gro_means_2")], why: [t("lv_gro_why")], compare: [t("lv_gro_compare_1"), t("lv_gro_compare_2")] }, [r]));
  return section("lv-gro-basket", "gro_basket_title", "chart-column", r.status, kids);
}

/* What moved most between the last two complete months. Only items that moved 5% or more are listed (groceryMovers). */
async function moversCard(ctx, retry) {
  const r = await ctx.data.groceries(), lang = getLang();
  if (r.status === "unavailable") return section("lv-gro-movers", "gro_movers_title", "trending-up", null, unavailableBox("lv_gro_unavailable", r.reason, retry));
  const g = r.value, when = fmtDate(g.asOf, lang), month = monthLabelOf(lang), mv = groceryMovers(g);
  const kids = [h("p", { class: "rl-stat__plain" }, t("lv_gro_scope", { date: when })),
    sourceLine(r, { period: t("lv_gro_period", { from: month(g.months[0]), to: month(g.months[g.months.length - 1]) }), coverage: t("lv_gro_coverage") })];
  if (!mv) kids.push(h("p", { class: "rl-stat__plain" }, t("gro_movers_few")));
  else {
    const from = month(mv.fromMonth), to = month(mv.toMonth);
    const line = (x) => h("li", { class: "rl-fact" }, h("span", { class: "rl-fact__value" },
      t("gl_gro_item", { name: x.name, a: fmtNum(x.from, 2, lang), b: fmtNum(x.to, 2, lang), pct: signed(x.pct, 1) })));
    const list = (titleKey, args, items) => h("div", { class: "rl-sub" }, h("h3", { class: "rl-sub__title" }, t(titleKey, args)),
      items.length ? h("ul", { class: "rl-facts" }, items.map(line)) : h("p", { class: "rl-stat__source" }, t("gl_gro_none", { min: 5, from, to })));
    kids.push(h("p", { class: "rl-stat__plain" }, t("gro_movers_compared", { n: mv.compared, from, to }), " ", chip("estimate")),
      list("gl_gro_risers", { from, to }, mv.risers), list("gl_gro_fallers", {}, mv.fallers),
      h("p", { class: "rl-stat__source" }, t("gl_gro_sowhat")));
  }
  kids.push(explain3({ means: [t("lv_gro_means_1")], why: [t("lv_gro_why")], compare: [] }, [r]));
  return section("lv-gro-movers", "gro_movers_title", "trending-up", r.status, kids);
}

async function itemsCard(ctx, retry) {
  const r = await ctx.data.groceries(), lang = getLang();
  if (r.status === "unavailable") return section("lv-gro-items", "gro_items_title", "search", null, unavailableBox("lv_gro_unavailable", r.reason, retry));
  const g = r.value, when = fmtDate(g.asOf, lang), monthLabel = monthLabelOf(lang);
  const kids = [h("p", { class: "rl-stat__plain" }, t("lv_gro_scope", { date: when })),
    sourceLine(r, { period: t("lv_gro_period", { from: monthLabel(g.months[0]), to: monthLabel(g.months[g.months.length - 1]) }), coverage: t("lv_gro_coverage") })];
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
      h("p", { class: "rl-calc__total rl-gro__item" }, groceryPicture(it.k, it.n),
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
  kids.push(explain3({ means: [t("lv_gro_means_1"), t("lv_gro_means_2")], why: [t("lv_gro_why")], compare: [t("lv_gro_compare_1"), t("lv_gro_compare_2")] }, [r]));
  return section("lv-gro-items", "gro_items_title", "search", r.status, kids);
}

async function placesCard(ctx, retry) {
  const r = await ctx.data.groceries(), lang = getLang();
  if (r.status === "unavailable") return section("lv-gro-places", "gro_places_title", "map-pin", null, unavailableBox("lv_gro_unavailable", r.reason, retry));
  const g = r.value, when = fmtDate(g.asOf, lang), monthLabel = monthLabelOf(lang);
  const kids = [h("p", { class: "rl-stat__plain" }, t("lv_gro_scope", { date: when })),
    sourceLine(r, { period: t("lv_gro_period", { from: monthLabel(g.months[0]), to: monthLabel(g.months[g.months.length - 1]) }), coverage: t("lv_gro_coverage") })];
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
  kids.push(explain3({ means: [t("lv_gro_means_1"), t("lv_gro_means_2")], why: [t("lv_gro_why")], compare: [t("lv_gro_compare_1"), t("lv_gro_compare_2")] }, [r]));
  return section("lv-gro-places", "gro_places_title", "map-pin", r.status, kids);
}

/* The four hero cards, in the usual order; a saved area moves "places" up. */
const GRO_SHEETS = {
  basket: { titleKey: "gro_basket_title", icon: "chart-column", lead: basketLead, build: basketCard },
  movers: { titleKey: "gro_movers_title", icon: "trending-up", leadKey: "gro_movers_lead", build: moversCard },
  items: { titleKey: "gro_items_title", icon: "search", leadKey: "gro_items_lead", build: itemsCard },
  places: { titleKey: "gro_places_title", icon: "map-pin", leadKey: "gro_places_lead", build: placesCard },
};
const GRO_TOPIC = { groceries: "basket", basket: "basket", movers: "movers", items: "items", places: "places" };

export function mount(ctx) {
  if (currentSheet()) closeSheet({ immediate: true });
  const heroes = makeHeroes(ctx, GRO_SHEETS, { idPrefix: "gro-hero-", failKey: "lv_gro_unavailable" });
  const area = ctx.store.getArea();
  const stack = h("div", { class: "rl-stack" }, orderCards("grocery", Object.keys(GRO_SHEETS), area).map((k) => heroes.hero(k)));
  packRows(stack, () => (matchMedia("(min-width: 64rem)").matches ? 2 : 1));
  const key = GRO_TOPIC[ctx.params.topic];
  if (key) Promise.resolve().then(() => { if (ctx.alive()) heroes.openCard(key); });
  return h("div", { class: "rl-view rl-view-enter" },
    h("h1", { tabindex: "-1" }, t("tab_grocery")),
    h("p", { class: "rl-greet__sub" }, t("gro_intro")),
    h("p", { class: "rl-stat__source" }, validArea(area) ? t("ar_first", { place: placeLabel(area) }) : t("ar_choose"), " ", h("a", { href: buildHash("settings") }, t("ar_change"))),
    stack,
    h("p", { class: "rl-stat__source rl-foot" }, t("lv_limits")),
    h("p", { class: "rl-stat__source rl-foot" }, t("foot_independent")));
}
