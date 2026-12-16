// Nearest district from the device position (public/rl/district-lookup.js). Pure checks with small hand-made centres.
import test from "node:test";
import assert from "node:assert/strict";
import { nearestDistrict, centresFromGeo } from "../public/rl/district-lookup.js";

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

test("centresFromGeo keeps only rows with a centre, and tolerates a missing file", () => {
  const geo = { district: { list: [
    { s: "Selangor", n: "Petaling", lat: 3.1, lon: 101.6 },
    { s: "Selangor", n: "Klang" },
    { s: "Sabah", n: "Tawau", lat: "x", lon: 117.9 },
    { s: "Selangor", n: "Gombak", lat: 3.25, lon: 101.68, more: [[3.2, 101.7]] },
  ] } };
  assert.deepEqual(centresFromGeo(geo), [
    { s: "Selangor", n: "Petaling", lat: 3.1, lon: 101.6 },
    { s: "Selangor", n: "Gombak", lat: 3.25, lon: 101.68 },
    { s: "Selangor", n: "Gombak", lat: 3.2, lon: 101.7 },
  ]);
  assert.deepEqual(centresFromGeo(null), []);
  assert.deepEqual(centresFromGeo({}), []);
});
