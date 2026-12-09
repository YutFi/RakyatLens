/* Pure functions that turn collector JSON into the few numbers the screens show, and decide how fresh they are.
 * No network, no DOM, no clock of their own (today is always passed in), so they are easy to test. */
import { SOURCES } from "./meta.js";
import { daysBetween } from "./format.js";

const finite = (n) => typeof n === "number" && Number.isFinite(n);
const round2 = (n) => Math.round(n * 100) / 100;

/* "latest" | "historical" | "unavailable" for a figure observed on `observed`, collected on `updated`. */
export function statusFor(id, observed, updated, today) {
  const rule = SOURCES[id];
  let age = daysBetween(observed, today);
  if (!rule || age == null) return "unavailable";
  if (age < 0) age = 0;                       // a date in the future (clock skew): treat as today
  if (age > rule.stale) return "unavailable";
  const upd = updated ? daysBetween(updated, today) : null;
  if (age > rule.fresh || (upd != null && upd > rule.collector)) return "historical";
  return "latest";
}

/* slow.json -> fuel summary. Market and BUDI95 prices are both kept; BUDI95 is null if the data lacks it. */
export function deriveFuel(slow) {
  const f = slow && slow.fuel;
  const cur = f && f.latest;
  if (!cur || !finite(cur.ron95) || !/^\d{4}-\d{2}-\d{2}/.test(String(cur.date || ""))) return null;
  const prev = f.prev && finite(f.prev.ron95) ? f.prev : null;
  return {
    date: String(cur.date).slice(0, 10),
    ron95: cur.ron95,
    budi95: finite(cur.ron95_budi95) ? cur.ron95_budi95 : null,
    change: prev ? round2(cur.ron95 - prev.ron95) : null,       // market RON95 versus the previous weekly row
    prevDate: prev ? String(prev.date).slice(0, 10) : null,
  };
}

/* series.json -> headline CPI, year-on-year change. The earlier month is found by date, not by position,
 * so a gap in the series can never turn "12 points back" into a different span. */
export function deriveInflation(series) {
  const list = series && series.economy && series.economy.cpi;
  const head = Array.isArray(list) ? list.find((c) => c && c.name === "headline") : null;
  const pts = head && Array.isArray(head.pts) ? head.pts.filter((p) => Array.isArray(p) && finite(p[1]) && typeof p[0] === "string") : [];
  if (!pts.length) return null;
  const [d, v] = pts[pts.length - 1];
  const m = /^(\d{4})-(\d{2})/.exec(d);
  if (!m) return null;
  const before = pts.find((p) => p[0].slice(0, 7) === `${Number(m[1]) - 1}-${m[2]}`);
  if (!before || before[1] <= 0) return null;
  return { month: d.slice(0, 10), pct: Math.round((v / before[1] - 1) * 1000) / 10 };
}

/* series.json -> unemployment rate, latest month. */
export function deriveJobs(series) {
  const rows = series && series.economy && series.economy.lfs;
  if (!Array.isArray(rows)) return null;
  for (let i = rows.length - 1; i >= 0; i--) {
    const r = rows[i];
    if (Array.isArray(r) && finite(r[1]) && typeof r[0] === "string") return { month: r[0].slice(0, 10), rate: r[1] };
  }
  return null;
}

/* slow.json -> the next public holiday on or after `today` that applies to the area.
 * Rows are [date, name, major, [states]], where a state list holds "*" for a national holiday or state ids.
 * With no state chosen only national holidays count. Empty or missing data returns null (no claim is made). */
export function nextHoliday(slow, holId, today) {
  const rows = slow && Array.isArray(slow.holidays) ? slow.holidays : [];
  let best = null;
  for (const r of rows) {
    if (!Array.isArray(r) || typeof r[0] !== "string" || typeof r[1] !== "string" || !Array.isArray(r[3])) continue;
    const date = r[0].slice(0, 10);
    if (date < today) continue;
    if (!(r[3].includes("*") || (holId && r[3].includes(holId)))) continue;
    if (!best || date < best.date) best = { date, name: r[1] };
  }
  if (!best) return null;
  return { ...best, inDays: daysBetween(today, best.date) };
}

/* "Has the collector produced anything we can stand behind?" for the holiday feed: it is a calendar of future
 * dates, so its age is judged on when it was generated. */
export function holidayObserved(slow, nxt) {
  return nxt ? (slow && slow.generated ? String(slow.generated).slice(0, 10) : null) : null;
}
