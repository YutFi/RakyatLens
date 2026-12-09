/* Placeholder for screens that another thread builds later (Living, Discover).
 * It keeps the route, the tab and the question the person typed, and says plainly that the screen is not ready.
 * To build a screen: replace its entry in app.js ROUTE_VIEWS with the real module (same mount(ctx) shape). */
import { t } from "../i18n.js";
import { h, icon } from "../ui.js";
import { buildHash } from "../router.js";

const COPY = {
  living: { icon: "shopping-basket", title: "tab_living", body: "soon_living" },
  discover: { icon: "compass", title: "tab_discover", body: "soon_discover" },
};

export function mountSoon(name) {
  return (ctx) => {
    const c = COPY[name];
    const q = ctx.params.q, calc = ctx.params.calc;
    return h("div", { class: "rl-view rl-view-enter" },
      h("h1", { tabindex: "-1" }, t(c.title)),
      h("section", { class: "rl-card rl-soon" },
        h("p", { class: "rl-soon__icon" }, icon(c.icon, "rl-icon--xl")),
        h("p", { class: "rl-chipline" }, h("span", { class: "rl-tag" }, t("soon"))),
        h("p", {}, t(c.body)),
        q ? h("p", { class: "rl-stat__source" }, t("soon_asked", { q })) : null,
        calc ? h("p", { class: "rl-stat__source" }, t("soon_calc_" + (calc === "pay" ? "pay" : "fuel"))) : null,
        h("div", { class: "rl-links" },
          h("a", { class: "rl-btn", href: buildHash("home") }, icon("house"), t("back_home")),
          name === "discover" ? h("a", { class: "rl-btn rl-btn--secondary", href: "/explorer" }, icon("compass"), t("about_explorer")) : null)));
  };
}
