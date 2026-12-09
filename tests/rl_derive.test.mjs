// Pure data rules for the new app: freshness, fuel, inflation, jobs, holidays. Includes the real cold-start files so a
// change in a collector's output shape breaks a test, not the screen.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { statusFor, deriveFuel, deriveInflation, deriveJobs, nextHoliday } from "../public/rl/derive.js";
import { daysBetween, fmtDate, fmtRM, todayMY } from "../public/rl/format.js";

const read = (f) => JSON.parse(fs.readFileSync(new URL("../public/" + f, import.meta.url), "utf8"));

test("freshness: latest, historical and unavailable follow each source's own limits", () => {
  // fuel: fresh <= 10 days, stale <= 45, collector <= 4 days old
  assert.equal(statusFor("fuel", "2026-12-03", "2026-12-08", "2026-12-09"), "latest");
  assert.equal(statusFor("fuel", "2026-11-20", "2026-12-08", "2026-12-09"), "historical");
  assert.equal(statusFor("fuel", "2026-10-01", "2026-12-08", "2026-12-09"), "unavailable");
  assert.equal(statusFor("fuel", "2026-12-03", "2026-11-20", "2026-12-09"), "historical", "an idle collector downgrades a recent date");
  assert.equal(statusFor("fuel", "not a date", "2026-12-08", "2026-12-09"), "unavailable");
  assert.equal(statusFor("fuel", "2026-12-12", "2026-12-12", "2026-12-09"), "latest", "a date slightly in the future is treated as today");
  assert.equal(statusFor("nonsense", "2026-12-03", "2026-12-08", "2026-12-09"), "unavailable");
});

test("the August 2026 cold-start copies are not current in December", () => {
  const slow = read("slow.json");
  const f = deriveFuel(slow);
  assert.ok(f, "shape still parses");
  assert.equal(statusFor("fuel", f.date, slow.generated, "2026-12-09"), "unavailable");
});

test("deriveFuel keeps market and BUDI95 prices and the weekly change", () => {
  const slow = { fuel: { latest: { date: "2026-12-03", ron95: 3.42, ron95_budi95: 1.99 }, prev: { date: "2026-11-26", ron95: 3.47 } } };
  assert.deepEqual(deriveFuel(slow), { date: "2026-12-03", ron95: 3.42, budi95: 1.99, change: -0.05, prevDate: "2026-11-26" });
});

test("deriveFuel: missing BUDI95 stays null (never invented), missing price gives null", () => {
  assert.equal(deriveFuel({ fuel: { latest: { date: "2026-12-03", ron95: 3.42 } } }).budi95, null);
  assert.equal(deriveFuel({ fuel: { latest: { date: "2026-12-03", ron95: "3.42" } } }), null);
  assert.equal(deriveFuel({ fuel: { latest: { date: "bad", ron95: 3.42 } } }), null);
  assert.equal(deriveFuel({}), null);
  assert.equal(deriveFuel(null), null);
});

test("deriveFuel: floating point noise is rounded to sen", () => {
  const f = deriveFuel({ fuel: { latest: { date: "2026-12-03", ron95: 3.77 }, prev: { date: "2026-11-26", ron95: 3.82 } } });
  assert.equal(f.change, -0.05);
});

test("deriveInflation compares with the same month a year earlier, found by date", () => {
  const pts = [["2025-06-01", 100], ["2025-07-01", 101], ["2026-05-01", 102], ["2026-06-01", 103]];
  assert.deepEqual(deriveInflation({ economy: { cpi: [{ name: "headline", pts }] } }), { month: "2026-06-01", pct: 3 });
  // no point exactly 12 months earlier -> no claim
  const gap = [["2025-05-01", 100], ["2026-06-01", 103]];
  assert.equal(deriveInflation({ economy: { cpi: [{ name: "headline", pts: gap }] } }), null);
  assert.equal(deriveInflation({ economy: { cpi: [{ name: "overall", pts }] } }), null);
  assert.equal(deriveInflation({}), null);
});

test("deriveInflation and deriveJobs read the real series.json shape", () => {
  const s = read("series.json");
  const i = deriveInflation(s), j = deriveJobs(s);
  assert.ok(i && Number.isFinite(i.pct) && /^\d{4}-\d{2}-01$/.test(i.month));
  assert.ok(j && j.rate > 0 && j.rate < 20);
});

test("deriveJobs skips rows without a rate", () => {
  const s = { economy: { lfs: [["2026-04-01", 3.1, 70, 1], ["2026-05-01", null, 70, 1]] } };
  assert.deepEqual(deriveJobs(s), { month: "2026-04-01", rate: 3.1 });
  assert.equal(deriveJobs({ economy: { lfs: [] } }), null);
});

test("nextHoliday: national, state, past dates and empty data", () => {
  const slow = { holidays: [
    ["2026-12-01", "Past Day", 0, ["*"]],
    ["2026-12-20", "Selangor Only", 0, ["selangor"]],
    ["2026-12-25", "Christmas Day", 1, ["*"]],
  ] };
  assert.deepEqual(nextHoliday(slow, "selangor", "2026-12-09"), { date: "2026-12-20", name: "Selangor Only", inDays: 11 });
  assert.equal(nextHoliday(slow, "johor", "2026-12-09").name, "Christmas Day");
  assert.equal(nextHoliday(slow, null, "2026-12-09").name, "Christmas Day", "no state: national only");
  assert.equal(nextHoliday(slow, "johor", "2026-12-25").inDays, 0);
  assert.equal(nextHoliday(slow, "johor", "2027-01-01"), null);
  assert.equal(nextHoliday({ holidays: [] }, "johor", "2026-12-09"), null);
  assert.equal(nextHoliday({}, "johor", "2026-12-09"), null);
  assert.equal(nextHoliday({ holidays: [["x"], null, ["2026-12-25", 5, 0, "all"]] }, null, "2026-12-09"), null, "malformed rows are ignored");
});

test("dates are shown in Malaysia time and calendar dates do not slide", () => {
  assert.equal(daysBetween("2026-12-03", "2026-12-09"), 6);
  assert.equal(fmtDate("2026-12-03", "en"), "3 Dec 2026");
  assert.match(fmtDate("2026-12-03", "ms"), /3 Dis 2026/);
  assert.equal(fmtRM(3.4), "RM 3.40");
  // 17:00 UTC on 9 Dec is already 10 Dec in Kuala Lumpur
  assert.equal(todayMY(new Date("2026-12-09T17:00:00Z")), "2026-12-10");
  assert.equal(todayMY(new Date("2026-12-09T15:59:00Z")), "2026-12-09");
});
