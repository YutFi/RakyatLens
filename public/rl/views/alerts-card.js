/* Settings > Alerts: whether alerts are on and how, turn them on or off, send a test, and run the setup guide again.
 * The text says honestly which of the modes is active (push with the app closed, or only while it is open) and why. */
import { t, getLang } from "../i18n.js";
import { h, icon } from "../ui.js";
import { stateById } from "../areas.js";

export function alertsCard(ctx) {
  const { store, alerts } = ctx;
  const body = h("div", {});   // a plain block: .rl-stack would turn it into a two-column grid on laptops
  let busy = false, note = "";

  async function run(fn) {
    if (busy) return;
    busy = true; paint();
    try { await fn(); } finally { busy = false; if (ctx.alive()) paint(); }
  }
  const area = () => store.getArea();
  const place = () => { const a = area(), s = a && stateById(a.state); return s ? s.name : t("al_place_none"); };

  function paint() {
    const sup = alerts.support, mode = alerts.mode(), perm = alerts.permission(), a = area();
    const kids = [h("p", { class: "rl-stat__source" }, t("su_card_hint"))];
    let status, buttons = [];
    const btn = (key, fn, iconName, id, secondary = true) => h("button", { class: "rl-btn rl-btn--small" + (secondary ? " rl-btn--secondary" : ""), type: "button", disabled: busy, "data-focus-id": id, onclick: fn }, icon(iconName), t(key));
    if (sup.needsInstall) status = t("su_card_ios");
    else if (!sup.notifications) status = t("su_card_unsupported");
    else if (perm === "denied") status = t("su_card_blocked");
    else if (mode === "push") status = t("su_card_push", { place: place() });
    else if (mode === "local") status = t("su_card_local", { place: place() });
    else status = t(a ? "su_card_off" : "su_card_need_state");
    if (sup.notifications && perm !== "denied") {
      if (mode === "off") {
        if (a) buttons.push(h("button", { class: "rl-btn rl-btn--small", type: "button", disabled: busy, "data-focus-id": "alerts-on",
          onclick: () => { const p = alerts.enable({ stateId: a.state, lang: getLang() }); run(async () => { const r = await p; if (r.status === "push" || r.status === "local") { alerts.welcome({ stateId: a.state, lang: getLang() }).catch(() => {}); note = ""; } else note = r.status === "denied" ? "su_card_blocked" : ""; }); } },
          icon("bell"), t("su_card_on")));
      } else {
        buttons.push(btn("su_test", () => run(async () => { const r = await alerts.test({ stateId: a ? a.state : null, lang: getLang() }); note = r.status === "sent" ? (r.via === "push" ? "su_test_sent_push" : "su_test_sent_local") : "su_test_failed"; }), "bell", "alerts-test"));
        buttons.push(btn("su_card_disable", () => run(async () => { await alerts.disable(); note = ""; }), "bell-off", "alerts-off"));
      }
    }
    buttons.push(btn("su_card_guide", () => { import("../setup-guide.js").then((m) => m.startSetup({ store, alerts, pwa: ctx.pwa, force: true, onFinish: () => ctx.alive() && paint() })); }, "circle-help", "alerts-guide"));
    kids.push(h("p", { class: "rl-alerts__status", role: "status", "data-alerts-mode": mode }, busy ? t("su_card_busy") : status),
      h("div", { class: "rl-alerts__actions" }, buttons),
      note ? h("p", { class: "rl-stat__source", role: "status" }, t(note)) : null);
    body.replaceChildren(...kids.filter(Boolean));   // replaceChildren(null) would print the word "null"
  }
  paint();
  return h("section", { class: "rl-card rl-rise rl-delay-2", id: "alerts-card" }, h("h2", { class: "rl-card__title" }, icon("bell"), t("su_card_title")), body);
}
