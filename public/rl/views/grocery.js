/* Grocery: everyday food prices (PriceCatcher, published monthly, middle shop prices), as a dashboard on one page.
 * Top to bottom: three headline figures; the basket index over time as an interactive chart (nationwide or one state); the
 * biggest rises and falls with a picture of each item; a searchable table of every item (tap a row to open its history and
 * its price by area, grouped by state); and the district comparison. Every figure shows its source, period and coverage, and
 * anything worked out from the published figures is marked as an estimate. Old links (#/grocery?topic=..., and
 * #/living?topic=groceries, which router.js moves here) scroll to the matching part of the page. */
import { t, getLang } from "../i18n.js";
import { h, icon, chip, sourceLine, unavailableBox, lineChart, packRows } from "../ui.js";
import { fmtDate, fmtMonth, fmtNum } from "../format.js";
import { stateById } from "../areas.js";
import { buildHash } from "../router.js";
import { basketChange, districtEnough, districtGap, districtLevel, lowestShops, GROUP_KEYS, MIN_DISTRICT_ITEMS, MIN_DISTRICT_PREMISES, moversBoard, itemRow, itemHistory, itemSpread } from "../derive-living.js";
import { groceryPicture } from "../grocery-icons.js";
import { orderCards, placeLabel, validArea } from "../area-priority.js";
import { currentSheet, closeSheet, openSheet } from "../sheet.js";
import { section, loading, explain3, rm, signed, titleCase } from "./kit.js";
export { ready } from "./kit.js";

const monthLabelOf = (lang) => (m) => fmtMonth(m + "-01", lang);

/* The unit is added only when the published name does not already contain it ("... (1kg)"). */
const itemLabel = (it) => titleCase(it.n) + (it.u && !it.n.toLowerCase().includes(it.u.toLowerCase()) ? " (" + it.u + ")" : "");
function groupLabel(g) { return GROUP_KEYS[g] ? t(GROUP_KEYS[g]) : titleCase(g); }
/* Months with complete figures: every month except the one still being collected. */
const completeIdx = (g) => g.months.map((m, i) => i).filter((i) => g.months[i] !== g.partial);
/* A percentage in a table cell: a rise and a fall are both shown with their sign, so the colour is never the only cue. */
const pctCell = (v) => (v == null ? "–" : h("span", { class: v > 0 ? "rl-gd__up" : v < 0 ? "rl-gd__down" : "" }, signed(v, 1) + "%"));

/* ---------- the basket over time ---------- */
function trendPoints(g, key) {
  const vals = key ? g.basket.states[key].idx : g.basket.national;
  return completeIdx(g).filter((i) => Number.isFinite(vals[i])).map((i) => ({ date: g.months[i], v: vals[i] }));
}

function trendChart(g, key, lang) {
  const month = monthLabelOf(lang), pts = trendPoints(g, key), first = pts.length ? pts[0].v : null;
  return lineChart(pts, {
    label: t("lv_gd_chart_label"), value: "v",
    fmtY: (v) => fmtNum(v, 1, lang), fmtX: (d) => month(d), fmtDate: (d) => month(d),
    fmtV: (v) => t("lv_gd_index", { v: fmtNum(v, 1, lang) }),
    kpi: (i) => (i === 0 || first == null ? t("lv_gd_start") : t("lv_gd_vs_first", { pct: signed((pts[i].v / first - 1) * 100, 1), month: month(pts[0].date) })),
  });
}

