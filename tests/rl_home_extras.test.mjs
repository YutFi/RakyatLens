// Home extras that are not the "Since your last visit" card (that card was removed): the petrol sparkline points,
// the Malaysia-time clock, and the English and Bahasa Melayu key check for the strings these two still use. Pure checks, no browser.
import test from "node:test";
import assert from "node:assert/strict";
import { sparkPoints } from "../public/rl/ui.js";
import { fmtClock } from "../public/rl/format.js";
import { DICTS } from "../public/rl/i18n.js";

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

test("clock and sparkline strings: English and Bahasa Melayu have the same keys, with the same placeholders", () => {
  const en = DICTS.en, ms = DICTS.ms;
  const keys = Object.keys(en).filter((k) => /^(rc_|sp_|clock_)/.test(k)).sort();
  assert.deepEqual(keys, ["clock_place", "rc_spark", "sp_label"]);
  for (const k of keys) {
    assert.ok(k in ms, "missing in ms: " + k);
    const a = [...en[k].matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(",");
    const b = [...ms[k].matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(",");
    assert.equal(a, b, "placeholders differ: " + k);
  }
});
