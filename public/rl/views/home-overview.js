/* Home: "Malaysia today". One insight, picked by a fixed rule from figures the app already reads for Home:
 *   1. an official weather warning in force (MetMalaysia), for the saved state or for Malaysia;
 *   2. the everyday item with the biggest move of 5% or more in the last full month (PriceCatcher);
 *   3. the change in RON95 petrol this week (market price).
 * When none applies, the card says so, but only when the sources it needs could be read. A source that could not be read is
 * never turned into "all clear". The source line under the insight gives its date and update time. Text in glance.en.js and
 * glance.ms.js (keys start with gl_ov_). No new request: every figure comes from the memoised data layer. */
import { t, getLang } from "../i18n.js";
import { h, icon, sourceLine } from "../ui.js";
import { fmtMonth, fmtNum } from "../format.js";
import { stateById } from "../areas.js";
import { validArea } from "../area-priority.js";
import { groceryMovers } from "../glance.js";

const ok = (r) => !!r && r.status !== "unavailable";
const monthOf = (m, lang) => fmtMonth(m + "-01", lang);

/* Resolves to the card element. Rejects only if the whole card cannot be built; callers catch it and show nothing. */
export async function overviewCard(ctx) {
  const lang = getLang(), area = validArea(ctx.store.getArea()), st = area && stateById(area.state);
  const [w, g, f] = await Promise.all([ctx.data.warnings(st ? st.id : null), ctx.data.groceries(), ctx.data.fuel()]);
  const place = st ? st.name : t("gl_ov_place_national");
  const wOk = ok(w), gOk = ok(g), fOk = ok(f);

  // The one insight and the figure it came from. The first rule that applies wins.
  let text = null, source = null;
  if (wOk && w.value.items.length) {
    text = t("gl_ov_warn", { place });
    source = w;
  }
  const movers = gOk ? groceryMovers(g.value) : null;
  const biggest = movers ? [...movers.risers, ...movers.fallers].sort((a, b) => Math.abs(b.pct) - Math.abs(a.pct))[0] : null;
  if (!text && biggest) {
    const from = monthOf(movers.fromMonth, lang), to = monthOf(movers.toMonth, lang);
    text = t(biggest.pct > 0 ? "gl_ov_gro_up" : "gl_ov_gro_down", {
      item: biggest.name, pct: fmtNum(Math.abs(biggest.pct), 1, lang), from: fmtNum(biggest.from, 2, lang), to: fmtNum(biggest.to, 2, lang), mfrom: from, mto: to,
    });
    source = g;
  }
  if (!text && fOk && f.value.change != null) {
    const amount = fmtNum(Math.abs(f.value.change), 2, lang), to = fmtNum(f.value.ron95, 2, lang);
    const key = f.value.change > 0 ? "gl_ov_fuel_up" : f.value.change < 0 ? "gl_ov_fuel_down" : "gl_ov_fuel_same";
    text = t(key, { amount, to });
    source = f;
  }
  if (!text) {
    // Nothing to report. Say so only when the warnings and the grocery movers were both read.
    text = wOk && gOk ? t("gl_ov_calm") : t("gl_ov_unknown");
    source = wOk ? w : gOk ? g : f;
  }

  return h("section", { class: "rl-card rl-wide rl-rise rl-overview", id: "overview" },
    h("h2", { class: "rl-card__title" }, icon("landmark"), t("gl_ov_title")),
    h("p", { class: "rl-brief__text rl-overview__lead" }, text),
    source && source.meta ? sourceLine(source, {}) : null);
}
