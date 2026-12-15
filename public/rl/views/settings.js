/* Settings: language, theme, state and district, data sources and methodology, about, privacy.
 * Everything is stored in this browser only. District choices appear only where district data exists. */
import { t, getLang } from "../i18n.js";
import { h, icon, chip, skeleton, sourceName, licenceText } from "../ui.js";
import { fmtUpdated, fmtDate, fmtMonth } from "../format.js";
import { STATES, stateById } from "../areas.js";
import { SOURCES, SOURCE_ORDER } from "../meta.js";
import { APP_VERSION, REPO_URL } from "../version.js";
import { alertsCard } from "./alerts-card.js";

const focusId = (id) => ({ "data-focus-id": id });

function seg(labelKey, current, options, onPick, idPrefix) {
  return h("div", { class: "rl-seg", role: "group", "aria-label": t(labelKey) },
    options.map(([value, label, iconName, lang]) => h("button", {
      class: "rl-seg__btn", type: "button", lang, "aria-pressed": String(current === value),
      ...focusId(idPrefix + value), onclick: () => onPick(value),
    }, iconName ? icon(iconName) : null, label)));
}

function row(labelId, labelKey, hintKey, control) {
  return h("div", { class: "rl-row" },
    h("div", { class: "rl-row__text" },
      h("p", { class: "rl-row__label", id: labelId }, t(labelKey)),
      hintKey ? h("p", { class: "rl-stat__source" }, t(hintKey)) : null),
    control);
}

function appearanceCard(ctx) {
  const { store } = ctx;
  const lang = h("div", { class: "rl-row" },
    h("div", { class: "rl-row__text" }, h("p", { class: "rl-row__label" }, "Language / Bahasa")),
    seg("lang_group", store.getLang(), [["en", "EN", null, "en"], ["ms", "BM", null, "ms"]], (v) => store.setLang(v), "lang-"));
  const theme = row("theme-label", "theme", null,
    seg("theme", store.getTheme(), [
      ["auto", t("theme_auto"), "sun-moon"], ["light", t("theme_light"), "sun"], ["dark", t("theme_dark"), "moon"],
    ], (v) => store.setTheme(v), "theme-"));
  const simple = row("simple-label", "simple_look", "simple_look_hint",
    h("button", { class: "rl-seg__btn rl-toggle", type: "button", "aria-pressed": String(!store.getGlass()), "aria-labelledby": "simple-label",
      ...focusId("simple"), onclick: () => store.setGlass(!store.getGlass()) },
      t(store.getGlass() ? "off" : "on")));
  return h("section", { class: "rl-card rl-rise" }, h("h2", { class: "rl-card__title" }, icon("languages"), t("appearance_title")), lang, theme, simple);
}

function areaCard(ctx) {
  const { store, data } = ctx;
  const area = store.getArea();
  const stateSel = h("select", { class: "rl-select", id: "state-select", "aria-describedby": "area-note", ...focusId("state") },
    h("option", { value: "" }, t("state_none")),
    STATES.map((s) => h("option", { value: s.id, selected: area && area.state === s.id }, s.name)));
  const districtSel = h("select", { class: "rl-select", id: "district-select", "aria-describedby": "district-note", disabled: true, ...focusId("district") });
  const districtNote = h("p", { class: "rl-stat__source", id: "district-note", role: "status" });

  async function fillDistricts() {
    const a = store.getArea(), st = a && stateById(a.state);
    districtSel.replaceChildren();
    if (!st) { districtSel.disabled = true; districtSel.append(h("option", { value: "" }, t("district_pick_state"))); districtNote.textContent = ""; return; }
    districtSel.disabled = true;
    districtSel.append(h("option", { value: "" }, t("loading")));
    const r = await data.districts(st.id);
    if (!ctx.alive()) return;
    districtSel.replaceChildren();
    if (r.status === "unavailable") {
      districtSel.append(h("option", { value: "" }, t("district_unavailable_opt")));
      districtNote.textContent = t("district_unavailable", { why: t("why_" + (["network", "no_data_yet", "kv_error", "too_old"].includes(r.reason) ? r.reason : "other")) });
      return;
    }
    if (!r.value.length) {
      districtSel.append(h("option", { value: "" }, t("district_none_opt")));
      districtNote.textContent = t("district_none", { state: st.name });
      return;
    }
    districtSel.append(h("option", { value: "" }, t("district_whole_state")),
      ...r.value.map((d) => h("option", { value: d, selected: a.district === d }, d)));
    districtSel.disabled = false;
    districtNote.textContent = t("district_note");
  }

  stateSel.addEventListener("change", () => {
    store.setArea(stateSel.value ? { state: stateSel.value, district: null } : null);
    fillDistricts();
  });
  districtSel.addEventListener("change", () => {
    const a = store.getArea();
    if (a) store.setArea({ state: a.state, district: districtSel.value || null });
  });
  fillDistricts();
  return h("section", { class: "rl-card rl-rise rl-delay-1" },
    h("h2", { class: "rl-card__title" }, icon("map-pin"), t("area_title")),
    h("p", { class: "rl-stat__source", id: "area-note" }, t("area_note")),
    h("label", { class: "rl-label", for: "state-select" }, t("state")), stateSel,
    h("label", { class: "rl-label", for: "district-select" }, t("district")), districtSel, districtNote);
}

