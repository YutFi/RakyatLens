/* Two languages, keyed by id (not by the English sentence): en and ms (Bahasa Melayu).
 * A missing key shows as [key] so a gap is noticed in review instead of silently showing English.
 * tests/rl_i18n.test.mjs fails if the two files do not have exactly the same keys. */
import en from "./i18n/en.js";
import ms from "./i18n/ms.js";
import livingEn from "./i18n/living.en.js";
import livingMs from "./i18n/living.ms.js";
import enDiscover from "./i18n/discover.en.js";
import msDiscover from "./i18n/discover.ms.js";

// each screen keeps its text in its own files (Living: lv_ keys, Discover: its own)
export const DICTS = { en: { ...en, ...livingEn, ...enDiscover }, ms: { ...ms, ...livingMs, ...msDiscover } };
let current = "en";

export const getLang = () => current;
export function setLang(l) { current = l === "ms" ? "ms" : "en"; return current; }

export function t(key, params) {
  const s = DICTS[current][key];
  if (s === undefined) return "[" + key + "]";
  return params ? s.replace(/\{(\w+)\}/g, (m, k) => (params[k] !== undefined ? String(params[k]) : m)) : s;
}
export const has = (key) => DICTS[current][key] !== undefined;
