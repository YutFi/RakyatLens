/* My Area: which cards come first when a state (and maybe a district) is saved. Pure, so tests can check it.
 *
 * Each screen has one fixed first card, then the cards that use the saved area, then the rest in their usual order.
 * With no area saved, the usual order is kept (Home also moves the weather card down, because without a state it is only
 * an invitation to choose one). Cards are never hidden: the order is the only thing that changes. */
import { stateById } from "./areas.js";

export const AREA_PLAN = {
  // anchor: stays first. use: cards that read the saved area. late: cards that only invite a choice when no area is saved.
  home: { anchor: ["fuel"], use: ["area", "weather"], late: ["weather"] },
  living: { anchor: ["fuel"], use: ["area", "inflation", "income"], late: [] },
  grocery: { anchor: ["basket"], use: ["places"], late: [] },
  calculations: { anchor: ["population"], use: ["states", "districts"], late: [] },
};

/* The saved area if it names a real state, else null. A district is kept only when the state is known. */
export function validArea(area) {
  const st = area && stateById(area.state);
  return st ? { state: st.id, district: typeof area.district === "string" && area.district ? area.district : null } : null;
}

/* ids: the screen's cards in their usual order. Returns the same ids, reordered. Unknown ids keep their place among the rest. */
export function orderCards(screen, ids, area) {
  const plan = AREA_PLAN[screen];
  if (!plan) return ids.slice();
  const has = !!validArea(area);
  const anchor = ids.filter((i) => plan.anchor.includes(i));
  const rest = ids.filter((i) => !plan.anchor.includes(i));
  if (has) {
    const use = rest.filter((i) => plan.use.includes(i)).sort((a, b) => plan.use.indexOf(a) - plan.use.indexOf(b));
    return [...anchor, ...use, ...rest.filter((i) => !plan.use.includes(i))];
  }
  const late = rest.filter((i) => plan.late.includes(i));
  return [...anchor, ...rest.filter((i) => !plan.late.includes(i)), ...late];
}

/* "Selangor", or "Selangor, Petaling" when a district is saved. */
export function placeLabel(area) {
  const a = validArea(area), st = a && stateById(a.state);
  return st ? st.name + (a.district ? ", " + a.district : "") : "";
}

/* Does the saved district exist in the district list we have for the state? (Federal territories have none.)
 * list: the names from districtsFor(); null when the list could not be loaded, which proves nothing either way. */
export function districtSupported(area, list) {
  const a = validArea(area);
  if (!a || !a.district || !Array.isArray(list)) return null;
  return list.includes(a.district);
}
