// Automatic state from the device location (public/rl/locate.js) and the pop-up that asks for it (locate-prompt.js).
// Pure checks plus a fake geolocation object; the browser checks are in tests/e2e/locate.e2e.mjs.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { STATES, stateById } from "../public/rl/areas.js";
import { stateFromPoint, distanceKm, locateOnce } from "../public/rl/locate.js";
import { DICTS } from "../public/rl/i18n.js";

const read = (f) => fs.readFileSync(new URL("../public/" + f, import.meta.url), "utf8");
const locateSrc = read("rl/locate.js");
const promptSrc = read("rl/locate-prompt.js");

test("every state capital maps to its own state", () => {
  for (const s of STATES) assert.equal(stateFromPoint(s.lat, s.lon), s.id, s.name);
});

test("well-known places land in the right state", () => {
  const cases = [
    [3.1390, 101.6869, "wp-kuala-lumpur"],   // KL city centre
    [3.1073, 101.6067, "selangor"],          // Petaling Jaya: Selangor, not KL
    [1.4600, 103.9000, "johor"],             // Pasir Gudang
    [1.4927, 103.7414, "johor"],             // Johor Bahru
    [5.4141, 100.3288, "pulau-pinang"],      // George Town
    [1.5535, 110.3593, "sarawak"],           // Kuching
    [5.9804, 116.0735, "sabah"],             // Kota Kinabalu
    [5.2831, 115.2308, "wp-labuan"],         // Labuan
    [2.9264, 101.6964, "wp-putrajaya"],      // Putrajaya
    [2.5225, 101.7966, "negeri-sembilan"],   // Port Dickson
    [5.3650, 100.5600, "kedah"],             // Kulim
  ];
  for (const [lat, lon, id] of cases) assert.equal(stateFromPoint(lat, lon), id, `${lat},${lon}`);
});

test("points outside Malaysia, Singapore and bad numbers are not matched", () => {
  assert.equal(stateFromPoint(1.29, 103.85), null, "Singapore");
  assert.equal(stateFromPoint(13.75, 100.5), null, "Bangkok");
  assert.equal(stateFromPoint(-6.2, 106.8), null, "Jakarta");
  assert.equal(stateFromPoint(NaN, 101.7), null);
  assert.equal(stateFromPoint(3.1, undefined), null);
  assert.equal(stateFromPoint(null, null), null);
});

test("distance is in km and symmetric", () => {
  const d = distanceKm(3.139, 101.6869, 5.9804, 116.0735);
  assert.ok(d > 1500 && d < 1750, String(d));   // KL to Kota Kinabalu is about 1,625 km
  assert.equal(distanceKm(3, 101, 4, 102), distanceKm(4, 102, 3, 101));
  assert.equal(distanceKm(3, 101, 3, 101), 0);
});

test("every returned state id exists in areas.js", () => {
  for (const [lat, lon] of [[4, 102], [2, 110], [6, 117], [1.5, 103.5]]) {
    const id = stateFromPoint(lat, lon);
    assert.ok(id && stateById(id), `${lat},${lon} -> ${id}`);
  }
});

const fakeGeo = (behaviour) => ({
  getCurrentPosition(ok, err, opts) {
    assert.equal(opts.enableHighAccuracy, false);
    behaviour(ok, err, opts);
  },
});

test("locateOnce: a position in Malaysia resolves to the state, with no coordinates in the result", async () => {
  const r = await locateOnce(fakeGeo((ok) => ok({ coords: { latitude: 3.0738, longitude: 101.5183 } })));   // Shah Alam
  assert.deepEqual(r, { status: "ok", state: "selangor", district: null });
  assert.ok(!("latitude" in r) && !("longitude" in r));
});

test("locateOnce: a position outside Malaysia resolves to outside", async () => {
  assert.deepEqual(await locateOnce(fakeGeo((ok) => ok({ coords: { latitude: 13.75, longitude: 100.5 } }))), { status: "outside" });
});

test("locateOnce: the browser error codes map to denied, unavailable and timeout", async () => {
  assert.deepEqual(await locateOnce(fakeGeo((_, err) => err({ code: 1 }))), { status: "denied" });
  assert.deepEqual(await locateOnce(fakeGeo((_, err) => err({ code: 2 }))), { status: "unavailable" });
  assert.deepEqual(await locateOnce(fakeGeo((_, err) => err({ code: 3 }))), { status: "timeout" });
  assert.deepEqual(await locateOnce(fakeGeo((_, err) => err({ code: 99 }))), { status: "unavailable" });
});

test("locateOnce: no geolocation, or a call that throws, resolves without hanging", async () => {
  assert.deepEqual(await locateOnce(undefined), { status: "unsupported" });
  assert.deepEqual(await locateOnce({}), { status: "unsupported" });
  assert.deepEqual(await locateOnce({ getCurrentPosition() { throw new Error("boom"); } }), { status: "unavailable" });
});

test("locateOnce: a browser that never answers still moves on (timeout guard)", async () => {
  const r = await locateOnce(fakeGeo(() => {}), { timeoutMs: 1 });
  assert.deepEqual(r, { status: "timeout" });
});

test("privacy: the location code makes no network call and keeps no storage of the position", () => {
  for (const banned of ["fetch(", "XMLHttpRequest", "sendBeacon", "WebSocket"]) {
    assert.ok(!locateSrc.includes(banned), "locate.js must not use " + banned);
  }
  assert.ok(!/(localStorage|sessionStorage)\s*[.\[]/.test(locateSrc), "locate.js must not read or write storage");
  // only locate.js reads the coordinates; the pop-up only receives a state id
  assert.ok(!promptSrc.includes("latitude") && !promptSrc.includes("longitude"), "locate-prompt.js must not touch coordinates");
  assert.ok(!promptSrc.includes("fetch("), "locate-prompt.js must not fetch");
});

test("pop-up: the only stored value is the state, and the visit flag is session-only", () => {
  assert.match(promptSrc, /store\.setArea\(\{ state: r\.state, district: null \}\)/);
  assert.match(promptSrc, /sessionStorage/);
  assert.ok(!/localStorage/.test(promptSrc));
});

test("pop-up strings exist in English and Bahasa Melayu, with the same keys", () => {
  const en = Object.keys(DICTS.en).filter((k) => k.startsWith("loc_")).sort();
  const ms = Object.keys(DICTS.ms).filter((k) => k.startsWith("loc_")).sort();
  assert.deepEqual(en, ms);
  assert.ok(en.length >= 15, String(en.length));
  const used = [...new Set([...promptSrc.matchAll(/t\("(loc_[a-z_]+)"/g)].map((m) => m[1]))];
  for (const k of used) assert.ok(DICTS.en[k] && DICTS.ms[k], "missing " + k);
});

test("service worker precaches every new file", () => {
  const sw = read("sw.js");
  for (const f of ["/rl/locate.js", "/rl/locate-prompt.js", "/rl/locate.css", "/rl/i18n/locate.en.js", "/rl/i18n/locate.ms.js"]) {
    assert.ok(sw.includes(`"${f}"`), "sw.js shell is missing " + f);
  }
  assert.ok(Number(/const VERSION\s+= "rakyatlens-v(\d+)"/.exec(sw)[1]) > 107, "service worker version is bumped past v107");
});
