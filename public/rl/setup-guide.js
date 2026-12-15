/* The setup guide: a short walk-through shown once, right after the splash screen.
 *
 *   0. About      "About RakyatLens": what the app is for, in a few plain lines, then Get started (or skip the setup).
 *                 It is not counted in "Step n of N": it is the welcome, the steps follow. Laid out like the start of Aturan:
 *                 mark and tagline, one headline, one paragraph, numbered points, one primary button.
 *   1. Location   asks to allow the device location (once, on this device) to find the state; or the person picks the state.
 *   2. Add app    Android, in a browser tab: offers "Add to Home Screen" (the browser's own install prompt when it has one, else the
 *                 two taps to do it by hand). Skippable: nothing else depends on it.
 *      Install   iPhone and iPad only, and only in a Safari tab: alerts need the app on the Home Screen (iOS 16.4 or later),
 *                 so it shows the three taps. The Home Screen app is a separate copy of the app, so it runs this guide again.
 *   3. Alerts     asks to allow notifications (from a tap, which iOS and Android both require), registers the device, and
 *                 shows a result that is honest about what will happen: alerts with the app closed, or only while it is open.
 *
 * Steps that do not apply are left out: a saved state skips step 1, a browser that cannot notify skips step 3.
 * Everything is also in Settings, so closing the guide loses nothing. Closing it (Skip, Escape, Back) is remembered, so it never nags.
 * The location itself is never kept or sent: only the state id is saved (locate.js), exactly as before.
 *
 * Built on sheet.js (focus trap, Escape, Back button, inert page behind) and styled by locate.css. */
import { openSheet, closeSheet, currentSheet } from "./sheet.js";
import { h, icon } from "./ui.js";
import { t, getLang } from "./i18n.js";
import { STATES, stateById } from "./areas.js";
import { locateOnce, permissionState } from "./locate.js";
import { visitAsked, markVisitAsked, ensureLocateCss } from "./locate-prompt.js";

export const SETUP_KEY = "setup";   // rl.setup = "done" once the guide has been finished or closed

/* Resolves when the splash screen is gone (or at once when there is none): the guide never competes with the intro. */
export function afterSplash(doc = globalThis.document, { fallbackMs = 3200 } = {}) {
  return new Promise((resolve) => {
    const root = doc.documentElement, splash = doc.querySelector(".rl-splash");
    let finished = false;
    const finish = () => { if (!finished) { finished = true; setTimeout(resolve, 250); } };
    if (!splash || root.getAttribute("data-splash") !== "on") { setTimeout(resolve, 600); return; }
    splash.addEventListener("animationend", (e) => { if (e.target === splash && /^rl-splash-(exit|gone)$/.test(e.animationName)) finish(); });
    setTimeout(finish, fallbackMs);   // safety: the intro is 2.2 s; never wait longer than this
  });
}

/* Which steps apply on this device. Pure, so it can be tested. */
export function stepsFor({ support, hasState }) {
  if (support.needsInstall) return ["install", ...(hasState ? [] : ["location"])];
  const steps = [];
  if (support.os === "android" && !support.standalone) steps.push("addapp");   // a phone browser tab: offer the Home Screen first
  if (!hasState) steps.push("location");
  if (support.notifications) steps.push("alerts");
  return steps;
}

export function shouldRun(store, { visitFlag = visitAsked(), force = false } = {}) {
  if (currentSheet()) return false;
  return force || (store.get(SETUP_KEY) !== "done" && !visitFlag);
}

/* Entry point, called once after the splash. Returns the sheet handle, or null when there is nothing to show.
 *   { store, alerts, pwa?, onSaved?, onFinish?, force? }   force: run again from Settings even though it has run before. */