async function basketCard(ctx, retry) {
  const r = await ctx.data.groceries(), lang = getLang();
  if (r.status === "unavailable") return section("lv-gro-basket", "gro_basket_title", "chart-column", null, unavailableBox("lv_gro_unavailable", r.reason, retry));
  const g = r.value, when = fmtDate(g.asOf, lang), month = monthLabelOf(lang), bc = basketChange(g);
  const states = Object.keys(g.basket.states).sort((a, b) => a.localeCompare(b, "en"));
  const chartBox = h("div", { class: "rl-gd__chart" }, trendChart(g, "", lang));
  const region = h("select", { class: "rl-select", id: "lv-gd-region" }, h("option", { value: "" }, t("lv_gd_region_all")),
    states.map((s) => h("option", { value: s }, s)));
  region.addEventListener("change", () => chartBox.replaceChildren(trendChart(g, region.value, lang) || h("p", { class: "rl-stat__source" }, t("lv_gd_no_trend"))));
  const kids = [h("p", { class: "rl-stat__plain rl-gro__scope" }, t("lv_gro_scope", { date: when })),
    sourceLine(r, { period: t("lv_gro_period", { from: month(g.months[0]), to: month(g.months[g.months.length - 1]) }), coverage: t("lv_gro_coverage") })];
  if (bc) kids.push(h("p", { class: "rl-gd__fig" }, h("span", { class: "rl-stat__value" }, signed(bc.pct, 1) + "%"), " ", chip("latest")),
    h("p", { class: "rl-stat__plain" }, t(bc.pct > 0 ? "lv_gro_basket_up" : bc.pct < 0 ? "lv_gro_basket_down" : "lv_gro_basket_flat",
      { pct: fmtNum(Math.abs(bc.pct), 1, lang), from: month(bc.fromMonth), to: month(bc.toMonth), n: g.basket.n || g.items.length })));
  kids.push(h("label", { class: "rl-label", for: "lv-gd-region" }, t("lv_gd_region")), region, chartBox,
    h("p", { class: "rl-stat__source" }, t("lv_gd_chart_hint")), h("p", { class: "rl-stat__source" }, t("lv_gd_index_note")));
  if (bc && bc.partialMonth) kids.push(h("p", { class: "rl-stat__source" }, t("lv_gro_partial", { month: month(bc.partialMonth), date: when })));
  kids.push(explain3({ means: [t("lv_gro_means_1"), t("lv_gro_means_2")], why: [t("lv_gro_why")], compare: [t("lv_gro_compare_1"), t("lv_gro_compare_2")] }, [r]));
  return section("lv-gro-basket", "gro_basket_title", "chart-column", r.status, kids);
}

/* ---------- item pop-up: history and price by area ---------- */
function spreadGroups(groups, lang) {
  return groups.map((gr) => h("div", { class: "rl-gd__state" },
    h("p", { class: "rl-gd__statename" }, h("strong", {}, gr.state || t("lv_gro_other"))),
    h("ul", { class: "rl-gd__bullets" }, gr.areas.map((a) => h("li", {}, a.area + ": " + signed(a.pct, 1) + "% " + t("lv_gd_vs_national")))))); 
}

function itemBody(r, it) {
  const g = r.value, lang = getLang(), month = monthLabelOf(lang), row = itemRow(g, it), spread = itemSpread(g, it);
  if (!row) return h("p", { class: "rl-stat__source" }, t("lv_gd_no_item"));
  const pts = itemHistory(g, it).map((x) => ({ date: x.month, v: x.price }));
  const mom = row.mom == null ? null : t(row.mom > 0 ? "lv_gro_mom_up" : row.mom < 0 ? "lv_gro_mom_down" : "lv_gro_mom_same", { pct: fmtNum(Math.abs(row.mom), 1, lang), month: month(row.momMonth) });
  const since = row.since == null ? null : t(row.since > 0 ? "lv_gro_start_up" : row.since < 0 ? "lv_gro_start_down" : "lv_gro_start_same", { pct: fmtNum(Math.abs(row.since), 1, lang), month: month(row.startMonth), price: rm(row.startPrice) });
  const kids = [
    h("p", { class: "rl-calc__total rl-gro__item" }, groceryPicture(it.k, it.n), h("span", {}, rm(row.price), " ", h("span", { class: "rl-fig__unit" }, it.u ? t("lv_gro_per", { unit: it.u }) : ""))),
    h("p", { class: "rl-stat__plain" }, t("lv_gro_item_line", { month: month(row.month), date: fmtDate(g.asOf, lang) })),
    h("ul", { class: "rl-facts" }, [mom && h("li", { class: "rl-fact" }, mom), since && h("li", { class: "rl-fact" }, since)].filter(Boolean)),
    h("div", { class: "rl-gd__sec" }, h("h3", { class: "rl-sub__title" }, t("lv_gd_hist_title")),
      lineChart(pts, { label: t("lv_gd_hist_label", { item: itemLabel(it) }), value: "v",
        fmtY: (v) => fmtNum(v, 2, lang), fmtX: (d) => month(d), fmtDate: (d) => month(d), fmtV: (v) => rm(v),   /* the axis is a plain number (the readout says RM) so it fits a phone */
        kpi: (i) => (i === 0 ? t("lv_gd_start") : t("lv_gd_vs_first", { pct: signed((pts[i].v / pts[0].v - 1) * 100, 1), month: month(pts[0].date) })) })
        || h("p", { class: "rl-stat__source" }, t("lv_gd_no_trend")),
      h("p", { class: "rl-stat__source" }, t("lv_gd_chart_hint"))),
    h("div", { class: "rl-gd__sec" }, h("h3", { class: "rl-sub__title" }, t("lv_gd_spread_title")),
      h("p", { class: "rl-stat__source" }, t("lv_gd_spread_note")),
      spread ? [
        h("p", { class: "rl-stat__plain" }, t("lv_gd_spread_summary", { low: spread.lowest[0], lowPct: signed(spread.lowest[1], 1), high: spread.highest[0], highPct: signed(spread.highest[1], 1), gap: fmtNum(spread.gap, 1, lang) }), " ", chip("estimate")),
        h("p", { class: "rl-gd__label" }, h("strong", {}, t("lv_gd_spread_low"))), spreadGroups(spread.low, lang),
        h("hr", { class: "rl-divider", "aria-hidden": "true" }),
        h("p", { class: "rl-gd__label" }, h("strong", {}, t("lv_gd_spread_high"))), spreadGroups(spread.high, lang),
        h("p", { class: "rl-stat__source" }, t("lv_gd_shops_see")),
      ] : h("p", { class: "rl-stat__source" }, t("lv_gd_spread_none"))),
    h("p", { class: "rl-stat__source" }, t("lv_gd_item_partial_note")),
    sourceLine(r, { period: t("lv_gro_period", { from: month(g.months[0]), to: month(g.months[g.months.length - 1]) }), coverage: t("lv_gro_coverage") }),
  ];
  return h("div", { class: "rl-gd__item" }, kids);
}