/* Data sources: opened on demand, so Settings does not download every dataset just to be looked at. */
function sourcesCard(ctx) {
  const lang = getLang();
  const list = h("ul", { class: "rl-srclist" });
  let loaded = false;

  async function load() {
    list.replaceChildren(skeleton("rl-skeleton--lg"), skeleton("rl-skeleton--lg"));
    const area = ctx.store.getArea();
    const fetchers = {
      fuel: () => ctx.data.fuel(), cpi: () => ctx.data.cpi(), jobs: () => ctx.data.jobs(),
      income: () => ctx.data.income(), groceries: () => ctx.data.groceries(),
      holidays: () => ctx.data.holiday(area ? area.state : null),
      districts: () => ctx.data.districts(area ? area.state : "johor"),
      weather: async () => null,                       // live, loaded by the Home card; nothing to look up here
      warnings: async () => null, flood: async () => null, aqi: async () => null,   // live, loaded by the Heads-up strip
    };
    const results = await Promise.all(SOURCE_ORDER.map((id) => (fetchers[id] ? fetchers[id]() : ctx.data.sourceCheck(id)).catch(() => null)));
    if (!ctx.alive()) return;
    list.replaceChildren(...SOURCE_ORDER.map((id, i) => sourceItem(id, results[i], lang)));
  }

  return h("section", { class: "rl-card rl-rise rl-delay-2" },
    h("h2", { class: "rl-card__title" }, icon("shield-check"), t("sources_title")),
    h("p", {}, t("sources_intro")),
    h("details", { class: "rl-more", ontoggle: (e) => { if (e.target.open && !loaded) { loaded = true; load(); } } },
      h("summary", { class: "rl-more__sum" }, h("span", {}, t("sources_list")), icon("chevron-down")),
      h("div", { class: "rl-more__body" }, list)),
    h("details", { class: "rl-more" },
      h("summary", { class: "rl-more__sum" }, h("span", {}, t("method_title")), icon("chevron-down")),
      h("div", { class: "rl-more__body" },
        h("p", {}, t("method_labels")),
        h("ul", { class: "rl-legend" }, ["live", "latest", "historical", "estimate", "warning", "unavailable"].map((s) =>
          h("li", {}, chip(s), h("span", {}, t("legend_" + s))))),
        h("p", {}, t("method_fresh")), h("p", {}, t("method_noai")), h("p", {}, t("method_limits")))));
}

const LIVE_SOURCES = new Set(["weather", "warnings", "flood", "aqi"]);   // loaded live on Home, so Settings shows no date for them
function sourceItem(id, r, lang) {
  const s = SOURCES[id];
  const upd = r && r.meta && r.meta.updated ? fmtUpdated(r.meta.updated, lang) : null;
  const status = r ? r.status : LIVE_SOURCES.has(id) ? "live" : "unavailable";
  return h("li", { class: "rl-src" },
    h("div", { class: "rl-src__head" }, h("h3", {}, t("src_" + id + "_name")), chip(status)),
    h("dl", { class: "rl-dl" },
      h("dt", {}, t("dl_source")), h("dd", {}, h("a", { href: s.url, rel: "noopener noreferrer", target: "_blank" }, sourceName(id))),
      h("dt", {}, t("dl_measures")), h("dd", {}, t("src_" + id + "_measures")),
      h("dt", {}, t("dl_coverage")), h("dd", {}, t("src_" + id + "_coverage")),
      h("dt", {}, t("dl_frequency")), h("dd", {}, t("src_" + id + "_freq")),
      h("dt", {}, t("dl_updated")), h("dd", {}, upd || (LIVE_SOURCES.has(id) ? t("src_" + id + "_updated") : t("not_available"))),
      r && r.meta && r.meta.observed && !LIVE_SOURCES.has(id) ? [h("dt", {}, t("dl_period")), h("dd", {}, id === "fuel" || id === "holidays" ? fmtDate(r.meta.observed, lang) : id === "districts" || id === "states" || id === "population" ? r.meta.observed.slice(0, 4) : fmtMonth(r.meta.observed, lang))] : null,
      h("dt", {}, t("dl_licence")), h("dd", {}, licenceText(s.licence))));
}

