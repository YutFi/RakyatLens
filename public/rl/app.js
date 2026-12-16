/* RakyatLens app shell: preferences, hash router, tab bar, offline banner, service worker.
 * Plain ES modules, no framework, no build step. Views are mount(ctx) functions that return a DOM element;
 * to replace a placeholder screen, change its entry in ROUTE_VIEWS below. */
import { createStore } from "./store.js";
import { createData } from "./data.js";
import { setLang, t } from "./i18n.js";
import { parseHash, buildHash, ROUTES } from "./router.js";
import { createPwa } from "./pwa.js";
import { initNav } from "./nav.js";
import { maybeAskForLocation } from "./locate-prompt.js";
import { createAlerts } from "./push.js";
import { startCountUp } from "./countup.js";
import { startReveal } from "./reveal.js";

const store = createStore();
const data = createData({ store });
const pwa = createPwa();
const alerts = createAlerts({ store });   // notification permission, the push subscription, and the test alert (push.js)
const root = document.documentElement;
const view = document.getElementById("view");

/* Route -> module. Discover, Grocery and Calculations each have their own screen module. */
const ROUTE_VIEWS = {
  home: () => import("./views/home.js").then((m) => m.mount),
  discover: () => import("./views/discover.js").then((m) => m.mount),   // six categories of figures (Discover)
  news: () => import("./views/news.js").then((m) => m.mount),           // latest headlines by topic (News)
  grocery: () => import("./views/grocery.js").then(async (m) => { await m.ready; return m.mount; }),
  calculations: () => import("./views/calculations.js").then(async (m) => { await m.ready; return m.mount; }),
  settings: () => import("./views/settings.js").then((m) => m.mount),
};

let renderToken = 0;     // a newer render makes older async work stop touching the page
let lastName = "";       // the screen shown before this one, to choose which side a new screen slides in from
let renderedRoute = "";  // the route (name and parameters) on screen, so a change that only edits the address in place does not rebuild the screen

/* ---------- Preferences -> the page ---------- */
function applyPrefs() {
  const lang = setLang(store.getLang());
  root.lang = lang === "ms" ? "ms" : "en";
  const theme = store.getTheme();
  if (theme === "auto") root.removeAttribute("data-theme"); else root.setAttribute("data-theme", theme);
  if (store.getGlass()) root.removeAttribute("data-glass"); else root.setAttribute("data-glass", "off");
  // Browser bar colour follows a forced theme; in "auto" each <meta> keeps the colour of its own media query.
  const bar = { light: "#f6f5f2", dark: "#0e0f14" };
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute("content", bar[theme] || m.dataset.color));
  translateStatic();
  document.querySelectorAll("[data-lang]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.lang === lang)));
}

/* Text that lives in index.html (header, tab bar, banner): [data-i18n] sets text, [data-i18n-label] sets aria-label. */
function translateStatic() {
  document.querySelectorAll("[data-i18n]").forEach((el) => { el.textContent = t(el.dataset.i18n); });
  document.querySelectorAll("[data-i18n-label]").forEach((el) => { el.setAttribute("aria-label", t(el.dataset.i18nLabel)); });
}

/* ---------- Rendering ---------- */
function currentRoute() { return parseHash(location.hash); }

async function render({ keepScroll = false, announce = true } = {}) {
  const token = ++renderToken;
  const { name, params } = currentRoute();
  renderedRoute = JSON.stringify({ name, params });
  const active = document.activeElement;
  const refocus = active && active.dataset ? active.dataset.focusId : null;

  document.querySelectorAll(".rl-tabbar__item").forEach((a) => {
    if (a.dataset.route === name) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
  });
  document.body.dataset.route = name;
  document.title = t("title_" + name) + " | RakyatLens";

  let mount;
  try { mount = await ROUTE_VIEWS[name](); } catch (e) { mount = null; console.error("view failed to load:", name, e); }
  if (token !== renderToken) return;
  const ctx = {
    store, data, pwa, alerts, params,
    alive: () => token === renderToken,
    navigate: (hash) => { location.hash = hash; },
    afterClear: () => { applyPrefs(); render({ keepScroll: true, announce: false }); },
  };
  let el;
  try { el = mount ? mount(ctx) : null; } catch (e) { el = null; console.error(e); }
  const dir = !keepScroll && lastName && lastName !== name ? (ROUTES.indexOf(name) > ROUTES.indexOf(lastName) ? "fwd" : "back") : "none";
  lastName = name;
  view.dataset.dir = dir;
  view.replaceChildren(el || errorView());
  if (!keepScroll) window.scrollTo(0, 0);
  if (refocus) { const again = view.querySelector('[data-focus-id="' + refocus + '"]'); if (again) { again.focus({ preventScroll: true }); return; } }
  if (announce) { const h1 = view.querySelector("h1"); if (h1) h1.focus({ preventScroll: true }); }
}

