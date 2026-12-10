// Home "Since your last visit": the rules (what counts as a change), storage through the store, the baseline per session,
// the petrol sparkline points, and the Malaysia-time clock. Pure checks, no browser.
import test from "node:test";
import assert from "node:assert/strict";
import { snapshotOf, mergeSnapshot, recapChanges, readVisit, writeVisit, baselineFor } from "../public/rl/recap.js";
import { createStore, memoryStorage } from "../public/rl/store.js";
import { sparkPoints } from "../public/rl/ui.js";
import { fmtClock } from "../public/rl/format.js";
import { DICTS } from "../public/rl/i18n.js";

const fuel = (date, ron95) => ({ date, ron95, budi95: 2.0 });
const cpi = (month, pct) => ({ month, pct });
const jobs = (month, rate) => ({ month, rate });

test("snapshot keeps only the figures it can compare, rounded the way they are shown", () => {
  const s = snapshotOf({ fuel: fuel("2026-12-08", 2.0512), cpi: cpi("2026-11-01", 1.234), jobs: jobs("2026-10-01", 3.456), seen: "2026-12-09" });
  assert.deepEqual(s, { seen: "2026-12-09", fuel: { date: "2026-12-08", ron95: 2.05 }, cpi: { month: "2026-11-01", pct: 1.2 }, jobs: { month: "2026-10-01", rate: 3.5 } });
  const none = snapshotOf({ fuel: null, cpi: { month: "2026-11-01" }, jobs: null, seen: "x" });   // a missing pct is not a figure
  assert.equal(none.cpi, null); assert.equal(none.fuel, null); assert.equal(none.jobs, null);
});

test("no change is reported when the same figures are seen again", () => {
  const a = snapshotOf({ fuel: fuel("2026-12-08", 2.05), cpi: cpi("2026-11-01", 1.2), jobs: jobs("2026-10-01", 3.5), seen: "2026-12-01" });
  const b = snapshotOf({ fuel: fuel("2026-12-08", 2.05), cpi: cpi("2026-11-01", 1.2), jobs: jobs("2026-10-01", 3.5), seen: "2026-12-09" });
  assert.deepEqual(recapChanges(a, b), []);
  assert.deepEqual(recapChanges(null, b), [], "no earlier visit: nothing to compare");
});

test("petrol: a new week with a lower, higher or equal RON95 price is reported with the direction and the amount", () => {
  const prev = snapshotOf({ fuel: fuel("2026-12-01", 2.05), seen: "2026-12-01" });
  const down = recapChanges(prev, snapshotOf({ fuel: fuel("2026-12-08", 2.00), seen: "x" }));
  assert.deepEqual(down, [{ kind: "fuel", dir: "down", amount: 0.05, to: 2.0, date: "2026-12-08" }]);
  const up = recapChanges(prev, snapshotOf({ fuel: fuel("2026-12-08", 2.1), seen: "x" }));
  assert.equal(up[0].dir, "up"); assert.equal(up[0].amount, 0.05);
  const same = recapChanges(prev, snapshotOf({ fuel: fuel("2026-12-08", 2.05), seen: "x" }));
  assert.equal(same[0].dir, "same", "a new date with the same price is still news");
});

test("inflation and unemployment: reported only when the month changes", () => {
  const prev = snapshotOf({ fuel: null, cpi: cpi("2026-10-01", 1.0), jobs: jobs("2026-09-01", 3.4), seen: "a" });
  const next = snapshotOf({ fuel: null, cpi: cpi("2026-11-01", -0.4), jobs: jobs("2026-09-01", 3.4), seen: "b" });
  assert.deepEqual(recapChanges(prev, next), [{ kind: "cpi", dir: "down", pct: 0.4, month: "2026-11-01" }]);
  const flat = recapChanges(prev, snapshotOf({ fuel: null, cpi: cpi("2026-11-01", 0), jobs: jobs("2026-10-01", 3.6), seen: "b" }));
  assert.equal(flat[0].dir, "flat");
  assert.deepEqual(flat[1], { kind: "jobs", rate: 3.6, month: "2026-10-01" });
});

