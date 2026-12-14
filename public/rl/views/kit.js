/* Pieces shared by the three screens that show figures in cards: Living (petrol price, inflation, income), Calculations
 * (the petrol cost and pay calculators) and Grocery (grocery prices). They used to sit in living.js; now each screen uses
 * this one copy. The honesty rules are unchanged:
 *  - three kinds of figure are never mixed up: a published statistic ("Official figure"), something the person typed
 *    ("You entered"), and something we worked out from those ("Estimate");
 *  - every statistic shows its source, period, coverage and last update, and has a short "Explain this" from fixed rules;
 *  - a figure that is missing or too old shows the honest "not available" box, never a number. */
import { t, getLang } from "../i18n.js";
import { h, icon, chip, skeleton, licenceText } from "../ui.js";
import { fmtDate, fmtNum } from "../format.js";
import { buildHash } from "../router.js";
import { shareResult } from "../share.js";
import { openSheet } from "../sheet.js";

/* This screen's own stylesheet, loaded the first time one of these screens opens (app.js waits for `ready`). */
export const ready = new Promise((resolve) => {
  if (typeof document === "undefined" || document.querySelector('link[data-rl="living"]')) return resolve();
  const l = document.createElement("link");
  l.rel = "stylesheet"; l.href = "/rl/living.css"; l.dataset.rl = "living";
  l.onload = l.onerror = () => resolve();
  document.head.append(l);
  setTimeout(resolve, 2000);
});

export const TANK_LITRES = 50;

/* ---------- small helpers ---------- */
export const rm = (n, digits = 2) => "RM " + fmtNum(n, digits, getLang());
export const plain = (n) => fmtNum(n, Number.isInteger(n) ? 0 : (Math.round(n * 10) === n * 10 ? 1 : 2), getLang());   // 50, 7.5, 7.25
export const sign = (n) => (n > 0 ? "+" : n < 0 ? "−" : "");
export const signed = (n, digits = 1) => sign(n) + fmtNum(Math.abs(n), digits, getLang());

