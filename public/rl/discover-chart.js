/* Charts for Discover. Chart.js is already vendored for the explorer; it is loaded only when a person opens a
 * "See the chart" section, so the screen itself stays light. Colours come from the design tokens (so light and dark
 * both work and follow a theme change), lines differ by dash pattern as well as colour, and animation is off when
 * the device asks for reduced motion. Every chart has a text summary and a table next to it in the screen module. */
const SRC = "/vendor/chart.umd.min.js";
const SRI = "sha384-NrKB+u6Ts6AtkIhwPixiKTzgSKNblyhlk0Sohlgar9UHUBzai/sgnNNWWd291xqt";
let loading = null;

export function loadChartJs() {
  if (globalThis.Chart) return Promise.resolve(globalThis.Chart);
  if (!loading) {
    loading = new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = SRC; s.integrity = SRI; s.crossOrigin = "anonymous"; s.async = true;
      s.onload = () => (globalThis.Chart ? resolve(globalThis.Chart) : reject(new Error("no Chart")));
      s.onerror = () => { loading = null; reject(new Error("chart script failed")); };
      document.head.append(s);
    });
  }
  return loading;
}

const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
export const reducedMotion = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/* The look of one chart in the current theme. */
function palette() {
  return { primary: css("--rl-primary") || "#1f4fe0", text: css("--rl-text-2") || "#444853", muted: css("--rl-text-3") || "#5c606b", grid: css("--rl-border") || "#e2dfd9" };
}
const DASHES = [[], [7, 4], [2, 3], [10, 3, 2, 3]];

/* spec: { type: "line"|"bar", labels: [], series: [{ label, data }], unit: "%", horizontal?: bool, digits: n }
 * Returns the Chart; `recolor(chart)` re-reads the theme. */
export function drawChart(Chart, canvas, spec, lang) {
  const c = palette();
  Chart.defaults.font.family = getComputedStyle(document.body).fontFamily;
  Chart.defaults.font.size = 13;
  const fmt = new Intl.NumberFormat(lang === "ms" ? "ms-MY" : "en-MY", { maximumFractionDigits: spec.digits == null ? 1 : spec.digits });
  const line = spec.type === "line";
  const datasets = spec.series.map((s, i) => ({
    label: s.label, data: s.data, spanGaps: false,
    borderColor: i % 2 === 0 ? c.primary : c.text,
    backgroundColor: i % 2 === 0 ? c.primary : c.text,
    borderWidth: line ? 2.5 : 0, borderDash: line ? DASHES[i % DASHES.length] : undefined,
    pointRadius: line ? 0 : undefined, pointHoverRadius: line ? 5 : undefined, tension: 0.25,
    borderRadius: line ? undefined : 6,
  }));
  return new Chart(canvas, {
    type: spec.type,
    data: { labels: spec.labels, datasets },
    options: {
      responsive: true, maintainAspectRatio: false,
      animation: reducedMotion() ? false : { duration: 350 },
      indexAxis: spec.horizontal ? "y" : "x",
      interaction: { mode: "nearest", axis: spec.horizontal ? "y" : "x", intersect: false },
      plugins: {
        legend: { display: spec.series.length > 1, labels: { color: c.text, usePointStyle: false, boxWidth: 28, boxHeight: 3 } },
        tooltip: { callbacks: { label: (it) => (it.dataset.label ? it.dataset.label + ": " : "") + fmt.format(spec.horizontal ? it.parsed.x : it.parsed.y) + (spec.unit || "") } },
      },
      scales: {
        x: { ticks: { color: c.muted, maxRotation: 0, autoSkip: true, maxTicksLimit: 6, ...(spec.horizontal ? { callback: (v) => fmt.format(v) + (spec.unit || "") } : {}) },
          grid: { color: spec.horizontal ? c.grid : "transparent" }, border: { color: c.grid } },
        y: { ticks: { color: c.muted, ...(spec.horizontal ? {} : { callback: (v) => fmt.format(v) + (spec.unit || "") }) },
          grid: { color: spec.horizontal ? "transparent" : c.grid }, border: { color: c.grid }, beginAtZero: spec.type === "bar" && !spec.horizontal },
      },
    },
  });
}

/* Re-colour an existing chart after a theme change. */
export function recolor(chart) {
  const c = palette();
  chart.data.datasets.forEach((d, i) => { d.borderColor = i % 2 === 0 ? c.primary : c.text; d.backgroundColor = i % 2 === 0 ? c.primary : c.text; });
  const o = chart.options;
  o.plugins.legend.labels.color = c.text;
  for (const k of ["x", "y"]) { o.scales[k].ticks.color = c.muted; o.scales[k].border.color = c.grid; }
  const horizontal = o.indexAxis === "y";
  o.scales.x.grid.color = horizontal ? c.grid : "transparent";
  o.scales.y.grid.color = horizontal ? "transparent" : c.grid;
  chart.update("none");
}
