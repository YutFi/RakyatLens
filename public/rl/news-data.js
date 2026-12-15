/* Latest News: pure helpers (no DOM), so the rules can be tested in Node (tests/rl_news.test.mjs).
 * The collector (tools/collect_latest.py) writes the category keys; the screen shows them in this order and
 * takes the words from i18n (nw_cat_*), so English and Bahasa Melayu both read naturally. */

export const CATEGORY_ORDER = ["disaster", "crime", "health", "economy", "politics", "transport", "nation"];

/* Groups the breaking items by category, in CATEGORY_ORDER. Items keep the collector's order (newest or best ranked first)
 * inside each group. An unknown category goes to "nation", so no story is ever dropped. Empty groups are left out. */
export function groupByCategory(items) {
  const groups = new Map(CATEGORY_ORDER.map((k) => [k, []]));
  for (const it of Array.isArray(items) ? items : []) {
    if (!it || typeof it.title !== "string") continue;
    const key = groups.has(it.category) ? it.category : "nation";
    groups.get(key).push(it);
  }
  return CATEGORY_ORDER.map((key) => ({ key, items: groups.get(key) })).filter((g) => g.items.length > 0);
}

/* Only web links are opened from the page, so a bad or hostile link from the feed is never used. */
export function safeHttpUrl(url) {
  try {
    const u = new URL(String(url || ""));
    return u.protocol === "https:" || u.protocol === "http:" ? u.href : null;
  } catch {
    return null;
  }
}

/* "5 minutes ago", "3 hours ago", "Yesterday" style age, in the given language. Returns "" for a bad time. */
export function relativeAge(iso, now = Date.now(), lang = "en") {
  const then = Date.parse(iso);
  if (!Number.isFinite(then)) return "";
  const mins = Math.max(0, Math.round((now - then) / 60000));
  const rtf = typeof Intl !== "undefined" && Intl.RelativeTimeFormat ? new Intl.RelativeTimeFormat(lang === "ms" ? "ms" : "en", { numeric: "auto" }) : null;
  if (!rtf) return mins < 60 ? mins + " min" : Math.round(mins / 60) + " h";
  if (mins < 60) return mins < 1 ? rtf.format(0, "minute") : rtf.format(-mins, "minute");
  const hrs = Math.round(mins / 60);
  return rtf.format(-hrs, "hour");
}

/* Checks the file the collector wrote. Returns a reason string when the page should show "not available". */
export function newsProblem(json, now = Date.now()) {
  if (!json || typeof json !== "object") return "bad_data";
  if (!Array.isArray(json.breaking)) return "bad_data";
  if (json.breaking.length === 0) return "no_data";
  const gen = Date.parse(json.generated);
  if (Number.isFinite(gen) && now - gen > 36 * 3600 * 1000) return "too_old";   // three runs a day: 36 h means the job has stopped
  return null;
}
