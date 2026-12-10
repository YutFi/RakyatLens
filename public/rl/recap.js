/* "Since your last visit": the figures this browser last showed, and what has changed since. Pure rules here (tested in
 * tests/rl_recap.test.mjs); the card is in views/home-recap.js. Stored in this browser only, under rl.visit (store.js).
 * A figure is only compared when it was available on both visits, and a source that is down today keeps its last known value,
 * so one failed feed never looks like a change. */

const KEY = "visit";
const round1 = (n) => Math.round(n * 10) / 10;
const round2 = (n) => Math.round(n * 100) / 100;

/* What we remember from one visit. Inputs are the values the data layer returned (null when unavailable). */
export function snapshotOf({ fuel, cpi, jobs, seen }) {
  return {
    seen: seen || null,
    fuel: fuel && Number.isFinite(fuel.ron95) && fuel.date ? { date: fuel.date, ron95: round2(fuel.ron95) } : null,
    cpi: cpi && cpi.month && Number.isFinite(cpi.pct) ? { month: cpi.month, pct: round1(cpi.pct) } : null,
    jobs: jobs && jobs.month && Number.isFinite(jobs.rate) ? { month: jobs.month, rate: round1(jobs.rate) } : null,
  };
}

/* The snapshot to keep after this visit. Nothing usable today: keep the old one untouched. */
export function mergeSnapshot(prev, cur) {
  if (!cur.fuel && !cur.cpi && !cur.jobs) return prev || null;
  return {
    seen: cur.seen,
    fuel: cur.fuel || (prev && prev.fuel) || null,
    cpi: cur.cpi || (prev && prev.cpi) || null,
    jobs: cur.jobs || (prev && prev.jobs) || null,
  };
}

/* The changes since the earlier visit, as plain facts. No earlier visit (null) means nothing to compare. */
export function recapChanges(prev, cur) {
  const out = [];
  if (!prev) return out;
  if (prev.fuel && cur.fuel && prev.fuel.date !== cur.fuel.date) {
    const diff = round2(cur.fuel.ron95 - prev.fuel.ron95);
    out.push({ kind: "fuel", dir: diff === 0 ? "same" : diff < 0 ? "down" : "up", amount: round2(Math.abs(diff)), to: cur.fuel.ron95, date: cur.fuel.date });
  }
  if (prev.cpi && cur.cpi && prev.cpi.month !== cur.cpi.month) {
    const p = cur.cpi.pct;
    out.push({ kind: "cpi", dir: p === 0 ? "flat" : p < 0 ? "down" : "up", pct: Math.abs(p), month: cur.cpi.month });
  }
  if (prev.jobs && cur.jobs && prev.jobs.month !== cur.jobs.month) out.push({ kind: "jobs", rate: cur.jobs.rate, month: cur.jobs.month });
  return out;
}

/* ---- storage (through the app's store, so "clear my saved data" removes it too) ---- */
export function readVisit(store) {
  try {
    const v = JSON.parse(store.get(KEY) || "null");
    return v && typeof v === "object" && typeof v.seen === "string" ? v : null;
  } catch { return null; }
}
export function writeVisit(store, snap) {
  try { store.set(KEY, JSON.stringify(snap)); } catch { /* storage full or blocked: not fatal */ }
}

/* The earlier visit as it was when this page session began. Read once per store, so the card compares with the last
 * visit before this one, not with whatever this page wrote a moment ago. */
const baselines = new WeakMap();
export function baselineFor(store) {
  if (!baselines.has(store)) baselines.set(store, readVisit(store));
  return baselines.get(store);
}
