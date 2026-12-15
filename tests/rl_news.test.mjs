// Latest News helpers: grouping by category, safe links, relative age, and when the page should say "not available".
import { test } from "node:test";
import assert from "node:assert/strict";
import { CATEGORY_ORDER, groupByCategory, safeHttpUrl, relativeAge, newsProblem } from "../public/rl/news-data.js";

test("groups by category in the fixed order and keeps every story", () => {
  const items = [
    { title: "a", category: "economy" },
    { title: "b", category: "disaster" },
    { title: "c", category: "economy" },
    { title: "d", category: "made-up" },
  ];
  const groups = groupByCategory(items);
  assert.deepEqual(groups.map((g) => g.key), ["disaster", "economy", "nation"]);
  assert.deepEqual(groups[1].items.map((i) => i.title), ["a", "c"]);
  assert.equal(groups.reduce((n, g) => n + g.items.length, 0), 4, "no story is dropped");
  assert.equal(CATEGORY_ORDER.length, 7);
});

test("groupByCategory tolerates junk", () => {
  assert.deepEqual(groupByCategory(null), []);
  assert.deepEqual(groupByCategory([null, { no: "title" }]), []);
});

test("only http and https links are used", () => {
  assert.equal(safeHttpUrl("https://www.malaymail.com/news/x"), "https://www.malaymail.com/news/x");
  assert.equal(safeHttpUrl("javascript:alert(1)"), null);
  assert.equal(safeHttpUrl("data:text/html,hi"), null);
  assert.equal(safeHttpUrl("not a url"), null);
});

test("relative age reads naturally in both languages", () => {
  const now = Date.parse("2026-12-15T02:00:00Z");
  assert.equal(relativeAge("2026-12-15T01:00:00Z", now, "en"), "1 hour ago");
  assert.equal(relativeAge("2026-12-15T01:30:00Z", now, "en"), "30 minutes ago");
  assert.equal(relativeAge("2026-12-15T01:30:00Z", now, "ms"), "30 minit lalu");
  assert.equal(relativeAge("nonsense", now, "en"), "");
});

test("the page says not available only when the data is missing, bad or stale", () => {
  const now = Date.parse("2026-12-15T02:00:00Z");
  const fresh = { generated: "2026-12-15T01:00:00Z", breaking: [{ title: "x" }] };
  assert.equal(newsProblem(fresh, now), null);
  assert.equal(newsProblem(null, now), "bad_data");
  assert.equal(newsProblem({ generated: fresh.generated, breaking: [] }, now), "no_data");
  assert.equal(newsProblem({ generated: "2026-12-10T00:00:00Z", breaking: [{ title: "x" }] }, now), "too_old");
});
