/* Dates and numbers. All dates are shown in Malaysia time. Date-only values ("2026-12-03") are calendar dates, not
 * moments, so they are formatted in UTC to stop them sliding a day. */
export const TZ = "Asia/Kuala_Lumpur";
const loc = (lang) => (lang === "ms" ? "ms-MY" : "en-MY");

const DAY = 86400000;
export function parseDay(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ""));
  if (!m) return null;
  const t = Date.UTC(+m[1], +m[2] - 1, +m[3]);
  return Number.isFinite(t) ? t : null;
}
/* Today's calendar date in Malaysia as YYYY-MM-DD. */
export function todayMY(now = new Date()) {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  return p;   // en-CA gives YYYY-MM-DD
}
export function hourMY(now = new Date()) {
  return Number(new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", hourCycle: "h23" }).format(now));
}
/* Whole days from a to b (both YYYY-MM-DD). Negative if b is earlier. null if either is invalid. */
export function daysBetween(a, b) {
  const x = parseDay(a), y = parseDay(b);
  return x == null || y == null ? null : Math.round((y - x) / DAY);
}
export function fmtDate(iso, lang, opts = { day: "numeric", month: "short", year: "numeric" }) {
  const t = parseDay(iso);
  return t == null ? "" : new Intl.DateTimeFormat(loc(lang), { timeZone: "UTC", ...opts }).format(t);
}
export const fmtMonth = (iso, lang) => fmtDate(iso, lang, { month: "short", year: "numeric" });
export const fmtWeekdayDate = (iso, lang) => fmtDate(iso, lang, { weekday: "long", day: "numeric", month: "long" });
export const fmtDayMonth = (iso, lang) => fmtDate(iso, lang, { weekday: "short", day: "numeric", month: "short" });
export function fmtTime(date, lang) {
  return new Intl.DateTimeFormat(loc(lang), { timeZone: TZ, hour: "numeric", minute: "2-digit" }).format(date);
}
/* The live clock on Home: Malaysia time to the second. */
export function fmtClock(date, lang) {
  return new Intl.DateTimeFormat(loc(lang), { timeZone: TZ, hour: "numeric", minute: "2-digit", second: "2-digit" }).format(date);
}
export const fmtRM = (n) => (Number.isFinite(n) ? "RM " + n.toFixed(2) : "");
export const fmtNum = (n, digits = 1, lang = "en") =>
  Number.isFinite(n) ? new Intl.NumberFormat(loc(lang), { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(n) : "";

/* "Updated" stamp for a source line: a plain date, or date and time when the value has a time part.
 * Values without a zone are Malaysia local time (that is what the weather feed sends). */
export function fmtUpdated(v, lang) {
  if (!v) return "";
  if (String(v).length <= 10) return fmtDate(v, lang);
  const s = String(v);
  const d = new Date(/(Z|[+-]\d\d:?\d\d)$/.test(s) ? s : s + (s.length === 16 ? ":00" : "") + "+08:00");
  return Number.isNaN(d.getTime()) ? "" : fmtDate(todayMY(d), lang) + ", " + fmtTime(d, lang);
}
