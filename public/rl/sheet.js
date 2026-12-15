/* Sheet: one accessible pop-up (a bottom sheet on a phone, a centred panel on a wide screen) used by Discover, Calculations and Grocery.
 *
 *   openSheet({ id, title, icon?, status?, body, returnFocusTo?, onClose? })  -> handle { id, el, setBody(node), refresh(), close() }
 *       title: text, or a function returning text (called again by refresh(), so it can follow a language change)
 *       icon: name of a sprite icon, shown beside the title
 *       status: a node (for example a status chip) shown under the title, or a function returning one
 *       body: a node, a Promise of a node, or a function returning either (called again by refresh())
 *       returnFocusTo: the control to give focus back to, or a function that finds it when the sheet closes
 *                      (default: whatever had focus when it opened)
 *   closeSheet({ immediate? })     closes the open sheet, if any
 *   refreshSheet()                 rebuilds the open sheet's title and body (after a language change)
 *   currentSheet()                 the id of the open sheet, or null
 * A change of route (the address hash) closes the sheet at once, without moving focus.
 *
 * What it guarantees (tested in tests/e2e/sheet.e2e.mjs and tests/rl_sheet.test.mjs):
 *  - It is a native <dialog> opened with showModal(), so the page behind it is inert for the keyboard and for screen readers,
 *    and it has role "dialog", aria-modal and a name from its visible title (aria-labelledby).
 *  - Focus moves to the title when it opens, Tab and Shift+Tab stay inside, Escape and the Close button close it, and focus
 *    goes back to the control that opened it (or to the page heading if that control is gone).
 *  - The page behind cannot scroll (class on <html>; the scrollbar gutter is kept so nothing shifts). The sheet's own content scrolls.
 *  - The Back button of a phone closes the sheet instead of leaving the screen: opening adds one history entry
 *    (same address, so no route change), closing removes it.
 *  - Reduced motion: no slide, no fade (the duration tokens become zero). Tapping the dim area closes it.
 *  - Nothing is built from strings: the body is a DOM node, so no text from data or the address bar becomes markup.
 * One sheet at a time: opening a second one replaces the first.
 *
 * `body` may be a node or a Promise of one. While a promise is pending the sheet shows skeleton lines and sets aria-busy.
 * A body that fails to build shows the plain "not available" text. */
import { h, icon, skeleton } from "./ui.js";
import { t } from "./i18n.js";

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';

let cur = null;      // the open sheet: { id, token, dialog, opener, onClose, pushed, closing }
let seq = 0;
let listening = false;

export const currentSheet = () => (cur ? cur.id : null);

/* Pure: where Tab should go next. `list` are the focusable things in order, `active` the one focused now (or the sheet itself).
 * Returns the item to focus, or null to let the browser move focus normally (a move that stays inside the sheet). */
export function trapTarget(list, active, shift) {
  if (!list.length) return null;
  const first = list[0], last = list[list.length - 1], i = list.indexOf(active);
  if (i === -1) return shift ? last : first;                  // focus is on the sheet itself or outside: pull it in
  if (shift && active === first) return last;
  if (!shift && active === last) return first;
  return null;
}

const reduced = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

function focusables(dialog) {
  return [...dialog.querySelectorAll(FOCUSABLE)].filter((el) => !el.closest("[hidden], [inert]") && el.getClientRects().length > 0);
}

function lockScroll(on) {
  const root = document.documentElement;
  // A page with a classic (always visible) scrollbar keeps its width by reserving the gutter; overlay scrollbars need nothing.
  if (on) root.classList.toggle("rl-scroll-lock--gutter", window.innerWidth > root.clientWidth);
  else root.classList.remove("rl-scroll-lock--gutter");
  root.classList.toggle("rl-scroll-lock", on);
}

function onPop() {
  // Back pressed while a sheet is open: our history entry is gone, so close without touching history again.
  if (cur && cur.pushed && !(history.state && history.state.rlSheet === cur.token)) teardown(cur, { fromHistory: true });
}