function errorView() {
  const wrap = document.createElement("div");
  wrap.className = "rl-view";
  const h1 = document.createElement("h1"); h1.tabIndex = -1; h1.textContent = t("err_generic");
  const a = document.createElement("a"); a.href = buildHash("home"); a.className = "rl-btn"; a.textContent = t("back_home");
  wrap.append(h1, a);
  return wrap;
}

/* ---------- Offline banner ---------- */
function syncOnline() {
  const banner = document.getElementById("rl-offline");
  if (banner) banner.hidden = navigator.onLine !== false;
}

/* ---------- Update prompt ---------- */
/* A new version waits in the background; the banner lets the person choose when to switch (see pwa.js). */
function syncUpdate() {
  const banner = document.getElementById("rl-update");
  if (banner) banner.hidden = !pwa.state().updateReady;
}
pwa.on(syncUpdate);
document.getElementById("rl-update-go").addEventListener("click", () => { pwa.applyUpdate(); });
document.getElementById("rl-update-later").addEventListener("click", () => pwa.dismissUpdate());

/* ---------- Boot ---------- */
store.on("lang", () => { applyPrefs(); render({ keepScroll: true, announce: false }); });
store.on("theme", () => applyPrefs());
store.on("glass", () => applyPrefs());
store.on("area", () => { /* Home reads the area when it is mounted; Settings updates its own fields */ });

document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-lang]");
  if (b) store.setLang(b.dataset.lang);
});
/* A pop-up that keeps the person's choice in the address (Discover) edits the address in place. Closing it with Back then returns to the
 * address this screen was built from, so there is nothing to rebuild: skipping the render keeps the scroll position. */
window.addEventListener("hashchange", () => { if (JSON.stringify(currentRoute()) !== renderedRoute) render(); });
window.addEventListener("online", syncOnline);
window.addEventListener("offline", () => { syncOnline(); });

applyPrefs();
syncOnline();
if (!/^#\/(home|discover|news|grocery|calculations|settings)(\?|\/|$)/.test(location.hash)) history.replaceState(null, "", buildHash("home"));
render({ announce: false });

startReveal(view);   // cards below the screen rise in as they scroll into view (reveal.js)
startCountUp(document.body);   // big figures count up once when their card appears (countup.js)
initNav();   // laptop: the floating Menu button and the header that hides while reading (nav.js); phones are unchanged
pwa.start();   // registers the service worker (offline shell + update prompt); the app works without it
/* The setup guide (setup-guide.js) runs once, right after the splash screen: location, then (on iPhone) adding the app to the Home
 * Screen, then notifications. Someone who has already been through it, and still has no state saved, gets the older once-per-visit
 * location pop-up instead (locate-prompt.js). Each of them keeps only the state id; the position itself is never stored or sent. */
const rebuild = () => render({ keepScroll: true, announce: false });
function resyncAlerts() { const a = store.getArea(); alerts.sync({ stateId: a ? a.state : null, lang: store.getLang() }).catch(() => {}); }
store.on("area", resyncAlerts);   // a new state or language is told to the server, so alerts follow the person
store.on("lang", resyncAlerts);
import("./setup-guide.js").then(async (m) => {
  await m.afterSplash();
  const handle = m.startSetup({ store, alerts, pwa, onSaved: rebuild, onFinish: resyncAlerts });
  if (!handle) maybeAskForLocation({ store, onSaved: rebuild, loadCentres: () => data.districtCentres() });
}).catch(() => { setTimeout(() => maybeAskForLocation({ store, onSaved: rebuild, loadCentres: () => data.districtCentres() }), 1500); });
/* Alerts: keep the server's record in step, and (with notifications allowed but no push) watch the feeds while the app is open. */
resyncAlerts();
if (alerts.support.notifications) import("./alerts-local.js").then((m) => m.startLocalAlerts({ store, data, alerts })).catch(() => {});
/* A tap on an alert notification: the service worker tells an open window where to go (public/sw.js notificationclick). */
if (navigator.serviceWorker) navigator.serviceWorker.addEventListener("message", (e) => {
  const u = e.data && e.data.type === "rl-open" && typeof e.data.url === "string" ? e.data.url : null;
  if (u && u.startsWith("/")) { const i = u.indexOf("#"); location.hash = i >= 0 ? u.slice(i) : "#/home"; }
});
