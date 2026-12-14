// Count-up for card figures: the number is found and split from its wording, and anything that is not one plain
// number (dates, times, ranges, several numbers) is left alone. Run: node --test tests/rl_countup.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { splitFigure } from "../public/rl/countup.js";

test("a single figure splits into its words and its number, with the decimals it was shown with", () => {
  assert.deepEqual(splitFigure("RM 3.77", "en"), { pre: "RM ", post: "", value: 3.77, digits: 2, useGrouping: false });
  assert.deepEqual(splitFigure("−1.2%", "en"), { pre: "−", post: "%", value: 1.2, digits: 1, useGrouping: false });
  assert.deepEqual(splitFigure("+3%", "en"), { pre: "+", post: "%", value: 3, digits: 0, useGrouping: false });
});

test("grouped thousands are read with the language's separators", () => {
  assert.equal(splitFigure("1,234.50", "en").value, 1234.5);
  assert.equal(splitFigure("RM 12,000", "ms").value, 12000);
  assert.equal(splitFigure("12,000", "en").useGrouping, true);
});

test("dates, times, ranges and sentences with several numbers are not counted", () => {
  assert.equal(splitFigure("14 Dec 2026", "en"), null);
  assert.equal(splitFigure("08:30", "en"), null);
  assert.equal(splitFigure("RM 2 to RM 3", "en"), null);
  assert.equal(splitFigure("2 of 5 shops", "en"), null);
  assert.equal(splitFigure("no number here", "en"), null);
});
