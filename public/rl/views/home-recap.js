/* Home: "Since your last visit". Compares the petrol, inflation and unemployment figures with the ones this browser showed
 * last time, and says only what changed. Nothing is invented: when nothing changed, the card says so. */
import { t, getLang } from "../i18n.js";
import { h, icon, unavailableBox } from "../ui.js";
import { fmtDate, fmtMonth, fmtNum, todayMY } from "../format.js";
import { snapshotOf, mergeSnapshot, recapChanges, baselineFor, writeVisit } from "../recap.js";

const ok = (r) => (r && r.status !== "unavailable" ? r.value : null);

/* Loads the three figures and keeps them for next time. Resolves to the merged snapshot, or null when nothing was available. */
export async function rememberFigures(ctx, prev) {
  const [f, c, j] = await Promise.all([ctx.data.fuel(), ctx.data.cpi(), ctx.data.jobs()]);
  const cur = snapshotOf({ fuel: ok(f), cpi: ok(c), jobs: ok(j), seen: todayMY() });
  const merged = mergeSnapshot(prev, cur);
  if (merged && merged !== prev) writeVisit(ctx.store, merged);
  return { cur, merged, unavailable: !cur.fuel && !cur.cpi && !cur.jobs };
}

function changeLine(c, lang) {
  if (c.kind === "fuel") {
    const key = c.dir === "same" ? "rc_fuel_same" : c.dir === "up" ? "rc_fuel_up" : "rc_fuel_down";
    const params = { to: fmtNum(c.to, 2, lang), date: fmtDate(c.date, lang), amount: fmtNum(c.amount, 2, lang) };
    return { icon: "fuel", text: t(key, params) };
  }
  if (c.kind === "cpi") {
    const key = c.dir === "flat" ? "rc_cpi_flat" : c.dir === "up" ? "rc_cpi_up" : "rc_cpi_down";
    return { icon: c.dir === "down" ? "trending-down" : "trending-up", text: t(key, { month: fmtMonth(c.month, lang), pct: fmtNum(c.pct, 1, lang) }) };
  }
  return { icon: "users", text: t("rc_jobs", { month: fmtMonth(c.month, lang), rate: fmtNum(c.rate, 1, lang) }) };
}

/* The card. `prev` is the baseline captured when this browsing session began (see recap.js), never null here. */
export async function recapCard(ctx, prev, retry) {
  const lang = getLang();
  const { cur, unavailable } = await rememberFigures(ctx, prev);
  const head = h("h2", { class: "rl-card__title" }, icon("history"), t("rc_title"));
  if (unavailable) {
    return h("section", { class: "rl-card rl-rise rl-delay-1", id: "recap-card" }, head, unavailableBox("rc_unavailable", "network", retry));
  }
  const changes = recapChanges(prev, cur).map((c) => changeLine(c, lang));
  const since = h("p", { class: "rl-stat__source" }, t("rc_since", { date: fmtDate(prev.seen, lang) }), " ", t("rc_local"));
  return h("section", { class: "rl-card rl-rise rl-delay-1", id: "recap-card" }, head,
    changes.length
      ? h("ul", { class: "rl-brieflist" }, changes.map((c) => h("li", { class: "rl-brief" },
          h("span", { class: "rl-brief__icon" }, icon(c.icon)),
          h("div", { class: "rl-brief__body" }, h("p", { class: "rl-brief__text" }, c.text)))))
      : h("p", { class: "rl-stat__plain" }, t("rc_none")),
    since);
}
