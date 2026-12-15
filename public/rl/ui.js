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

/* An interactive line chart: values up the left, dates along the bottom. Hovering (mouse), touching or dragging (phone),
 * or the arrow keys when it has focus, show the value and a short KPI for that point in a readout under the chart.
 * The latest point is shown first. The drawing is redone to the width it is given (ResizeObserver), so one unit is one
 * screen pixel and the labels stay the same size on a phone and a laptop. Plain SVG with attributes only (the CSP forbids
 * inline styles). Every chart on the site must work this way: see the project's chart rule. */
export function lineChart(points, { label, fmtY, fmtX, fmtDate, fmtV, kpi, value = "ron95" }) {
  if (!Array.isArray(points) || points.length < 2 || !points.every((p) => Number.isFinite(p[value]))) return null;
  const n = points.length;
  const vals = points.map((p) => p[value]);
  const lo0 = Math.min(...vals), hi0 = Math.max(...vals), pad = (hi0 - lo0) * 0.12 || 0.1;
  const lo = lo0 - pad, hi = hi0 + pad;
  const el = (name, attrs, text) => {
    const e = document.createElementNS(SVG, name);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
    if (text != null) e.textContent = text;
    return e;
  };
  const svg = el("svg", { class: "rl-chart", role: "img", "aria-label": label, tabindex: 0 });
  const readout = h("p", { class: "rl-chart__readout", "aria-live": "polite" });
  const wrap = h("div", { class: "rl-chartwrap" }, svg, readout);
  let geo = null, guide = null, hover = null, current = n - 1;

  const show = (i) => {
    if (!geo) return;
    current = Math.max(0, Math.min(n - 1, i));
    const p = points[current], cx = geo.x(current).toFixed(1);
    guide.setAttribute("x1", cx); guide.setAttribute("x2", cx);
    hover.setAttribute("cx", cx); hover.setAttribute("cy", geo.y(p[value]).toFixed(1));
    svg.classList.add("rl-chart--active");
    readout.textContent = [fmtDate ? fmtDate(p.date) : p.date, fmtV ? fmtV(p[value]) : String(p[value]), kpi ? kpi(current) : ""]
      .filter(Boolean).join(" · ");
  };
  const draw = () => {
    const W = Math.max(240, Math.round(wrap.clientWidth || 320));
    const H = Math.min(240, Math.max(170, Math.round(W * 0.5)));
    const L = 48, R = 12, T = 12, B = 30;
    const x = (i) => L + (i * (W - L - R)) / (n - 1);
    const y = (v) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
    geo = { W, x, y, L, R };
    svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    const parts = [];
    for (const v of [lo0, (lo0 + hi0) / 2, hi0]) {
      parts.push(el("line", { class: "rl-chart__grid", x1: L, x2: W - R, y1: y(v).toFixed(1), y2: y(v).toFixed(1) }));
      parts.push(el("text", { class: "rl-chart__tick", x: L - 6, y: (y(v) + 4).toFixed(1), "text-anchor": "end" }, fmtY(v)));
    }
    [[0, "start"], [Math.floor((n - 1) / 2), "middle"], [n - 1, "end"]].forEach(([i, anchor]) =>
      parts.push(el("text", { class: "rl-chart__tick", x: x(i).toFixed(1), y: H - 8, "text-anchor": anchor }, fmtX(points[i].date))));
    parts.push(el("polyline", { class: "rl-chart__line", points: points.map((p, i) => x(i).toFixed(1) + "," + y(p[value]).toFixed(1)).join(" ") }));
    guide = el("line", { class: "rl-chart__guide", x1: 0, x2: 0, y1: T, y2: H - B });
    hover = el("circle", { class: "rl-chart__hover", r: 5, cx: 0, cy: 0 });
    svg.replaceChildren(...parts, guide, hover);
    show(current);
  };
  const at = (e) => {
    const r = svg.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * geo.W;
    return Math.round(((px - geo.L) / (geo.W - geo.L - geo.R)) * (n - 1));
  };
  svg.addEventListener("pointermove", (e) => show(at(e)));   // mouse hover, and a finger dragging on a phone
  svg.addEventListener("pointerdown", (e) => show(at(e)));   // a tap on a phone
  svg.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse") show(n - 1); });   // back to the latest point
  svg.addEventListener("keydown", (e) => {
    const move = { ArrowLeft: -1, ArrowRight: 1, Home: -n, End: n }[e.key];
    if (move == null) return;
    e.preventDefault(); show(current + move);
  });
  if (typeof ResizeObserver !== "undefined") new ResizeObserver(() => draw()).observe(wrap);
  else draw();
  return wrap;
}

/* A disclosure that opens to any content. Used for the Home petrol card's dropdowns. */
export function disclosure(title, children) {
  return h("details", { class: "rl-more" },
    h("summary", { class: "rl-more__sum" }, h("span", {}, title), icon("chevron-down")),
    h("div", { class: "rl-more__body" }, children));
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

/* "See details" disclosure (same label as the Grocery, Calculations and Discover cards): plain-language text, then licence and a link to the publisher. */
export function explain(paragraphs, result, extra = null) {
  const m = result && result.meta;
  return h("details", { class: "rl-more" },
    h("summary", { class: "rl-more__sum" }, h("span", {}, t("lv_explain")), icon("chevron-down")),
    h("div", { class: "rl-more__body" },
      paragraphs.map((p) => h("p", {}, p)), extra,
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
/* The thin line between the Home cards on a phone (app.css hides it on a laptop, where the cards sit in rows). */
export function divider() {
  return h("hr", { class: "rl-divider rl-wide", "aria-hidden": "true" });
}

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