/* Install and offline: says honestly whether the app is ready offline, and offers the install step this browser has. */
function appCard(ctx) {
  const pwa = ctx.pwa;
  const body = h("div", {});   // a plain block: .rl-stack would split the text and the note into two columns on laptops
  function paint() {
    const st = pwa ? pwa.state() : { supported: false };
    const kids = [h("p", { role: "status" }, t(!st.supported ? "app_offline_unsupported" : st.offlineReady ? "app_offline_ready" : "app_offline_not_ready"))];
    if (st.standalone) kids.push(h("p", { class: "rl-stat__source" }, t("app_install_done")));
    else if (st.canInstall) kids.push(h("button", { class: "rl-btn rl-btn--secondary rl-btn--small", type: "button", ...focusId("install"), onclick: () => pwa.install() }, icon("download"), t("app_install_btn")));
    else if (st.iosHint) kids.push(h("p", { class: "rl-stat__source" }, t("app_install_ios")));
    else if (st.supported) kids.push(h("p", { class: "rl-stat__source" }, t("app_install_other")));
    body.replaceChildren(...kids);
  }
  paint();
  if (pwa) pwa.on(() => { if (ctx.alive()) paint(); });
  return h("section", { class: "rl-card rl-rise rl-delay-2" }, h("h2", { class: "rl-card__title" }, icon("download"), t("app_title")), body);
}

function aboutCard() {
  return h("section", { class: "rl-card rl-rise rl-delay-3 rl-wide" },
    h("h2", { class: "rl-card__title" }, icon("info"), t("about_title")),
    h("p", {}, t("about_1")), h("p", {}, t("about_2")),
    h("div", { class: "rl-links" },
      h("a", { class: "rl-btn rl-btn--secondary rl-btn--small", href: "/explorer" }, icon("compass"), t("about_explorer")),
      h("a", { class: "rl-btn rl-btn--secondary rl-btn--small", href: REPO_URL, rel: "noopener noreferrer", target: "_blank" }, icon("external-link"), t("about_code"))),
    h("p", { class: "rl-stat__source" }, t("about_credit"), " ",
      h("a", { href: REPO_URL + "/blob/main/NOTICE.md", rel: "noopener noreferrer", target: "_blank" }, t("about_notice"))),
    h("p", { class: "rl-stat__source" }, t("about_version", { v: APP_VERSION })));
}

function privacyCard(ctx) {
  let armed = false;
  const btn = h("button", { class: "rl-btn rl-btn--secondary rl-btn--small", type: "button", ...focusId("clear") }, icon("trash-2"), t("clear_data"));
  const note = h("p", { class: "rl-stat__source", role: "status" });
  btn.addEventListener("click", () => {
    if (!armed) { armed = true; btn.lastChild.textContent = t("clear_confirm"); note.textContent = t("clear_note"); return; }
    // alerts: delete this device's record on the server first (it needs the saved push address that clearAll is about to remove)
    Promise.race([Promise.resolve(ctx.alerts ? ctx.alerts.disable() : null).catch(() => {}), new Promise((res) => setTimeout(res, 3500))]).finally(() => { ctx.store.clearAll(); ctx.afterClear(); });
  });
  btn.addEventListener("blur", () => { if (armed) { armed = false; btn.lastChild.textContent = t("clear_data"); note.textContent = ""; } });
  return h("section", { class: "rl-card rl-rise rl-delay-4" },
    h("h2", { class: "rl-card__title" }, icon("lock"), t("privacy_title")),
    h("ul", { class: "rl-bullets" }, ["privacy_1", "privacy_2", "privacy_3", "privacy_4"].map((k) => h("li", {}, t(k)))),
    btn, note);
}

export function mount(ctx) {
  return h("div", { class: "rl-view rl-view-enter" },
    h("h1", { tabindex: "-1" }, t("settings_title")),
    h("p", { class: "rl-greet__sub rl-pageguide" }, t("pg_settings")),
    h("div", { class: "rl-stack" }, appearanceCard(ctx), areaCard(ctx), ctx.alerts ? alertsCard(ctx) : null, sourcesCard(ctx), appCard(ctx), privacyCard(ctx), aboutCard()));
}