export function startSetup({ store, alerts, pwa, onSaved, onFinish, force = false } = {}) {
  if (!store || !alerts || !shouldRun(store, { force })) return null;
  const sup = alerts.support;
  const steps = stepsFor({ support: sup, hasState: !!store.getArea() });
  if (!steps.length) { store.set(SETUP_KEY, "done"); return null; }
  markVisitAsked();            // the older "find your state" pop-up must not also open this visit
  ensureLocateCss();

  let step = 0, view = "about", note = null, result = null, handle = null;
  const stateId = () => { const a = store.getArea(); return a ? a.state : null; };
  const place = () => { const s = stateById(stateId()); return s ? s.name : t("al_place_none"); };
  const refresh = () => { handle.refresh(); const lead = handle.el.querySelector("[data-lead]"); if (lead) lead.focus({ preventScroll: true }); };
  const go = (v) => { view = v; refresh(); };
  /* Leave the welcome for the first real step. A location that the browser already blocks cannot be asked again: go straight to choosing a state. */
  const begin = () => {
    step = 0; note = null; go(steps[0]);
    if (steps[0] === "location") permissionState().then((s) => { if (s === "denied" && view === "location") { note = "loc_denied"; go("location-failed"); } });
  };
  const next = () => {
    step += 1;
    if (step >= steps.length) { closeSheet(); return; }
    note = null; go(steps[step]);
  };

  /* --- small parts --- */
  const orb = (name, ok = false) => h("div", { class: "rl-loc__hero", "aria-hidden": "true" }, h("span", { class: "rl-loc__orb" + (ok ? " rl-loc__orb--ok" : "") }, icon(name)));
  const lead = (key, params) => h("p", { class: "rl-loc__lead", role: "status", tabindex: "-1", "data-lead": "" }, t(key, params));
  const text = (key, params) => h("p", { class: "rl-loc__text" }, t(key, params));
  const privacy = (key) => h("p", { class: "rl-loc__privacy" }, icon("lock"), h("span", {}, t(key)));
  const btn = (key, onclick, { secondary = false, iconName = null, id } = {}) =>
    h("button", { class: "rl-btn" + (secondary ? " rl-btn--secondary" : ""), type: "button", onclick, "data-focus-id": id }, iconName ? icon(iconName) : null, t(key));
  const progress = () => (steps.length > 1 ? h("div", { class: "rl-loc__prog" },
    h("div", { class: "rl-loc__dots", "aria-hidden": "true" }, steps.map((_, i) => h("span", { class: "rl-loc__dot" + (i <= step ? " rl-loc__dot--on" : "") }))),
    h("p", { class: "rl-loc__step" }, t("su_step", { n: step + 1, total: steps.length }))) : null);
  const screen = (...kids) => h("div", { class: "rl-loc", "data-setup-view": view }, progress(), ...kids);

  /* A state list for people who would rather choose than allow location, and for a denied or failed location. */
  function picker(onSaved2) {
    const sel = h("select", { class: "rl-select", id: "setup-state", "aria-label": t("su_pick_label") },
      h("option", { value: "" }, t("state_none")), STATES.map((s) => h("option", { value: s.id, selected: stateId() === s.id }, s.name)));
    const save = h("button", { class: "rl-btn rl-btn--secondary", type: "button", disabled: !sel.value, onclick: () => {
      store.setArea({ state: sel.value, district: null });
      if (onSaved) onSaved();
      onSaved2();
    } }, icon("check"), t("su_pick_save"));
    sel.addEventListener("change", () => { save.disabled = !sel.value; });
    return h("div", { class: "rl-loc__pick" }, h("label", { class: "rl-loc__label", for: "setup-state" }, t("su_pick_label")), sel, save);
  }

  /* --- screens --- */
  async function allowLocation() {
    view = "locating"; refresh();
    const r = await locateOnce(navigator.geolocation);
    if (r.status === "ok") {
      store.setArea({ state: r.state, district: null });   // the only thing kept: the state id
      if (onSaved) onSaved();
      note = null; go("located");
      return;
    }
    note = r.status === "denied" ? "loc_denied" : r.status === "outside" ? "loc_outside" : "loc_unavailable";
    go("location-failed");
  }

  const point = (title, body) => h("li", {}, h("span", { class: "rl-loc__num", "aria-hidden": "true" }), h("div", {}, h("strong", {}, t(title)), h("span", {}, t(body))));
  const views = {
    about: () => h("div", { class: "rl-loc", "data-setup-view": "about" },
      h("div", { class: "rl-loc__hero" }, h("img", { class: "rl-loc__logo", src: "/brand/icon-192.png", width: 76, height: 76, alt: "", "aria-hidden": "true" })),
      h("p", { class: "rl-loc__lead", role: "status", tabindex: "-1", "data-lead": "" }, t("su_ab_lead")),
      h("p", { class: "rl-loc__tag" }, t("tagline")),
      text("su_ab_text"),
      h("ol", { class: "rl-loc__points" },
        point("su_ab_1_t", "su_ab_1"), point("su_ab_2_t", "su_ab_2"), point("su_ab_3_t", "su_ab_3")),
      h("p", { class: "rl-loc__privacy" }, icon("shield-check"), h("span", {}, t("su_ab_free"))),
      h("div", { class: "rl-loc__actions" },
        btn("su_ab_start", begin, { id: "setup-begin" }),
        btn("su_ab_skip", () => closeSheet(), { secondary: true }))),
    location: () => screen(orb("map-pin"), lead("loc_lead"), text("loc_why"), privacy("su_loc_privacy"),
      h("div", { class: "rl-loc__actions" },
        btn("loc_allow", allowLocation, { iconName: "map-pin", id: "setup-allow-location" }),
        btn("su_pick_instead", () => go("pick"), { secondary: true }),
        btn("su_skip", next, { secondary: true }))),
    locating: () => h("div", { class: "rl-loc", "aria-busy": "true", "data-setup-view": view }, progress(), lead("loc_finding")),
    located: () => screen(orb("check", true), lead("loc_found_lead", { state: place() }), text("loc_found_text"),
      h("div", { class: "rl-loc__actions" }, btn(step + 1 >= steps.length ? "loc_done" : "su_next", next, { id: "setup-next" }))),
    pick: () => screen(orb("map-pin"), lead("su_pick_lead"), picker(() => go("located")),
      h("div", { class: "rl-loc__actions" }, btn("su_skip", next, { secondary: true }))),
    "location-failed": () => screen(lead(note || "loc_unavailable"), picker(() => go("located")),
      h("div", { class: "rl-loc__actions" }, btn("loc_try_again", allowLocation, { iconName: "refresh-cw" }), btn("su_skip", next, { secondary: true }))),

    addapp: () => {
      const can = !!(pwa && pwa.state().canInstall);
      return screen(orb("square-plus"), lead("su_add_lead"), text("su_add_text"),
        can ? null : h("ol", { class: "rl-loc__steps" },
          h("li", {}, icon("square-plus"), h("span", {}, t("su_add_1"))),
          h("li", {}, icon("check"), h("span", {}, t("su_add_2")))),
        note ? h("p", { class: "rl-loc__text", role: "status" }, t(note)) : null,
        h("div", { class: "rl-loc__actions" },
          can ? btn("su_add_btn", addApp, { iconName: "square-plus", id: "setup-add-app" }) : null,
          btn(can ? "su_add_later" : "su_add_done_btn", next, { secondary: can, id: "setup-add-next" })));
    },
    added: () => screen(orb("check", true), lead("su_added_lead"), text("su_added_text"),
      h("div", { class: "rl-loc__actions" }, btn(step + 1 >= steps.length ? "loc_done" : "su_next", next, { id: "setup-next" }))),
    install: () => screen(orb("square-plus"), lead("su_ios_lead"), text("su_ios_text"),
      h("ol", { class: "rl-loc__steps" },
        h("li", {}, icon("share"), h("span", {}, t("su_ios_1"))),
        h("li", {}, icon("square-plus"), h("span", {}, t("su_ios_2"))),
        h("li", {}, icon("bell"), h("span", {}, t("su_ios_3")))),
      h("p", { class: "rl-loc__privacy" }, icon("info"), h("span", {}, t("su_ios_note"))),
      h("div", { class: "rl-loc__actions" },
        btn("su_ios_done", () => closeSheet(), { id: "setup-ios-done" }),
        btn("su_ios_continue", next, { secondary: true }))),

    alerts: () => {
      const ready = !!stateId();
      return screen(orb("bell"), lead("su_al_lead"), text("su_al_text", { place: place() }),
        alerts.support.push ? privacy("su_al_privacy") : privacy("su_al_privacy_local"),
        ready ? null : h("div", { class: "rl-loc__need" }, h("p", { class: "rl-loc__text" }, t("su_al_need_state")), picker(() => go("alerts"))),
        h("div", { class: "rl-loc__actions" },
          h("button", { class: "rl-btn", type: "button", disabled: !ready, "data-focus-id": "setup-enable", onclick: turnOn }, icon("bell"), t("su_al_on")),
          btn("su_al_later", () => closeSheet(), { secondary: true })));
    },
    enabling: () => h("div", { class: "rl-loc", "aria-busy": "true", "data-setup-view": view }, progress(), lead("su_al_busy")),
    result: () => {
      const r = result || {};
      const pushOn = r.status === "push";
      const why = r.why ? t("su_local_" + r.why) : null;
      return screen(orb("bell-ring", true), lead(pushOn ? "su_ok_push_lead" : "su_ok_local_lead"),
        text(pushOn ? "su_ok_push_text" : "su_ok_local_text", { place: place() }), why ? h("p", { class: "rl-loc__privacy" }, icon("info"), h("span", {}, why)) : null,
        note ? h("p", { class: "rl-loc__text", role: "status" }, t(note)) : null,
        h("div", { class: "rl-loc__actions" },
          btn("loc_done", () => closeSheet(), { id: "setup-done" }),
          btn("su_test", sendTest, { secondary: true, iconName: "bell", id: "setup-test" })));
    },
    blocked: () => {
      const os = sup.os === "ios" ? "su_blocked_ios" : sup.os === "android" ? "su_blocked_android" : "su_blocked_other";
      return screen(orb("bell-off"), lead("su_blocked_lead"), text(os),
        h("div", { class: "rl-loc__actions" }, btn("loc_done", () => closeSheet(), { id: "setup-done" }), btn("loc_try_again", turnOn, { secondary: true, iconName: "refresh-cw" })));
    },
    dismissed: () => screen(orb("bell-off"), lead("su_dismissed_lead"), text("su_dismissed_text"),
      h("div", { class: "rl-loc__actions" }, btn("su_al_on", turnOn, { iconName: "bell" }), btn("loc_done", () => closeSheet(), { secondary: true }))),
    unsupported: () => screen(orb("bell-off"), lead("su_al_unsupported"),
      h("div", { class: "rl-loc__actions" }, btn("loc_done", () => closeSheet()))),
  };

  /* The tap on "Add to Home Screen": the browser shows its own install prompt (it must come from a tap). */
  async function addApp() {
    const r = pwa ? await pwa.install() : "unavailable";
    if (r === "accepted") { note = null; go("added"); return; }
    note = r === "dismissed" ? "su_add_dismissed" : "su_add_unavailable";
    go("addapp");
  }

  /* The tap. alerts.enable() runs its first lines (the permission request) before this function returns, which is what
   * iOS and Android need; only then does the screen change. */
  function turnOn() {
    const p = alerts.enable({ stateId: stateId(), lang: getLang() });
    view = "enabling"; refresh();
    p.then(async (r) => {
      result = r;
      if (r.status === "push" || r.status === "local") { alerts.welcome({ stateId: stateId(), lang: getLang() }).catch(() => {}); go("result"); }
      else if (r.status === "denied") go("blocked");
      else if (r.status === "dismissed") go("dismissed");
      else go("unsupported");
    }).catch(() => go("unsupported"));
  }

  async function sendTest() {
    const r = await alerts.test({ stateId: stateId(), lang: getLang() });
    note = r.status === "sent" ? (r.via === "push" ? "su_test_sent_push" : "su_test_sent_local") : "su_test_failed";
    go("result");
  }

  /* Remember that the guide has run once it closes, however it was closed. */
  handle = openSheet({
    id: "setup", title: () => t(view === "about" ? "su_ab_title" : "su_title"), icon: "bell", body: () => views[view](),
    returnFocusTo: () => document.getElementById("view"),
    onClose: () => { store.set(SETUP_KEY, "done"); if (onFinish) onFinish(); },
  });
  // The browser can offer its install prompt a moment after the page opens: show it as soon as it does.
  if (steps.includes("addapp") && pwa) pwa.on(() => { if (view === "addapp" && handle && handle.el && handle.el.isConnected) refresh(); });
  // Warm up while the first screen is read: the server key and the service worker, so the tap on "Turn on alerts" has nothing slow in it.
  if (steps.includes("alerts")) alerts.prepare();
  return handle;
}