/* Values for a rule-based sentence: dates, money and percentages are formatted here, in the language shown. */
export function fillParams(params) {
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
export const sentence = (entry) => t(entry.key, fillParams(entry.params));

export function titleCase(s) { return String(s).toLowerCase().replace(/(^|[\s(/-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase()); }

export const kindTag = (kind) => h("span", { class: "rl-tag rl-tag--" + kind }, t("lv_kind_" + kind));
export const kindMark = (kind) => (kind === "estimate" ? chip("estimate") : kindTag(kind));

/* One line of a result: what it is, which kind of figure it is, and its value. */
export function fact(kind, label, value) {
  return h("li", { class: "rl-fact" }, h("span", { class: "rl-fact__label" }, label, " ", kindMark(kind)), h("span", { class: "rl-fact__value" }, value));
}

export function section(id, titleKey, iconName, status, ...kids) {
  return h("section", { class: "rl-card", id },
    h("div", { class: "rl-card__head" },
      h("h2", { class: "rl-card__title", tabindex: "-1" }, icon(iconName), t(titleKey)), status ? chip(status) : null),
    kids);
}

export function loading(titleKey, iconName, reserve) {
  return h("section", { class: "rl-card rl-card--loading" + (reserve ? " rl-card--reserve-" + reserve : ""), "aria-busy": "true" },
    h("h2", { class: "rl-card__title" }, icon(iconName), t(titleKey)),
    skeleton("rl-skeleton--lg"), skeleton("rl-skeleton--md"), skeleton("rl-skeleton--sm"));
}

/* "Explain this": what it means, why you might care, how it compares. Text comes from fixed rules in the dictionaries.
 * `results` are the data results the figures came from (for the licence line and publisher link). */
export function explain3({ means, why, compare }, results = []) {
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
export function field(labelText, attrs, unit) {
  const id = "lv-in-" + (++fieldN);
  const input = h("input", { id, type: "text", inputmode: "decimal", autocomplete: "off", autocapitalize: "off", spellcheck: "false", maxlength: "12", ...attrs });
  return { input, el: h("div", { class: "rl-fieldrow" }, h("label", { class: "rl-label", for: id }, labelText),
    h("div", { class: "rl-field" }, input, unit ? h("span", { class: "rl-field__unit" }, unit) : null)) };
}

/* Share button + the message under it. If neither sharing nor copying works, the text is shown to copy by hand. */
export function shareBar(getPayload) {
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

/* A link to a screen (and its parameters), as a full address for sharing. */
export const linkTo = (route, params) => location.origin + location.pathname + buildHash(route, params);

/* ---------- hero cards and their pop-ups ----------
 * A screen shows one short hero card per topic: title, one prompt or key figure, and an "Open" button. The whole card is the
 * tap target. Opening shows the full card, unchanged (same figures, source lines, Explain this, share, unavailable states),
 * in the shared pop-up (sheet.js). SHEETS maps a key to:
 *   titleKey, icon, build(ctx, retry) -> the full card (its own heading is dropped when it opens in the pop-up),
 *   and either leadKey (a fixed prompt) or lead(ctx) -> { status, lead: [nodes] } for a live key figure.
 * Typed numbers survive closing and reopening, because a built card is kept while the screen is shown. */
export function makeHeroes(ctx, SHEETS, { idPrefix = "lv-hero-", failKey = "lv_gro_unavailable" } = {}) {
  const built = new Map();     // key -> the card's DOM, kept while this screen is shown
  const refreshers = new Map();
  const button = (key) => document.querySelector("#" + idPrefix + key + " .rl-lvhero__btn");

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
    if (!def) return null;
    const refresh = refreshers.get(key);
    const handle = openSheet({ id: key, title: () => t(def.titleKey), icon: def.icon, returnFocusTo: () => button(key),
      body: () => cardBody(key, () => { ctx.data.forget(); built.delete(key); handle.refresh(); if (refresh) refresh(); }) });
    return handle;
  }

  function hero(key) {
    const def = SHEETS[key], host = h("div", { class: "rl-slot" });
    const titleId = idPrefix + "t-" + key, btnId = idPrefix + "b-" + key;
    const frame = (status, lead) => h("section", { class: "rl-card rl-rise rl-lvhero" + (def.lead ? " rl-lvhero--data" : ""), id: idPrefix + key },
      h("div", { class: "rl-card__head" }, h("h2", { class: "rl-card__title", id: titleId }, icon(def.icon), t(def.titleKey)), status ? chip(status) : null),
      lead,
      h("button", { class: "rl-lvhero__btn", type: "button", "aria-haspopup": "dialog", "aria-labelledby": btnId + " " + titleId, onclick: () => openCard(key) },
        h("span", { id: btnId }, t("lv_open")), icon("chevron-right")));
    const run = () => {
      if (!def.lead) { host.replaceChildren(frame(null, h("p", { class: "rl-lvhero__lead" }, t(def.leadKey)))); return; }
      host.replaceChildren(h("section", { class: "rl-card rl-rise rl-lvhero rl-lvhero--data rl-lvhero--loading", "aria-busy": "true" },
        h("h2", { class: "rl-card__title" }, icon(def.icon), t(def.titleKey)), skeleton("rl-skeleton--lg"), skeleton("rl-skeleton--sm")));
      def.lead(ctx).then((b) => { if (ctx.alive()) host.replaceChildren(frame(b.status, b.lead)); })
        .catch((e) => { console.error(e); if (ctx.alive()) host.replaceChildren(frame(null, h("p", { class: "rl-lvhero__lead" }, chip("unavailable"), " ", t(failKey)))); });
    };
    refreshers.set(key, run);
    run();
    return host;
  }

  return { hero, openCard };
}