function openItem(r, it, opener) {
  openSheet({ id: "gro-item", title: itemLabel(it), icon: "search", body: () => itemBody(r, it), opener });
}

/* ---------- rises and falls ---------- */
function moveRow(r, x, list) {
  const it = x.item, lang = getLang();
  return h("li", {}, h("button", { class: "rl-gd__row", type: "button", onclick: (e) => openItem(r, it, e.currentTarget) },
    groceryPicture(it.k, it.n),
    h("span", { class: "rl-gd__name" }, itemLabel(it), h("span", { class: "rl-gd__sub" }, fmtNum(x.from, 2, lang) + " → " + fmtNum(x.to, 2, lang) + " RM")),
    h("span", { class: "rl-gd__nums" }, pctCell(x.pct))));
}

async function moversCard(ctx, retry) {
  const r = await ctx.data.groceries(), lang = getLang();
  if (r.status === "unavailable") return section("lv-gro-movers", "gro_movers_title", "trending-up", null, unavailableBox("lv_gro_unavailable", r.reason, retry));
  const g = r.value, when = fmtDate(g.asOf, lang), month = monthLabelOf(lang), mb = moversBoard(g, { minPct: 5, top: 5 });
  const kids = [h("p", { class: "rl-stat__plain rl-gro__scope" }, t("lv_gro_scope", { date: when })),
    sourceLine(r, { period: t("lv_gro_period", { from: month(g.months[0]), to: month(g.months[g.months.length - 1]) }), coverage: t("lv_gro_coverage") })];
  if (!mb) kids.push(h("p", { class: "rl-stat__plain" }, t("gro_movers_few")));
  else {
    const from = month(mb.fromMonth), to = month(mb.toMonth);
    kids.push(h("p", { class: "rl-stat__plain" }, t("gro_movers_compared", { n: mb.compared, from, to }), " ", chip("estimate")),
      h("p", { class: "rl-stat__plain" }, t("lv_gd_updown", { up: mb.up, down: mb.down, from, to })));
    const list = (titleKey, args, rows) => h("div", { class: "rl-gd__sec" }, h("h3", { class: "rl-sub__title" }, t(titleKey, args)),
      rows.length ? h("ul", { class: "rl-gd__list" }, rows.map((x) => moveRow(r, x))) : h("p", { class: "rl-stat__source" }, t("gl_gro_none", { min: 5, from, to })));
    kids.push(list("gl_gro_risers", { from, to }, mb.risers), list("gl_gro_fallers", {}, mb.fallers));
    kids.push(h("p", { class: "rl-stat__source" }, t("lv_gd_movers_hint")), h("p", { class: "rl-stat__source" }, t("gl_gro_sowhat")));
  }
  kids.push(explain3({ means: [t("lv_gro_means_1")], why: [t("lv_gro_why")], compare: [] }, [r]));
  return section("lv-gro-movers", "gro_movers_title", "trending-up", r.status, kids);
}

