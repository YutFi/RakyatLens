// The animated weather picture: which scene a weather code gets, and day or night from the local hour. Pure checks, no browser.
import test from "node:test";
import assert from "node:assert/strict";
import { sceneFor } from "../public/rl/weather-scene.js";

test("weather code -> scene", () => {
  const kind = (c) => sceneFor(c, "2026-12-15T12:15").kind;
  assert.equal(kind(0), "clear");
  assert.equal(kind(1), "partly"); assert.equal(kind(2), "partly");
  assert.equal(kind(3), "cloudy");
  assert.equal(kind(45), "fog"); assert.equal(kind(48), "fog");
  for (const c of [51, 53, 55, 56, 57]) assert.equal(kind(c), "drizzle");
  for (const c of [61, 63, 65, 66, 67, 80, 81, 82]) assert.equal(kind(c), "rain");
  for (const c of [95, 96, 99]) assert.equal(kind(c), "storm");
});

test("unknown or missing codes get the plain cloud, never an invented condition", () => {
  assert.equal(sceneFor(-1, "2026-12-15T12:15").kind, "cloudy");
  assert.equal(sceneFor(undefined, undefined).kind, "cloudy");
});

test("night is 19:00 to 05:59 local time; a missing time counts as day", () => {
  assert.equal(sceneFor(0, "2026-12-15T05:59").night, true);
  assert.equal(sceneFor(0, "2026-12-15T06:00").night, false);
  assert.equal(sceneFor(0, "2026-12-15T18:59").night, false);
  assert.equal(sceneFor(0, "2026-12-15T19:00").night, true);
  assert.equal(sceneFor(0, "2026-12-15T23:30").night, true);
  assert.equal(sceneFor(0, null).night, false);
});