test("a source that is down today keeps its last known value, so a failed feed never looks like a change", () => {
  const prev = { seen: "2026-12-01", fuel: { date: "2026-12-01", ron95: 2.05 }, cpi: { month: "2026-10-01", pct: 1 }, jobs: { month: "2026-09-01", rate: 3.4 } };
  const today = snapshotOf({ fuel: null, cpi: null, jobs: jobs("2026-10-01", 3.2), seen: "2026-12-09" });
  const kept = mergeSnapshot(prev, today);
  assert.equal(kept.fuel.ron95, 2.05, "fuel kept from the last good visit");
  assert.equal(kept.cpi.month, "2026-10-01");
  assert.equal(kept.seen, "2026-12-09");
  assert.deepEqual(recapChanges(prev, kept), [{ kind: "jobs", rate: 3.2, month: "2026-10-01" }]);
  assert.equal(mergeSnapshot(prev, snapshotOf({ fuel: null, cpi: null, jobs: null, seen: "z" })), prev, "nothing usable today: keep the old snapshot as it is");
  assert.equal(mergeSnapshot(null, snapshotOf({ fuel: null, cpi: null, jobs: null, seen: "z" })), null);
});

test("storage goes through the app's store, so clearing saved data removes it; a corrupt value is ignored", () => {
  const store = createStore(memoryStorage(), {});
  assert.equal(readVisit(store), null);
  const snap = snapshotOf({ fuel: fuel("2026-12-08", 2.05), seen: "2026-12-09" });
  writeVisit(store, snap);
  assert.deepEqual(readVisit(store), snap);
  assert.ok(store.keys().includes("rl.visit"));
  store.clearAll();
  assert.equal(readVisit(store), null);
  store.set("visit", "{not json");
  assert.equal(readVisit(store), null);
  store.set("visit", JSON.stringify({ fuel: null }));   // no seen date: not a visit
  assert.equal(readVisit(store), null);
});

test("the baseline is read once per store, so later writes in this session do not replace what the card compares with", () => {
  const store = createStore(memoryStorage(), {});
  writeVisit(store, snapshotOf({ fuel: fuel("2026-12-01", 2.05), seen: "2026-12-01" }));
  const first = baselineFor(store);
  writeVisit(store, snapshotOf({ fuel: fuel("2026-12-08", 2.0), seen: "2026-12-09" }));
  assert.equal(baselineFor(store), first);
  assert.equal(first.seen, "2026-12-01");
  assert.equal(baselineFor(createStore(memoryStorage(), {})), null, "a fresh browser has no earlier visit");
});

test("sparkline: real numbers only, scaled into the box, the last point at the right edge", () => {
  assert.equal(sparkPoints([2.05]), null, "one point is not a line");
  assert.equal(sparkPoints([2.05, NaN, 2.1]), null, "a gap is not drawn as a guess");
  const pts = sparkPoints([2.0, 2.1, 2.05], 240, 56, 6);
  assert.equal(pts.length, 3);
  assert.equal(pts[0][0], 6); assert.equal(pts[2][0], 234);
  assert.equal(pts[0][1], 50, "lowest value sits at the bottom of the box");
  assert.equal(pts[1][1], 6, "highest value sits at the top");
  const flat = sparkPoints([2.05, 2.05]);
  assert.ok(flat.every(([, y]) => Number.isFinite(y)), "a flat line does not divide by zero");
});

test("clock: Malaysia time with seconds, in both languages", () => {
  const d = new Date("2026-12-10T02:58:09Z");   // 10:58:09 in Kuala Lumpur
  const en = fmtClock(d, "en"), ms = fmtClock(d, "ms");
  assert.match(en, /10:58:09/);
  assert.match(ms, /10[.:]58[.:]09/);
});

test("recap and clock strings: English and Bahasa Melayu have the same keys, with the same placeholders", () => {
  const en = DICTS.en, ms = DICTS.ms;
  const keys = Object.keys(en).filter((k) => /^(rc_|sp_|clock_)/.test(k));
  assert.ok(keys.length >= 14);
  for (const k of keys) {
    assert.ok(k in ms, "missing in ms: " + k);
    const a = [...en[k].matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(",");
    const b = [...ms[k].matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(",");
    assert.equal(a, b, "placeholders differ: " + k);
  }
});
