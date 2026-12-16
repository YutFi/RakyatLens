/* Two languages, keyed by id (not by the English sentence): en and ms (Bahasa Melayu).
 * A missing key shows as [key] so a gap is noticed in review instead of silently showing English.
 * tests/rl_i18n.test.mjs fails if the two files do not have exactly the same keys. */
import en from "./i18n/en.js";
import ms from "./i18n/ms.js";
import livingEn from "./i18n/living.en.js";
import livingMs from "./i18n/living.ms.js";
import enDiscover from "./i18n/discover.en.js";
import msDiscover from "./i18n/discover.ms.js";
import enPages from "./i18n/pages.en.js";
import msPages from "./i18n/pages.ms.js";
import enAsk from "./i18n/ask.en.js";
import msAsk from "./i18n/ask.ms.js";
import enGlance from "./i18n/glance.en.js";
import msGlance from "./i18n/glance.ms.js";
import enMap from "./i18n/map.en.js";
import msMap from "./i18n/map.ms.js";
import enRecap from "./i18n/recap.en.js";
import msRecap from "./i18n/recap.ms.js";
import enLocate from "./i18n/locate.en.js";
import msLocate from "./i18n/locate.ms.js";
import enAlerts from "./i18n/alerts.en.js";
import msAlerts from "./i18n/alerts.ms.js";
import enSetup from "./i18n/setup.en.js";
import enNews from "./i18n/news.en.js";
import msNews from "./i18n/news.ms.js";
import msSetup from "./i18n/setup.ms.js";

// each screen keeps its text in its own files (Living: lv_ keys, Discover: dc_ keys, Ask and My Area: aq_ and ar_ keys, Home Today parts: gl_ keys, Home petrol sparkline and clock: rc_ and clock_ keys, alert notifications: al_ keys, setup guide and Alerts card: su_ keys)
export const DICTS = { en: { ...en, ...livingEn, ...enDiscover, ...enPages, ...enAsk, ...enGlance, ...enMap, ...enRecap, ...enLocate, ...enAlerts, ...enSetup, ...enNews }, ms: { ...ms, ...livingMs, ...msDiscover, ...msPages, ...msAsk, ...msGlance, ...msMap, ...msRecap, ...msLocate, ...msAlerts, ...msSetup, ...msNews } };
let current = "en";

export const getLang = () => current;
export function setLang(l) { current = l === "ms" ? "ms" : "en"; return current; }

export function t(key, params) {
  const s = DICTS[current][key];
  if (s === undefined) return "[" + key + "]";
  return params ? s.replace(/\{(\w+)\}/g, (m, k) => (params[k] !== undefined ? String(params[k]) : m)) : s;
}
export const has = (key) => DICTS[current][key] !== undefined;
