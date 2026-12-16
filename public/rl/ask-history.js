/* History comparisons for the Ask box: "petrol last two weeks", "inflation over the last year". Pure functions over the
 * figures the data layer already holds (no network, no clock, no DOM), so they are easy to test.
 *
 * Petrol: the weekly RON95 rows the Home card keeps (52 weeks, oldest first, from derive-living.deriveFuelDetail).
 * Inflation: the monthly CPI index the Living/Discover screens keep (cpiDetail.idx, "YYYY-MM" keys). Its yearly rate for a
 * month is worked out from the index, as the Ask answers already do. Nothing here forecasts: it describes what was published.
 * A step that moved less than the threshold counts as "unchanged", so a 0.1 sen wobble is not called a rise. */
import { parseDay } from "./format.js";

const DAY = 86400000;
const iso = (ms) => new Date(ms).toISOString().slice(0, 10);
const round2 = (n) => Math.round(n * 100) / 100;
const round1 = (n) => Math.round(n * 10) / 10;

/* The weekly row closest to `target` (a day number), accepted only within three days (the rows are weekly). */
function nearestRow(rows, targetMs) {
  let best = null, gap = 4 * DAY;
  for (const r of rows) {
    const t = parseDay(r.date);
    if (t == null) continue;
    const g = Math.abs(t - targetMs);
    if (g < gap) { gap = g; best = r; }
  }
  return best;
}

/* RON95 over the last `days` days, ending at the newest row (`lastDate`, "YYYY-MM-DD").
 * Returns { from, to, change, pct, steps, up, down, same, max, min, trend, clipped } or null when there is no price that far back.
 * clipped: the period reaches past the oldest week kept, so the comparison starts at that oldest week. */
export function fuelHistory(rows, days, lastDate) {
  const list = (Array.isArray(rows) ? rows : []).filter((r) => r && typeof r.date === "string" && Number.isFinite(r.ron95));
  const lastMs = parseDay(lastDate);
  if (lastMs == null || !list.length) return null;
  const to = list.find((r) => r.date === lastDate) || list[list.length - 1];
  let from = nearestRow(list, lastMs - days * DAY), clipped = false;
  // a year back can be earlier than the oldest week we keep: then start at the oldest one, and say so
  if (!from && list.length) {
    const oldest = parseDay(list[0].date);
    if (oldest > lastMs - days * DAY && oldest < parseDay(to.date)) { from = list[0]; clipped = true; }
  }
  if (!from || parseDay(from.date) >= parseDay(to.date)) return null;
  const fromMs = parseDay(from.date);
  const window = list.filter((r) => { const t = parseDay(r.date); return t >= fromMs && t <= parseDay(to.date); });
  let up = 0, down = 0, same = 0;
  for (let i = 1; i < window.length; i++) {
    const d = window[i].ron95 - window[i - 1].ron95;
    if (d > 0.005) up++; else if (d < -0.005) down++; else same++;
  }
  const steps = up + down + same;
  if (!steps) return null;
  const change = round2(to.ron95 - from.ron95);
  const pct = from.ron95 > 0 ? round1((change / from.ron95) * 100) : 0;
  let max = window[0], min = window[0];
  for (const r of window) { if (r.ron95 > max.ron95) max = r; if (r.ron95 < min.ron95) min = r; }
  // "up" only when the price ended higher AND rose in more weeks than it fell; the opposite for "down"; otherwise "mixed"
  const trend = change > 0 && up >= down ? "up" : change < 0 && down >= up ? "down" : "mixed";
  return { from, to, change, pct, steps, up, down, same, max, min, trend, clipped };
}

/* Yearly rate (%) for a "YYYY-MM" month from the index map, or null. */
function yearlyRate(idx, ym) {
  const [y, m] = ym.split("-").map(Number);
  const prev = `${y - 1}-${String(m).padStart(2, "0")}`;
  const now = idx[ym], before = idx[prev];
  if (!(now > 0) || !(before > 0)) return null;
  return Math.round((now / before - 1) * 1000) / 10;   // tenths of a percent
}

/* Yearly inflation rate across the last `months` months, ending at `lastMonth` ("YYYY-MM").
 * Returns { from, to, fromRate, toRate, change (points), steps, up, down, same, trend } or null. */
export function inflationHistory(idx, lastMonth, months) {
  if (!idx || typeof idx !== "object" || !/^\d{4}-\d{2}$/.test(lastMonth || "") || !(months >= 1)) return null;
  const [y, m] = lastMonth.split("-").map(Number);
  const at = (k) => {
    const d = new Date(Date.UTC(y, m - 1 - k, 1));
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
  };
  const from = at(months), toRate = yearlyRate(idx, lastMonth), fromRate = yearlyRate(idx, from);
  if (toRate == null || fromRate == null) return null;
  let up = 0, down = 0, same = 0, prev = fromRate;
  for (let k = months - 1; k >= 0; k--) {
    const r = yearlyRate(idx, at(k));
    if (r == null) return null;
    if (r - prev > 0.05) up++; else if (r - prev < -0.05) down++; else same++;
    prev = r;
  }
  const change = round1(toRate - fromRate);
  const trend = change > 0 && up >= down ? "up" : change < 0 && down >= up ? "down" : "mixed";
  return { from, to: lastMonth, fromRate, toRate, change, steps: up + down + same, up, down, same, trend };
}
