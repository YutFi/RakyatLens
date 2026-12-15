/* Latest News: headlines from Malaysian outlets in the last 24 hours, grouped by topic (the collector writes news.json).
 * Each headline opens the pop-up sheet with a short summary and the link to the full story. Fact checks from Sebenarnya.my
 * sit at the bottom. Only the feed's own summary is shown; the full article stays on the outlet's site. Thin dividers separate
 * the topics and the rows, as on the rest of the app. */
import { t, getLang } from "../i18n.js";
import { h, icon, unavailableBox, skeleton, divider } from "../ui.js";
import { openSheet } from "../sheet.js";
import { groupByCategory, safeHttpUrl, relativeAge, newsProblem } from "../news-data.js";

const CATEGORY_ICON = { disaster: "cloud-rain", crime: "shield-check", health: "info", economy: "wallet", politics: "landmark", transport: "bus", nation: "map-pin" };

async function load() {
  try {
    const res = await fetch("/news.json", { headers: { accept: "application/json" } });
    if (!res.ok) return { ok: false, reason: res.status === 503 ? "no_data_yet" : "http_" + res.status };
    return { ok: true, json: await res.json() };
  } catch {
    return { ok: false, reason: "network" };
  }
}

function fmtTime(iso, lang) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString(lang === "ms" ? "ms-MY" : "en-MY", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

function sheetBody(item, lang) {
  const href = safeHttpUrl(item.url);
  return h("div", { class: "rl-news__sheet" },
    h("h3", { class: "rl-news__sub" }, t("nw_summary")),
    h("p", null, item.snippet ? item.snippet : t("nw_no_summary")),
    h("dl", { class: "rl-news__facts" },
      h("dt", null, t("nw_source")), h("dd", null, item.source),
      h("dt", null, t("nw_published")), h("dd", null, fmtTime(item.published, lang))),
    href ? h("p", null, h("a", { class: "rl-btn rl-btn--secondary", href, target: "_blank", rel: "noopener noreferrer" },
      icon("external-link"), " ", t("nw_open", { source: item.source }))) : null,
    h("p", { class: "rl-stat__source" }, t("nw_note")));
}

function row(item, lang) {
  const btn = h("button", { class: "rl-news__item", type: "button" },
    h("span", { class: "rl-news__meta" }, item.source + " · " + relativeAge(item.published, Date.now(), lang)),
    h("span", { class: "rl-news__title" }, item.title));
  btn.addEventListener("click", () => openSheet({
    id: "news-" + item.url, title: item.title, icon: "newspaper", opener: btn,
    body: () => sheetBody(item, getLang()),
  }));
  return btn;
}

function render(res) {
  const lang = getLang();
  if (!res.ok) return [unavailableBox("nw_title_unavailable", res.reason, null)];
  const json = res.json;
  const problem = newsProblem(json);
  if (problem) return [unavailableBox("nw_title_unavailable", problem, null)];

  const out = [];
  const down = Object.values(json.sources || {}).filter((s) => s && s.ok === false).map((s) => s.name);
  out.push(h("p", { class: "rl-stat__source" }, t("nw_updated", { when: relativeAge(json.generated, Date.now(), lang) })));
  if (down.length) out.push(h("p", { class: "rl-stat__source" }, t("nw_sources_down", { names: down.join(", ") })));

  groupByCategory(json.breaking).forEach((g, i) => {
    if (i > 0) out.push(divider());
    const kids = [];
    g.items.forEach((it, j) => {
      if (j > 0) kids.push(divider());
      kids.push(row(it, lang));
    });
    out.push(h("section", { class: "rl-news__group", "aria-labelledby": "news-cat-" + g.key },
      h("h2", { class: "rl-news__cat", id: "news-cat-" + g.key },
        h("span", { class: "rl-news__chip", "aria-hidden": "true" }, icon(CATEGORY_ICON[g.key] || "map-pin")),
        h("span", { class: "rl-news__cat-name" }, t("nw_cat_" + g.key)),
        h("span", { class: "rl-news__count" }, g.items.length === 1 ? t("nw_count_one") : t("nw_count", { n: g.items.length }))),
      kids));
  });

  const checks = (json.factChecks || []).filter((f) => safeHttpUrl(f.url));
  if (checks.length) {
    out.push(divider());
    out.push(h("section", { class: "rl-news__group", "aria-labelledby": "news-fc" },
      h("h2", { class: "rl-news__cat", id: "news-fc" },
        h("span", { class: "rl-news__chip", "aria-hidden": "true" }, icon("file-text")),
        h("span", { class: "rl-news__cat-name" }, t("nw_fact_checks")),
        h("span", { class: "rl-news__count" }, checks.length === 1 ? t("nw_count_one") : t("nw_count", { n: checks.length }))),
      h("p", { class: "rl-stat__source" }, t("nw_fact_checks_hint")),
      checks.map((f, i) => [i > 0 ? divider() : null,
        h("a", { class: "rl-news__item", href: safeHttpUrl(f.url), target: "_blank", rel: "noopener noreferrer" },
          h("span", { class: "rl-news__meta" }, f.source + " · " + relativeAge(f.published, Date.now(), lang)),
          h("span", { class: "rl-news__title" }, f.title))])));
  }
  return out;
}

export function mount() {
  const body = h("div", { class: "rl-news__body", "aria-live": "polite" }, skeleton("rl-news__sk"));
  load().then((res) => { body.replaceChildren(...render(res).flat().filter(Boolean)); });
  return h("div", { class: "rl-view rl-view-enter rl-news" },
    h("h1", { tabindex: "-1" }, t("nw_title")),
    h("p", { class: "rl-greet__sub" }, t("nw_intro")),
    body);
}
