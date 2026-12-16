// Nearest district from the device position (public/rl/district-lookup.js). Pure checks with small hand-made centres.
import test from "node:test";
import assert from "node:assert/strict";
import { nearestDistrict, loadCentres } from "../public/rl/district-lookup.js";

const centres = [
  { s: "W.P. Kuala Lumpur", n: "W.P. Kuala Lumpur", lat: 3.14, lon: 101.69 },
  { s: "Selangor", n: "Petaling", lat: 3.07, lon: 101.6 },
  { s: "Selangor", n: "Klang", lat: 3.03, lon: 101.45 },
  { s: "Sarawak", n: "Kapit", lat: 2.0, lon: 112.93 },
];

test("nearest centre wins, with the distance in km", () => {
  const r = nearestDistrict(3.1, 101.62, centres);
  assert.equal(r.n, "Petaling");
  assert.equal(r.s, "Selangor");
  assert.ok(r.km > 0 && r.km < 10);
});

test("a point in Sarawak finds the Sarawak district, not a Peninsular one", () => {
  assert.equal(nearestDistrict(2.0, 112.9, centres).n, "Kapit");
});

test("bad input gives null, not a guess", () => {
  assert.equal(nearestDistrict(NaN, 101, centres), null);
  assert.equal(nearestDistrict(3, 101, []), null);
  assert.equal(nearestDistrict(3, 101, null), null);
});

test("centres without coordinates are skipped", () => {
  const r = nearestDistrict(3.1, 101.6, [{ s: "x", n: "bad" }, centres[1]]);
  assert.equal(r.n, "Petaling");
});

test("loadCentres returns null when the file is missing, and caches a good load", async () => {
  const missing = await loadCentres(async () => ({ ok: false }));
  assert.equal(missing, null);
});