/* ---------- every item: a searchable, sortable table ---------- */
async function itemsCard(ctx, retry) {
  const r = await ctx.data.groceries(), lang = getLang();
  if (r.status === "unavailable") return section("lv-gro-items", "gro_items_title", "search", null, unavailableBox("lv_gro_unavailable", r.reason, retry));
  const g = r.value, when = fmtDate(g.asOf, lang), month = monthLabelOf(lang);
  const rows = g.items.map((it) => ({ it, row: itemRow(g, it) })).filter((x) => x.row);
  const filter = h("input", { class: "rl-select rl-select--input", id: "lv-gd-filter", type: "search", autocomplete: "off", spellcheck: "false", maxlength: "40", placeholder: t("lv_gro_filter_ph") });
  const sort = h("select", { class: "rl-select", id: "lv-gd-sort" },
    h("option", { value: "name" }, t("lv_gd_sort_name")), h("option", { value: "rise" }, t("lv_gd_sort_rise")),
    h("option", { value: "fall" }, t("lv_gd_sort_fall")), h("option", { value: "price" }, t("lv_gd_sort_price")));
  const count = h("p", { class: "rl-stat__source", role: "status", "aria-live": "polite" });
  const tbody = h("tbody", {});
  const cards = h("ul", { class: "rl-gd__cards" });
  const sinceLabel = t("lv_gd_th_since", { month: month(g.months[completeIdx(g)[0]]) });
  /* Phone: each item is a row with its price and both changes, so nothing is cut off and nothing needs a sideways swipe. */
  const cardRow = (x) => h("li", {}, h("button", { class: "rl-gd__row rl-gd__row--card", type: "button", onclick: (e) => openItem(r, x.it, e.currentTarget) },
    groceryPicture(x.it.k, x.it.n),
    h("span", { class: "rl-gd__name" }, itemLabel(x.it), h("span", { class: "rl-gd__sub" }, groupLabel(x.it.g))),
    h("span", { class: "rl-gd__side" }, h("span", { class: "rl-gd__price" }, rm(x.row.price)),
      h("span", { class: "rl-gd__chg" }, h("span", { class: "rl-gd__lbl" }, t("lv_gd_th_mom")), " ", pctCell(x.row.mom)),
      h("span", { class: "rl-gd__chg" }, h("span", { class: "rl-gd__lbl" }, sinceLabel), " ", pctCell(x.row.since)))));
  const firstFull = completeIdx(g)[0];
  const thead = h("thead", {}, h("tr", {}, h("th", { scope: "col" }, t("lv_gd_th_item")), h("th", { scope: "col" }, t("lv_gd_th_price")),
    h("th", { scope: "col" }, t("lv_gd_th_mom")), h("th", { scope: "col" }, t("lv_gd_th_since", { month: month(g.months[firstFull]) }))));
  const cmp = {
    name: (a, b) => a.it.n.localeCompare(b.it.n, "en"),
    rise: (a, b) => (b.row.mom ?? -1e9) - (a.row.mom ?? -1e9),
    fall: (a, b) => (a.row.mom ?? 1e9) - (b.row.mom ?? 1e9),
    price: (a, b) => b.row.price - a.row.price,
  };
  /* Category bubbles: one per PriceCatcher group, plus All. A tap shows only that group; search and sort still apply. */
  const ALL = "*";
  let group = ALL;
  const lang2 = getLang();
  const keys = [...new Set(rows.map((x) => x.it.g || ""))].sort((a, b) => (a ? groupLabel(a) : t("lv_gro_other")).localeCompare(b ? groupLabel(b) : t("lv_gro_other"), lang2));
  const bubbles = [ALL, ...keys].map((key) => {
    const label = key === ALL ? t("lv_gd_cat_all") : key ? groupLabel(key) : t("lv_gro_other");
    const el = h("button", { class: "rl-gd__bubble", type: "button", "aria-pressed": String(key === ALL), onclick: () => {
      group = key;
      for (const b of bubbles) b.el.setAttribute("aria-pressed", String(b.key === group));
      draw();
    } }, label);
    return { key, el };
  });
  function draw() {
    const q = filter.value.trim().toLowerCase();
    const list = rows.filter((x) => (group === ALL || (x.it.g || "") === group) && (!q || x.it.n.toLowerCase().includes(q) || titleCase(x.it.n).toLowerCase().includes(q))).sort(cmp[sort.value] || cmp.name);
    tbody.replaceChildren(...list.map((x) => h("tr", {}, h("th", { scope: "row" },
      h("button", { class: "rl-gd__row rl-gd__row--table", type: "button", onclick: (e) => openItem(r, x.it, e.currentTarget) },
        groceryPicture(x.it.k, x.it.n),
        h("span", { class: "rl-gd__name" }, itemLabel(x.it), h("span", { class: "rl-gd__sub" }, groupLabel(x.it.g))))),
    h("td", { class: "rl-gro__nowrap" }, rm(x.row.price)), h("td", {}, pctCell(x.row.mom)), h("td", {}, pctCell(x.row.since)))));
    cards.replaceChildren(...list.map(cardRow));
    count.textContent = t("lv_gd_count", { n: list.length, total: rows.length });
  }
  filter.addEventListener("input", draw); sort.addEventListener("change", draw);
  draw();
  const bar = h("div", { class: "rl-gd__bubbles", role: "group", "aria-label": t("lv_gd_cats") }, bubbles.map((b) => b.el));
  /* Open, not folded away: the controls and category bubbles sit above the list. On a laptop the table scrolls inside its own
   * box with a fixed header row; on a phone the item rows run down the page. */
  const tableWrap = h("div", { class: "rl-gro__block rl-gd__tablewrap" }, h("table", { class: "rl-gro__table rl-gd__table" }, thead, tbody));
  /* Every screen: the list starts as a short preview (a few rows: the table on a laptop, the item rows on a phone), and an arrow below it,
   * with the item count above the arrow, opens the whole list, so the district comparison below is not pushed far down the page. */
  const list = h("div", { class: "rl-gd__list rl-gd__list--folded", id: "lv-gd-list" }, tableWrap, cards);
  const toggleText = h("span", {});
  const toggle = h("button", { class: "rl-gd__sum", type: "button", "aria-controls": "lv-gd-list", "aria-expanded": "false" },
    h("span", { class: "rl-gd__sum-count" }, t("lv_gd_items_count", { n: rows.length })),
    h("span", { class: "rl-gd__sum-toggle" }, toggleText, icon("chevron-down")));
  let expanded = false;
  const setExpanded = (on) => {
    expanded = on;
    list.classList.toggle("rl-gd__list--folded", !on);
    toggle.classList.toggle("rl-gd__sum--open", on);
    toggle.setAttribute("aria-expanded", String(on));
    toggleText.textContent = t(on ? "lv_gd_items_hide" : "lv_gd_items_show");
  };
  toggle.addEventListener("click", () => setExpanded(!expanded));
  setExpanded(false);
  const drop = h("div", { class: "rl-gd__browse" },
    h("p", { class: "rl-stat__source" }, t("lv_gd_items_hint")),
    h("label", { class: "rl-label", for: "lv-gd-filter" }, t("lv_gro_filter")), filter,
    h("label", { class: "rl-label", for: "lv-gd-sort" }, t("lv_gd_sort")), sort,
    h("p", { class: "rl-label" }, t("lv_gd_cats")), bar,
    count,
    list,
    toggle);
  const kids = [h("p", { class: "rl-stat__plain rl-gro__scope" }, t("lv_gro_scope", { date: when })),
    sourceLine(r, { period: t("lv_gro_period", { from: month(g.months[0]), to: month(g.months[g.months.length - 1]) }), coverage: t("lv_gro_coverage") }),
    drop,
    explain3({ means: [t("lv_gro_means_1"), t("lv_gro_means_2")], why: [t("lv_gro_why")], compare: [t("lv_gro_compare_1"), t("lv_gro_compare_2")] }, [r])];
  return section("lv-gro-items", "lv_gd_items_title", "search", r.status, kids);
}

