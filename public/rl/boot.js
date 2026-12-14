/* Runs before first paint (a small blocking script in <head>) so the saved theme, language and
 * "Simple look" choice are applied before anything is drawn: no flash of the wrong theme.
 * Same keys as store.js. External file because the CSP blocks inline scripts. */
(function () {
  "use strict";
  var root = document.documentElement;
  function get(k) { try { return localStorage.getItem("rl." + k); } catch (e) { return null; } }
  var lang = get("lang");
  if (lang !== "en" && lang !== "ms") lang = (navigator.language || "en").slice(0, 2).toLowerCase() === "ms" ? "ms" : "en";
  root.lang = lang;
  var theme = get("theme");
  if (theme === "light" || theme === "dark") root.setAttribute("data-theme", theme);
  if (get("glass") === "off") root.setAttribute("data-glass", "off");
  /* Splash (splash.css): a cold start only. Going back or forward to another page is not a start, and a change of
   * screen inside the app (the address hash) never runs this file again, so no splash then either. */
  var entry = typeof performance !== "undefined" && performance.getEntriesByType ? performance.getEntriesByType("navigation")[0] : null;
  if (!entry || entry.type !== "back_forward") {
    root.setAttribute("data-splash", "on");
    if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) root.setAttribute("data-motion", "reduce");
  }
})();

