/* Chart and "Explain this" helpers shared by the Discover screen (views/discover.js): interactive charts (hover on a laptop, tap
 * on a phone, for the exact value), the plain explanation box, and the theme follow-up for charts. The cards themselves are
 * built in views/discover.js. */
import { t, getLang } from "../i18n.js";
import { h, licenceText } from "../ui.js";
import { fmtMonth, fmtNum } from "../format.js";
import { loadChartJs, drawChart, recolor } from "../discover-chart.js";

let liveCharts = [];      // Chart objects on this screen; destroyed when the screen is built again

export const destroyCharts = () => { liveCharts.forEach((c) => { try { c.destroy(); } catch { /* already gone */ } }); liveCharts = []; };
export function dropChart(node) {
  const canvas = node && node.querySelector ? node.querySelector("canvas") : null;
  if (!canvas || !canvas.__chart) return;
  try { canvas.__chart.destroy(); } catch { /* already gone */ }
  liveCharts = liveCharts.filter((c) => c !== canvas.__chart);
  canvas.__chart = null;
}

/* ---------------------------------------------------------------- words and numbers for the reader's language */

/* A head count in thousands as a number and a unit ("34.1" + "million"). */
export function peopleParts(thousands, lang) {
  if (thousands >= 1000) return { num: fmtNum(thousands / 1000, thousands >= 10000 ? 1 : 2, lang), unit: t("dc_million") };
  return { num: fmtNum(Math.round(thousands * 1000), 0, lang), unit: "" };
}
export function people(thousands, lang) {
  const p = peopleParts(thousands, lang);
  return p.unit ? p.num + " " + p.unit : p.num;
}
export const formatter = (lang) => ({ n: (x, d = 1) => fmtNum(x, d, lang), month: (iso) => fmtMonth(iso, lang), people: (k) => people(k, lang) });
export const signed = (x, lang) => (Math.abs(x) < 0.05 ? "0.0" : (x > 0 ? "+" : "−") + fmtNum(Math.abs(x), 1, lang)) + "%";
export const say = (item) => t(item.key, item.params);

/* ---------------------------------------------------------------- charts: visible on the card, exact value on hover or tap */

function dataTable(caption, heads, rows) {
  return h("table", { class: "rl-table" },
    h("caption", {}, caption),
    h("thead", {}, h("tr", {}, heads.map((x) => h("th", { scope: "col" }, x)))),
    h("tbody", {}, rows.map((r) => h("tr", {}, r.map((c, i) => (i === 0 ? h("th", { scope: "row" }, c) : h("td", {}, c)))))));
}

/* c = { alt, spec: () => chartSpec, caption, heads, rows, tall? }. The chart draws once it is on the page. Its tooltip shows the
 * series name, the exact value and the unit for the point under the pointer (or the finger on a phone). If Chart.js cannot
 * load, the numbers are shown in a table instead. */
export function liveChart(ctx, c) {
  const lang = getLang();
  const canvas = h("canvas", { role: "img", "aria-label": c.alt });
  const frame = h("div", { class: "rl-dc__chart" + (c.tall ? " rl-dc__chart--tall" : "") }, canvas);
  const note = h("p", { class: "rl-stat__source", role: "status" });
  const tableWrap = h("div", { class: "rl-sr-only" }, h("p", {}, t("dc_chart_table")), dataTable(c.caption, c.heads, c.rows));
  const wrap = h("div", { class: "rl-fchart" }, frame, h("p", { class: "rl-stat__source" }, t("dc_chart_hint")), note, tableWrap);
  const draw = async (tries) => {
    if (!ctx.alive()) return;
    if (!canvas.isConnected) { if (tries < 60) setTimeout(() => draw(tries + 1), 50); return; }
    try {
      const Chart = await loadChartJs();
      if (!ctx.alive() || !canvas.isConnected) return;
      const chart = drawChart(Chart, canvas, c.spec(), lang);
      canvas.__chart = chart;
      liveCharts.push(chart);
    } catch {
      frame.hidden = true;
      note.textContent = t("dc_chart_fail");
      tableWrap.classList.remove("rl-sr-only");
    }
  };
  setTimeout(() => draw(0), 0);
  return wrap;
}

/* "Explain this" in plain words, from the fixed rules in discover.js. */
export function explainBlock(ex, r) {
  const m = r && r.meta;
  return h("div", { class: "rl-dc__explain" },
    h("h3", {}, t("dc_means")), h("p", {}, say(ex.means)),
    h("h3", {}, t("dc_why")), h("p", {}, say(ex.why)),
    ex.compare.length ? [h("h3", {}, t("dc_compare")), h("ul", { class: "rl-bullets" }, ex.compare.map((c) => h("li", {}, say(c))))] : null,
    m ? h("p", { class: "rl-stat__source" }, t("licence_line", { licence: licenceText(m.licence) }), " ",
      h("a", { href: m.url, rel: "noopener noreferrer", target: "_blank" }, t("publisher_link"))) : null);
}

/* The Discover screen (views/discover.js) uses the same charts and sources. This keeps the charts on its page in step with the theme. */
export function followTheme(ctx) {
  const retheme = () => {
    if (!ctx.alive()) { observer.disconnect(); mq.removeEventListener("change", retheme); destroyCharts(); return; }
    liveCharts.forEach((c) => { try { recolor(c); } catch { /* chart gone */ } });
  };
  const observer = new MutationObserver(retheme);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  const mq = matchMedia("(prefers-color-scheme: dark)");
  mq.addEventListener("change", retheme);
}