/* ---------- headline figures ---------- */
async function headlines(ctx) {
  const r = await ctx.data.groceries(), lang = getLang();
  if (r.status === "unavailable") return null;
  const g = r.value, month = monthLabelOf(lang), bc = basketChange(g), mb = moversBoard(g, { minPct: 5, top: 5 });
  const areas = Object.values(g.districts).filter(districtEnough).length;
  const tile = (labelKey, value, subKey, subArgs) => h("div", { class: "rl-gd__kpi" },
    h("p", { class: "rl-gd__kpi-label" }, t(labelKey)), h("p", { class: "rl-gd__kpi-value" }, value),
    h("p", { class: "rl-gd__kpi-sub" }, t(subKey, subArgs)));
  const from = bc ? month(bc.fromMonth) : "", to = bc ? month(bc.toMonth) : "";
  return h("div", { class: "rl-gd__kpis rl-wide" },
    tile("lv_gd_kpi_basket", bc ? signed(bc.pct, 1) + "%" : "–", "lv_gd_kpi_range", { from, to }),
    tile("lv_gd_kpi_updown", mb ? mb.up + " / " + mb.down : "–", "lv_gd_kpi_updown_sub", { from: mb ? month(mb.fromMonth) : "", to: mb ? month(mb.toMonth) : "" }),
    tile("lv_gd_kpi_areas", String(areas), "lv_gd_kpi_areas_sub", { items: MIN_DISTRICT_ITEMS, shops: MIN_DISTRICT_PREMISES }));
}

