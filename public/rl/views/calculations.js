/* Calculations: the price calculators (petrol cost, and pay against prices) as hero cards that open in the pop-up, then
 * "Malaysia in numbers" (the former Discover cards, calc-facts.js). Links: #/calculations?calc=fuel or pay open a calculator
 * straight away. The old #/discover and #/living?calc= links land here too (router.js). */
import { t } from "../i18n.js";
import { h, packRows } from "../ui.js";
import { currentSheet, closeSheet } from "../sheet.js";
import { makeHeroes } from "./kit.js";
import { CALC_SHEETS, CALC_SHEET } from "./calc-cards.js";
import { factsSection } from "./calc-facts.js";
export { ready } from "./kit.js";

export function mount(ctx) {
  if (currentSheet()) closeSheet({ immediate: true });
  const heroes = makeHeroes(ctx, CALC_SHEETS, { idPrefix: "lv-hero-", failKey: "lv_gro_unavailable" });
  const stack = h("div", { class: "rl-stack" }, ["fuelcalc", "pay"].map((k) => heroes.hero(k)));
  packRows(stack, () => (matchMedia("(min-width: 64rem)").matches ? 2 : 1));
  const sheetKey = CALC_SHEET[ctx.params.calc];
  if (sheetKey) Promise.resolve().then(() => { if (ctx.alive()) heroes.openCard(sheetKey); });
  return h("div", { class: "rl-view rl-view-enter" },
    h("h1", { tabindex: "-1" }, t("tab_calculations")),
    h("p", { class: "rl-greet__sub" }, t("calc_intro")),
    ctx.params.q ? h("p", { class: "rl-stat__source" }, t("lv_asked", { q: ctx.params.q })) : null,
    stack,
    factsSection(ctx),
    h("p", { class: "rl-stat__source rl-foot" }, t("foot_independent")));
}
