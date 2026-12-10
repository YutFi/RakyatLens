/* Small DOM helpers. Elements are built with createElement and textContent, never innerHTML, so no text from a data
 * file or from the address bar can ever become markup. */
import { t, getLang } from "./i18n.js";
import { fmtDate, fmtTime, fmtUpdated } from "./format.js";
import { SOURCES } from "./meta.js";

const SVG = "http://www.w3.org/2000/svg";

/* h("div", { class: "x", onclick: fn, "aria-label": "..." }, child, "text", [more]) */
export function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === "class") el.className = v;
    else el.setAttribute(k, v === true ? "" : String(v));
  }
  append(el, kids);
  return el;
}
export function append(el, kids) {
  for (const k of kids.flat(Infinity)) {
    if (k == null || k === false) continue;
    el.append(k instanceof Node ? k : document.createTextNode(String(k)));
  }
  return el;
}

export function icon(name, cls = "") {
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("class", "rl-icon" + (cls ? " " + cls : ""));
  svg.setAttribute("aria-hidden", "true");
  const use = document.createElementNS(SVG, "use");
  use.setAttribute("href", "/rl/icons.svg#" + name);
  svg.append(use);
  return svg;
}

/* A small line of values, oldest first, for the petrol history on Home. Returns the SVG points, or null with fewer than two
 * real numbers (nothing is drawn rather than a guessed line). */
export function sparkPoints(values, w = 240, hgt = 56, pad = 6) {
  const v = Array.isArray(values) ? values : [];
  if (v.length < 2 || !v.every((x) => Number.isFinite(x))) return null;
  const min = Math.min(...v), max = Math.max(...v), span = max - min || 1;
  return v.map((x, i) => [pad + (i * (w - 2 * pad)) / (v.length - 1), hgt - pad - ((x - min) / span) * (hgt - 2 * pad)]);
}
export function sparkline(values, label) {
  const pts = sparkPoints(values);
  if (!pts) return null;
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("class", "rl-spark");
  svg.setAttribute("viewBox", "0 0 240 56");
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", label);
  const line = document.createElementNS(SVG, "polyline");
  line.setAttribute("class", "rl-spark__line");
  line.setAttribute("pathLength", "1");   // lets the CSS draw-in use unit dashes
  line.setAttribute("points", pts.map(([x, y]) => x.toFixed(1) + "," + y.toFixed(1)).join(" "));
  const [lx, ly] = pts[pts.length - 1];
  const dot = document.createElementNS(SVG, "circle");
  dot.setAttribute("class", "rl-spark__dot");
  dot.setAttribute("cx", lx.toFixed(1)); dot.setAttribute("cy", ly.toFixed(1)); dot.setAttribute("r", "3.5");
  svg.append(line, dot);
  return svg;
}

const CHIP = {
  live: ["radio", "status_live"],
  latest: ["check", "status_latest"],
  historical: ["history", "status_historical"],
  estimate: ["calculator", "status_estimate"],
  warning: ["triangle-alert", "status_warning"],
  unavailable: ["circle-dashed", "status_unavailable"],
};
/* Icon + word + a different edge per state (see components.css), so colour is never the only signal. */
export function chip(status, label) {
  const [ic, key] = CHIP[status] || CHIP.unavailable;
  return h("span", { class: "rl-chip rl-chip--" + (CHIP[status] ? status : "unavailable") }, icon(ic), label || t(key));
}

/* Licence text for display: licence names (CC BY 4.0) are the same in both languages; the sentences are translated. */
const LICENCE_KEYS = {
  "see DATA_SOURCES.md": "lic_see_docs", "see publisher terms": "lic_publisher_terms",
  "CC BY 4.0, free for non-commercial use": "lic_ccby_noncommercial",
};
export const licenceText = (licence) => (LICENCE_KEYS[licence] ? t(LICENCE_KEYS[licence]) : licence);

/* Publisher name for display: a proper name, or a translated phrase where there is no single publisher. */
export function sourceName(id) {
  const s = SOURCES[id];
  return s.sourceKey ? t(s.sourceKey) : s.source;
}

/* The one-line provenance under every figure: source, period, coverage, last updated.
 *   period: a string already formatted by the caller (e.g. "Effective 3 Dec 2026"); coverage: a plain string. */
export function sourceLine(result, { period, coverage }) {
  const m = result.meta, lang = getLang();
  const parts = [t("src_label", { source: sourceName(result.id) }), period, coverage];
  if (m.saved && m.savedAt) parts.push(t("saved_from", { when: fmtDate(m.savedAt.slice(0, 10), lang) + ", " + fmtTime(new Date(m.savedAt), lang) }));
  else if (m.updated) parts.push(t("updated_on", { when: fmtUpdated(m.updated, lang) }));
  return h("p", { class: "rl-stat__source" }, parts.filter(Boolean).join(" · "));
}

/* "What does this mean?" disclosure: plain-language text, then licence and a link to the publisher. */
export function explain(paragraphs, result) {
  const m = result && result.meta;
  return h("details", { class: "rl-more" },
    h("summary", { class: "rl-more__sum" }, h("span", {}, t("what_mean")), icon("chevron-down")),
    h("div", { class: "rl-more__body" },
      paragraphs.map((p) => h("p", {}, p)),
      m ? h("p", { class: "rl-stat__source" }, t("licence_line", { licence: licenceText(m.licence) }), " ",
        h("a", { href: m.url, rel: "noopener noreferrer", target: "_blank" }, t("publisher_link"))) : null));
}

/* The honest empty state. `retry` adds a "Try again" button. Never shows a number. */
export function unavailableBox(titleKey, reason, retry) {
  const why = t("why_" + (["network", "no_data_yet", "kv_error", "too_old", "no_data", "bad_data", "no_area"].includes(reason) ? reason : "other"));
  return h("div", { class: "rl-empty", role: "status" },
    h("p", { class: "rl-empty__title" }, chip("unavailable"), " ", t(titleKey)),
    h("p", { class: "rl-stat__source" }, why),
    retry && ["network", "no_data_yet", "kv_error", "bad_data"].includes(reason) ? h("button", { class: "rl-btn rl-btn--secondary rl-btn--small", type: "button", onclick: retry }, icon("refresh-cw"), t("try_again")) : null);
}

export const skeleton = (cls = "") => h("span", { class: "rl-skeleton " + cls, "aria-hidden": "true" });

export function card(titleKey, iconName, ...kids) {
  return h("section", { class: "rl-card" },
    h("h2", { class: "rl-card__title" }, icon(iconName), t(titleKey)), kids);
}

/* Keeps a grid of cards free of gaps. Cards marked rl-wide already span the whole row (app.css) and are not counted.
 * When the number of the others leaves one card alone at the end of a row, that card takes the full row; with three
 * columns and two left over, the second-last one spans two. `columns()` says how many columns the grid has right now.
 * Returns place(), which must be called again after the cards in the grid are replaced. It also runs whenever the
 * grid's width changes, so a resize across a breakpoint re-packs it. */
export function packRows(grid, columns) {
  const place = () => {
    const n = Math.max(1, columns());
    const kids = [...grid.children];
    for (const el of kids) el.classList.remove("rl-fill-all", "rl-fill-2");
    const cells = kids.filter((el) => !el.classList.contains("rl-wide"));
    const rest = cells.length % n;
    if (rest === 1) cells[cells.length - 1].classList.add("rl-fill-all");
    else if (rest === 2 && n === 3) cells[cells.length - 2].classList.add("rl-fill-2");
  };
  place();
  if (typeof ResizeObserver === "function") new ResizeObserver(place).observe(grid);
  return place;
}