async function placesCard(ctx, retry) {
  const r = await ctx.data.groceries(), lang = getLang();
  if (r.status === "unavailable") return section("lv-gro-places", "gro_places_title", "map-pin", null, unavailableBox("lv_gro_unavailable", r.reason, retry));
  const g = r.value, when = fmtDate(g.asOf, lang), monthLabel = monthLabelOf(lang);
  const kids = [h("p", { class: "rl-stat__plain rl-gro__scope" }, t("lv_gro_scope", { date: when })),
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

/* The four cards, in the usual order; a saved area moves "places" up. Basket and items take the whole row on a laptop. */
const CARDS = {
  basket: { titleKey: "gro_basket_title", icon: "chart-column", build: basketCard, wide: true },
  movers: { titleKey: "gro_movers_title", icon: "trending-up", build: moversCard, wide: true },
  items: { titleKey: "lv_gd_items_title", icon: "search", build: itemsCard },
  places: { titleKey: "gro_places_title", icon: "map-pin", build: placesCard },
};
const TOPIC_CARD = { groceries: "basket", basket: "basket", movers: "movers", items: "items", places: "places" };
const CARD_ID = { basket: "lv-gro-basket", movers: "lv-gro-movers", items: "lv-gro-items", places: "lv-gro-places" };

export function mount(ctx) {
  if (currentSheet()) closeSheet({ immediate: true });
  const area = ctx.store.getArea();
  const stack = h("div", { class: "rl-stack" });
  const place = packRows(stack, () => (matchMedia("(min-width: 64rem)").matches ? 2 : 1));
  const built = new Map();
  /* Each card is built when its data arrives; until then it shows its loading shape in the same place. */
  const fill = async (key, slot) => {
    const c = CARDS[key];
    const el = await c.build(ctx, () => fill(key, slot));
    if (!ctx.alive()) return;
    if (c.wide) el.classList.add("rl-wide");
    slot.replaceWith(el); built.set(key, el); place();
  };
  // On a laptop the item table and the district comparison sit side by side in one row, under the full-width chart and rises and falls.
  const keys = [...orderCards("grocery", ["basket", "movers"], area), "items", "places"];
  headlines(ctx).then((el) => { if (el && ctx.alive()) stack.prepend(el); place(); });
  for (const key of keys) {
    const c = CARDS[key];
    const slot = loading(c.titleKey, c.icon);
    if (c.wide) slot.classList.add("rl-wide");
    stack.append(slot);
    fill(key, slot);
  }
  place();
  const target = TOPIC_CARD[ctx.params.topic];
  if (target) Promise.resolve().then(() => { if (ctx.alive()) document.getElementById(CARD_ID[target])?.scrollIntoView({ block: "start" }); });
  return h("div", { class: "rl-view rl-view-enter" },
    h("h1", { tabindex: "-1" }, t("tab_grocery")),
    h("p", { class: "rl-greet__sub" }, t("gro_intro")),
    h("p", { class: "rl-stat__source" }, validArea(area) ? t("ar_first", { place: placeLabel(area) }) : t("ar_choose"), " ", h("a", { href: buildHash("settings") }, t("ar_change"))),
    stack,
    h("p", { class: "rl-stat__source rl-foot" }, t("lv_limits")),
    h("p", { class: "rl-stat__source rl-foot" }, t("foot_independent")));
}