export function openSheet({ id, title, icon: iconName, status, body, returnFocusTo, opener, onClose } = {}) {
  if (cur) teardown(cur, { immediate: true, quiet: true });
  const token = ++seq;
  const titleId = "rl-sheet-title-" + token;
  const bodyEl = h("div", { class: "rl-sheet__body" });
  const closeBtn = h("button", { class: "rl-sheet__close", type: "button", "aria-label": t("sheet_close"), onclick: () => closeSheet() },
    icon("x"), h("span", { class: "rl-sheet__close-text" }, t("sheet_close")));
  const val = (x) => (typeof x === "function" ? x() : x);
  const titleText = h("span", {}, val(title));
  const titleEl = h("h2", { class: "rl-sheet__title", id: titleId, tabindex: "-1" }, iconName ? icon(iconName) : null, titleText);
  const statusHost = h("div", { class: "rl-sheet__status" });
  const panel = h("div", { class: "rl-sheet__panel" },
    h("div", { class: "rl-sheet__head" }, h("span", { class: "rl-sheet__grab", "aria-hidden": "true" }),
      h("div", { class: "rl-sheet__bar" }, h("div", { class: "rl-sheet__heading" }, titleEl, statusHost), closeBtn)),
    bodyEl);
  const dialog = h("dialog", { class: "rl-sheet", "aria-labelledby": titleId, "data-sheet": id || "" }, panel);
  const c = cur = { id: id || "", token, dialog, opener: returnFocusTo || opener || document.activeElement, onClose, pushed: false, closing: false };

  // Tapping the dim area (the dialog itself, outside the panel) closes it. Escape is handled here so the close can animate.
  dialog.addEventListener("click", (e) => { if (e.target === dialog) closeSheet(); });
  dialog.addEventListener("cancel", (e) => { e.preventDefault(); closeSheet(); });
  dialog.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closeSheet(); return; }
    if (e.key !== "Tab") return;
    const to = trapTarget(focusables(dialog), document.activeElement, e.shiftKey);
    if (to) { e.preventDefault(); to.focus(); }
  });

  document.body.append(dialog);
  lockScroll(true);
  if (typeof dialog.showModal === "function") dialog.showModal(); else dialog.setAttribute("open", "");
  titleEl.focus({ preventScroll: true });

  try { history.pushState({ rlSheet: token }, "", location.href); c.pushed = true; } catch { /* no history: Back just leaves the screen */ }
  if (!listening) {
    window.addEventListener("popstate", onPop);
    window.addEventListener("hashchange", () => { if (cur) teardown(cur, { immediate: true, quiet: true }); });   // another screen: close at once
    listening = true;
  }

  const handle = { id: c.id, el: dialog, close: () => closeSheet(), setBody, refresh };
  c.refresh = () => refresh();
  function setBody(node) {
    if (cur !== c) return;
    bodyEl.removeAttribute("aria-busy");
    bodyEl.replaceChildren(node);
  }
  function refresh() {
    if (cur !== c) return;
    titleText.textContent = val(title);
    closeBtn.setAttribute("aria-label", t("sheet_close"));
    closeBtn.querySelector(".rl-sheet__close-text").textContent = t("sheet_close");
    const st = val(status);
    statusHost.replaceChildren(...(st ? [st] : []));
    statusHost.hidden = !st;
    const b = val(body);
    if (b && typeof b.then === "function") {
      showBusy();
      b.then((node) => { if (node) setBody(node); }).catch(failed);
    } else if (b) setBody(b);
  }
  function failed(e) { console.error(e); setBody(h("p", { class: "rl-stat__source" }, t("err_generic"))); }
  function showBusy() { bodyEl.setAttribute("aria-busy", "true"); bodyEl.replaceChildren(skeleton("rl-skeleton--lg"), skeleton("rl-skeleton--md"), skeleton("rl-skeleton--sm")); }
  refresh();
  return handle;
}

/* Close the open sheet. If it added a history entry, going back removes it and the popstate handler finishes the job. */
export function refreshSheet() { if (cur && cur.refresh) cur.refresh(); }

export function closeSheet({ immediate = false } = {}) {
  const c = cur;
  if (!c || c.closing) return;
  if (c.pushed && history.state && history.state.rlSheet === c.token && !immediate) {
    c.closing = true;
    history.back();
    setTimeout(() => { if (cur === c) teardown(c, { fromHistory: true }); }, 400);   // safety: popstate normally gets there first
    return;
  }
  teardown(c, { immediate });
}

function teardown(c, { immediate = false, quiet = false, fromHistory = false } = {}) {
  if (cur !== c) return;
  cur = null;
  if (c.pushed && !fromHistory && history.state && history.state.rlSheet === c.token) {
    try { history.back(); } catch { /* ignore */ }
  }
  const finish = () => {
    lockScroll(false);
    if (c.dialog.open && typeof c.dialog.close === "function") c.dialog.close();
    c.dialog.remove();
    if (quiet) return;
    const op = typeof c.opener === "function" ? c.opener() : c.opener;
    const back = op && op.isConnected ? op : document.querySelector("#view h1");
    if (back && typeof back.focus === "function") back.focus({ preventScroll: true });
    if (typeof c.onClose === "function") c.onClose();
  };
  if (immediate || reduced()) { finish(); return; }
  c.dialog.classList.add("rl-sheet--closing");
  let done = false;
  const once = () => { if (done) return; done = true; finish(); };
  c.dialog.addEventListener("animationend", once, { once: true });
  setTimeout(once, 320);
}
