/* The location pop-up: asked once per visit, and only when no state is saved yet.
 *
 * Flow: a friendly sheet explains why, and says the location stays on the device. Only after the person taps
 * "Allow location" does the browser's own permission prompt appear (via locate.js). Then:
 *   found     -> the state is saved (store.setArea) and the screen is rebuilt so the state cards appear
 *   denied, outside Malaysia, unavailable -> a plain message, and the state picker in Settings is still there
 *   "Not now" or closing the sheet -> nothing is saved; the pop-up does not come back during this visit
 * If the browser already blocks location for this site, the pop-up is not shown at all.
 * The visit flag lives in sessionStorage (one tab session), with an in-memory fallback if storage is blocked. */
import { openSheet, closeSheet, currentSheet } from "./sheet.js";
import { h, icon } from "./ui.js";
import { t } from "./i18n.js";
import { stateById } from "./areas.js";
import { buildHash } from "./router.js";
import { locateOnce, permissionState } from "./locate.js";

const KEY = "rl.locate.asked";
let askedHere = false;

function askedThisVisit() {
  if (askedHere) return true;
  try { return globalThis.sessionStorage.getItem(KEY) === "1"; } catch { return false; }
}
/* Shared with the setup guide (setup-guide.js): one of the two asks for the location per visit, never both. */
export const visitAsked = () => askedThisVisit();
export const markVisitAsked = () => markAsked();
export const ensureLocateCss = () => addCss();

function markAsked() {
  askedHere = true;
  try { globalThis.sessionStorage.setItem(KEY, "1"); } catch { /* blocked storage: the in-memory flag still holds */ }
}

let cssAdded = false;
function addCss() {
  if (cssAdded) return;
  cssAdded = true;
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = "/rl/locate.css";
  document.head.append(link);
}

/* Entry point, called once after the app has started. `onSaved` rebuilds the current screen after a state is found. */
export async function maybeAskForLocation({ store, onSaved } = {}) {
  if (!store || store.getArea() || askedThisVisit()) return null;
  if (!globalThis.navigator || !navigator.geolocation) return null;
  if (currentSheet()) return null;                         // another pop-up is open: do not stack one
  if ((await permissionState()) === "denied") return null; // blocked in the browser: do not pester; Settings still works
  addCss();
  markAsked();
  return showPrompt({ store, onSaved });
}

function showPrompt({ store, onSaved }) {
  let handle = null;
  const later = () => closeSheet();

  const askScreen = () => h("div", { class: "rl-loc" },
    h("div", { class: "rl-loc__hero", "aria-hidden": "true" }, h("span", { class: "rl-loc__orb" }, icon("map-pin"))),
    h("p", { class: "rl-loc__lead" }, t("loc_lead")),
    h("p", { class: "rl-loc__text" }, t("loc_why")),
    h("p", { class: "rl-loc__privacy" }, icon("lock"), h("span", {}, t("loc_privacy"))),
    h("div", { class: "rl-loc__actions" },
      h("button", { class: "rl-btn", type: "button", onclick: allow }, icon("map-pin"), t("loc_allow")),
      h("button", { class: "rl-btn rl-btn--secondary", type: "button", onclick: later }, t("loc_later"))));

  const busyScreen = () => h("div", { class: "rl-loc", "aria-busy": "true" },
    h("p", { class: "rl-loc__lead", role: "status" }, t("loc_finding")));

  const doneScreen = (state) => h("div", { class: "rl-loc" },
    h("div", { class: "rl-loc__hero", "aria-hidden": "true" }, h("span", { class: "rl-loc__orb rl-loc__orb--ok" }, icon("check"))),
    h("p", { class: "rl-loc__lead", role: "status" }, t("loc_found_lead", { state: state.name })),
    h("p", { class: "rl-loc__text" }, t("loc_found_text")),
    h("div", { class: "rl-loc__actions" },
      h("button", { class: "rl-btn", type: "button", onclick: later }, t("loc_done"))));

  const failScreen = (status) => {
    const canRetry = status === "timeout" || status === "unavailable" || status === "unsupported";
    const text = status === "denied" ? "loc_denied" : status === "outside" ? "loc_outside" : "loc_unavailable";
    return h("div", { class: "rl-loc" },
      h("p", { class: "rl-loc__lead", role: "status" }, t(text)),
      h("div", { class: "rl-loc__actions" },
        canRetry ? h("button", { class: "rl-btn", type: "button", onclick: allow }, icon("refresh-cw"), t("loc_try_again")) : null,
        h("a", { class: canRetry ? "rl-btn rl-btn--secondary" : "rl-btn", href: buildHash("settings") }, icon("map-pin"), t("loc_settings"))));
  };

  async function allow() {
    handle.setBody(busyScreen());
    const r = await locateOnce(navigator.geolocation);
    if (r.status === "ok") {
      const state = stateById(r.state);
      store.setArea({ state: r.state, district: null });   // the only thing kept: the state id
      handle.setBody(doneScreen(state));
      if (onSaved) onSaved();
      return;
    }
    handle.setBody(failScreen(r.status));
  }

  handle = openSheet({
    id: "locate",
    title: () => t("loc_title"),
    icon: "map-pin",
    body: askScreen(),
    returnFocusTo: () => document.querySelector("[data-focus-id='state']") || document.getElementById("view"),
  });
  return handle;
}
